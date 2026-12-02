const { randomBytes } = require("node:crypto");
const pool = require("../config/database");
const {
  ensureInventoryBatchTables,
  ensureInventoryAlertDispositionTables,
  ensureInventoryHistoryTable,
  ensureManualPurchaseTables,
  ensurePurchaseOrderTables,
  ensureStockAdjustmentsTable,
  ensureSupplierReturnClaimTables
} = require("./databaseSchemaService");
const {
  lockStoreStock,
  lockVariantStock,
  setStoreStock,
  setVariantStoreStock
} = require("./productStockService");
const { recordInventoryBatch } = require("./inventoryBatchService");
const { nullableDate, nullableNumber, nullablePositiveInteger, nullableText } = require("../utils/dataHelpers");
const { httpError } = require("../utils/httpError");
const { accessibleStoreIds, hasAllBranchAccess } = require("../utils/storeAccess");
const { assertActiveBranch } = require("../utils/branchStatus");

function dateOnly(value) {
  if (!value) return null;
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
}

function supplierReturnRemark(claim, refundAmount) {
  const quantity = Number(claim.quantity);
  const unit = String(claim.stock_unit || "pcs").toLowerCase() === "pcs" && quantity === 1
    ? "pc"
    : String(claim.stock_unit || "pcs");
  const remark = quantity + " " + unit + " of " + String(claim.item_name || "item") +
    " returned to supplier (" + String(claim.issue_type || "item").replace(/_/g, " ") + ").";
  const refundRemark = refundAmount === null || refundAmount === undefined
    ? ""
    : " Supplier refund/credit received: PHP " + Number(refundAmount).toFixed(2) + ".";
  return remark + refundRemark + " Claim " + claim.claim_number + ".";
}

async function updateCompletedReturnRemark(connection, claim) {
  if (claim.status !== "refunded" || !claim.batch_id) return;
  const remark = supplierReturnRemark(claim, claim.refund_amount);
  const returnReference = claim.claim_number + "-RETURN";
  await connection.execute(
    "UPDATE inventory_history SET notes = ? WHERE reference = ? AND store_id = ?",
    [remark, returnReference, claim.store_id]
  );
  await connection.execute(
    "UPDATE stock_adjustments SET notes = ? WHERE reference = ? AND store_id = ?",
    [remark, returnReference, claim.store_id]
  );
}

function assertStoreAccess(user, storeId) {
  if (!hasAllBranchAccess(user) && !accessibleStoreIds(user).includes(Number(storeId))) {
    throw httpError(403, "Unauthorized access");
  }
}

function normalizeClaim(row) {
  return {
    id: Number(row.id),
    claimNumber: row.claim_number,
    returnGroupId: row.return_group_id || "RET-" + String(row.id).padStart(8, "0"),
    sourceType: row.source_type,
    sourceId: row.source_id,
    purchaseReference: row.purchase_reference,
    supplierName: row.supplier_name,
    storeId: Number(row.store_id),
    storeName: row.store_name,
    productId: row.product_id === null ? null : Number(row.product_id),
    variantId: row.variant_id === null ? null : Number(row.variant_id),
    batchId: row.batch_id === null ? null : Number(row.batch_id),
    itemName: row.item_name,
    stockUnit: row.stock_unit,
    issueType: row.issue_type,
    quantity: Number(row.quantity),
    unitCost: Number(row.unit_cost),
    estimatedValue: Number((Number(row.quantity) * Number(row.unit_cost)).toFixed(2)),
    status: row.status,
    refundAmount: row.refund_amount === null ? null : Number(row.refund_amount),
    refundDate: dateOnly(row.refund_date),
    replacementQuantity: row.replacement_quantity === null ? null : Number(row.replacement_quantity),
    replacementAppliedQuantity: Number(row.replacement_applied_quantity || 0),
    replacementUnitCost: row.replacement_unit_cost === null ? null : Number(row.replacement_unit_cost),
    replacementBatchId: row.replacement_batch_id === null ? null : Number(row.replacement_batch_id),
    replacementReceivedDate: dateOnly(row.replacement_received_date),
    replacementExpiryDate: dateOnly(row.replacement_expiry_date),
    responseCompletedAt: row.response_completed_at,
    supplierReference: row.supplier_reference,
    notes: row.notes,
    createdBy: row.created_by_name,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

async function listSupplierReturnClaims(user) {
  await ensureSupplierReturnClaimTables();
  const storeIds = user ? accessibleStoreIds(user) : [];
  if (user && !hasAllBranchAccess(user) && !storeIds.length) return [];
  const filters = [];
  const params = [];
  if (storeIds.length) {
    filters.push("store_id IN (?)");
    params.push(storeIds);
  }
  const [rows] = await pool.query(
    `    SELECT id, claim_number, return_group_id, source_type, source_id, purchase_reference, supplier_name,
            store_id, store_name, product_id, variant_id, batch_id, item_name, stock_unit,
            issue_type, quantity, unit_cost, status, refund_amount, refund_date,
            replacement_quantity, replacement_applied_quantity, replacement_unit_cost, replacement_batch_id,
            replacement_received_date, replacement_expiry_date, response_completed_at,
            supplier_reference, notes, created_by_name, created_at, updated_at
     FROM supplier_return_claims
     ${filters.length ? "WHERE " + filters.join(" AND ") : ""}
     ORDER BY updated_at DESC, id DESC`,
    params
  );
  const claims = rows.map(normalizeClaim);
  return claims;
}

async function resolveMissingSource(connection, sourceId) {
  const value = String(sourceId || "");
  const parts = value.match(/^(report|item):(\d+)$/);
  if (!parts) throw httpError(400, "Select a valid missing supplier report.");
  if (parts[1] === "report") {
    const [rows] = await connection.execute(
      `SELECT purchase_order_missing_reports.id AS source_id,
              CONCAT('report:', purchase_order_missing_reports.id) AS source_key,
              purchase_orders.order_number AS purchase_reference,
              purchase_orders.supplier_name, purchase_orders.store_id,
              COALESCE(stores.name, purchase_orders.store_name) AS store_name,
              purchase_order_items.product_id,
              purchase_order_items.variant_id,
              CASE
                WHEN product_variants.variant_name IS NOT NULL
                  THEN CONCAT(COALESCE(products.name, purchase_order_items.item_name), ' - ', product_variants.variant_name)
                ELSE COALESCE(products.name, purchase_order_items.item_name)
              END AS item_name,
              COALESCE(products.stock_unit, 'pcs') AS stock_unit,
              purchase_order_missing_reports.quantity,
              purchase_order_missing_reports.unit_cost
       FROM purchase_order_missing_reports
       JOIN purchase_orders ON purchase_orders.id = purchase_order_missing_reports.purchase_order_id
       JOIN purchase_order_items ON purchase_order_items.id = purchase_order_missing_reports.purchase_order_item_id
       LEFT JOIN products ON products.id = purchase_order_items.product_id
       LEFT JOIN product_variants ON product_variants.id = purchase_order_items.variant_id
       LEFT JOIN stores ON stores.id = purchase_orders.store_id
       WHERE purchase_order_missing_reports.id = ? AND purchase_order_missing_reports.quantity > 0
       FOR UPDATE`,
      [Number(parts[2])]
    );
    return rows[0] || null;
  }
  const [rows] = await connection.execute(
    `SELECT purchase_order_items.id AS source_id,
            CONCAT('item:', purchase_order_items.id) AS source_key,
            purchase_orders.order_number AS purchase_reference,
            purchase_orders.supplier_name, purchase_orders.store_id,
            COALESCE(stores.name, purchase_orders.store_name) AS store_name,
            purchase_order_items.product_id,
            purchase_order_items.variant_id,
            CASE
              WHEN product_variants.variant_name IS NOT NULL
                THEN CONCAT(COALESCE(products.name, purchase_order_items.item_name), ' - ', product_variants.variant_name)
              ELSE purchase_order_items.item_name
            END AS item_name,
            COALESCE(products.stock_unit, 'pcs') AS stock_unit,
            purchase_order_items.missing_quantity AS quantity,
            purchase_order_items.purchase_cost AS unit_cost
     FROM purchase_order_items
     JOIN purchase_orders ON purchase_orders.id = purchase_order_items.purchase_order_id
     LEFT JOIN products ON products.id = purchase_order_items.product_id
     LEFT JOIN product_variants ON product_variants.id = purchase_order_items.variant_id
     LEFT JOIN stores ON stores.id = purchase_orders.store_id
     WHERE purchase_order_items.id = ?
       AND purchase_order_items.missing_quantity > 0
       AND NOT EXISTS (
         SELECT 1 FROM purchase_order_missing_reports
         WHERE purchase_order_missing_reports.purchase_order_item_id = purchase_order_items.id
       )
     FOR UPDATE`,
    [Number(parts[2])]
  );
  return rows[0] || null;
}

async function resolveSupplierReturnVariantId(connection, claim) {
  const savedVariantId = nullablePositiveInteger(claim.variant_id);
  if (savedVariantId) return savedVariantId;
  if (claim.batch_id) {
    const [batchRows] = await connection.execute(
      `SELECT variant_id
       FROM inventory_batches
       WHERE id = ? AND product_id = ? AND store_id = ?
       LIMIT 1
       FOR UPDATE`,
      [claim.batch_id, claim.product_id, claim.store_id]
    );
    const batchVariantId = nullablePositiveInteger(batchRows[0] && batchRows[0].variant_id);
    if (batchVariantId) return batchVariantId;
  }
  if (claim.source_type === "purchase_order_missing") {
    const source = await resolveMissingSource(connection, claim.source_id);
    return nullablePositiveInteger(source && source.variant_id);
  }
  return null;
}

async function createSupplierReturnClaim(input, user) {
  await ensureSupplierReturnClaimTables();
  await ensureInventoryBatchTables();
  const sourceType = nullableText(input.sourceType || input.source_type);
  const sourceId = nullableText(input.sourceId || input.source_id);
  const issueType = nullableText(input.issueType || input.issue_type)?.toLowerCase();
  const quantity = nullableNumber(input.quantity);
  const supplierOverride = nullableText(input.supplierName || input.supplier_name);
  const requestedReturnGroupId = nullableText(input.returnGroupId || input.return_group_id);
  const supplierReference = nullableText(input.supplierReference || input.supplier_reference);
  const notes = nullableText(input.notes);
  if (!["purchase_order_batch", "manual_purchase_batch", "purchase_order_missing"].includes(sourceType)) {
    throw httpError(400, "Select a valid purchase source.");
  }
  if (!sourceId) throw httpError(400, "Select an item or batch for this claim.");
  if (!["damaged", "expired", "missing"].includes(issueType)) throw httpError(400, "Select a valid issue type.");
  if (quantity === null || quantity <= 0 || quantity > 999999999.999) throw httpError(400, "Enter a valid claim quantity.");
  if ((sourceType === "purchase_order_missing") !== (issueType === "missing")) {
    throw httpError(400, "Missing claims must use a supplier PO missing record; physical return claims must use a purchase batch.");
  }
  if (requestedReturnGroupId && !/^RET-[A-Za-z0-9-]{1,35}$/.test(requestedReturnGroupId)) {
    throw httpError(400, "Select a valid return record.");
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    let source;
    let batchId = null;
    let unitCost;
    let maximumQuantity;
    let sourceKey;
    if (sourceType === "purchase_order_missing") {
      source = await resolveMissingSource(connection, sourceId);
      if (!source) throw httpError(404, "The supplier missing record was not found.");
      sourceKey = source.source_key;
      unitCost = Number(source.unit_cost || 0);
      const [claimedRows] = await connection.execute(
        `SELECT COALESCE(SUM(quantity), 0) AS claimed
         FROM supplier_return_claims
         WHERE source_type = ? AND source_id = ? AND status <> 'rejected'`,
        [sourceType, sourceKey]
      );
      maximumQuantity = Number(source.quantity || 0) - Number(claimedRows[0].claimed || 0);
    } else {
      if (!["damaged", "expired"].includes(issueType)) throw httpError(400, "Select whether the batch is damaged or expired.");
      const [batchRows] = await connection.execute(
        `SELECT inventory_batches.id AS batch_id, inventory_batches.product_id,
                inventory_batches.variant_id,
                inventory_batches.store_id, inventory_batches.source_reference,
                inventory_batches.source_type, inventory_batches.quantity_remaining,
                inventory_batches.unit_cost,
                DATE_FORMAT(inventory_batches.expiration_date, '%Y-%m-%d') AS expiration_date,
                inventory_batches.stock_condition, inventory_batches.quantity_received,
                inventory_batches.received_at,
                CASE
                  WHEN product_variants.variant_name IS NOT NULL
                    THEN CONCAT(products.name, ' - ', product_variants.variant_name)
                  ELSE products.name
                END AS item_name,
                products.stock_unit, stores.name AS store_name,
                purchase_orders.supplier_name, manual_purchases.merchant_name
         FROM inventory_batches
         JOIN products ON products.id = inventory_batches.product_id
         LEFT JOIN product_variants ON product_variants.id = inventory_batches.variant_id
         JOIN stores ON stores.id = inventory_batches.store_id
         LEFT JOIN purchase_orders
           ON inventory_batches.source_type = 'supplier_purchase_order'
          AND purchase_orders.order_number = inventory_batches.source_reference
         LEFT JOIN manual_purchases
           ON inventory_batches.source_type = 'manual_purchase'
          AND manual_purchases.purchase_number = inventory_batches.source_reference
         WHERE inventory_batches.id = ?
           AND inventory_batches.source_type = ?
         FOR UPDATE`,
        [Number(sourceId), sourceType === "purchase_order_batch" ? "supplier_purchase_order" : "manual_purchase"]
      );
      source = batchRows[0];
      if (!source) throw httpError(404, "The selected purchase batch was not found.");
      if (issueType === "damaged" && sourceType === "purchase_order_batch" &&
          String(source.stock_condition || "").toLowerCase() !== "damaged") {
        throw httpError(400, "Select a batch recorded as damaged.");
      }
      if (issueType === "expired") {
        const expiryDate = String(source.expiration_date || "").slice(0, 10);
        const [dateRows] = await connection.execute("SELECT DATE_FORMAT(CURRENT_DATE, '%Y-%m-%d') AS today");
        if (!expiryDate || expiryDate >= String(dateRows[0].today)) throw httpError(400, "Select a batch that is already expired.");
        if (String(source.stock_condition || "").toLowerCase() === "damaged") {
          throw httpError(400, "Record a damaged and expired batch as Damaged.");
        }
      }
      sourceKey = String(source.batch_id);
      batchId = Number(source.batch_id);
      unitCost = Number(source.unit_cost || 0);
      const [claimedRows] = await connection.execute(
        `SELECT COALESCE(SUM(quantity), 0) AS claimed
         FROM supplier_return_claims
         WHERE source_type = ? AND source_id = ? AND status = 'pending'`,
        [sourceType, sourceKey]
      );
      maximumQuantity = Number(source.quantity_remaining || 0) - Number(claimedRows[0].claimed || 0);
    }
    if (quantity > maximumQuantity) {
      throw httpError(400, "Claim quantity exceeds the unclaimed quantity available for this purchase record.");
    }
    assertStoreAccess(user, source.store_id);
    await assertActiveBranch(source.store_id, { connection });
    const supplierName = supplierOverride || source.supplier_name || source.merchant_name;
    if (!supplierName) throw httpError(400, "Enter the supplier or merchant name.");
    if (sourceType === "purchase_order_missing" && !supplierName) {
      throw httpError(400, "Enter the supplier name for this missing-item claim.");
    }
    if (requestedReturnGroupId) {
      const [groupRows] = await connection.execute(
        `SELECT store_id, supplier_name, status
         FROM supplier_return_claims
         WHERE return_group_id = ?
         LIMIT 1
         FOR UPDATE`,
        [requestedReturnGroupId]
      );
      const existingGroup = groupRows[0];
      if (!existingGroup ||
          Number(existingGroup.store_id) !== Number(source.store_id) ||
          String(existingGroup.supplier_name).trim().toLowerCase() !== String(supplierName).trim().toLowerCase() ||
          existingGroup.status !== "pending") {
        throw httpError(409, "Items can only be added to an existing pending return for the same supplier and branch.");
      }
    }
    const employeeName = nullableText(user && (user.fullName || user.full_name || user.username)) || "System";
    const employeeId = nullablePositiveInteger(user && user.id);
    if (issueType === "damaged" && sourceType === "manual_purchase_batch" &&
        String(source.stock_condition || "").toLowerCase() !== "damaged") {
      const damagedBatchId = await recordInventoryBatch(connection, {
        productId: source.product_id,
        variantId: source.variant_id || null,
        storeId: source.store_id,
        quantity,
        unitCost,
        expirationDate: source.expiration_date,
        stockCondition: "damaged",
        sourceType: "manual_purchase",
        sourceReference: source.source_reference,
        receivedAt: source.received_at
      });
      const [reclassResult] = await connection.execute(
        `UPDATE inventory_batches
         SET quantity_received = GREATEST(0, quantity_received - ?),
             quantity_remaining = quantity_remaining - ?,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND quantity_remaining >= ?`,
        [quantity, quantity, source.batch_id, quantity]
      );
      if (Number(reclassResult.affectedRows || 0) !== 1) {
        throw httpError(409, "The manual-purchase batch changed before the damaged quantity could be quarantined.");
      }
      sourceKey = String(damagedBatchId);
      batchId = damagedBatchId;
    }
    const temporaryNumber = "RC-PENDING-" + randomBytes(8).toString("hex");
    const [result] = await connection.execute(
      `INSERT INTO supplier_return_claims
       (claim_number, return_group_id, source_type, source_id, purchase_reference, supplier_name, store_id,
        store_name, product_id, variant_id, batch_id, item_name, stock_unit, issue_type, quantity,
        unit_cost, supplier_reference, notes, created_by_user_id, created_by_name)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        temporaryNumber, requestedReturnGroupId, sourceType, sourceKey, source.purchase_reference || source.source_reference || "Supplier purchase",
        supplierName, Number(source.store_id), source.store_name || "Store",
        source.product_id || null, source.variant_id || null, batchId, source.item_name, source.stock_unit || "pcs",
        issueType, quantity, unitCost, supplierReference, notes, employeeId, employeeName
      ]
    );
    const claimNumber = "RC-" + String(result.insertId).padStart(8, "0");
    const returnGroupId = requestedReturnGroupId || "RET-" + String(result.insertId).padStart(8, "0");
    await connection.execute(
      "UPDATE supplier_return_claims SET claim_number = ?, return_group_id = ? WHERE id = ?",
      [claimNumber, returnGroupId, result.insertId]
    );
    await connection.commit();
    return { id: Number(result.insertId), claimNumber, returnGroupId, message: "Supplier return/claim recorded as pending." };
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

async function updateSupplierReturnClaim(id, input, user) {
  await ensureSupplierReturnClaimTables();
  await ensureInventoryBatchTables();
  await ensureInventoryHistoryTable();
  await ensureStockAdjustmentsTable();
  const claimId = nullablePositiveInteger(id);
  const nextStatus = nullableText(input.status)?.toLowerCase();
  if (nextStatus === "refunded") await ensureInventoryAlertDispositionTables();
  const refundAmount = input.refundAmount === undefined || input.refundAmount === null || input.refundAmount === ""
    ? null
    : nullableNumber(input.refundAmount);
  const refundDate = input.refundDate ? nullableDate(input.refundDate) : null;
  const replacementQuantity = input.replacementQuantity === undefined || input.replacementQuantity === null || input.replacementQuantity === ""
    ? null
    : nullableNumber(input.replacementQuantity);
  const replacementUnitCost = input.replacementUnitCost === undefined || input.replacementUnitCost === null || input.replacementUnitCost === ""
    ? null
    : nullableNumber(input.replacementUnitCost);
  const replacementExpiryDate = input.replacementExpiryDate ? nullableDate(input.replacementExpiryDate) : null;
  const editedQuantity = input.quantity === undefined || input.quantity === null || input.quantity === ""
    ? null
    : nullableNumber(input.quantity);
  const supplierReference = nullableText(input.supplierReference);
  const notes = nullableText(input.notes);
  let replacementBatchId = null;
  let recordedReplacementCost = null;
  let recordedReplacementQuantity = null;
  let replacementReceivedDate = null;
  let recordedStatus = nextStatus;
  if (!claimId) throw httpError(400, "Valid claim id is required.");
  if (!["edit", "returned", "refunded", "replaced", "rejected"].includes(nextStatus)) {
    throw httpError(400, "Select a valid claim status.");
  }
  if (input.refundAmount !== undefined && input.refundAmount !== null && input.refundAmount !== "" &&
    (refundAmount === null || refundAmount < 0 || refundAmount > 9999999999.99)) {
    throw httpError(400, "Enter a valid supplier refund or credit amount.");
  }
  if (input.refundDate && !refundDate) throw httpError(400, "Enter a valid refund date.");
  if (input.replacementExpiryDate && !replacementExpiryDate) throw httpError(400, "Enter a valid replacement expiry date.");
  if (input.replacementUnitCost !== undefined && input.replacementUnitCost !== null && input.replacementUnitCost !== "" &&
    (replacementUnitCost === null || replacementUnitCost < 0 || replacementUnitCost > 99999999.99)) {
    throw httpError(400, "Enter a valid replacement unit cost.");
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute(
      "SELECT * FROM supplier_return_claims WHERE id = ? FOR UPDATE",
      [claimId]
    );
    const claim = rows[0];
    if (!claim) throw httpError(404, "Supplier claim was not found.");
    assertStoreAccess(user, claim.store_id);
    if (claim.response_completed_at) {
      throw httpError(409, "Supplier responses cannot be edited after receiving is completed.");
    }
    const missingClaim = claim.issue_type === "missing";
    if (nextStatus === "edit") {
      if (claim.status !== "pending") throw httpError(409, "Only pending return items can be edited.");
      if (editedQuantity === null || editedQuantity <= 0 || editedQuantity > 999999999.999) {
        throw httpError(400, "Enter a valid return quantity.");
      }
      if (missingClaim) {
        const source = await resolveMissingSource(connection, claim.source_id);
        if (!source) throw httpError(409, "The original missing-item source is no longer available.");
        const [claimedRows] = await connection.execute(
          `SELECT COALESCE(SUM(quantity), 0) AS claimed
           FROM supplier_return_claims
           WHERE source_type = ? AND source_id = ? AND id <> ? AND status <> 'rejected'`,
          [claim.source_type, claim.source_id, claimId]
        );
        if (editedQuantity + Number(claimedRows[0].claimed || 0) > Number(source.quantity || 0)) {
          throw httpError(409, "The edited quantity exceeds the remaining missing quantity available.");
        }
      } else {
        const [batchRows] = await connection.execute(
          `SELECT quantity_remaining
           FROM inventory_batches
           WHERE id = ? AND product_id = ? AND store_id = ?
           FOR UPDATE`,
          [claim.batch_id, claim.product_id, claim.store_id]
        );
        const batch = batchRows[0];
        if (!batch) throw httpError(409, "The original purchase batch is no longer available.");
        const [claimedRows] = await connection.execute(
          `SELECT COALESCE(SUM(quantity), 0) AS claimed
           FROM supplier_return_claims
           WHERE source_type = ? AND source_id = ? AND id <> ? AND status = 'pending'`,
          [claim.source_type, claim.source_id, claimId]
        );
        if (editedQuantity + Number(claimedRows[0].claimed || 0) > Number(batch.quantity_remaining || 0)) {
          throw httpError(409, "The edited quantity exceeds the remaining batch quantity available.");
        }
      }
      await connection.execute(
        `UPDATE supplier_return_claims
         SET quantity = ?, notes = COALESCE(?, notes), updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND status = 'pending'`,
        [editedQuantity, notes, claimId]
      );
      await connection.commit();
      return { message: "Pending return item updated.", status: claim.status };
    } else if (nextStatus === "returned") {
      if (missingClaim) throw httpError(400, "Missing items cannot be physically returned; record a refund or replacement instead.");
      if (claim.status !== "pending") throw httpError(409, "Only a pending claim can be marked returned.");
      const [productRows] = await connection.execute(
        "SELECT id, name, in_stock, cost, default_purchase_cost FROM products WHERE id = ? FOR UPDATE",
        [claim.product_id]
      );
      const product = productRows[0];
      if (!product || !claim.batch_id) throw httpError(409, "The stock batch for this return is no longer available.");
      const [batchRows] = await connection.execute(
        `SELECT quantity_remaining, unit_cost, stock_condition, variant_id,
                DATE_FORMAT(expiration_date, '%Y-%m-%d') AS expiration_date
         FROM inventory_batches
         WHERE id = ? AND product_id = ? AND store_id = ?
         FOR UPDATE`,
        [claim.batch_id, claim.product_id, claim.store_id]
      );
      const batch = batchRows[0];
      if (!batch || Number(batch.quantity_remaining) < Number(claim.quantity)) {
        throw httpError(409, "The batch no longer contains enough items for this supplier return.");
      }
      if (claim.issue_type === "damaged" && claim.source_type === "purchase_order_batch" &&
          String(batch.stock_condition || "").toLowerCase() !== "damaged") {
        throw httpError(409, "The selected batch is no longer recorded as damaged.");
      }
      if (claim.issue_type === "expired") {
        const [dateRows] = await connection.execute("SELECT DATE_FORMAT(CURRENT_DATE, '%Y-%m-%d') AS today");
        const expiryDate = String(batch.expiration_date || "").slice(0, 10);
        if (!expiryDate || expiryDate >= String(dateRows[0].today)) throw httpError(409, "The selected batch is no longer expired.");
      }
      const variantId = Number(batch.variant_id || claim.variant_id || 0) || null;
      const stock = variantId
        ? await lockVariantStock(connection, product, variantId, Number(claim.store_id))
        : await lockStoreStock(connection, product, Number(claim.store_id), false);
      if (!stock) throw httpError(409, "The selected variant is no longer available at this branch.");
      const stockAfter = Number((stock.inStock - Number(claim.quantity)).toFixed(3));
      if (stockAfter < 0) {
        throw httpError(409, variantId
          ? "The selected variant no longer has enough on-hand stock for this return."
          : "The branch no longer has enough on-hand stock for this return.");
      }
      if (variantId) {
        await setVariantStoreStock(
          connection, product, variantId, Number(claim.store_id), stockAfter, { batchId: Number(claim.batch_id) }
        );
      } else {
        await setStoreStock(connection, product, Number(claim.store_id), stockAfter, false, { batchId: Number(claim.batch_id) });
      }
      const reference = claim.claim_number + "-RETURN";
      const returnCost = Number(batch.unit_cost || claim.unit_cost || 0);
      await connection.execute(
        `INSERT INTO stock_adjustments
         (reference, product_id, variant_id, item_name, store_id, store_name, employee_id, employee_name, created_by,
          reason, quantity_adjustment, stock_before, stock_after, cost, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Return to Supplier', ?, ?, ?, ?, ?)`,
        [
          reference, claim.product_id, variantId, claim.item_name, claim.store_id, claim.store_name,
          nullablePositiveInteger(user && user.id), nullableText(user && (user.fullName || user.username)) || "System",
          nullableText(user && (user.fullName || user.username)) || "System",
          -Number(claim.quantity), stock.inStock, stockAfter, returnCost,
          supplierReturnRemark(claim)
        ]
      );
      await connection.execute(
        `INSERT INTO inventory_history
         (product_id, variant_id, item_name, store_id, store_name, employee_id, employee_name, created_by,
          reason, notes, stock_before, adjustment, stock_after, unit_cost, reference)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Return to Supplier', ?, ?, ?, ?, ?, ?)`,
        [
          claim.product_id, variantId, claim.item_name, claim.store_id, claim.store_name,
          nullablePositiveInteger(user && user.id), nullableText(user && (user.fullName || user.username)) || "System",
          nullableText(user && (user.fullName || user.username)) || "System",
          supplierReturnRemark(claim),
          stock.inStock, -Number(claim.quantity), stockAfter, returnCost, reference
        ]
      );
    } else if (nextStatus === "refunded") {
      if (Number(claim.replacement_quantity || 0) > 0) {
        throw httpError(409, "A claim with a partial replacement cannot be recorded as refunded.");
      }
      if (!missingClaim && !["returned", "refunded"].includes(claim.status)) {
        throw httpError(409, "Mark the items returned/shipped before recording the supplier refund or credit.");
      }
      if (missingClaim && !["pending", "refunded"].includes(claim.status)) {
        throw httpError(409, "Only a pending missing-item claim can be marked refunded.");
      }
      if (refundAmount === null) throw httpError(400, "Enter the confirmed refund or credit amount.");
      if (claim.issue_type === "damaged" &&
          ["purchase_order_batch", "manual_purchase_batch"].includes(claim.source_type) &&
          claim.batch_id) {
        const [batchRows] = await connection.execute(
          `SELECT quantity_remaining, stock_condition
           FROM inventory_batches
           WHERE id = ? AND product_id = ? AND store_id = ?
           FOR UPDATE`,
          [claim.batch_id, claim.product_id, claim.store_id]
        );
        const damagedBatch = batchRows[0];
        if (!damagedBatch || String(damagedBatch.stock_condition || "").toLowerCase() !== "damaged") {
          throw httpError(409, "The damaged batch is no longer available to sync with Inventory Alerts.");
        }
        const alertSourceType = claim.source_type === "manual_purchase_batch"
          ? "Manual Purchase Batches"
          : "Purchase Order Batches";
        await connection.execute(
          `UPDATE inventory_alert_damage_stock
           SET quantity_remaining = ?, updated_at = CURRENT_TIMESTAMP
           WHERE source_type = ? AND source_id = ? AND store_id = ?`,
          [Number(damagedBatch.quantity_remaining || 0), alertSourceType, claim.batch_id, claim.store_id]
        );
      }
    } else if (nextStatus === "replaced") {
      const editingStagedReplacement = Boolean(input.editReplacement) && !claim.response_completed_at;
      if (!["pending", "returned"].includes(claim.status) && !editingStagedReplacement) {
        throw httpError(409, "This claim can no longer be marked replaced.");
      }
      if (!missingClaim && !["returned", "replaced"].includes(claim.status)) {
        throw httpError(409, "Mark this item returned/shipped before recording its replacement.");
      }
      const previouslyReceivedQuantity = Number(claim.replacement_quantity || 0);
      const maximumQuantity = editingStagedReplacement
        ? Number(claim.quantity)
        : Number((Number(claim.quantity) - previouslyReceivedQuantity).toFixed(3));
      if (replacementQuantity === null || replacementQuantity <= 0 || replacementQuantity > maximumQuantity + 0.0001) {
        throw httpError(400, "Replacement quantity must be greater than zero and cannot exceed the " +
          (editingStagedReplacement ? "return quantity." : "remaining return quantity."));
      }
      const actualReplacementCost = replacementUnitCost === null ? Number(claim.unit_cost || 0) : replacementUnitCost;
      const [productRows] = await connection.execute(
        "SELECT id, name, in_stock, cost, default_purchase_cost FROM products WHERE id = ? FOR UPDATE",
        [claim.product_id]
      );
      if (!productRows[0]) throw httpError(409, "The replacement product is no longer available.");
      replacementReceivedDate = input.replacementReceivedDate ? nullableDate(input.replacementReceivedDate) : null;
      if (input.replacementReceivedDate && !replacementReceivedDate) throw httpError(400, "Enter a valid replacement received date.");
      recordedReplacementCost = actualReplacementCost;
      recordedReplacementQuantity = editingStagedReplacement
        ? Number(replacementQuantity.toFixed(3))
        : Number((previouslyReceivedQuantity + replacementQuantity).toFixed(3));
      recordedStatus = recordedReplacementQuantity + 0.0001 >= Number(claim.quantity)
        ? "replaced"
        : "returned";
    } else if (nextStatus === "rejected") {
      if (!["pending", "returned"].includes(claim.status)) {
        throw httpError(409, "This claim can no longer be rejected.");
      }
      if (Number(claim.replacement_quantity || 0) > 0) {
        throw httpError(409, "A claim with a partial replacement cannot be rejected.");
      }
    }
    await connection.execute(
      `UPDATE supplier_return_claims
       SET status = ?,
           refund_amount = CASE WHEN ? = 'refunded' THEN ? ELSE refund_amount END,
           refund_date = CASE WHEN ? = 'refunded' THEN COALESCE(?, CURRENT_DATE) ELSE refund_date END,
           replacement_quantity = CASE WHEN ? = 'replaced' THEN ? ELSE replacement_quantity END,
           replacement_expiry_date = CASE WHEN ? = 'replaced' THEN ? ELSE replacement_expiry_date END,
           replacement_unit_cost = CASE WHEN ? = 'replaced' THEN ? ELSE replacement_unit_cost END,
           replacement_batch_id = CASE WHEN ? = 'replaced' THEN COALESCE(?, replacement_batch_id) ELSE replacement_batch_id END,
           replacement_received_date = CASE WHEN ? = 'replaced' THEN COALESCE(?, CURRENT_DATE) ELSE replacement_received_date END,
           supplier_reference = COALESCE(?, supplier_reference),
           notes = COALESCE(?, notes),
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [
        recordedStatus, nextStatus, refundAmount, nextStatus, refundDate,
        nextStatus, recordedReplacementQuantity, nextStatus, replacementExpiryDate, nextStatus, recordedReplacementCost,
        nextStatus, replacementBatchId, nextStatus, replacementReceivedDate,
        supplierReference, notes, claimId
      ]
    );
    const [updatedRows] = await connection.execute(
      "SELECT refund_amount FROM supplier_return_claims WHERE id = ?",
      [claimId]
    );
    await connection.commit();
    return {
      message: "Supplier claim status updated.",
      status: recordedStatus,
      refundAmount: nextStatus === "refunded" && updatedRows[0]
        ? Number(updatedRows[0].refund_amount)
        : null,
      replacementQuantity: recordedReplacementQuantity
    };
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

async function completeSupplierReturnGroup(id, user) {
  await ensureSupplierReturnClaimTables();
  await ensureInventoryBatchTables();
  await ensureInventoryHistoryTable();
  const returnId = nullableText(id);
  if (!returnId) throw httpError(400, "A valid return ID is required.");
  const legacyMatch = returnId.match(/^RET-(\d+)$/i);
  const legacyClaimId = legacyMatch ? Number(legacyMatch[1]) : 0;
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [claims] = await connection.execute(
      `SELECT * FROM supplier_return_claims
       WHERE return_group_id = ? OR (return_group_id IS NULL AND id = ?)
       ORDER BY id ASC
       FOR UPDATE`,
      [returnId, legacyClaimId]
    );
    if (!claims.length) throw httpError(404, "Supplier return was not found.");
    claims.forEach(function (claim) {
      assertStoreAccess(user, claim.store_id);
    });
    const allCompleted = claims.every(function (claim) { return Boolean(claim.response_completed_at); });
    if (allCompleted) {
      for (const claim of claims) {
        await updateCompletedReturnRemark(connection, claim);
      }
      await connection.commit();
      return { message: "Supplier receiving was already completed.", completed: true };
    }
    const incompleteClaims = claims.filter(function (claim) {
      if (claim.status === "rejected") return false;
      if (claim.status === "refunded") {
        const expectedRefund = Math.round(Number(claim.quantity || 0) * Number(claim.unit_cost || 0) * 100) / 100;
        return claim.refund_amount === null ||
          Number(claim.refund_amount) + 0.005 < expectedRefund;
      }
      if (claim.status === "replaced") {
        return Number(claim.replacement_quantity || 0) + 0.0001 < Number(claim.quantity || 0);
      }
      return true;
    });
    if (incompleteClaims.length) {
      throw httpError(409, "Record a complete supplier outcome for every return item before completing receiving.");
    }

    for (const claim of claims) {
      if (claim.response_completed_at) continue;
      if (claim.status === "replaced" && Number(claim.replacement_quantity || 0) > 0) {
        const [productRows] = await connection.execute(
          "SELECT id, name, in_stock, cost, default_purchase_cost FROM products WHERE id = ? FOR UPDATE",
          [claim.product_id]
        );
        const product = productRows[0];
        if (!product) throw httpError(409, "The replacement product for " + claim.item_name + " is no longer available.");
        const replacementQuantity = Number(claim.replacement_quantity || 0);
        const appliedQuantity = Number(claim.replacement_applied_quantity || 0);
        const replacementCost = Number(claim.replacement_unit_cost ?? claim.unit_cost ?? 0);
        const quantityDifference = Number((replacementQuantity - appliedQuantity).toFixed(3));
        const variantId = await resolveSupplierReturnVariantId(connection, claim);
        if (quantityDifference > 0) {
          const stock = variantId
            ? await lockVariantStock(connection, product, variantId, Number(claim.store_id))
            : await lockStoreStock(connection, product, Number(claim.store_id), false);
          if (!stock) throw httpError(409, "The replacement stock record for " + claim.item_name + " is no longer available.");
          const stockAfter = Number((stock.inStock + quantityDifference).toFixed(3));
          const reference = claim.claim_number + "-REPLACEMENT-" + randomBytes(6).toString("hex");
          const stockOptions = {
            unitCost: replacementCost,
            expirationDate: claim.replacement_expiry_date || null,
            sourceType: "supplier_replacement",
            sourceReference: reference
          };
          if (variantId) {
            await setVariantStoreStock(
              connection, product, variantId, Number(claim.store_id), stockAfter,
              Object.assign({}, stockOptions, { variantId })
            );
          } else {
            await setStoreStock(connection, product, Number(claim.store_id), stockAfter, false, stockOptions);
          }
          const [batchRows] = await connection.execute(
            `SELECT id FROM inventory_batches
             WHERE product_id = ? AND store_id = ? AND source_type = 'supplier_replacement'
               AND source_reference = ? AND ${variantId ? "variant_id = ?" : "variant_id IS NULL"}
             ORDER BY id DESC LIMIT 1`,
            variantId
              ? [claim.product_id, claim.store_id, reference, variantId]
              : [claim.product_id, claim.store_id, reference]
          );
          const replacementBatchId = batchRows[0] ? Number(batchRows[0].id) : null;
          await connection.execute(
            "UPDATE supplier_return_claims SET replacement_batch_id = COALESCE(?, replacement_batch_id) WHERE id = ?",
            [replacementBatchId, claim.id]
          );
          const employeeId = nullablePositiveInteger(user && user.id);
          const employeeName = nullableText(user && (user.fullName || user.full_name || user.username)) || "System";
          await connection.execute(
            `INSERT INTO inventory_history
             (product_id, variant_id, item_name, store_id, store_name, employee_id, employee_name, created_by,
              reason, notes, stock_before, adjustment, stock_after, unit_cost, reference)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Supplier Replacement', ?, ?, ?, ?, ?, ?)` ,
            [
              claim.product_id, variantId, claim.item_name, claim.store_id, claim.store_name,
              employeeId, employeeName, employeeName,
              "Replacement received for supplier return " + claim.claim_number + ". " + String(claim.notes || ""),
              stock.inStock, quantityDifference, stockAfter, replacementCost, reference
            ]
          );
        } else if (quantityDifference < 0) {
          let quantityToRemove = Math.abs(quantityDifference);
          const [replacementBatches] = await connection.execute(
            `SELECT id, quantity_remaining, unit_cost
             FROM inventory_batches
             WHERE product_id = ? AND store_id = ? AND source_type = 'supplier_replacement'
               AND source_reference LIKE ? AND ${variantId ? "variant_id = ?" : "variant_id IS NULL"}
             ORDER BY received_at DESC, id DESC
             FOR UPDATE`,
            variantId
              ? [claim.product_id, claim.store_id, claim.claim_number + "-REPLACEMENT-%", variantId]
              : [claim.product_id, claim.store_id, claim.claim_number + "-REPLACEMENT-%"]
          );
          const availableQuantity = replacementBatches.reduce(function (sum, batch) {
            return sum + Number(batch.quantity_remaining || 0);
          }, 0);
          if (availableQuantity + 0.0001 < quantityToRemove) {
            throw httpError(409, "The replacement quantity cannot be reduced because some of those items are no longer in stock.");
          }
          const stock = variantId
            ? await lockVariantStock(connection, product, variantId, Number(claim.store_id))
            : await lockStoreStock(connection, product, Number(claim.store_id), false);
          if (!stock) throw httpError(409, "The replacement stock record for " + claim.item_name + " is no longer available.");
          let stockAfter = stock.inStock;
          for (const batch of replacementBatches) {
            if (!quantityToRemove) break;
            const take = Math.min(Number(batch.quantity_remaining || 0), quantityToRemove);
            if (!take) continue;
            stockAfter = Number((stockAfter - take).toFixed(3));
            const stockOptions = { batchId: Number(batch.id) };
            if (variantId) {
              await setVariantStoreStock(
                connection, product, variantId, Number(claim.store_id), stockAfter,
                Object.assign({}, stockOptions, { variantId })
              );
            } else {
              await setStoreStock(connection, product, Number(claim.store_id), stockAfter, false, stockOptions);
            }
            quantityToRemove = Number((quantityToRemove - take).toFixed(3));
          }
          const employeeId = nullablePositiveInteger(user && user.id);
          const employeeName = nullableText(user && (user.fullName || user.full_name || user.username)) || "System";
          await connection.execute(
            `INSERT INTO inventory_history
             (product_id, variant_id, item_name, store_id, store_name, employee_id, employee_name, created_by,
              reason, notes, stock_before, adjustment, stock_after, unit_cost, reference)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Supplier Replacement Edit', ?, ?, ?, ?, ?, ?)` ,
            [
              claim.product_id, variantId, claim.item_name, claim.store_id, claim.store_name,
              employeeId, employeeName, employeeName,
              "Replacement quantity corrected for supplier return " + claim.claim_number + ". " + String(claim.notes || ""),
              stock.inStock, quantityDifference, stockAfter, replacementCost,
              claim.claim_number + "-REPLACEMENT-EDIT-" + randomBytes(6).toString("hex")
            ]
          );
        }
        await connection.execute(
          "UPDATE supplier_return_claims SET replacement_applied_quantity = ? WHERE id = ?",
          [replacementQuantity, claim.id]
        );
      }
      await connection.execute(
        "UPDATE supplier_return_claims SET response_completed_at = CURRENT_TIMESTAMP WHERE id = ?",
        [claim.id]
      );
      await updateCompletedReturnRemark(connection, claim);
    }
    await connection.commit();
    return { message: "Supplier receiving completed.", completed: true };
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

module.exports = {
  completeSupplierReturnGroup,
  createSupplierReturnClaim,
  listSupplierReturnClaims,
  updateSupplierReturnClaim
};
