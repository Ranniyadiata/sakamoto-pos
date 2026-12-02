const pool = require("../config/database");
const {
  lockStoreStock,
  lockVariantStock,
  setStoreStock,
  setVariantStoreStock,
  setStoreUnitCost,
  setStoreSellingPrice
} = require("./productStockService");
const { ensureInventoryBatches, recordInventoryBatch } = require("./inventoryBatchService");
const { sendRawEmail } = require("./emailService");
const {
  ensureInventoryHistoryTable,
  ensurePurchaseOrderTables,
  ensureStockAdjustmentsTable,
  ensureStoresTable,
  ensureSuppliersTable,
  ensureSupplierReturnClaimTables
} = require("./databaseSchemaService");
const {
  intNumber,
  nullableDate,
  nullableNumber,
  nullablePositiveInteger,
  nullableText
} = require("../utils/dataHelpers");
const { httpError } = require("../utils/httpError");
const { accessibleStoreIds, hasAllBranchAccess } = require("../utils/storeAccess");
const { assertActiveBranch } = require("../utils/branchStatus");
const { notifyPurchaseOrderCreated, notifyPurchaseOrderReceived, queueNotification, syncLowStockNotifications } = require("./notificationService");
const {
  arePurchaseOrderQuantitiesLocked,
  hasPurchaseOrderQuantityChanges
} = require("../utils/purchaseOrderPolicy");

function isBranchRestrictedUser(user) {
  return !hasAllBranchAccess(user);
}

function calculateReceiptCostBreakdown(actualCostRows, itemRows, missingReportedCost, damagedDraftCost, expiredDraftCost) {
  const actualReceivedCost = actualCostRows.reduce(function (sum, row) {
    return sum + Number(row.actual_received_cost || 0);
  }, 0);
  const actualCostByProductId = new Map(actualCostRows.map(function (row) {
    return [Number(row.product_id), {
      quantity: Number(row.actual_received_quantity || 0),
      cost: Number(row.actual_received_cost || 0),
      damagedQuantity: Number(row.actual_damaged_quantity || 0),
      expiredQuantity: Number(row.actual_expired_quantity || 0)
    }];
  }));
  const sellableItemsCost = itemRows.reduce(function (sum, item) {
    const actualCost = actualCostByProductId.get(Number(item.product_id));
    const receivedQuantity = Number(item.received_quantity || 0);
    const sellableQuantity = Math.max(0, receivedQuantity -
      (actualCost ? actualCost.damagedQuantity + actualCost.expiredQuantity : 0));
    const actualUnitCost = actualCost && actualCost.quantity > 0
      ? Math.round((actualCost.cost / actualCost.quantity) * 100) / 100
      : Number(item.purchase_cost || 0);
    return sum + sellableQuantity * actualUnitCost;
  }, 0);
  const damagedItemsCost = actualCostRows.reduce(function (sum, row) {
    return sum + Number(row.actual_damaged_cost || 0);
  }, 0) + Number(damagedDraftCost || 0);
  const expiredItemsCost = actualCostRows.reduce(function (sum, row) {
    return sum + Number(row.actual_expired_cost || 0);
  }, 0) + Number(expiredDraftCost || 0);
  const roundedMissingReportedCost = Math.round(Number(missingReportedCost || 0) * 100) / 100;
  const roundedDamagedItemsCost = Math.round(damagedItemsCost * 100) / 100;
  const roundedExpiredItemsCost = Math.round(expiredItemsCost * 100) / 100;

  return {
    actualReceivedCost: Math.round(actualReceivedCost * 100) / 100,
    sellableItemsCost: Math.round(sellableItemsCost * 100) / 100,
    damagedItemsCost: roundedDamagedItemsCost,
    expiredItemsCost: roundedExpiredItemsCost,
    missingReportedCost: roundedMissingReportedCost,
    totalExceptionItemsCost: Math.round((roundedMissingReportedCost + roundedDamagedItemsCost + roundedExpiredItemsCost) * 100) / 100
  };
}

function summarizeSupplierResolutions(claimRows, purchaseOrderItems) {
  const resolutions = {
    missing: { refundedAmount: 0, refundedItems: [], replacementItems: [], replacementQuantitiesByUnit: {} },
    damaged: { refundedAmount: 0, refundedItems: [], replacementItems: [], replacementQuantitiesByUnit: {} },
    expired: { refundedAmount: 0, refundedItems: [], replacementItems: [], replacementQuantitiesByUnit: {} },
    near_expired: { refundedAmount: 0, refundedItems: [], replacementItems: [], replacementQuantitiesByUnit: {} }
  };
  const itemNameByProductId = new Map((purchaseOrderItems || []).map(function (item) {
    return [Number(item.product_id), item.item_name];
  }));
  const seenClaimIds = new Set();
  let totalRefundAmount = 0;

  function addProductResolution(entries, claim, quantity, amount, unit) {
    const itemName = String(claim.item_name || itemNameByProductId.get(Number(claim.product_id)) || "").trim();
    if (!itemName || quantity <= 0) return;
    const productId = Number(claim.product_id) || null;
    const entry = entries.find(function (candidate) {
      return candidate.productId === productId && candidate.itemName === itemName && candidate.unit === unit;
    });
    if (entry) {
      entry.quantity += quantity;
      entry.amount += amount || 0;
      return;
    }
    entries.push({ productId, itemName, quantity, amount: amount || 0, unit });
  }

  claimRows.forEach(function (claim) {
    const claimId = Number(claim.id);
    if (Number.isInteger(claimId) && claimId > 0) {
      if (seenClaimIds.has(claimId)) return;
      seenClaimIds.add(claimId);
    }

    const resolution = resolutions[claim.issue_type];
    if (!resolution) return;
    const completed = Boolean(claim.response_completed_at);
    if (claim.status === "refunded" && completed &&
        claim.refund_amount !== null && claim.refund_amount !== undefined) {
      const amount = Number(claim.refund_amount || 0);
      if (!Number.isFinite(amount) || amount <= 0) return;
      resolution.refundedAmount += amount;
      totalRefundAmount += amount;
      addProductResolution(
        resolution.refundedItems,
        claim,
        Number(claim.quantity || 0),
        amount,
        String(claim.stock_unit || "pcs")
      );
    } else if (claim.status === "replaced" && completed) {
      const quantity = Number(claim.replacement_applied_quantity || 0);
      if (!Number.isFinite(quantity) || quantity <= 0) return;
      const unit = String(claim.stock_unit || "pcs");
      addProductResolution(resolution.replacementItems, claim, quantity, 0, unit);
      resolution.replacementQuantitiesByUnit[unit] =
        (resolution.replacementQuantitiesByUnit[unit] || 0) + quantity;
    }
  });

  Object.keys(resolutions).forEach(function (issueType) {
    const resolution = resolutions[issueType];
    resolution.refundedAmount = Math.round(resolution.refundedAmount * 100) / 100;
    resolution.refundedItems.forEach(function (item) {
      item.quantity = Math.round(item.quantity * 1000) / 1000;
      item.amount = Math.round(item.amount * 100) / 100;
    });
    resolution.replacementItems.forEach(function (item) {
      item.quantity = Math.round(item.quantity * 1000) / 1000;
    });
    Object.keys(resolution.replacementQuantitiesByUnit).forEach(function (unit) {
      resolution.replacementQuantitiesByUnit[unit] =
        Math.round(resolution.replacementQuantitiesByUnit[unit] * 1000) / 1000;
    });
  });

  return {
    byIssue: resolutions,
    totalRefundAmount: Math.round(totalRefundAmount * 100) / 100
  };
}

function calculateTotalOrderValue(finalOrderCost, totalRefundAmount) {
  return Math.round((Number(finalOrderCost || 0) - Number(totalRefundAmount || 0)) * 100) / 100;
}

function hasNoBranchAccess(user) {
  return isBranchRestrictedUser(user) && !accessibleStoreIds(user).length;
}

function localDateString() {
  const now = new Date();
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0")
  ].join("-");
}

function normalizePurchaseOrderItem(item) {
  const itemName = nullableText(item.itemName || item.name);
  const quantity = intNumber(item.quantity);
  const providedAmount = Math.max(0, nullableNumber(item.amount) || 0);
  let purchaseCost = Math.max(0, nullableNumber(item.purchaseCost ?? item.purchase_cost) || 0);
  if (purchaseCost <= 0 && quantity > 0 && providedAmount > 0) {
    purchaseCost = providedAmount / quantity;
  }
  if (!itemName || quantity <= 0) return null;
  return {
    id: nullablePositiveInteger(item.id || item.itemId),
    productId: nullablePositiveInteger(item.productId),
    variantId: nullablePositiveInteger(item.variantId || item.variant_id),
    itemName,
    inStock: intNumber(item.inStock),
    incoming: intNumber(item.incoming),
    quantity,
    purchaseCost,
    amount: providedAmount > 0 && purchaseCost <= 0 ? providedAmount : quantity * purchaseCost
  };
}

function normalizePurchaseOrderCost(cost) {
  const label = nullableText(cost.label || cost.name);
  const amount = Math.max(0, nullableNumber(cost.amount) || 0);
  if (!label || amount <= 0) return null;
  return { label, amount };
}

function normalizePurchaseOrder(body) {
  const items = Array.isArray(body.items) ? body.items.map(normalizePurchaseOrderItem).filter(Boolean) : [];
  const additionalCosts = Array.isArray(body.additionalCosts)
    ? body.additionalCosts.map(normalizePurchaseOrderCost).filter(Boolean)
    : [];
  return {
    supplierName: nullableText(body.supplierName || body.supplier),
    storeId: nullablePositiveInteger(body.storeId),
    storeName: nullableText(body.storeName),
    orderDate: nullableDate(body.orderDate),
    expectedDeliveryDate: nullableDate(body.expectedDeliveryDate),
    notes: nullableText(body.notes),
    status: body.status === "draft" ? "draft" : "created",
    items,
    additionalCosts
  };
}

function mapPurchaseOrderRow(row) {
  const totalQuantity = Number(row.total_quantity || 0);
  const receivedQuantity = Number(row.total_received || 0);
  const totalMissing = Number(row.total_missing || 0);
  const supplierReturnClaimCount = Number(row.supplier_return_claim_count || 0);
  const fullyRefundedClaimCount = Number(row.fully_refunded_claim_count || 0);
  const fullyRefundedMissingQuantity = Number(row.fully_refunded_missing_quantity || 0);
  const resolvedClaimCount = Number(row.resolved_claim_count || 0);
  const resolvedMissingQuantity = Number(row.resolved_missing_quantity || 0);
  let status = row.status;
  if (!["draft", "cancelled"].includes(status) && totalQuantity > 0) {
    if (receivedQuantity >= totalQuantity) status = "received";
    else if (totalMissing > 0 &&
        receivedQuantity + totalMissing + 0.0001 >= totalQuantity &&
        resolvedMissingQuantity + 0.0001 >= totalMissing &&
        supplierReturnClaimCount > 0 &&
        resolvedClaimCount === supplierReturnClaimCount) {
      status = fullyRefundedMissingQuantity + 0.0001 >= totalMissing &&
        fullyRefundedClaimCount === supplierReturnClaimCount
        ? "completed_refunded"
        : "completed_resolved";
    }
    else if (totalMissing > 0 &&
        receivedQuantity + totalMissing + 0.0001 >= totalQuantity) {
      status = "completed_missing";
    }
    else if (receivedQuantity > 0) status = "partially_received";
  }
  const creatorId = row.created_by_user_id === null || row.created_by_user_id === undefined ? null : Number(row.created_by_user_id);
  const creatorBranchId = row.created_by_branch_id === null || row.created_by_branch_id === undefined ? null : Number(row.created_by_branch_id);
  const creatorName = nullableText(row.created_by_name) || nullableText(row.creator_full_name || row.creator_username);
  const creatorRole = nullableText(row.created_by_role) || titleRole(row.creator_role);
  const creatorEmail = nullableText(row.created_by_email) || nullableText(row.creator_email);
  const creatorBranchName = nullableText(row.created_by_branch_name) || nullableText(row.creator_branch_name);
  const completedAt = ["received", "completed_missing"].includes(status)
    ? row.updated_at
    : ["completed_refunded", "completed_resolved"].includes(status)
      ? row.supplier_claim_completed_at
      : null;
  const createdBy = {
    id: creatorId,
    name: creatorName || "Unknown",
    role: creatorRole,
    email: creatorEmail,
    branchId: creatorBranchId,
    branchName: creatorBranchName
  };
  return {
    id: row.id,
    orderNumber: row.order_number,
    supplierName: row.supplier_name,
    storeId: row.store_id === null ? null : Number(row.store_id),
    storeName: row.store_name || "",
    storeContactNumber: nullableText(row.store_contact_number || row.destination_store_contact_number),
    store_contact_number: nullableText(row.store_contact_number || row.destination_store_contact_number),
    orderDate: row.order_date,
    expectedDeliveryDate: row.expected_delivery_date,
    supplierSentAt: row.supplier_sent_at || null,
    completedAt,
    notes: row.notes,
    status,
    itemCount: Number(row.item_count || 0),
    totalQuantity,
    receivedQuantity,
    totalAmount: row.total_amount === null ? 0 : Number(row.total_amount),
    createdByUserId: createdBy.id,
    createdByName: createdBy.name,
    createdByRole: createdBy.role,
    createdByEmail: createdBy.email,
    createdByBranchId: createdBy.branchId,
    createdByBranchName: createdBy.branchName,
    createdBy,
    creator: createdBy,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function mapPurchaseOrderItemRow(row) {
  return {
    id: row.id,
    productId: row.product_id,
    variantId: row.variant_id == null ? null : Number(row.variant_id),
    variantName: row.variant_name || "",
    itemName: row.item_name,
    productCode: row.product_code,
    barcode: row.barcode,
    inStock: Number(row.in_stock || 0),
    incoming: Number(row.incoming || 0),
    quantity: Number(row.quantity || 0),
    receivedQuantity: Number(row.received_quantity || 0),
    missingQuantity: Number(row.missing_quantity || 0),
    missingReports: Array.isArray(row.missing_reports) ? row.missing_reports : [],
    damagedQuantity: Number(row.damaged_quantity || 0),
    expiredQuantity: Number(row.expired_quantity || 0),
    purchaseCost: row.purchase_cost === null ? 0 : Number(row.purchase_cost),
    sellingPrice: row.selling_price === null || row.selling_price === undefined
      ? null
      : Number(row.selling_price),
    actualUnitCost: row.actual_unit_cost === null || row.actual_unit_cost === undefined
      ? null
      : Number(row.actual_unit_cost),
    actualReceivedAmount: row.actual_received_amount === null || row.actual_received_amount === undefined
      ? null
      : Number(row.actual_received_amount),
    missingAmount: Number(row.missing_amount || 0),
    finalAmount: Number(row.final_amount || 0),
    amount: row.amount === null ? 0 : Number(row.amount),
    expirationDate: row.expiration_date || null
  };
}

function mapPurchaseOrderCostRow(row) {
  return {
    id: row.id,
    label: row.label,
    amount: row.amount === null ? 0 : Number(row.amount)
  };
}

async function nextPurchaseOrderNumber(connection) {
  const now = new Date();
  const datePart = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0")
  ].join("");
  const prefix = "PO-" + datePart + "-";
  const [rows] = await connection.execute(
    "SELECT order_number FROM purchase_orders WHERE order_number LIKE ? ORDER BY order_number DESC LIMIT 1",
    [prefix + "%"]
  );
  const lastSequence = rows[0] ? Number(String(rows[0].order_number).slice(prefix.length)) : 0;
  return prefix + String((Number.isFinite(lastSequence) ? lastSequence : 0) + 1).padStart(4, "0");
}

async function listPurchaseOrders(user, query) {
  await ensurePurchaseOrderTables();
  if (hasNoBranchAccess(user)) return [];
  await ensureSupplierReturnClaimTables();
  const storeIds = accessibleStoreIds(user);
  const filters = [];
  const params = [];
  if (storeIds.length) { filters.push("purchase_orders.store_id IN (?)"); params.push(storeIds); }
  const startDate = String(query && (query.startDate || query.start_date) || "").trim();
  const endDate = String(query && (query.endDate || query.end_date) || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(startDate)) { filters.push("DATE(purchase_orders.order_date) >= ?"); params.push(startDate); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(endDate)) { filters.push("DATE(purchase_orders.order_date) <= ?"); params.push(endDate); }
  const filter = filters.length ? "WHERE " + filters.join(" AND ") : "";
  const [rows] = await pool.query(
    `SELECT purchase_orders.id, purchase_orders.order_number, purchase_orders.supplier_name,
          purchase_orders.store_id,
          CASE WHEN purchase_orders.status = 'received' THEN purchase_orders.store_name
               ELSE COALESCE(destination_stores.name, purchase_orders.store_name)
          END AS store_name,
          purchase_orders.order_date, purchase_orders.expected_delivery_date, purchase_orders.notes,
            purchase_orders.status, purchase_orders.supplier_sent_at, purchase_orders.total_amount,
            purchase_orders.created_at, purchase_orders.updated_at,
            purchase_orders.created_by_user_id, purchase_orders.created_by_name, purchase_orders.created_by_role,
            purchase_orders.created_by_email, purchase_orders.created_by_branch_id, purchase_orders.created_by_branch_name,
            creator_users.full_name AS creator_full_name, creator_users.username AS creator_username,
            creator_users.email AS creator_email, creator_roles.name AS creator_role,
            creator_branches.name AS creator_branch_name,
            destination_stores.contact_number AS destination_store_contact_number,
            COUNT(purchase_order_items.id) AS item_count,
            COALESCE(SUM(purchase_order_items.quantity), 0) AS total_quantity,
            COALESCE(SUM(purchase_order_items.received_quantity), 0) AS total_received,
            COALESCE(SUM(purchase_order_items.missing_quantity), 0) AS total_missing,
            COALESCE(MAX(return_claim_summary.claim_count), 0) AS supplier_return_claim_count,
            COALESCE(MAX(return_claim_summary.fully_refunded_claim_count), 0) AS fully_refunded_claim_count,
            COALESCE(MAX(return_claim_summary.fully_refunded_missing_quantity), 0) AS fully_refunded_missing_quantity,
            COALESCE(MAX(return_claim_summary.resolved_claim_count), 0) AS resolved_claim_count,
            COALESCE(MAX(return_claim_summary.resolved_missing_quantity), 0) AS resolved_missing_quantity,
            MAX(return_claim_summary.completed_at) AS supplier_claim_completed_at
     FROM purchase_orders
     LEFT JOIN purchase_order_items ON purchase_order_items.purchase_order_id = purchase_orders.id
     LEFT JOIN (
       SELECT purchase_reference, store_id, COUNT(*) AS claim_count,
              SUM(CASE WHEN status = 'refunded' AND response_completed_at IS NOT NULL AND refund_amount IS NOT NULL
                    AND refund_amount + 0.005 >= ROUND(quantity * unit_cost, 2) THEN 1 ELSE 0 END) AS fully_refunded_claim_count,
              SUM(CASE WHEN issue_type = 'missing' AND status = 'refunded'
                    AND response_completed_at IS NOT NULL AND refund_amount IS NOT NULL
                    AND refund_amount + 0.005 >= ROUND(quantity * unit_cost, 2) THEN quantity ELSE 0 END) AS fully_refunded_missing_quantity,
              SUM(CASE WHEN
                    (status = 'refunded' AND response_completed_at IS NOT NULL AND refund_amount IS NOT NULL
                      AND refund_amount + 0.005 >= ROUND(quantity * unit_cost, 2))
                    OR (status = 'replaced' AND response_completed_at IS NOT NULL
                      AND replacement_quantity + 0.0001 >= quantity)
                    THEN 1 ELSE 0 END) AS resolved_claim_count,
              SUM(CASE WHEN issue_type = 'missing' AND
                    ((status = 'refunded' AND response_completed_at IS NOT NULL AND refund_amount IS NOT NULL
                      AND refund_amount + 0.005 >= ROUND(quantity * unit_cost, 2))
                    OR (status = 'replaced' AND response_completed_at IS NOT NULL
                      AND replacement_quantity + 0.0001 >= quantity))
                    THEN quantity ELSE 0 END) AS resolved_missing_quantity,
              MAX(response_completed_at) AS completed_at
       FROM supplier_return_claims
       WHERE source_type IN ('purchase_order_batch', 'purchase_order_missing')
         AND issue_type = 'missing'
       GROUP BY purchase_reference, store_id
     ) AS return_claim_summary
       ON return_claim_summary.purchase_reference = purchase_orders.order_number
      AND return_claim_summary.store_id = purchase_orders.store_id
     LEFT JOIN users AS creator_users ON creator_users.id = purchase_orders.created_by_user_id
     LEFT JOIN roles AS creator_roles ON creator_roles.id = creator_users.role_id
     LEFT JOIN stores AS creator_branches ON creator_branches.id = purchase_orders.created_by_branch_id
     LEFT JOIN stores AS destination_stores ON destination_stores.id = purchase_orders.store_id
     ${filter}
     GROUP BY purchase_orders.id, purchase_orders.order_number, purchase_orders.supplier_name,
           purchase_orders.store_id, purchase_orders.store_name, destination_stores.name,
           purchase_orders.order_date, purchase_orders.expected_delivery_date, purchase_orders.notes,
              purchase_orders.status, purchase_orders.total_amount, purchase_orders.created_at, purchase_orders.updated_at,
              purchase_orders.supplier_sent_at,
              purchase_orders.created_by_user_id, purchase_orders.created_by_name, purchase_orders.created_by_role,
              purchase_orders.created_by_email, purchase_orders.created_by_branch_id, purchase_orders.created_by_branch_name,
              creator_users.full_name, creator_users.username, creator_users.email, creator_roles.name, creator_branches.name,
              destination_stores.contact_number
     ORDER BY purchase_orders.updated_at DESC, purchase_orders.id DESC`
    ,
    params
  );
  return rows.map(mapPurchaseOrderRow);
}

async function getPurchaseOrder(id, user) {
  await ensurePurchaseOrderTables();
  await ensureSupplierReturnClaimTables();
  const purchaseOrderId = Number(id);
  if (!Number.isInteger(purchaseOrderId) || purchaseOrderId <= 0) throw httpError(400, "Valid purchase order id is required.");

  const [rows] = await pool.execute(
    `SELECT purchase_orders.id, purchase_orders.order_number, purchase_orders.supplier_name,
            purchase_orders.order_date, purchase_orders.expected_delivery_date, purchase_orders.notes,
            purchase_orders.store_id,
            CASE WHEN purchase_orders.status = 'received' THEN purchase_orders.store_name
                 ELSE COALESCE(destination_stores.name, purchase_orders.store_name)
            END AS store_name,
            purchase_orders.status, purchase_orders.total_amount,
            purchase_orders.supplier_sent_at,
            purchase_orders.created_by_user_id, purchase_orders.created_by_name, purchase_orders.created_by_role,
            purchase_orders.created_by_email, purchase_orders.created_by_branch_id, purchase_orders.created_by_branch_name,
            creator_users.full_name AS creator_full_name, creator_users.username AS creator_username,
            creator_users.email AS creator_email, creator_roles.name AS creator_role,
            creator_branches.name AS creator_branch_name,
            destination_stores.contact_number AS destination_store_contact_number,
            purchase_orders.created_at, purchase_orders.updated_at
     FROM purchase_orders
     LEFT JOIN users AS creator_users ON creator_users.id = purchase_orders.created_by_user_id
     LEFT JOIN roles AS creator_roles ON creator_roles.id = creator_users.role_id
     LEFT JOIN stores AS creator_branches ON creator_branches.id = purchase_orders.created_by_branch_id
     LEFT JOIN stores AS destination_stores ON destination_stores.id = purchase_orders.store_id
     WHERE purchase_orders.id = ?
     LIMIT 1`,
    [purchaseOrderId]
  );
  if (!rows[0]) throw httpError(404, "Purchase order not found.");
  if (isBranchRestrictedUser(user) && !accessibleStoreIds(user).includes(Number(rows[0].store_id))) {
    throw httpError(403, "Unauthorized access");
  }

  const [itemRows] = await pool.execute(
    `SELECT purchase_order_items.id, purchase_order_items.product_id, purchase_order_items.variant_id,
            product_variants.variant_name, purchase_order_items.item_name,
            purchase_order_items.in_stock, purchase_order_items.incoming, purchase_order_items.quantity,
            purchase_order_items.received_quantity, purchase_order_items.missing_quantity,
            purchase_order_items.missing_actual_cost,
            purchase_order_items.purchase_cost, purchase_order_items.amount,
            products.product_code, products.barcode, products.expiration_date,
            COALESCE(product_variants.selling_price, branch_inventory.price, products.price) AS selling_price
     FROM purchase_order_items
     LEFT JOIN products ON products.id = purchase_order_items.product_id
     LEFT JOIN product_variants ON product_variants.id = purchase_order_items.variant_id
     LEFT JOIN product_store_inventory AS branch_inventory
       ON branch_inventory.product_id = purchase_order_items.product_id
      AND branch_inventory.store_id = ?
     WHERE purchase_order_id = ?
     ORDER BY purchase_order_items.id ASC`,
    [rows[0].store_id, purchaseOrderId]
  );
  const [costRows] = await pool.execute(
    `SELECT id, label, amount
     FROM purchase_order_costs
     WHERE purchase_order_id = ?
     ORDER BY id ASC`,
    [purchaseOrderId]
  );
  const [supplierResolutionRows] = await pool.execute(
    `SELECT id, issue_type, status, product_id, item_name, quantity, refund_amount, stock_unit,
            replacement_applied_quantity, response_completed_at
     FROM supplier_return_claims
     WHERE purchase_reference = ?
       AND supplier_name = ?
       AND store_id = ?
       AND source_type IN ('purchase_order_batch', 'purchase_order_missing')
     ORDER BY id ASC`,
    [rows[0].order_number, rows[0].supplier_name, rows[0].store_id]
  );
  const supplierResolutions = summarizeSupplierResolutions(supplierResolutionRows, itemRows);
  const [replacementRows] = await pool.execute(
    `SELECT issue_type, stock_unit,
            SUM(replacement_quantity) AS replacement_quantity,
            SUM(replacement_quantity * COALESCE(replacement_unit_cost, unit_cost)) AS replacement_value
     FROM supplier_return_claims
     WHERE purchase_reference = ?
       AND supplier_name = ?
       AND store_id = ?
       AND source_type IN ('purchase_order_batch', 'purchase_order_missing')
       AND status = 'replaced'
       AND response_completed_at IS NOT NULL
       AND replacement_quantity > 0
     GROUP BY issue_type, stock_unit`,
    [rows[0].order_number, rows[0].supplier_name, rows[0].store_id]
  );
  const [claimSummaryRows] = await pool.execute(
    `SELECT COUNT(*) AS claim_count,
            SUM(CASE WHEN status = 'refunded' AND response_completed_at IS NOT NULL AND refund_amount IS NOT NULL
                  AND refund_amount + 0.005 >= ROUND(quantity * unit_cost, 2) THEN 1 ELSE 0 END) AS fully_refunded_claim_count,
            SUM(CASE WHEN issue_type = 'missing' AND status = 'refunded'
                  AND response_completed_at IS NOT NULL AND refund_amount IS NOT NULL
                  AND refund_amount + 0.005 >= ROUND(quantity * unit_cost, 2) THEN quantity ELSE 0 END) AS fully_refunded_missing_quantity,
            SUM(CASE WHEN
                  (status = 'refunded' AND response_completed_at IS NOT NULL AND refund_amount IS NOT NULL
                    AND refund_amount + 0.005 >= ROUND(quantity * unit_cost, 2))
                  OR (status = 'replaced' AND response_completed_at IS NOT NULL
                    AND replacement_quantity + 0.0001 >= quantity)
                  THEN 1 ELSE 0 END) AS resolved_claim_count,
            SUM(CASE WHEN issue_type = 'missing' AND
                  ((status = 'refunded' AND response_completed_at IS NOT NULL AND refund_amount IS NOT NULL
                    AND refund_amount + 0.005 >= ROUND(quantity * unit_cost, 2))
                  OR (status = 'replaced' AND response_completed_at IS NOT NULL
                    AND replacement_quantity + 0.0001 >= quantity))
                  THEN quantity ELSE 0 END) AS resolved_missing_quantity
     FROM supplier_return_claims
     WHERE purchase_reference = ? AND store_id = ?
       AND source_type IN ('purchase_order_batch', 'purchase_order_missing')
       AND issue_type = 'missing'`,
    [rows[0].order_number, rows[0].store_id]
  );
  const replacementItemsByIssue = {
    damaged: { quantity: 0, value: 0, quantitiesByUnit: {} },
    missing: { quantity: 0, value: 0, quantitiesByUnit: {} },
    expired: { quantity: 0, value: 0, quantitiesByUnit: {} },
    near_expired: { quantity: 0, value: 0, quantitiesByUnit: {} }
  };
  replacementRows.forEach(function (row) {
    const replacement = replacementItemsByIssue[row.issue_type];
    if (!replacement) return;
    const quantity = Number(row.replacement_quantity || 0);
    const unit = String(row.stock_unit || "pcs");
    replacement.quantity += quantity;
    replacement.value += Number(row.replacement_value || 0);
    replacement.quantitiesByUnit[unit] = (replacement.quantitiesByUnit[unit] || 0) + quantity;
  });
  Object.keys(replacementItemsByIssue).forEach(function (issueType) {
    const replacement = replacementItemsByIssue[issueType];
    replacement.quantity = Math.round(replacement.quantity * 1000) / 1000;
    replacement.value = Math.round(replacement.value * 100) / 100;
    Object.keys(replacement.quantitiesByUnit).forEach(function (unit) {
      replacement.quantitiesByUnit[unit] = Math.round(replacement.quantitiesByUnit[unit] * 1000) / 1000;
    });
  });
  const [missingDraftCostRows] = await pool.execute(
    `SELECT drafts.purchase_order_item_id,
            SUM(CASE WHEN drafts.stock_condition = 'missing' THEN drafts.quantity * drafts.unit_cost ELSE 0 END) AS missing_draft_cost,
           SUM(CASE WHEN drafts.stock_condition = 'damaged' THEN drafts.quantity * COALESCE(NULLIF(drafts.unit_cost, 0), items.purchase_cost, 0) ELSE 0 END) AS damaged_draft_cost,
            SUM(CASE WHEN drafts.stock_condition = 'expired' THEN drafts.quantity * COALESCE(NULLIF(drafts.unit_cost, 0), items.purchase_cost, 0) ELSE 0 END) AS expired_draft_cost,
            SUM(CASE WHEN drafts.stock_condition = 'damaged' THEN drafts.quantity ELSE 0 END) AS damaged_draft_quantity,
           SUM(CASE WHEN drafts.stock_condition = 'expired' THEN drafts.quantity ELSE 0 END) AS expired_draft_quantity
     FROM purchase_order_receipt_drafts AS drafts
     JOIN purchase_order_items AS items ON items.id = drafts.purchase_order_item_id
     WHERE drafts.purchase_order_id = ?
     GROUP BY drafts.purchase_order_item_id`,
    [purchaseOrderId]
  );
  const missingDraftCostByItemId = new Map(missingDraftCostRows.map(function (row) {
    return [Number(row.purchase_order_item_id), Number(row.missing_draft_cost || 0)];
  }));
  const damagedDraftCostByItemId = new Map(missingDraftCostRows.map(function (row) {
    return [Number(row.purchase_order_item_id), Number(row.damaged_draft_cost || 0)];
  }));
  const expiredDraftCostByItemId = new Map(missingDraftCostRows.map(function (row) {
    return [Number(row.purchase_order_item_id), Number(row.expired_draft_cost || 0)];
  }));
  const damagedDraftQuantityByItemId = new Map(missingDraftCostRows.map(function (row) {
    return [Number(row.purchase_order_item_id), Number(row.damaged_draft_quantity || 0)];
  }));
  const expiredDraftQuantityByItemId = new Map(missingDraftCostRows.map(function (row) {
    return [Number(row.purchase_order_item_id), Number(row.expired_draft_quantity || 0)];
  }));
  const [missingReportRows] = await pool.execute(
    `SELECT id, purchase_order_item_id, quantity, resolved_quantity, unit_cost, reported_by_name, created_at
     FROM purchase_order_missing_reports
     WHERE purchase_order_id = ?
     ORDER BY created_at ASC, id ASC`,
    [purchaseOrderId]
  );
  const missingReportsByItemId = new Map();
  missingReportRows.forEach(function (report) {
    const itemId = Number(report.purchase_order_item_id);
    if (!missingReportsByItemId.has(itemId)) missingReportsByItemId.set(itemId, []);
    missingReportsByItemId.get(itemId).push({
      id: Number(report.id),
      quantity: Number(report.quantity || 0),
      resolvedQuantity: Number(report.resolved_quantity || 0),
      unitCost: Number(report.unit_cost || 0),
      reportedBy: report.reported_by_name || "System",
      createdAt: report.created_at || null
    });
  });
  await ensureInventoryBatches();
  const [actualCostRows] = await pool.execute(
    `SELECT batches.product_id,
            SUM(batches.quantity_received) AS actual_received_quantity,
            SUM(batches.quantity_received * batches.unit_cost) AS actual_received_cost,
           SUM(CASE WHEN batches.stock_condition = 'damaged'
             THEN batches.quantity_received * COALESCE(NULLIF(batches.unit_cost, 0), (
                SELECT MIN(items.purchase_cost)
                FROM purchase_order_items AS items
                WHERE items.purchase_order_id = ?
                  AND items.product_id = batches.product_id
              ), 0) ELSE 0 END) AS actual_damaged_cost,
            SUM(CASE WHEN batches.stock_condition = 'damaged' THEN batches.quantity_received ELSE 0 END) AS actual_damaged_quantity,
            SUM(CASE WHEN batches.stock_condition = 'expired' OR (batches.stock_condition = 'sellable' AND batches.expiration_date < CURRENT_DATE)
              THEN batches.quantity_received * COALESCE(NULLIF(batches.unit_cost, 0), (
                SELECT MIN(items.purchase_cost)
                FROM purchase_order_items AS items
                WHERE items.purchase_order_id = ?
                  AND items.product_id = batches.product_id
              ), 0) ELSE 0 END) AS actual_expired_cost,
            SUM(CASE WHEN batches.stock_condition = 'expired' OR (batches.stock_condition = 'sellable' AND batches.expiration_date < CURRENT_DATE)
              THEN batches.quantity_received ELSE 0 END) AS actual_expired_quantity
     FROM inventory_batches AS batches
     WHERE batches.source_type = 'supplier_purchase_order'
       AND batches.source_reference = ?
       AND batches.store_id = ?
     GROUP BY batches.product_id`,
    [purchaseOrderId, purchaseOrderId, rows[0].order_number, rows[0].store_id]
  );
  const actualCostByProductId = new Map(actualCostRows.map(function (row) {
    return [Number(row.product_id), {
      quantity: Number(row.actual_received_quantity || 0),
      cost: Number(row.actual_received_cost || 0),
      damagedQuantity: Number(row.actual_damaged_quantity || 0),
      expiredQuantity: Number(row.actual_expired_quantity || 0)
    }];
  }));
  const totalQuantity = itemRows.reduce(function (sum, item) {
    return sum + Number(item.quantity || 0);
  }, 0);
  const totalReceived = itemRows.reduce(function (sum, item) {
    return sum + Number(item.received_quantity || 0);
  }, 0);
  const totalMissing = itemRows.reduce(function (sum, item) {
    return sum + Number(item.missing_quantity || 0);
  }, 0);
  const expectedReceivedCost = itemRows.reduce(function (sum, item) {
    return sum + Number(item.received_quantity || 0) * Number(item.purchase_cost || 0);
  }, 0);
  const missingReportedCost = itemRows.reduce(function (sum, item) {
    const missingQuantity = Number(item.missing_quantity || 0);
    const missingCost = item.missing_actual_cost === null || item.missing_actual_cost === undefined
      ? missingQuantity * Number(item.purchase_cost || 0)
      : Number(item.missing_actual_cost || 0);
    return sum + missingCost + (missingDraftCostByItemId.get(Number(item.id)) || 0);
  }, 0);
  const receiptCostBreakdown = calculateReceiptCostBreakdown(
    actualCostRows,
    itemRows,
    missingReportedCost,
    Array.from(damagedDraftCostByItemId.values()).reduce(function (sum, cost) { return sum + cost; }, 0),
    Array.from(expiredDraftCostByItemId.values()).reduce(function (sum, cost) { return sum + cost; }, 0)
  );
  const purchaseOrder = mapPurchaseOrderRow(Object.assign({}, rows[0], {
    item_count: itemRows.length,
    total_quantity: totalQuantity,
    total_received: totalReceived,
    total_missing: totalMissing,
    supplier_return_claim_count: claimSummaryRows[0]?.claim_count || 0,
    fully_refunded_claim_count: claimSummaryRows[0]?.fully_refunded_claim_count || 0,
    fully_refunded_missing_quantity: claimSummaryRows[0]?.fully_refunded_missing_quantity || 0,
    resolved_claim_count: claimSummaryRows[0]?.resolved_claim_count || 0,
    resolved_missing_quantity: claimSummaryRows[0]?.resolved_missing_quantity || 0
  }));
  purchaseOrder.items = itemRows.map(function (item) {
    const actualCost = actualCostByProductId.get(Number(item.product_id));
    return mapPurchaseOrderItemRow(Object.assign({}, item, {
      actual_unit_cost: actualCost && actualCost.quantity > 0
        ? Math.round((actualCost.cost / actualCost.quantity) * 100) / 100
        : null,
      actual_received_amount: actualCost && actualCost.quantity > 0
        ? Math.round((actualCost.cost * Number(item.received_quantity || 0) / actualCost.quantity) * 100) / 100
        : null,
      missing_amount: item.missing_actual_cost === null || item.missing_actual_cost === undefined
        ? Number(item.missing_quantity || 0) * Number(item.purchase_cost || 0)
        : Number(item.missing_actual_cost || 0),
      final_amount: Math.round((
        (actualCost && actualCost.quantity > 0
          ? actualCost.cost * Number(item.received_quantity || 0) / actualCost.quantity
          : Number(item.received_quantity || 0) * Number(item.purchase_cost || 0)) +
        (item.missing_actual_cost === null || item.missing_actual_cost === undefined
          ? Number(item.missing_quantity || 0) * Number(item.purchase_cost || 0)
          : Number(item.missing_actual_cost || 0))
      ) * 100) / 100,
      damaged_quantity: (actualCost ? actualCost.damagedQuantity : 0) +
        (damagedDraftQuantityByItemId.get(Number(item.id)) || 0),
      expired_quantity: (actualCost ? actualCost.expiredQuantity : 0) +
        (expiredDraftQuantityByItemId.get(Number(item.id)) || 0),
      missing_reports: missingReportsByItemId.get(Number(item.id)) || []
    }));
  });
  purchaseOrder.additionalCosts = costRows.map(mapPurchaseOrderCostRow);
  const finalOrderCost = purchaseOrder.items.reduce(function (sum, item) {
    return sum + item.finalAmount;
  }, 0) + purchaseOrder.additionalCosts.reduce(function (sum, cost) {
    return sum + Number(cost.amount || 0);
  }, 0);
  purchaseOrder.receiptCostSummary = {
    finalOrderCost: Math.round(finalOrderCost * 100) / 100,
    totalOrderValue: calculateTotalOrderValue(finalOrderCost, supplierResolutions.totalRefundAmount),
    sellableItemsCost: receiptCostBreakdown.sellableItemsCost,
    expectedReceivedCost: Math.round(expectedReceivedCost * 100) / 100,
    actualReceivedCost: receiptCostBreakdown.actualReceivedCost,
    damagedItemsCost: receiptCostBreakdown.damagedItemsCost,
    expiredItemsCost: receiptCostBreakdown.expiredItemsCost,
    missingReportedCost: receiptCostBreakdown.missingReportedCost,
    totalExceptionItemsCost: receiptCostBreakdown.totalExceptionItemsCost,
    costVariance: Math.round((receiptCostBreakdown.actualReceivedCost - expectedReceivedCost) * 100) / 100,
    supplierResolutions: supplierResolutions.byIssue,
    damagedRefundAmount: supplierResolutions.byIssue.damaged.refundedAmount,
    missingRefundAmount: supplierResolutions.byIssue.missing.refundedAmount,
    expiredRefundAmount: supplierResolutions.byIssue.expired.refundedAmount,
    nearExpiredRefundAmount: supplierResolutions.byIssue.near_expired.refundedAmount,
    replacementItems: replacementItemsByIssue
  };
  return purchaseOrder;
}

async function validatePurchaseOrderVariants(connection, items) {
  for (const item of items) {
    if (!item.variantId) continue;
    if (!item.productId) throw httpError(400, "A product must be selected for each chosen variant.");
    const [rows] = await connection.execute(
      "SELECT id FROM product_variants WHERE id = ? AND product_id = ? LIMIT 1",
      [item.variantId, item.productId]
    );
    if (!rows.length) throw httpError(400, "Selected variant does not belong to this item.");
  }
}

async function createPurchaseOrder(body, user) {
  await ensurePurchaseOrderTables();
  const connection = await pool.getConnection();
  try {
    const purchaseOrder = normalizePurchaseOrder(body || {});
    if (!purchaseOrder.supplierName) throw httpError(400, "Supplier is required.");
    if (!purchaseOrder.items.length) throw httpError(400, "Add at least one item with quantity greater than 0.");
    if (isBranchRestrictedUser(user) && !accessibleStoreIds(user).includes(Number(purchaseOrder.storeId))) {
      throw httpError(403, "Unauthorized access");
    }

    await connection.beginTransaction();
    const orderBranch = await assertActiveBranch(purchaseOrder.storeId, { connection });
    await validatePurchaseOrderVariants(connection, purchaseOrder.items);
    purchaseOrder.storeName = purchaseOrder.storeName || orderBranch.name || null;
    const creator = creatorProfile(user, purchaseOrder);
    const orderNumber = await nextPurchaseOrderNumber(connection);
    const totalAmount = purchaseOrder.items.reduce(function (sum, item) {
      return sum + item.amount;
    }, 0) + purchaseOrder.additionalCosts.reduce(function (sum, cost) {
      return sum + cost.amount;
    }, 0);

    const [result] = await connection.execute(
      `INSERT INTO purchase_orders
       (order_number, supplier_name, store_id, store_name, order_date, expected_delivery_date, notes, status, total_amount,
        created_by_user_id, created_by_name, created_by_role, created_by_email, created_by_branch_id, created_by_branch_name)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        orderNumber,
        purchaseOrder.supplierName,
        purchaseOrder.storeId,
        purchaseOrder.storeName,
        purchaseOrder.orderDate,
        purchaseOrder.expectedDeliveryDate,
        purchaseOrder.notes,
        purchaseOrder.status,
        totalAmount,
        creator.id,
        creator.name,
        creator.role,
        creator.email,
        creator.branchId,
        creator.branchName
      ]
    );
    const purchaseOrderId = result.insertId;

    for (const item of purchaseOrder.items) {
      await connection.execute(
        `INSERT INTO purchase_order_items
         (purchase_order_id, product_id, variant_id, item_name, in_stock, incoming, quantity, received_quantity, purchase_cost, amount)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          purchaseOrderId,
          item.productId,
          item.variantId,
          item.itemName,
          item.inStock,
          item.incoming,
          item.quantity,
          0,
          item.purchaseCost,
          item.amount
        ]
      );
    }

    for (const cost of purchaseOrder.additionalCosts) {
      await connection.execute(
        `INSERT INTO purchase_order_costs
         (purchase_order_id, label, amount)
         VALUES (?, ?, ?)`,
        [purchaseOrderId, cost.label, cost.amount]
      );
    }

    await connection.commit();
    const response = {
      id: purchaseOrderId,
      orderNumber,
      supplierName: purchaseOrder.supplierName,
      storeId: purchaseOrder.storeId,
      storeName: purchaseOrder.storeName,
      status: purchaseOrder.status,
      totalAmount,
      createdByUserId: creator.id,
      createdByName: creator.name || "Unknown",
      createdByRole: creator.role,
      createdByEmail: creator.email,
      createdByBranchId: creator.branchId,
      createdByBranchName: creator.branchName,
      createdBy: {
        id: creator.id,
        name: creator.name || "Unknown",
        role: creator.role,
        email: creator.email,
        branchId: creator.branchId,
        branchName: creator.branchName
      },
      itemCount: purchaseOrder.items.length,
      message: purchaseOrder.status === "draft" ? "Purchase order saved as draft." : "Purchase order created."
    };
    queueNotification(function () {
      return notifyPurchaseOrderCreated(response, user);
    });
    return response;
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

async function updatePurchaseOrder(id, body, user) {
  await ensurePurchaseOrderTables();
  const connection = await pool.getConnection();
  try {
    const purchaseOrderId = Number(id);
    if (!Number.isInteger(purchaseOrderId) || purchaseOrderId <= 0) throw httpError(400, "Valid purchase order id is required.");

    const purchaseOrder = normalizePurchaseOrder(body || {});
    if (!purchaseOrder.supplierName) throw httpError(400, "Supplier is required.");
    if (!purchaseOrder.items.length) throw httpError(400, "Add at least one item with quantity greater than 0.");
    if (isBranchRestrictedUser(user) && !accessibleStoreIds(user).includes(Number(purchaseOrder.storeId))) {
      throw httpError(403, "Unauthorized access");
    }

    await connection.beginTransaction();
    await validatePurchaseOrderVariants(connection, purchaseOrder.items);
    const [orderRows] = await connection.execute(
      "SELECT id, order_number, status, store_id, supplier_sent_at FROM purchase_orders WHERE id = ? LIMIT 1 FOR UPDATE",
      [purchaseOrderId]
    );
    const existingOrder = orderRows[0];
    if (!existingOrder) {
      await connection.rollback();
      throw httpError(404, "Purchase order not found.");
    }
    if (isBranchRestrictedUser(user) && !accessibleStoreIds(user).includes(Number(existingOrder.store_id))) {
      await connection.rollback();
      throw httpError(403, "Unauthorized access");
    }
    if (existingOrder.status === "cancelled") {
      await connection.rollback();
      throw httpError(409, "A cancelled purchase order cannot be edited.");
    }

    const [existingRows] = await connection.execute(
      `SELECT id, product_id, variant_id, item_name, in_stock, incoming, quantity, received_quantity, missing_quantity, purchase_cost
       FROM purchase_order_items
       WHERE purchase_order_id = ?
       FOR UPDATE`,
      [purchaseOrderId]
    );
    const existingById = new Map(existingRows.map(function (row) {
      return [Number(row.id), row];
    }));
    const quantitiesLocked = arePurchaseOrderQuantitiesLocked(existingOrder.supplier_sent_at, existingRows);
    if (quantitiesLocked && hasPurchaseOrderQuantityChanges(existingRows, purchaseOrder.items)) {
      throw httpError(409, "Ordered quantities cannot be changed after the purchase order is sent to the supplier or any item has been received.");
    }
    const seenIds = new Set();

    for (const item of purchaseOrder.items) {
      const existingItem = item.id ? existingById.get(Number(item.id)) : null;
      if (item.id && !existingItem) {
        await connection.rollback();
        throw httpError(400, "Purchase order item not found.");
      }

      if (existingItem) {
        const receivedQuantity = Number(existingItem.received_quantity || 0);
        const missingQuantity = Number(existingItem.missing_quantity || 0);
        if (item.quantity < receivedQuantity) {
          await connection.rollback();
          throw httpError(400, "Quantity for " + existingItem.item_name + " cannot be less than the received quantity.");
        }
        seenIds.add(Number(existingItem.id));
        const preserveItemIdentity = receivedQuantity > 0 || missingQuantity > 0;
        const productId = preserveItemIdentity ? existingItem.product_id : item.productId;
        const variantId = preserveItemIdentity ? existingItem.variant_id : item.variantId;
        const itemName = preserveItemIdentity ? existingItem.item_name : item.itemName;
        await connection.execute(
          `UPDATE purchase_order_items
           SET product_id = ?, variant_id = ?, item_name = ?, in_stock = ?, incoming = ?, quantity = ?, purchase_cost = ?, amount = ?
           WHERE id = ?`,
          [
            productId,
            variantId,
            itemName,
            item.inStock,
            item.incoming,
            item.quantity,
            item.purchaseCost,
            item.quantity * item.purchaseCost,
            existingItem.id
          ]
        );
      } else {
        await connection.execute(
          `INSERT INTO purchase_order_items
           (purchase_order_id, product_id, variant_id, item_name, in_stock, incoming, quantity, received_quantity, purchase_cost, amount)
           VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
          [
            purchaseOrderId,
            item.productId,
            item.variantId,
            item.itemName,
            item.inStock,
            item.incoming,
            item.quantity,
            item.purchaseCost,
            item.quantity * item.purchaseCost
          ]
        );
      }
    }

    for (const existingItem of existingRows) {
      if (seenIds.has(Number(existingItem.id))) continue;
      if (Number(existingItem.received_quantity || 0) > 0 || Number(existingItem.missing_quantity || 0) > 0) {
        await connection.rollback();
        throw httpError(400, "Received or reported-missing items cannot be removed from a purchase order.");
      }
      await connection.execute("DELETE FROM purchase_order_items WHERE id = ?", [existingItem.id]);
    }

    await connection.execute("DELETE FROM purchase_order_costs WHERE purchase_order_id = ?", [purchaseOrderId]);
    for (const cost of purchaseOrder.additionalCosts) {
      await connection.execute(
        `INSERT INTO purchase_order_costs
         (purchase_order_id, label, amount)
         VALUES (?, ?, ?)`,
        [purchaseOrderId, cost.label, cost.amount]
      );
    }

    const [totalsRows] = await connection.execute(
      "SELECT SUM(quantity) AS total_quantity, SUM(received_quantity) AS total_received, SUM(amount) AS item_total FROM purchase_order_items WHERE purchase_order_id = ?",
      [purchaseOrderId]
    );
    const totalQuantity = Number(totalsRows[0]?.total_quantity || 0);
    const totalReceived = Number(totalsRows[0]?.total_received || 0);
    const itemTotal = Number(totalsRows[0]?.item_total || 0);
    const costsTotal = purchaseOrder.additionalCosts.reduce(function (sum, cost) {
      return sum + cost.amount;
    }, 0);
    let newStatus = existingOrder.supplier_sent_at
      ? "created"
      : purchaseOrder.status === "draft" ? "draft" : "created";
    if (totalQuantity > 0) {
      if (totalReceived >= totalQuantity) newStatus = "received";
      else if (totalReceived > 0) newStatus = "partially_received";
    }

    await connection.execute(
      `UPDATE purchase_orders
       SET supplier_name = ?, store_id = ?, store_name = ?, order_date = ?, expected_delivery_date = ?,
           notes = ?, status = ?, total_amount = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [
        purchaseOrder.supplierName,
        purchaseOrder.storeId,
        purchaseOrder.storeName,
        purchaseOrder.orderDate,
        purchaseOrder.expectedDeliveryDate,
        purchaseOrder.notes,
        newStatus,
        itemTotal + costsTotal,
        purchaseOrderId
      ]
    );

    await connection.commit();
    return { id: purchaseOrderId, orderNumber: existingOrder.order_number, message: "Purchase order updated." };
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

async function getPurchaseOrderReceiptDraft(id, user) {
  await ensurePurchaseOrderTables();
  const purchaseOrderId = Number(id);
  if (!Number.isInteger(purchaseOrderId) || purchaseOrderId <= 0) {
    throw httpError(400, "Valid purchase order id is required.");
  }
  const [orderRows] = await pool.execute(
    "SELECT id, store_id FROM purchase_orders WHERE id = ? LIMIT 1",
    [purchaseOrderId]
  );
  if (!orderRows[0]) throw httpError(404, "Purchase order not found.");
  if (isBranchRestrictedUser(user) && !accessibleStoreIds(user).includes(Number(orderRows[0].store_id))) {
    throw httpError(403, "Unauthorized access");
  }

  const [rows] = await pool.execute(
    `SELECT purchase_order_item_id, batch_index, quantity, expiration_date, unit_cost, selling_price, stock_condition, resolves_missing
     FROM purchase_order_receipt_drafts
     WHERE purchase_order_id = ?
     ORDER BY purchase_order_item_id, batch_index`,
    [purchaseOrderId]
  );
  const itemDrafts = new Map();
  rows.forEach(function (row) {
    const itemId = Number(row.purchase_order_item_id);
    if (!itemDrafts.has(itemId)) itemDrafts.set(itemId, {
      sellingPrice: row.selling_price === null || row.selling_price === undefined
        ? null
        : Number(row.selling_price),
      batches: []
    });
    itemDrafts.get(itemId).batches.push({
      quantity: Number(row.quantity),
      expirationDate: row.expiration_date instanceof Date
        ? row.expiration_date.toISOString().slice(0, 10)
        : String(row.expiration_date || "").slice(0, 10),
      unitCost: Number(row.unit_cost),
      stockCondition: row.stock_condition || "sellable",
      resolveMissing: Boolean(row.resolves_missing)
    });
  });
  return {
    items: Array.from(itemDrafts, function ([itemId, batches]) {
      return { itemId, sellingPrice: batches.sellingPrice, batches: batches.batches };
    })
  };
}

async function savePurchaseOrderReceiptDraft(id, itemId, body, user) {
  await ensurePurchaseOrderTables();
  const purchaseOrderId = Number(id);
  const purchaseOrderItemId = Number(itemId);
  if (!Number.isInteger(purchaseOrderId) || purchaseOrderId <= 0) {
    throw httpError(400, "Valid purchase order id is required.");
  }
  if (!Number.isInteger(purchaseOrderItemId) || purchaseOrderItemId <= 0) {
    throw httpError(400, "Valid purchase order item is required.");
  }
  const rawBatches = Array.isArray(body && body.batches) ? body.batches : [];
  if (!rawBatches.length) throw httpError(400, "Enter at least one batch quantity.");
  const rawSellingPrice = body && (body.sellingPrice ?? body.selling_price);
  const sellingPrice = rawSellingPrice === undefined || rawSellingPrice === null || rawSellingPrice === ""
    ? null
    : Number(rawSellingPrice);
  if (sellingPrice !== null && (!Number.isFinite(sellingPrice) || sellingPrice < 0)) {
    throw httpError(400, "Enter a valid non-negative selling price for this branch.");
  }

  const batches = rawBatches.map(function (batch) {
    if (!batch || typeof batch !== "object") throw httpError(400, "A valid received batch is required.");
    const quantity = Number(batch.quantity);
    if (!Number.isSafeInteger(quantity) || quantity <= 0) {
      throw httpError(400, "Received quantity must be a whole number greater than 0.");
    }
    const stockCondition = String(batch.stockCondition || "sellable").trim().toLowerCase();
    if (!["sellable", "damaged", "expired", "missing"].includes(stockCondition)) {
      throw httpError(400, "Select a valid item condition for each received quantity.");
    }
    const expiryInput = stockCondition === "missing" ? "" : batch.expirationDate || batch.expiration_date || "";
    const expirationDate = expiryInput ? nullableDate(expiryInput) : null;
    if (expiryInput && !expirationDate) throw httpError(400, "Enter a valid batch expiration date.");
    if (stockCondition === "expired" && (!expirationDate || expirationDate >= localDateString())) {
      throw httpError(400, "Enter an expiration date before today for expired items.");
    }
    const rawUnitCost = batch.unitCost ?? batch.unit_cost;
    const unitCost = Number(rawUnitCost);
    if (rawUnitCost === undefined || rawUnitCost === null || rawUnitCost === "" ||
        !Number.isFinite(unitCost) || unitCost < 0) {
      throw httpError(400, "Enter a valid non-negative batch unit cost.");
    }
    return {
      quantity,
      expirationDate,
      unitCost: Math.round(unitCost * 100) / 100,
      stockCondition,
      resolveMissing: Boolean(batch.resolveMissing)
    };
  });
  const resolvesMissing = batches[0].resolveMissing;
  if (batches.some(function (batch) { return batch.resolveMissing !== resolvesMissing; })) {
    throw httpError(400, "A receipt draft cannot mix new quantities with missing-item follow-up quantities.");
  }
  if (resolvesMissing && batches.some(function (batch) { return batch.stockCondition === "missing"; })) {
    throw httpError(400, "A missing-item follow-up must contain physically received quantities.");
  }
  const totalQuantity = batches.reduce(function (sum, batch) {
    return sum + batch.quantity;
  }, 0);
  if (!Number.isSafeInteger(totalQuantity)) throw httpError(400, "Received quantity is invalid.");

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [orderRows] = await connection.execute(
      "SELECT id, status, store_id FROM purchase_orders WHERE id = ? LIMIT 1 FOR UPDATE",
      [purchaseOrderId]
    );
    const order = orderRows[0];
    if (!order) throw httpError(404, "Purchase order not found.");
    if (order.status === "cancelled") throw httpError(409, "A cancelled purchase order cannot save receipt drafts.");
    if (isBranchRestrictedUser(user) && !accessibleStoreIds(user).includes(Number(order.store_id))) {
      throw httpError(403, "Unauthorized access");
    }

    const [itemRows] = await connection.execute(
      `SELECT purchase_order_items.id, purchase_order_items.quantity,
      purchase_order_items.received_quantity, purchase_order_items.missing_quantity,
      purchase_order_items.purchase_cost,
              products.id AS product_id,
              products.expiration_date
       FROM purchase_order_items
       LEFT JOIN products ON products.id = purchase_order_items.product_id
       WHERE purchase_order_items.id = ? AND purchase_order_items.purchase_order_id = ?
       LIMIT 1 FOR UPDATE`,
      [purchaseOrderItemId, purchaseOrderId]
    );
    const item = itemRows[0];
    if (!item) throw httpError(404, "Purchase order item not found.");
    if (!item.product_id && batches.some(function (batch) { return batch.stockCondition !== "missing"; })) {
      throw httpError(400, "Link this PO item to a product before receiving it so inventory stock and batches can be updated.");
    }
    const remaining = Math.max(
      0,
      Number(item.quantity || 0) - Number(item.received_quantity || 0) - Number(item.missing_quantity || 0)
    );
    const maximumQuantity = resolvesMissing ? Number(item.missing_quantity || 0) : remaining;
    if (totalQuantity > maximumQuantity) {
      throw httpError(400, resolvesMissing
        ? "Follow-up quantity exceeds the outstanding missing quantity. Maximum quantity is " + maximumQuantity + "."
        : "Combined received and missing quantity exceeds the remaining quantity. Maximum quantity is " + maximumQuantity + ".");
    }
    await connection.execute(
      "DELETE FROM purchase_order_receipt_drafts WHERE purchase_order_id = ? AND purchase_order_item_id = ?",
      [purchaseOrderId, purchaseOrderItemId]
    );
    for (const [batchIndex, batch] of batches.entries()) {
      await connection.execute(
        `INSERT INTO purchase_order_receipt_drafts
         (purchase_order_id, purchase_order_item_id, batch_index, quantity, expiration_date, unit_cost, selling_price, stock_condition, resolves_missing)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [purchaseOrderId, purchaseOrderItemId, batchIndex, batch.quantity, batch.expirationDate, batch.unitCost, sellingPrice, batch.stockCondition, resolvesMissing ? 1 : 0]
      );
    }
    await connection.commit();
    return { itemId: purchaseOrderItemId, sellingPrice, batches, message: "Receipt batches saved as a draft." };
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

async function receivePurchaseOrder(id, body, user) {
  body = body || {};
  await ensurePurchaseOrderTables();
  await ensureInventoryHistoryTable();
  await ensureStockAdjustmentsTable();
  await ensureInventoryBatches();
  const connection = await pool.getConnection();
  try {
    const purchaseOrderId = Number(id);
    if (!Number.isInteger(purchaseOrderId) || purchaseOrderId <= 0) throw httpError(400, "Valid purchase order id is required.");

    await connection.beginTransaction();
    const [orderRows] = await connection.execute(
      "SELECT id, order_number, status, store_id, store_name FROM purchase_orders WHERE id = ? LIMIT 1 FOR UPDATE",
      [purchaseOrderId]
    );
    const order = orderRows[0];
    if (!order) throw httpError(404, "Purchase order not found.");
    if (order.status === "cancelled") throw httpError(409, "A cancelled purchase order cannot receive more items.");
    if (isBranchRestrictedUser(user) && !accessibleStoreIds(user).includes(Number(order.store_id))) {
      throw httpError(403, "Unauthorized access");
    }
    await assertActiveBranch(order.store_id, { connection });

    let rawItems = Array.isArray(body.items) ? body.items : [];
    if (body.useSavedDraft === true) {
      const [draftRows] = await connection.execute(
        `SELECT drafts.purchase_order_item_id, drafts.quantity, drafts.expiration_date, drafts.unit_cost, drafts.selling_price, drafts.stock_condition, drafts.resolves_missing
         FROM purchase_order_receipt_drafts AS drafts
         INNER JOIN purchase_order_items
           ON purchase_order_items.id = drafts.purchase_order_item_id
          AND purchase_order_items.purchase_order_id = drafts.purchase_order_id
         WHERE drafts.purchase_order_id = ?
         ORDER BY drafts.purchase_order_item_id, drafts.batch_index
         FOR UPDATE`,
        [purchaseOrderId]
      );
      const draftItems = new Map();
      draftRows.forEach(function (row) {
        const itemId = Number(row.purchase_order_item_id);
        if (!draftItems.has(itemId)) draftItems.set(itemId, {
          sellingPrice: row.selling_price === null || row.selling_price === undefined
            ? null
            : Number(row.selling_price),
          batches: []
        });
        draftItems.get(itemId).batches.push({
          quantity: Number(row.quantity),
          expirationDate: row.expiration_date instanceof Date
            ? row.expiration_date.toISOString().slice(0, 10)
            : String(row.expiration_date || "").slice(0, 10),
          unitCost: Number(row.unit_cost),
          stockCondition: row.stock_condition || "sellable",
          resolveMissing: Boolean(row.resolves_missing)
        });
      });
      rawItems = Array.from(draftItems, function ([itemId, batches]) {
        return { itemId, sellingPrice: batches.sellingPrice, batches: batches.batches };
      });
    }

    const receiveItems = [];
    const quantitiesById = new Map();
    const receivedQuantitiesById = new Map();
    const missingQuantitiesById = new Map();
    const resolveMissingById = new Map();
    const sellingPricesById = new Map();
    for (const item of rawItems) {
      if (!item || typeof item !== "object") {
        throw httpError(400, "A valid purchase order item is required.");
      }
      const itemId = Number(item.itemId || item.id || 0);
      if (!Number.isInteger(itemId) || itemId <= 0) {
        throw httpError(400, "A valid purchase order item is required.");
      }
      const rawSellingPrice = item.sellingPrice ?? item.selling_price;
      if (rawSellingPrice !== undefined && rawSellingPrice !== null && rawSellingPrice !== "") {
        const sellingPrice = Number(rawSellingPrice);
        if (!Number.isFinite(sellingPrice) || sellingPrice < 0) {
          throw httpError(400, "Enter a valid non-negative selling price for this branch.");
        }
        sellingPricesById.set(itemId, Math.round(sellingPrice * 100) / 100);
      }
      const batches = Array.isArray(item.batches)
        ? item.batches
        : [{ received: item.received, expirationDate: item.expirationDate || item.expiration_date, unitCost: item.unitCost ?? item.unit_cost }];
      for (const batch of batches) {
        if (!batch || typeof batch !== "object") {
          throw httpError(400, "A valid received batch is required.");
        }
        const received = Number(batch.quantity ?? batch.received);
        if (!Number.isSafeInteger(received) || received <= 0) {
          throw httpError(400, "Received quantity must be a whole number greater than 0.");
        }
        const rawUnitCost = batch.unitCost ?? batch.unit_cost;
        const parsedUnitCost = rawUnitCost === undefined || rawUnitCost === null || rawUnitCost === ""
          ? null
          : Number(rawUnitCost);
        if (parsedUnitCost !== null && (!Number.isFinite(parsedUnitCost) || parsedUnitCost < 0)) {
          throw httpError(400, "Enter a valid non-negative batch unit cost.");
        }
        const unitCost = parsedUnitCost === null ? null : Math.round(parsedUnitCost * 100) / 100;
        const stockCondition = String(batch.stockCondition || "sellable").trim().toLowerCase();
        if (!["sellable", "damaged", "expired", "missing"].includes(stockCondition)) {
          throw httpError(400, "Select a valid item condition for each received quantity.");
        }
        const expiryInput = stockCondition === "missing" ? "" : batch.expirationDate || batch.expiration_date || "";
        const expirationDate = expiryInput ? nullableDate(expiryInput) : null;
        if (expiryInput && !expirationDate) {
          throw httpError(400, "Enter a valid batch expiration date.");
        }
        if (stockCondition === "expired" && (!expirationDate || expirationDate >= localDateString())) {
          throw httpError(400, "Enter an expiration date before today for expired items.");
        }
        const resolveMissing = Boolean(batch.resolveMissing || item.resolveMissing);
        if (resolveMissing && stockCondition === "missing") {
          throw httpError(400, "A missing-item follow-up must contain physically received quantities.");
        }
        if (resolveMissingById.has(itemId) && resolveMissingById.get(itemId) !== resolveMissing) {
          throw httpError(400, "A receipt cannot mix new quantities with missing-item follow-up quantities.");
        }
        resolveMissingById.set(itemId, resolveMissing);
        receiveItems.push({ itemId, received, expirationDate, unitCost, stockCondition, resolveMissing });
        const totalQuantity = (quantitiesById.get(itemId) || 0) + received;
        if (!Number.isSafeInteger(totalQuantity)) {
          throw httpError(400, "Receipt quantity is invalid.");
        }
        quantitiesById.set(itemId, totalQuantity);
        if (stockCondition === "missing") {
          const missingQuantity = (missingQuantitiesById.get(itemId) || 0) + received;
          if (!Number.isSafeInteger(missingQuantity)) throw httpError(400, "Missing quantity is invalid.");
          missingQuantitiesById.set(itemId, missingQuantity);
        } else {
          const receivedQuantity = (receivedQuantitiesById.get(itemId) || 0) + received;
          if (!Number.isSafeInteger(receivedQuantity)) throw httpError(400, "Received quantity is invalid.");
          receivedQuantitiesById.set(itemId, receivedQuantity);
        }
      }
    }
    if (!receiveItems.length) throw httpError(400, "Enter at least one received or missing quantity.");
    const employeeId = nullablePositiveInteger(user?.id);
    const employeeName = nullableText(user?.fullName || user?.full_name || user?.username) || "System";

    let storeName = order.store_name || null;
    if (!storeName && order.store_id) {
      const [storeRows] = await connection.execute("SELECT name FROM stores WHERE id = ? LIMIT 1", [order.store_id]);
      storeName = storeRows[0]?.name || null;
    }
    if (storeName && !order.store_name) {
      await connection.execute("UPDATE purchase_orders SET store_name = ? WHERE id = ?", [storeName, purchaseOrderId]);
    }

    const [itemRows] = await connection.execute(
      `SELECT purchase_order_items.id,
              products.id AS product_id,
              products.in_stock AS product_stock,
              products.is_available AS product_is_available,
              products.expiration_date AS expiration_date,
              purchase_order_items.variant_id,
              product_variants.variant_name,
              purchase_order_items.item_name,
              purchase_order_items.quantity,
              purchase_order_items.received_quantity,
              purchase_order_items.missing_quantity,
              purchase_order_items.missing_actual_cost,
              purchase_order_items.purchase_cost
       FROM purchase_order_items
       LEFT JOIN products ON products.id = purchase_order_items.product_id
       LEFT JOIN product_variants ON product_variants.id = purchase_order_items.variant_id
       WHERE purchase_order_items.purchase_order_id = ?
       FOR UPDATE`,
      [purchaseOrderId]
    );
    const itemMap = new Map(itemRows.map(function (row) {
      return [row.id, row];
    }));

    let totalResolvedMissing = 0;
    for (const [itemId, itemQuantity] of quantitiesById) {
      const row = itemMap.get(itemId);
      if (!row) {
        await connection.rollback();
        throw httpError(400, "Purchase order item not found.");
      }
      const itemEntries = receiveItems.filter(function (entry) {
        return entry.itemId === itemId;
      });
      const received = receivedQuantitiesById.get(itemId) || 0;
      const missing = missingQuantitiesById.get(itemId) || 0;
      const resolvesMissing = resolveMissingById.get(itemId) || false;
      const missingBatchCost = itemEntries
        .filter(function (batch) { return batch.stockCondition === "missing"; })
        .reduce(function (sum, batch) {
          const unitCost = batch.unitCost === null ? Number(row.purchase_cost || 0) : batch.unitCost;
          return sum + batch.received * unitCost;
        }, 0);
      if (received > 0 && !row.product_id) {
        await connection.rollback();
        throw httpError(400, "Link " + row.item_name + " to a product before receiving it so inventory stock and batches can be updated.");
      }
      const quantity = Number(row.quantity || 0);
      const receivedQuantity = Number(row.received_quantity || 0);
      const remaining = Math.max(0, quantity - receivedQuantity - Number(row.missing_quantity || 0));
      const maximumQuantity = resolvesMissing ? Number(row.missing_quantity || 0) : remaining;
      if (itemQuantity > maximumQuantity) {
        await connection.rollback();
        throw httpError(400, (resolvesMissing
          ? "Follow-up quantity exceeds the outstanding missing quantity for "
          : "Combined received and missing quantity exceeds the remaining quantity for ") +
          row.item_name + ". Maximum quantity is " + maximumQuantity + ".");
      }

      let resolvedMissingCost = 0;
      if (resolvesMissing && received > 0) {
        totalResolvedMissing += received;
        const [missingRows] = await connection.execute(
          `SELECT id, quantity, resolved_quantity, unit_cost
           FROM purchase_order_missing_reports
           WHERE purchase_order_id = ? AND purchase_order_item_id = ?
           ORDER BY created_at ASC, id ASC
           FOR UPDATE`,
          [purchaseOrderId, row.id]
        );
        let quantityToResolve = received;
        for (const report of missingRows) {
          if (!quantityToResolve) break;
          const outstanding = Math.max(0, Number(report.quantity || 0) - Number(report.resolved_quantity || 0));
          const resolved = Math.min(outstanding, quantityToResolve);
          if (!resolved) continue;
          await connection.execute(
            "UPDATE purchase_order_missing_reports SET resolved_quantity = resolved_quantity + ? WHERE id = ?",
            [resolved, report.id]
          );
          resolvedMissingCost += resolved * Number(report.unit_cost || 0);
          quantityToResolve -= resolved;
        }
        if (quantityToResolve > 0) {
          resolvedMissingCost += quantityToResolve * Number(row.purchase_cost || 0);
        }
        const previousMissingCost = row.missing_actual_cost === null || row.missing_actual_cost === undefined
          ? Number(row.missing_quantity || 0) * Number(row.purchase_cost || 0)
          : Number(row.missing_actual_cost || 0);
        const updatedMissingCost = Math.max(0, Math.round((previousMissingCost - resolvedMissingCost) * 100) / 100);
        await connection.execute(
          `UPDATE purchase_order_items
           SET received_quantity = received_quantity + ?,
               missing_quantity = missing_quantity - ?,
               missing_actual_cost = ?
           WHERE id = ?`,
          [received, received, updatedMissingCost, row.id]
        );
      } else if (received > 0) {
        await connection.execute("UPDATE purchase_order_items SET received_quantity = received_quantity + ? WHERE id = ?", [received, row.id]);
      }
      if (missing > 0) {
        const previousMissingCost = row.missing_actual_cost === null || row.missing_actual_cost === undefined
          ? Number(row.missing_quantity || 0) * Number(row.purchase_cost || 0)
          : Number(row.missing_actual_cost || 0);
        const updatedMissingCost = Math.round((previousMissingCost + missingBatchCost) * 100) / 100;
        await connection.execute(
          "UPDATE purchase_order_items SET missing_actual_cost = ?, missing_quantity = missing_quantity + ? WHERE id = ?",
          [updatedMissingCost, missing, row.id]
        );
        for (const entry of itemEntries.filter(function (batch) { return batch.stockCondition === "missing"; })) {
          const unitCost = entry.unitCost === null ? Number(row.purchase_cost || 0) : entry.unitCost;
          await connection.execute(
            `INSERT INTO purchase_order_missing_reports
             (purchase_order_id, purchase_order_item_id, quantity, unit_cost, reported_by_user_id, reported_by_name)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [purchaseOrderId, row.id, entry.received, unitCost, employeeId, employeeName.slice(0, 120)]
          );
        }
      }
      await connection.execute(
        "DELETE FROM purchase_order_receipt_drafts WHERE purchase_order_id = ? AND purchase_order_item_id = ?",
        [purchaseOrderId, row.id]
      );

      if (row.product_id && received > 0) {
        const product = { id: row.product_id, in_stock: row.product_stock };
        if (sellingPricesById.has(itemId) && !row.variant_id) {
          await setStoreSellingPrice(connection, row.product_id, order.store_id, sellingPricesById.get(itemId));
        }
        if (row.variant_id) {
          const [variantRows] = await connection.execute(
            `SELECT id FROM product_variants
             WHERE id = ? AND product_id = ? LIMIT 1 FOR UPDATE`,
            [row.variant_id, row.product_id]
          );
          if (!variantRows.length) {
            throw httpError(409, "The selected variant no longer exists for " + row.item_name + ".");
          }
          await connection.execute(
            `INSERT IGNORE INTO product_variant_store_inventory
             (variant_id, store_id, in_stock, is_available)
             VALUES (?, ?, 0, ?)`,
            [row.variant_id, order.store_id, Number(row.product_is_available || 0)]
          );
        }
        for (const entry of itemEntries.filter(function (batch) { return batch.stockCondition !== "missing"; })) {
          const unitCost = entry.unitCost === null ? Number(row.purchase_cost || 0) : entry.unitCost;
          const storeStock = row.variant_id
            ? await lockVariantStock(connection, product, Number(row.variant_id), order.store_id)
            : await lockStoreStock(connection, product, order.store_id, false);
          if (!storeStock) throw httpError(409, "The selected variant is no longer available for " + row.item_name + ".");
          const stockBefore = Number(storeStock.inStock || 0);
          await setStoreUnitCost(connection, row.product_id, order.store_id, unitCost);
          let stockAfter;
          if (row.variant_id) {
            await recordInventoryBatch(connection, {
              productId: row.product_id,
              variantId: Number(row.variant_id),
              storeId: order.store_id,
              quantity: entry.received,
              unitCost,
              expirationDate: entry.expirationDate || row.expiration_date || null,
              stockCondition: entry.stockCondition,
              sourceType: "supplier_purchase_order",
              sourceReference: order.order_number
            });
            stockAfter = await setVariantStoreStock(
              connection, product, Number(row.variant_id), order.store_id,
              storeStock.inStock + entry.received, { skipBatchSync: true, variantId: Number(row.variant_id) }
            );
          } else {
            stockAfter = await setStoreStock(connection, product, order.store_id, storeStock.inStock + entry.received, false, {
              sourceType: "supplier_purchase_order",
              sourceReference: order.order_number,
              unitCost,
              expirationDate: entry.expirationDate || row.expiration_date || null,
              stockCondition: entry.stockCondition
            });
          }

          await connection.execute(
            `INSERT INTO stock_adjustments
         (reference, product_id, item_name, store_id, store_name, employee_id, employee_name, created_by,
          reason, quantity_adjustment, stock_before, stock_after, cost, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              order.order_number,
              row.product_id || null,
              row.item_name,
              order.store_id || null,
              storeName,
              employeeId,
              employeeName,
              employeeName,
              "Receive Items",
              entry.received,
              stockBefore,
              stockAfter,
              unitCost,
              "Received from purchase order " + order.order_number +
                (entry.stockCondition === "damaged" ? " (damaged; excluded from sellable stock)" :
                  entry.stockCondition === "expired" ? " (expired; excluded from sellable stock)" : "")
            ]
          );

          await connection.execute(
            `INSERT INTO inventory_history
         (product_id, item_name, store_id, store_name, employee_id, employee_name, created_by, reason, adjustment, stock_after, unit_cost, reference)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              row.product_id || null,
              row.item_name,
              order.store_id || null,
              storeName,
              employeeId,
              employeeName,
              employeeName,
              "Receive Items",
              entry.received,
              stockAfter,
              unitCost,
              order.order_number
            ]
          );
        }
      }
    }

    const [totalsRows] = await connection.execute(
      "SELECT SUM(quantity) AS total_quantity, SUM(received_quantity) AS total_received, SUM(missing_quantity) AS total_missing FROM purchase_order_items WHERE purchase_order_id = ?",
      [purchaseOrderId]
    );
    const totalQuantity = Number(totalsRows[0]?.total_quantity || 0);
    const totalReceived = Number(totalsRows[0]?.total_received || 0);
    const totalMissing = Number(totalsRows[0]?.total_missing || 0);
    let newStatus = order.status;
    if (totalQuantity > 0) {
      if (totalReceived >= totalQuantity) newStatus = "received";
      else if (totalReceived > 0) newStatus = "partially_received";
      else newStatus = order.status === "draft" ? "draft" : "created";
    }

    await connection.execute("UPDATE purchase_orders SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?", [newStatus, purchaseOrderId]);
    await connection.commit();
    const response = {
      message: totalResolvedMissing > 0
        ? "Follow-up delivery received; missing quantities updated."
        : totalReceived > 0 ? "Items received." : "Missing quantities reported.",
      id: purchaseOrderId,
      orderNumber: order.order_number,
      storeId: order.store_id,
      storeName,
      status: newStatus,
      totalReceived,
      totalMissing,
      resolvedMissing: totalResolvedMissing,
      totalQuantity
    };
    if (totalReceived > 0) {
      queueNotification(async function () {
        await notifyPurchaseOrderReceived(response, user);
        await syncLowStockNotifications();
      });
    }
    return response;
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

async function duplicatePurchaseOrder(id, user) {
  const sourceOrder = await getPurchaseOrder(id, user);
  await ensurePurchaseOrderTables();
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const orderNumber = await nextPurchaseOrderNumber(connection);
    const creator = creatorProfile(user, sourceOrder);
    const [result] = await connection.execute(
      `INSERT INTO purchase_orders
       (order_number, supplier_name, store_id, store_name, order_date, expected_delivery_date, notes, status, total_amount,
        created_by_user_id, created_by_name, created_by_role, created_by_email, created_by_branch_id, created_by_branch_name)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        orderNumber,
        sourceOrder.supplierName,
        sourceOrder.storeId,
        sourceOrder.storeName,
        sourceOrder.orderDate ? toSqlDate(sourceOrder.orderDate) : null,
        sourceOrder.expectedDeliveryDate ? toSqlDate(sourceOrder.expectedDeliveryDate) : null,
        sourceOrder.notes,
        "draft",
        sourceOrder.totalAmount || 0,
        creator.id,
        creator.name,
        creator.role,
        creator.email,
        creator.branchId,
        creator.branchName
      ]
    );
    const newOrderId = result.insertId;

    for (const item of sourceOrder.items || []) {
      await connection.execute(
        `INSERT INTO purchase_order_items
         (purchase_order_id, product_id, variant_id, item_name, in_stock, incoming, quantity, received_quantity, purchase_cost, amount)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
        [
          newOrderId,
          item.productId || null,
          item.variantId || null,
          item.itemName,
          item.inStock || 0,
          item.incoming || 0,
          item.quantity || 0,
          item.purchaseCost || 0,
          item.amount || 0
        ]
      );
    }

    for (const cost of sourceOrder.additionalCosts || []) {
      await connection.execute(
        `INSERT INTO purchase_order_costs
         (purchase_order_id, label, amount)
         VALUES (?, ?, ?)`,
        [newOrderId, cost.label, cost.amount || 0]
      );
    }

    await connection.commit();
    return {
      id: newOrderId,
      orderNumber,
      message: "Purchase order duplicated."
    };
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

async function cancelRemainingPurchaseOrderItems(id, user) {
  await getPurchaseOrder(id, user);
  await ensurePurchaseOrderTables();
  const connection = await pool.getConnection();
  try {
    const purchaseOrderId = Number(id);
    if (!Number.isInteger(purchaseOrderId) || purchaseOrderId <= 0) throw httpError(400, "Valid purchase order id is required.");

    await connection.beginTransaction();
    const [orderRows] = await connection.execute(
      "SELECT id, status FROM purchase_orders WHERE id = ? LIMIT 1 FOR UPDATE",
      [purchaseOrderId]
    );
    if (!orderRows[0]) {
      await connection.rollback();
      throw httpError(404, "Purchase order not found.");
    }
    if (orderRows[0].status === "cancelled") {
      await connection.rollback();
      throw httpError(409, "A cancelled purchase order cannot have its items changed.");
    }

    const [itemRows] = await connection.execute(
      `SELECT id, quantity, received_quantity, purchase_cost
       FROM purchase_order_items
       WHERE purchase_order_id = ?
       FOR UPDATE`,
      [purchaseOrderId]
    );
    const hasRemaining = itemRows.some(function (item) {
      return Number(item.quantity || 0) > Number(item.received_quantity || 0);
    });
    if (!hasRemaining) {
      await connection.rollback();
      throw httpError(400, "There are no remaining items to cancel.");
    }

    for (const item of itemRows) {
      const receivedQuantity = Math.max(0, Number(item.received_quantity || 0));
      if (receivedQuantity > 0) {
        await connection.execute(
          `UPDATE purchase_order_items
           SET quantity = ?, amount = ?
           WHERE id = ?`,
          [receivedQuantity, receivedQuantity * Number(item.purchase_cost || 0), item.id]
        );
      } else {
        await connection.execute("DELETE FROM purchase_order_items WHERE id = ?", [item.id]);
      }
    }

    const [totalsRows] = await connection.execute(
      "SELECT SUM(quantity) AS total_quantity, SUM(received_quantity) AS total_received, SUM(amount) AS item_total FROM purchase_order_items WHERE purchase_order_id = ?",
      [purchaseOrderId]
    );
    const [costRows] = await connection.execute(
      "SELECT SUM(amount) AS costs_total FROM purchase_order_costs WHERE purchase_order_id = ?",
      [purchaseOrderId]
    );
    const totalQuantity = Number(totalsRows[0]?.total_quantity || 0);
    const totalReceived = Number(totalsRows[0]?.total_received || 0);
    const itemTotal = Number(totalsRows[0]?.item_total || 0);
    const costsTotal = Number(costRows[0]?.costs_total || 0);
    let newStatus = "received";
    if (totalQuantity > 0 && totalReceived < totalQuantity) {
      newStatus = totalReceived > 0 ? "partially_received" : "created";
    }

    await connection.execute(
      "UPDATE purchase_orders SET status = ?, total_amount = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
      [newStatus, itemTotal + costsTotal, purchaseOrderId]
    );
    await connection.commit();
    return {
      message: "Remaining items cancelled.",
      status: newStatus,
      totalReceived,
      totalQuantity
    };
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

async function cancelPurchaseOrder(id, user) {
  await ensurePurchaseOrderTables();
  const purchaseOrderId = Number(id);
  if (!Number.isInteger(purchaseOrderId) || purchaseOrderId <= 0) {
    throw httpError(400, "Valid purchase order id is required.");
  }
  const visibleOrder = await getPurchaseOrder(purchaseOrderId, user);
  if (!["draft", "created", "partially_received"].includes(visibleOrder.status)) {
    throw httpError(409, "Only an open purchase order can be cancelled.");
  }
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [orderRows] = await connection.execute(
      "SELECT id, order_number, status, store_id FROM purchase_orders WHERE id = ? LIMIT 1 FOR UPDATE",
      [purchaseOrderId]
    );
    const order = orderRows[0];
    if (!order) throw httpError(404, "Purchase order not found.");
    if (isBranchRestrictedUser(user) && !accessibleStoreIds(user).includes(Number(order.store_id))) {
      throw httpError(403, "Unauthorized access");
    }
    if (order.status === "cancelled") {
      throw httpError(409, "This purchase order is already cancelled.");
    }
    if (!["draft", "created", "partially_received"].includes(order.status)) {
      throw httpError(409, "Only an open purchase order can be cancelled.");
    }
    const [itemRows] = await connection.execute(
      "SELECT quantity, received_quantity FROM purchase_order_items WHERE purchase_order_id = ? FOR UPDATE",
      [purchaseOrderId]
    );
    if (!itemRows.some(function (item) {
      return Number(item.quantity || 0) > Number(item.received_quantity || 0);
    })) {
      throw httpError(409, "This purchase order has no remaining quantity to cancel.");
    }
    await connection.execute(
      "UPDATE purchase_orders SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP WHERE id = ?",
      [purchaseOrderId]
    );
    await connection.commit();
    return {
      id: purchaseOrderId,
      orderNumber: order.order_number,
      status: "cancelled",
      message: "Purchase order cancelled. Previously received stock remains unchanged."
    };
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

async function sendPurchaseOrderEmail(id, body, user) {
  const purchaseOrder = await getPurchaseOrderEmailDocumentData(id, user);
  const to = normalizeEmailList(body.to);
  const cc = normalizeEmailList(body.cc);
  const subject = nullableText(body.subject) || "Purchase Order " + purchaseOrder.orderNumber;
  const message = supplierPurchaseOrderEmailText(purchaseOrder);

  if (!to.length) throw httpError(400, "Supplier email is required.");
  if (!to.every(isEmail) || !cc.every(isEmail)) throw httpError(400, "Enter valid email addresses.");
  if (!subject) throw httpError(400, "Subject is required.");
  const replyTo = purchaseOrderReplyToFor(user);
  assertPurchaseOrderHasSupplierPrices(purchaseOrder);

  const attachment = purchaseOrderPdfAttachment(purchaseOrder, { supplierCopy: true });
  const delivery = await sendRawEmail({
    to,
    cc: cc.length ? cc : undefined,
    subject,
    text: message,
    html: supplierPurchaseOrderEmailHtml(purchaseOrder),
    businessDocument: true,
    recipientType: "supplier",
    replyTo,
    attachments: [
      {
        filename: attachment.filename,
        content: attachment.buffer.toString("base64"),
        content_type: attachment.mimeType
      }
    ]
  }, "Purchase order email", user);

  await pool.execute(
    `UPDATE purchase_orders
     SET supplier_sent_at = COALESCE(supplier_sent_at, CURRENT_TIMESTAMP),
         updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [purchaseOrder.id]
  );

  return {
    message: "Purchase order email sent successfully.",
    messageId: delivery && delivery.id || null,
    supplierSentAt: purchaseOrder.supplierSentAt || new Date().toISOString(),
    email: {
      to,
      cc,
      subject,
      message
    },
    attachment: {
      filename: attachment.filename,
      mimeType: attachment.mimeType,
      size: attachment.size
    }
  };
}

function toSqlDate(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")
  ].join("-");
}

async function downloadPurchaseOrderPdf(id, user) {
  const purchaseOrder = await getPurchaseOrderEmailDocumentData(id, user);
  return purchaseOrderPdfAttachment(purchaseOrder);
}

async function downloadSupplierPurchaseOrderPdf(id, user) {
  const purchaseOrder = await getPurchaseOrderEmailDocumentData(id, user);
  assertPurchaseOrderHasSupplierPrices(purchaseOrder);
  return purchaseOrderPdfAttachment(purchaseOrder, { supplierCopy: true });
}

async function getPurchaseOrderEmailDocumentData(id, user) {
  const purchaseOrder = await getPurchaseOrder(id, user);
  await ensureSuppliersTable();
  await ensureStoresTable();

  const [supplierRows] = await pool.execute(
    `SELECT name, contact_person, email, address_line1, address_line2, city, province, zip_code, country
     FROM suppliers
     WHERE LOWER(TRIM(name)) = LOWER(TRIM(?))
     LIMIT 1`,
    [purchaseOrder.supplierName || ""]
  );
  const [storeRows] = purchaseOrder.storeId
    ? await pool.execute(
        `SELECT name, address, city, province, postal_code, contact_number, country
         FROM stores
         WHERE id = ?
         LIMIT 1`,
        [purchaseOrder.storeId]
      )
    : [[]];

  purchaseOrder.supplier = supplierRows[0] || null;
  purchaseOrder.shipTo = storeRows[0] || null;
  purchaseOrder.orderedBy = purchaseOrder.createdByName || "Unknown";
  return purchaseOrder;
}

function creatorProfile(user, purchaseOrder) {
  const name = nullableText(user?.fullName || user?.full_name || user?.name || user?.username);
  const role = titleRole(user?.role);
  const email = nullableText(user?.email);
  const branchId = nullablePositiveInteger(
    user?.activeBranchId || user?.active_branch_id || user?.branchId || user?.branch_id || user?.storeId || user?.store_id
  ) || nullablePositiveInteger(purchaseOrder && (purchaseOrder.storeId || purchaseOrder.store_id));
  const branchName = nullableText(
    user?.activeBranchName || user?.active_branch_name || user?.branchName || user?.branch_name || user?.storeName || user?.store_name
  ) || nullableText(purchaseOrder && (purchaseOrder.storeName || purchaseOrder.store_name));
  return {
    id: nullablePositiveInteger(user?.id),
    name,
    role,
    email,
    branchId,
    branchName
  };
}

function titleRole(value) {
  const role = String(nullableText(value) || "").toLowerCase();
  if (!role) return "";
  return role.charAt(0).toUpperCase() + role.slice(1);
}

function supplierPurchaseOrderEmailText(order) {
  return [
    "Hello,",
    "",
    "Please find attached Purchase Order " + (order.orderNumber || "") + ".",
    "",
    "If you have any questions regarding this order, please reply to this email.",
    "",
    "Thank you.",
    "",
    "Sakamoto Convenience Store"
  ].join("\n");
}

function supplierPurchaseOrderEmailHtml(order) {
  return [
    "<p>Hello,</p>",
    "<p>Please find attached Purchase Order " + escapeHtmlForEmail(order.orderNumber || "") + ".</p>",
    "<p>If you have any questions regarding this order, please reply to this email.</p>",
    "<p>Thank you.</p>",
    "<p>Sakamoto Convenience Store</p>"
  ].join("");
}

function escapeHtmlForEmail(value) {
  return String(value || "").replace(/[&<>"']/g, function (character) {
    return {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[character];
  });
}

function normalizeEmailList(value) {
  if (Array.isArray(value)) {
    return value.flatMap(normalizeEmailList);
  }
  return String(value || "")
    .split(/[;,]/)
    .map(function (email) {
      return email.trim();
    })
    .filter(Boolean);
}

function isEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || ""));
}

function purchaseOrderReplyToFor(user) {
  const email = nullableText(user && user.email);
  if (!isEmail(email)) {
    throw httpError(400, "Your account must have a valid email address before sending a purchase order to a supplier.");
  }
  return email;
}

function purchaseOrderPdfAttachment(order, options) {
  const supplierCopy = Boolean(options && options.supplierCopy);
  const content = purchaseOrderPdfContent(order, { supplierCopy });
  const pdf = minimalPdf(content, supplierCopy
    ? { width: 612, height: 792 }
    : { width: 792, height: 612 });
  const buffer = Buffer.from(pdf, "binary");
  return {
    filename: purchaseOrderPdfFilename(order),
    mimeType: "application/pdf",
    size: buffer.length,
    buffer
  };
}

function assertPurchaseOrderHasSupplierPrices(order) {
  const missingItems = (Array.isArray(order && order.items) ? order.items : []).filter(function (item) {
    return purchaseOrderItemQuantity(item) > 0 &&
      purchaseOrderItemPurchaseCost(item) <= 0 &&
      purchaseOrderItemAmount(item) <= 0;
  });
  if (!missingItems.length) return;
  throw httpError(
    400,
    "Purchase order email was not sent because one or more items have no saved purchase price. Edit the purchase order, enter the purchase cost, save it, then send the email again."
  );
}

function purchaseOrderPdfFilename(order) {
  const raw = String(order && order.orderNumber || "").trim();
  const orderNumber = raw || "purchase-order";
  const prefixed = /^PO-/i.test(orderNumber) ? orderNumber : "PO-" + orderNumber;
  return prefixed.replace(/[^A-Za-z0-9._-]/g, "-") + ".pdf";
}

function purchaseOrderPdfContent(order, options) {
  const supplierCopy = Boolean(options && options.supplierCopy);
  const pages = [[]];
  let commands = pages[0];
  const supplierLines = supplierAddressLines(order);
  const shipToLines = shipToAddressLines(order);
  const items = Array.isArray(order.items) ? order.items : [];
  const additionalCosts = Array.isArray(order.additionalCosts) ? order.additionalCosts : [];
  const receiptCostSummary = order.receiptCostSummary || {};
  const totalQuantity = items.reduce(function (sum, item) {
    return sum + purchaseOrderItemQuantity(item);
  }, 0);
  const receivedQuantity = items.reduce(function (sum, item) {
    return sum + Number(item.receivedQuantity || 0);
  }, 0);
  const page = { left: 42, right: supplierCopy ? 570 : 750 };
  const amountValueX = supplierCopy ? 465 : 690;
  const layout = supplierCopy
    ? {
        titleY: 750,
        dateY: 720,
        expectedDateY: 704,
        orderedByY: 688,
        roleY: 672,
        receivedX: 410,
        receivedY: 720,
        addressTitleY: 635,
        addressLineY: 619,
        shipToX: 320,
        itemHeaderY: 535,
        itemRowY: 507,
        continuationTitleY: 750,
        continuationHeaderY: 715,
        continuationRowY: 687,
        continuationSectionY: 715,
        continuationSectionRowY: 687
      }
    : {
        titleY: 570,
        dateY: 540,
        expectedDateY: 524,
        orderedByY: 508,
        roleY: 492,
        receivedX: 500,
        receivedY: 540,
        addressTitleY: 455,
        addressLineY: 439,
        shipToX: 410,
        itemHeaderY: 350,
        itemRowY: 322,
        continuationTitleY: 570,
        continuationHeaderY: 535,
        continuationRowY: 505,
        continuationSectionY: 535,
        continuationSectionRowY: 510
      };
  const columns = supplierCopy
    ? { quantity: 330, purchaseCost: 430, actualCost: 480, amount: page.right }
    : {
        quantity: 240,
        received: 290,
        sellable: 340,
        missing: 390,
        damaged: 440,
        expired: 490,
        purchaseCost: 560,
        actualCost: 630,
        amount: 690,
        finalAmount: page.right
      };
  let rowY = supplierCopy ? layout.itemRowY : 282;

  function drawItemsHeader(y) {
    text(commands, "ITEM", page.left, y, 8, "F2");
    const header = function (label, rightX) {
      if (!supplierCopy && /^(ORDERED|RECEIVED|SELLABLE) QTY$/.test(label)) {
        const centerX = itemColumnCenter(rightX, label);
        centerText(commands, label.slice(0, label.indexOf(" QTY")), centerX, y + 3, 6.5, "F2");
        centerText(commands, "QTY", centerX, y - 4, 6.5, "F2");
        return;
      }
      rightText(commands, label, rightX, y, supplierCopy ? 8 : 6.5, "F2");
    };
    header("ORDERED QTY", columns.quantity);
    if (!supplierCopy) {
      header("RECEIVED QTY", columns.received);
      header("SELLABLE QTY", columns.sellable);
      header("MISSING", columns.missing);
      header("DAMAGED", columns.damaged);
      header("EXPIRED", columns.expired);
    }
    header("PO UNIT COST", columns.purchaseCost);
    if (!supplierCopy) header("ACTUAL UNIT COST", columns.actualCost);
    if (supplierCopy) {
      text(commands, "AMOUNT", amountValueX, y, 8, "F2");
    } else {
      const amountValueCenter = columns.amount - estimatePdfTextWidth("PHP 1,000.00", 7.5, "F1") / 2;
      centerText(commands, "AMOUNT", amountValueCenter, y, 6.5, "F2");
      header("FINAL AMOUNT", columns.finalAmount);
    }
    line(commands, page.left, y - 10, page.right, y - 10, 0.8);
  }

  function itemColumnCenter(rightX, heading) {
    return rightX - estimatePdfTextWidth(heading, 8, "F2") / 2;
  }

  function startContinuationPage(title, includeItemHeader) {
    commands = [];
    pages.push(commands);
    text(commands, "Purchase order " + (order.orderNumber || "") + " (continued)", page.left, layout.continuationTitleY, 17, "F2");
    if (includeItemHeader) {
      drawItemsHeader(layout.continuationHeaderY);
      rowY = layout.continuationRowY;
    } else {
      text(commands, title, page.left, layout.continuationSectionY, 11, "F2");
      rowY = layout.continuationSectionRowY;
    }
  }

  function ensureSpace(height, title, includeItemHeader) {
    if (rowY - height < 48) {
      startContinuationPage(title, includeItemHeader);
      return true;
    }
    return false;
  }

  text(commands, "Purchase order " + (order.orderNumber || ""), page.left, layout.titleY, 22, "F2");
  labelValue(commands, "Date:", formatPdfDate(order.createdAt || order.orderDate), page.left, layout.dateY, 10);
  labelValue(commands, "Expected on:", formatPdfDate(order.expectedDeliveryDate), page.left, layout.expectedDateY, 10);
  labelValue(commands, "Ordered by:", order.createdByName || "Unknown", page.left, layout.orderedByY, 10);
  labelValue(commands, "Role:", order.createdByRole || "-", page.left, layout.roleY, 10);
  if (!supplierCopy) {
    text(commands, "Received " + receivedQuantity + " of " + totalQuantity, layout.receivedX, layout.receivedY, 10, "F2");
  }

  text(commands, "Supplier:", page.left, layout.addressTitleY, 10, "F2");
  supplierLines.forEach(function (line, index) {
    text(commands, truncatePdfText(line, supplierCopy ? 38 : 54), page.left, layout.addressLineY - index * 13, 9, "F1");
  });

  text(commands, "Destination branch:", layout.shipToX, layout.addressTitleY, 10, "F2");
  shipToLines.forEach(function (line, index) {
    text(commands, truncatePdfText(line, supplierCopy ? 34 : 54), layout.shipToX, layout.addressLineY - index * 13, 9, "F1");
  });

  drawItemsHeader(layout.itemHeaderY);
  rowY = layout.itemRowY;
  items.forEach(function (item) {
    const variantName = purchaseOrderItemVariantName(item);
    const sku = purchaseOrderItemSku(item);
    const rowHeight = 20 + (variantName ? 12 : 0) + (sku ? 12 : 0);
    ensureSpace(rowHeight, "Items (continued)", true);
    text(commands, truncatePdfText(purchaseOrderItemName(item), 38), page.left, rowY, 9, "F1");
    if (variantName) {
      text(commands, truncatePdfText("Variant: " + variantName, 52), page.left, rowY - 12, 8, "F1");
    }
    centerText(commands, String(purchaseOrderItemQuantity(item)), itemColumnCenter(columns.quantity, "ORDERED QTY"), rowY, 9, "F1");
    if (!supplierCopy) {
      centerText(commands, String(Number(item.receivedQuantity || 0)), itemColumnCenter(columns.received, "RECEIVED QTY"), rowY, 9, "F1");
      const sellableQuantity = Math.max(0,
        Number(item.receivedQuantity || 0) -
        Number(item.damagedQuantity || 0) -
        Number(item.expiredQuantity || 0));
      centerText(commands, String(sellableQuantity), itemColumnCenter(columns.sellable, "SELLABLE QTY"), rowY, 9, "F1");
      centerText(commands, String(Number(item.missingQuantity || 0)), itemColumnCenter(columns.missing, "MISSING"), rowY, 9, "F1");
      centerText(commands, String(Number(item.damagedQuantity || 0)), itemColumnCenter(columns.damaged, "DAMAGED"), rowY, 9, "F1");
      centerText(commands, String(Number(item.expiredQuantity || 0)), itemColumnCenter(columns.expired, "EXPIRED"), rowY, 9, "F1");
    }
    centerText(commands, "PHP " + formatPdfMoney(purchaseOrderItemPurchaseCost(item)), itemColumnCenter(columns.purchaseCost, "PO UNIT COST"), rowY, 9, "F1");
    if (!supplierCopy) {
      if (item.actualUnitCost === null || item.actualUnitCost === undefined) {
        centerText(commands, "-", itemColumnCenter(columns.actualCost, "ACTUAL UNIT COST"), rowY, 9, "F1");
      } else {
        centerText(commands, "PHP " + formatPdfMoney(item.actualUnitCost), itemColumnCenter(columns.actualCost, "ACTUAL UNIT COST"), rowY, 9, "F1");
      }
    }
    if (supplierCopy) {
      moneyText(commands, purchaseOrderItemAmount(item), amountValueX, rowY, 9, "F1");
    } else {
      rightMoneyText(commands, purchaseOrderItemAmount(item), columns.amount, rowY, 7.5, "F1");
      rightMoneyText(commands, item.finalAmount, columns.finalAmount, rowY, 7.5, "F1");
    }
    if (sku) {
      text(commands, truncatePdfText("Barcode: " + sku, 52), page.left, rowY - (variantName ? 22 : 12), 8, "F1");
    }
    rowY -= rowHeight;
  });
  if (!items.length) {
    text(commands, "No items recorded.", page.left, rowY, 9, "F1");
    rowY -= 20;
  }

  rowY -= 10;
  const additionalCostsContinued = ensureSpace(34, "Additional costs (continued)", false);
  if (!additionalCostsContinued) text(commands, "Additional cost", page.left, rowY, 10, "F2");
  text(commands, "AMOUNT", amountValueX, rowY, 9, "F2");
  rowY -= 17;
  if (additionalCosts.length) {
    additionalCosts.forEach(function (cost) {
      ensureSpace(17, "Additional costs (continued)", false);
      text(commands, truncatePdfText(cost.label || "-", 64), page.left, rowY, 9, "F1");
      moneyText(commands, purchaseOrderCostAmount(cost), amountValueX, rowY, 9, "F1");
      rowY -= 17;
    });
  } else {
    text(commands, "No additional costs.", page.left, rowY, 9, "F1");
    rowY -= 17;
  }

  if (supplierCopy) {
    ensureSpace(30, "Purchase order total (continued)", false);
    rowY -= 8;
    line(commands, page.left, rowY + 10, page.right, rowY + 10, 0.8);
    text(commands, "TOTAL COST", page.left, rowY - 5, 11, "F2");
    moneyText(commands, order.totalAmount, amountValueX, rowY - 5, 11, "F2");
  } else {
    rowY -= 8;
    const summaryContinued = ensureSpace(34, "Summary (continued)", false);
    if (!summaryContinued) text(commands, "SUMMARY", page.left, rowY, 10, "F2");
    text(commands, "RESULT", amountValueX, rowY, 9, "F2");
    rowY -= 17;
    const summaryRows = [
      ["Initial Order Cost", order.totalAmount],
      ["Final Order Cost", receiptCostSummary.finalOrderCost],
      ["Sellable Items Value", receiptCostSummary.sellableItemsCost],
      ["Missing Items Value", receiptCostSummary.missingReportedCost],
      ["Damaged Items Value", receiptCostSummary.damagedItemsCost],
      ["Expired Items Value", receiptCostSummary.expiredItemsCost],
      ["Total Exception Items Value", receiptCostSummary.totalExceptionItemsCost]
    ];
    const supplierResolutions = receiptCostSummary.supplierResolutions || {};
    const resolutionSections = [
      ["Missing Items Value (Refund / Credit)", receiptCostSummary.missingRefundAmount, supplierResolutions.missing],
      ["Damaged Items Value (Refund / Credit)", receiptCostSummary.damagedRefundAmount, supplierResolutions.damaged],
      ["Expired Items Value (Refund / Credit)", receiptCostSummary.expiredRefundAmount, supplierResolutions.expired],
      ["Near-Expired Items Value (Refund / Credit)", receiptCostSummary.nearExpiredRefundAmount, supplierResolutions.near_expired]
    ];
    resolutionSections.forEach(function (entry) {
      const resolution = entry[2];
      if (!resolution) return;
      const refundedItems = Array.isArray(resolution.refundedItems) ? resolution.refundedItems : [];
      if (Number(entry[1] || resolution.refundedAmount || 0) > 0 && refundedItems.length) {
        summaryRows.push([entry[0], entry[1] || resolution.refundedAmount]);
      }
    });
    summaryRows.forEach(function (entry) {
      ensureSpace(18, "Summary (continued)", false);
      summaryMoneyRow(commands, entry[0], Number(entry[1] || 0), 42, amountValueX, rowY);
      rowY -= 18;
    });
    resolutionSections.forEach(function (entry) {
      const resolution = entry[2];
      if (!resolution) return;
      const refundedItems = Array.isArray(resolution.refundedItems) ? resolution.refundedItems : [];
      const replacementItems = Array.isArray(resolution.replacementItems) ? resolution.replacementItems : [];
      refundedItems.forEach(function (item) {
        ensureSpace(18, "Summary (continued)", false);
        const quantity = Number(item.quantity || 0).toLocaleString("en-PH", { maximumFractionDigits: 3 });
        const unit = item.unit ? " " + item.unit : "";
        text(commands, truncatePdfText("Refunded: " + (item.itemName || "-") + " - " + quantity + unit, 70), 42, rowY, 9, "F1");
        rightMoneyText(commands, item.amount, amountValueX, rowY, 9, "F1");
        rowY -= 18;
      });
      Object.entries(resolution.replacementQuantitiesByUnit || {}).forEach(function (entry) {
        const quantity = Number(entry[1] || 0);
        if (quantity <= 0) return;
        ensureSpace(18, "Summary (continued)", false);
        const formattedQuantity = quantity.toLocaleString("en-PH", { maximumFractionDigits: 3 });
        text(commands, truncatePdfText("Replaced: " + formattedQuantity + " " + entry[0], 70), 42, rowY, 9, "F1");
        rowY -= 18;
      });
      replacementItems.forEach(function (item) {
        ensureSpace(18, "Summary (continued)", false);
        const quantity = Number(item.quantity || 0).toLocaleString("en-PH", { maximumFractionDigits: 3 });
        const unit = item.unit ? " " + item.unit : "";
        text(commands, truncatePdfText("Replaced: " + (item.itemName || "-") + " - " + quantity + unit, 70), 42, rowY, 9, "F1");
        rowY -= 18;
      });
    });
    ensureSpace(18, "Summary (continued)", false);
    text(commands, "Total Physical Items Received", 42, rowY, 9, "F2");
    summaryValueText(commands, receivedQuantity.toLocaleString("en-PH") + " units", amountValueX, rowY);
    rowY -= 18;
    ensureSpace(18, "Summary (continued)", false);
    summaryMoneyRow(commands, "Total Order Value", Number(receiptCostSummary.totalOrderValue || 0), 42, amountValueX, rowY);
    rowY -= 18;
  }

  return pages.map(function (pageCommands) {
    return pageCommands.join("\n");
  });
}

function purchaseOrderItemName(item) {
  return nullableText(item && (item.itemName || item.item_name || item.name)) || "-";
}

function purchaseOrderItemVariantName(item) {
  return nullableText(item && (item.variantName || item.variant_name));
}

function purchaseOrderItemSku(item) {
  return nullableText(item && (item.productCode || item.product_code || item.barcode || item.sku));
}

function purchaseOrderItemQuantity(item) {
  return nullableNumber(item && (item.quantity ?? item.qty)) || 0;
}

function purchaseOrderItemPurchaseCost(item) {
  return nullableNumber(item && (item.purchaseCost ?? item.purchase_cost)) || 0;
}

function purchaseOrderItemAmount(item) {
  const savedAmount = nullableNumber(item && item.amount);
  if (savedAmount !== null && savedAmount !== undefined) return savedAmount;
  return purchaseOrderItemQuantity(item) * purchaseOrderItemPurchaseCost(item);
}

function purchaseOrderCostAmount(cost) {
  return nullableNumber(cost && cost.amount) || 0;
}

function supplierAddressLines(order) {
  const supplier = order.supplier || {};
  const locality = [supplier.city, supplier.province, supplier.zip_code].filter(Boolean).join(", ");
  return [
    supplier.name || order.supplierName || "-",
    supplier.contact_person,
    supplier.address_line1,
    supplier.address_line2,
    locality,
    supplier.country
  ].filter(Boolean).slice(0, 6);
}

function shipToAddressLines(order) {
  const store = order.shipTo || {};
  const contactNumber = nullableText(store.contact_number || store.contactNumber || order.storeContactNumber || order.store_contact_number) || "Not Set";
  return [
    store.name || order.storeName || "-",
    "Contact Number: " + contactNumber
  ].filter(Boolean).slice(0, 6);
}

function labelValue(commands, label, value, x, y, size) {
  text(commands, label, x, y, size, "F2");
  text(commands, value || "-", x + label.length * size * 0.47 + 5, y, size, "F1");
}

function text(commands, value, x, y, size, font) {
  commands.push("BT /" + font + " " + size + " Tf " + x + " " + y + " Td (" + pdfEscape(value) + ") Tj ET");
}

function rightText(commands, value, rightX, y, size, font) {
  const display = String(value || "");
  text(commands, display, Math.max(32, rightX - estimatePdfTextWidth(display, size, font)), y, size, font);
}

function centerText(commands, value, centerX, y, size, font) {
  const display = String(value || "");
  text(commands, display, centerX - estimatePdfTextWidth(display, size, font) / 2, y, size, font);
}

function summaryMoneyRow(commands, label, value, labelX, amountValueX, y) {
  text(commands, label, labelX, y, 11, "F2");
  summaryValueText(commands, "PHP " + formatPdfMoney(value), amountValueX, y);
}

function summaryValueText(commands, value, rightX, y) {
  text(commands, value, rightX, y, 9, "F2");
}

function moneyText(commands, value, valueX, y, size, font) {
  text(commands, "PHP " + formatPdfMoney(value), valueX, y, size, font);
}

function rightMoneyText(commands, value, rightX, y, size, font) {
  rightText(commands, "PHP " + formatPdfMoney(value), rightX, y, size, font);
}

function line(commands, x1, y1, x2, y2, width) {
  commands.push(width + " w " + x1 + " " + y1 + " m " + x2 + " " + y2 + " l S");
}

function estimatePdfTextWidth(value, size, font) {
  const weight = font === "F2" ? 0.55 : 0.5;
  return String(value || "").length * size * weight;
}

function truncatePdfText(value, maxLength) {
  const textValue = String(value || "");
  return textValue.length > maxLength ? textValue.slice(0, maxLength - 1) + "." : textValue;
}

function wrapPdfText(value, maxLength) {
  const words = String(value || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  words.forEach(function (word) {
    if (line && (line + " " + word).length > maxLength) {
      lines.push(line);
      line = word;
    } else {
      line = line ? line + " " + word : word;
    }
  });
  if (line) lines.push(line);
  return lines;
}

function formatPdfMoney(value) {
  const amount = Number(value || 0).toFixed(2);
  return amount.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function formatPdfDate(value) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
}

function pdfEscape(value) {
  return String(value || "")
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function minimalPdf(pageContent, options) {
  const width = options?.width || 612;
  const height = options?.height || 792;
  const pages = Array.isArray(pageContent) ? pageContent : [pageContent];
  const firstFontObjectId = 3 + pages.length;
  const firstContentObjectId = firstFontObjectId + 2;
  const pageObjectIds = pages.map(function (_, index) {
    return 3 + index;
  });
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [" + pageObjectIds.map(function (id) {
      return id + " 0 R";
    }).join(" ") + "] /Count " + pages.length + " >>"
  ];
  pages.forEach(function (_, index) {
    const contentObjectId = firstContentObjectId + index;
    objects.push(
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + width + " " + height + "] /Resources << /Font << /F1 " +
      firstFontObjectId + " 0 R /F2 " + (firstFontObjectId + 1) +
      " 0 R >> >> /Contents " + contentObjectId + " 0 R >>"
    );
  });
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>");
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold >>");
  pages.forEach(function (content) {
    objects.push(
      "<< /Length " + Buffer.byteLength(content, "binary") + " >>\nstream\n" + content + "\nendstream"
    );
  });
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach(function (object, index) {
    offsets.push(Buffer.byteLength(pdf, "binary"));
    pdf += (index + 1) + " 0 obj\n" + object + "\nendobj\n";
  });
  const xrefOffset = Buffer.byteLength(pdf, "binary");
  pdf += "xref\n0 " + (objects.length + 1) + "\n0000000000 65535 f \n";
  offsets.slice(1).forEach(function (offset) {
    pdf += String(offset).padStart(10, "0") + " 00000 n \n";
  });
  pdf += "trailer\n<< /Size " + (objects.length + 1) + " /Root 1 0 R >>\nstartxref\n" + xrefOffset + "\n%%EOF";
  return pdf;
}

module.exports = {
  calculateReceiptCostBreakdown,
  calculateTotalOrderValue,
  normalizePurchaseOrderItem,
  validatePurchaseOrderVariants,
  summarizeSupplierResolutions,
  cancelPurchaseOrder,
  cancelRemainingPurchaseOrderItems,
  createPurchaseOrder,
  downloadPurchaseOrderPdf,
  downloadSupplierPurchaseOrderPdf,
  duplicatePurchaseOrder,
  getPurchaseOrder,
  getPurchaseOrderReceiptDraft,
  listPurchaseOrders,
  receivePurchaseOrder,
  savePurchaseOrderReceiptDraft,
  sendPurchaseOrderEmail,
  updatePurchaseOrder
};
