const fs = require("node:fs/promises");
const path = require("node:path");
const pool = require("../config/database");
const { ensureTransferOrderTables } = require("./databaseSchemaService");
const {
  intNumber,
  nullableDate,
  nullablePositiveInteger,
  nullableText
} = require("../utils/dataHelpers");
const { httpError } = require("../utils/httpError");
const objectStorage = require("./objectStorageService");
const { accessibleStoreIds, hasAllBranchAccess, isRestrictedUser, noStoreAccess } = require("../utils/storeAccess");
const { assertActiveBranch } = require("../utils/branchStatus");
const {
  ensureBranchProductRegistration,
  lockVariantStock,
  setVariantStoreStock,
  syncProductStockTotal
} = require("./productStockService");
const { consumeInventoryBatches, ensureInventoryBatches, recordInventoryBatch } = require("./inventoryBatchService");
const { getEffectiveItemCost } = require("./inventoryCostService");
const { getStoreConfiguration } = require("./storeConfigurationService");
const { notifyTransferOrderSaved, notifyTransferOrderStatusChanged, queueNotification, syncLowStockNotifications } = require("./notificationService");

const TRANSFER_EVIDENCE_TYPES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp"
};
const MAX_TRANSFER_EVIDENCE_BYTES = 5 * 1024 * 1024;
const MAX_TRANSFER_EVIDENCE_TOTAL_BYTES = 40 * 1024 * 1024;
const MAX_TRANSFER_EVIDENCE_FILES = 3;
const TRANSFER_RESOLUTIONS = new Set([
  "write_off",
  "return_to_source",
  "courier_claim",
  "charge_responsible"
]);
const RECEIVABLE_TRANSFER_STATUSES = new Set(["approved", "partially_received"]);
const CLOSED_TRANSFER_STATUSES = new Set([
  "created",
  "completed",
  "completed_with_issues",
  "resolved",
  "rejected",
  "cancelled"
]);

function mapTransferOrderRow(row) {
  const sourceStoreId = row.source_store_id === null ? null : Number(row.source_store_id);
  const destinationStoreId = row.destination_store_id === null ? null : Number(row.destination_store_id);
  const totalQuantity = Number(row.total_quantity || 0);
  const receivedQuantity = Number(row.received_quantity || 0);
  const damagedQuantity = Number(row.damaged_quantity || 0);
  const missingQuantity = Number(row.missing_quantity || 0);
  const accountedQuantity = receivedQuantity + damagedQuantity + missingQuantity;
  const totalReceivedQuantity = receivedQuantity + damagedQuantity;
  return {
    id: row.id,
    orderNumber: row.order_number,
    reference: row.order_number,
    transferRequestId: row.transfer_request_id == null ? null : Number(row.transfer_request_id),
    referenceRequestNumber: row.reference_request_number || "",
    sourceStoreId,
    sourceBranchId: sourceStoreId,
    source_branch_id: sourceStoreId,
    sourceStore: row.source_store_name || "Unknown source",
    sourceBranch: row.source_store_name || "Unknown source",
    source_store_name: row.source_store_name || "Unknown source",
    destinationStoreId,
    destinationBranchId: destinationStoreId,
    destination_branch_id: destinationStoreId,
    destinationStore: row.destination_store_name || "Unknown destination",
    destinationBranch: row.destination_store_name || "Unknown destination",
    destination_store_name: row.destination_store_name || "Unknown destination",
    transferDate: row.transfer_date,
    notes: row.notes || "",
    status: row.status,
    statusLabel: statusLabel(row.status),
    sourceDeducted: Boolean(row.source_deducted),
    createdBy: row.created_by || "System",
    itemCount: Number(row.item_count || 0),
    totalQuantity,
    receivedQuantity,
    goodQuantity: receivedQuantity,
    damagedQuantity,
    missingQuantity,
    totalReceivedQuantity,
    accountedQuantity,
    issueQuantity: damagedQuantity + missingQuantity,
    hasIssues: damagedQuantity + missingQuantity > 0,
    remainingQuantity: Math.max(0, totalQuantity - accountedQuantity),
    createdAt: row.created_at,
    receivedBy: row.received_by || "",
    receivedDate: row.received_date || null,
    accessRole: row.access_role || "",
    canReceive: Boolean(row.can_receive)
  };
}

function mapTransferItemPricing(row) {
  const price = nullableTransferMoney(row.item_price);
  const cost = nullableTransferMoney(row.item_cost);
  return {
    price,
    cost,
    margin: price === null || cost === null
      ? null
      : (Math.round(price * 100) - Math.round(cost * 100)) / 100
  };
}

function nullableTransferMoney(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function nullableTransferDate(value) {
  if (!value) return null;
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
}

function normalizeTransferItem(item) {
  const productId = nullablePositiveInteger(item.productId || item.product_id || item.itemId || item.item_id || item.id);
  const variantId = nullablePositiveInteger(item.variantId || item.variant_id);
  const quantity = intNumber(item.quantity || item.transferQuantity || item.transfer_quantity);
  if (!productId || quantity <= 0) return null;
  return { productId, variantId, quantity };
}

function stockNumber(value) {
  const number = Number(value || 0);
  if (!Number.isFinite(number)) return 0;
  return Math.max(0, Math.round(number * 1000) / 1000);
}

function normalizeTransferOrder(body) {
  const rawStatus = nullableText(body.status);
  return {
    sourceStoreId: nullablePositiveInteger(body.sourceStoreId || body.source_store_id || body.sourceBranchId || body.source_branch_id || body.sourceStore || body.source_store),
    destinationStoreId: nullablePositiveInteger(body.destinationStoreId || body.destination_store_id || body.destinationBranchId || body.destination_branch_id || body.destinationStore || body.destination_store),
    transferDate: nullableDate(body.transferDate || body.transfer_date),
    notes: nullableText(body.notes),
    status: normalizeTransferStatus(rawStatus),
    createdBy: nullableText(body.createdBy || body.created_by),
    items: Array.isArray(body.items) ? body.items.map(normalizeTransferItem).filter(Boolean) : []
  };
}

function normalizeTransferStatus(status) {
  const value = String(status || "").trim().toLowerCase().replace(/\s+/g, "_");
  if (["draft", "pending_approval", "approved", "partially_received", "completed", "completed_with_issues", "resolved", "rejected", "cancelled"].includes(value)) return value;
  if (value === "pending") return "pending_approval";
  if (value === "in_transit") return "approved";
  if (value === "received") return "completed";
  return "pending_approval";
}

function statusLabel(status) {
  const value = String(status || "");
  if (value === "created" || value === "completed") return "Completed";
  if (value === "pending_approval") return "Pending";
  if (value === "approved") return "In Transit";
  if (value === "partially_received") return "Partially Received";
  if (value === "completed_with_issues") return "Completed with Issues";
  if (value === "resolved") return "Issues Resolved";
  return value.split("_").map(function (part) {
    return part ? part.charAt(0).toUpperCase() + part.slice(1) : "";
  }).join(" ") || "Pending Approval";
}

function userStoreIds(user) {
  return accessibleStoreIds(user);
}

async function hydrateTransferUser(user) {
  if (!user || !isRestrictedUser(user) || accessibleStoreIds(user).length) return user;
  const userId = nullablePositiveInteger(user.id);
  if (!userId) return user;
  const [rows] = await pool.execute(
    `SELECT users.available_all_stores,
            GROUP_CONCAT(user_stores.store_id ORDER BY user_stores.store_id) AS store_ids
     FROM users
     LEFT JOIN user_stores ON user_stores.user_id = users.id
     WHERE users.id = ?
     GROUP BY users.id
     LIMIT 1`,
    [userId]
  );
  const row = rows[0];
  if (!row) return user;
  const storeIds = row.store_ids ? String(row.store_ids).split(",").map(Number).filter(Boolean) : [];
  const allBranchAccess = Number(row.available_all_stores || 0) === 1;
  return Object.assign({}, user, {
    availableAllStores: allBranchAccess,
    available_all_stores: allBranchAccess,
    allBranchAccess,
    all_branch_access: allBranchAccess,
    storeIds,
    store_ids: storeIds,
    accessibleBranches: storeIds,
    accessible_branches: storeIds,
    branchId: storeIds.length === 1 ? storeIds[0] : user.branchId || user.branch_id || null,
    branch_id: storeIds.length === 1 ? storeIds[0] : user.branch_id || user.branchId || null
  });
}

async function accessibleActiveTransferBranchCount(user, connection) {
  const allowedIds = Array.from(new Set(accessibleStoreIds(user || {}).map(Number).filter(function (id) {
    return Number.isInteger(id) && id > 0;
  })));
  if (!hasAllBranchAccess(user) && !allowedIds.length) return 0;

  const accessFilter = allowedIds.length ? " AND stores.id IN (?)" : "";
  const params = allowedIds.length ? [allowedIds] : [];
  const [rows] = await connection.query(
    `SELECT COUNT(*) AS branch_count
     FROM stores
     WHERE stores.is_active = 1
       AND LOWER(TRIM(stores.name)) NOT IN ('all stores', 'all branches')
       ${accessFilter}`,
    params
  );
  return Number(rows[0]?.branch_count || 0);
}

async function assertCanCreateTransferOrder(user, connection) {
  const branchCount = await accessibleActiveTransferBranchCount(user, connection);
  if (branchCount < 2) {
    throw httpError(403, "Transfer Orders can only be created by users with access to multiple branches.");
  }
}

function canAccessTransfer(order, user) {
  if (hasAllBranchAccess(user)) return true;
  if (noStoreAccess(user)) return false;
  const ids = userStoreIds(user);
  if (!ids.length) return false;
  return ids.includes(Number(order.source_store_id)) || ids.includes(Number(order.destination_store_id));
}

function canReceiveTransfer(order, user) {
  if (hasAllBranchAccess(user)) return true;
  if (noStoreAccess(user)) return false;
  const ids = userStoreIds(user);
  if (!ids.length) return false;
  return ids.includes(Number(order.destination_store_id));
}

function canSendTransfer(order, user) {
  if (hasAllBranchAccess(user)) return true;
  if (noStoreAccess(user)) return false;
  const ids = userStoreIds(user);
  if (!ids.length) return false;
  return ids.includes(Number(order.source_store_id));
}

function transferAccessRole(order, user) {
  if (hasAllBranchAccess(user)) return "admin";
  const ids = userStoreIds(user);
  if (ids.includes(Number(order.destination_store_id))) return "receiving";
  if (ids.includes(Number(order.source_store_id))) return "sending";
  return "";
}

function withTransferPermissions(row, user) {
  const orderLike = {
    source_store_id: row.source_store_id,
    destination_store_id: row.destination_store_id
  };
  const canReceive = canReceiveTransfer(orderLike, user) &&
    RECEIVABLE_TRANSFER_STATUSES.has(String(row.status || ""));
  return Object.assign({}, row, {
    access_role: transferAccessRole(orderLike, user),
    can_receive: canReceive
  });
}

async function nextTransferOrderNumber(connection) {
  const now = new Date();
  const datePart = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0")
  ].join("");
  const prefix = "TO-" + datePart + "-";
  const [rows] = await connection.execute(
    "SELECT order_number FROM transfer_orders WHERE order_number LIKE ? ORDER BY order_number DESC LIMIT 1",
    [prefix + "%"]
  );
  const lastSequence = rows[0] ? Number(String(rows[0].order_number).slice(prefix.length)) : 0;
  return prefix + String((Number.isFinite(lastSequence) ? lastSequence : 0) + 1).padStart(4, "0");
}

async function listTransferOrders(user, query) {
  await ensureTransferOrderTables();
  user = await hydrateTransferUser(user);
  if (noStoreAccess(user)) return [];
  const storeIds = accessibleStoreIds(user);
  const filters = [];
  const params = [];
  if (storeIds.length) { filters.push("(transfer_orders.source_store_id IN (?) OR transfer_orders.destination_store_id IN (?))"); params.push(storeIds, storeIds); }
  const startDate = String(query && (query.startDate || query.start_date) || "").trim();
  const endDate = String(query && (query.endDate || query.end_date) || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(startDate)) { filters.push("DATE(transfer_orders.transfer_date) >= ?"); params.push(startDate); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(endDate)) { filters.push("DATE(transfer_orders.transfer_date) <= ?"); params.push(endDate); }
  const filter = filters.length ? "WHERE " + filters.join(" AND ") : "";
  const [rows] = await pool.query(
     `SELECT transfer_orders.id, transfer_orders.order_number,
             transfer_orders.transfer_request_id, transfer_orders.reference_request_number,
             transfer_orders.source_store_id,
             CASE WHEN transfer_orders.status IN ('created', 'completed', 'completed_with_issues', 'resolved', 'rejected', 'cancelled')
                  THEN COALESCE(NULLIF(transfer_orders.source_store_name, ''), source_stores.name)
                  ELSE COALESCE(source_stores.name, transfer_orders.source_store_name)
             END AS source_store_name,
            transfer_orders.destination_store_id,
            CASE WHEN transfer_orders.status IN ('created', 'completed', 'completed_with_issues', 'resolved', 'rejected', 'cancelled')
                 THEN COALESCE(NULLIF(transfer_orders.destination_store_name, ''), destination_stores.name)
                 ELSE COALESCE(destination_stores.name, transfer_orders.destination_store_name)
            END AS destination_store_name,
            transfer_orders.transfer_date, transfer_orders.notes, transfer_orders.status,
            transfer_orders.source_deducted,
            transfer_orders.created_by, transfer_orders.received_by, transfer_orders.received_date,
            transfer_orders.created_at,
            COALESCE(transfer_item_totals.item_count, 0) AS item_count,
            COALESCE(transfer_item_totals.total_quantity, 0) AS total_quantity,
            COALESCE(transfer_item_totals.received_quantity, 0) AS received_quantity,
            COALESCE(transfer_item_totals.damaged_quantity, 0) AS damaged_quantity,
            COALESCE(transfer_item_totals.missing_quantity, 0) AS missing_quantity
     FROM transfer_orders
     LEFT JOIN stores AS source_stores ON source_stores.id = transfer_orders.source_store_id
     LEFT JOIN stores AS destination_stores ON destination_stores.id = transfer_orders.destination_store_id
     LEFT JOIN (
       SELECT transfer_order_id, COUNT(*) AS item_count,
              COALESCE(SUM(quantity), 0) AS total_quantity,
              COALESCE(SUM(received_quantity), 0) AS received_quantity,
              COALESCE(SUM(damaged_quantity), 0) AS damaged_quantity,
              COALESCE(SUM(missing_quantity), 0) AS missing_quantity
       FROM transfer_order_items
       GROUP BY transfer_order_id
     ) AS transfer_item_totals ON transfer_item_totals.transfer_order_id = transfer_orders.id
     ${filter}
     ORDER BY transfer_orders.created_at DESC, transfer_orders.id DESC`
    ,
    params
  );
  return rows.map(function (row) {
    return mapTransferOrderRow(withTransferPermissions(row, user));
  });
}

async function getTransferOrder(id, user) {
  await ensureTransferOrderTables();
  user = await hydrateTransferUser(user);
  if (noStoreAccess(user)) throw httpError(403, "Unauthorized access");
  const transferOrderId = nullablePositiveInteger(id);
  if (!transferOrderId) throw httpError(400, "Valid transfer order id is required.");

  const [rows] = await pool.query(
     `SELECT transfer_orders.id, transfer_orders.order_number,
             transfer_orders.transfer_request_id, transfer_orders.reference_request_number,
             transfer_orders.source_store_id,
             CASE WHEN transfer_orders.status IN ('created', 'completed', 'completed_with_issues', 'resolved', 'rejected', 'cancelled')
                  THEN COALESCE(NULLIF(transfer_orders.source_store_name, ''), source_stores.name)
                  ELSE COALESCE(source_stores.name, transfer_orders.source_store_name)
             END AS source_store_name,
            transfer_orders.destination_store_id,
            CASE WHEN transfer_orders.status IN ('created', 'completed', 'completed_with_issues', 'resolved', 'rejected', 'cancelled')
                 THEN COALESCE(NULLIF(transfer_orders.destination_store_name, ''), destination_stores.name)
                 ELSE COALESCE(destination_stores.name, transfer_orders.destination_store_name)
            END AS destination_store_name,
            transfer_orders.transfer_date, transfer_orders.notes, transfer_orders.status,
            transfer_orders.source_deducted,
            transfer_orders.created_by, transfer_orders.received_by, transfer_orders.received_date,
            transfer_orders.created_at,
            COALESCE(transfer_item_totals.item_count, 0) AS item_count,
            COALESCE(transfer_item_totals.total_quantity, 0) AS total_quantity,
            COALESCE(transfer_item_totals.received_quantity, 0) AS received_quantity,
            COALESCE(transfer_item_totals.damaged_quantity, 0) AS damaged_quantity,
            COALESCE(transfer_item_totals.missing_quantity, 0) AS missing_quantity
     FROM transfer_orders
     LEFT JOIN stores AS source_stores ON source_stores.id = transfer_orders.source_store_id
     LEFT JOIN stores AS destination_stores ON destination_stores.id = transfer_orders.destination_store_id
     LEFT JOIN (
       SELECT transfer_order_id, COUNT(*) AS item_count,
              COALESCE(SUM(quantity), 0) AS total_quantity,
              COALESCE(SUM(received_quantity), 0) AS received_quantity,
              COALESCE(SUM(damaged_quantity), 0) AS damaged_quantity,
              COALESCE(SUM(missing_quantity), 0) AS missing_quantity
       FROM transfer_order_items
       GROUP BY transfer_order_id
     ) AS transfer_item_totals ON transfer_item_totals.transfer_order_id = transfer_orders.id
     WHERE transfer_orders.id = ?
     LIMIT 1`,
    [transferOrderId]
  );
  if (!rows.length) throw httpError(404, "Transfer order was not found.");
  if (!canAccessTransfer(rows[0], user)) throw httpError(403, "Unauthorized access");

  const [items] = await pool.execute(
    `SELECT transfer_order_items.id, transfer_order_items.product_id,
            transfer_order_items.variant_id, product_variants.variant_name,
            transfer_order_items.item_name, transfer_order_items.source_stock,
            transfer_order_items.destination_stock, transfer_order_items.quantity,
            transfer_order_items.received_quantity, transfer_order_items.damaged_quantity,
            transfer_order_items.missing_quantity,
            products.product_code, products.barcode, products.category, products.stock_unit,
            products.expiration_date,
            COALESCE(product_variants.selling_price, source_inventory.price, products.price) AS item_price,
            CASE
              WHEN products.primary_supplier IS NOT NULL AND TRIM(products.primary_supplier) <> ''
                THEN COALESCE(source_inventory.supplier_cost, products.cost,
                              source_inventory.default_purchase_cost, products.default_purchase_cost)
              ELSE COALESCE(source_inventory.default_purchase_cost, products.default_purchase_cost,
                            source_inventory.supplier_cost, products.cost)
            END AS item_cost
     FROM transfer_order_items
     JOIN transfer_orders ON transfer_orders.id = transfer_order_items.transfer_order_id
     LEFT JOIN products ON products.id = transfer_order_items.product_id
     LEFT JOIN product_variants ON product_variants.id = transfer_order_items.variant_id
     LEFT JOIN product_store_inventory AS source_inventory
       ON source_inventory.product_id = transfer_order_items.product_id
      AND source_inventory.store_id = transfer_orders.source_store_id
     WHERE transfer_order_items.transfer_order_id = ?
     ORDER BY transfer_order_items.id ASC`,
    [transferOrderId]
  );
  const [inspectionRows] = await pool.execute(
    `SELECT transfer_receiving_inspections.id AS inspection_id,
            transfer_receiving_inspections.inspected_by,
            transfer_receiving_inspections.inspected_by_user_id,
            transfer_receiving_inspections.inspection_notes,
            transfer_receiving_inspections.created_at AS inspected_at,
            transfer_receiving_inspection_items.id,
            transfer_receiving_inspection_items.transfer_order_item_id,
            transfer_receiving_inspection_items.product_id,
            transfer_receiving_inspection_items.item_name,
            transfer_receiving_inspection_items.good_quantity,
            transfer_receiving_inspection_items.damaged_quantity,
            transfer_receiving_inspection_items.missing_quantity,
            transfer_receiving_inspection_items.issue_reason,
            transfer_receiving_inspection_items.evidence_path,
            COALESCE((
              SELECT GROUP_CONCAT(transfer_receiving_inspection_evidence.evidence_path
                ORDER BY transfer_receiving_inspection_evidence.id SEPARATOR '\n')
              FROM transfer_receiving_inspection_evidence
              WHERE transfer_receiving_inspection_evidence.inspection_item_id = transfer_receiving_inspection_items.id
            ), '') AS evidence_paths,
            transfer_receiving_inspection_items.resolution_status,
            transfer_receiving_inspection_items.resolution_notes,
            transfer_receiving_inspection_items.resolved_by,
            transfer_receiving_inspection_items.resolved_at
     FROM transfer_receiving_inspections
     JOIN transfer_receiving_inspection_items
       ON transfer_receiving_inspection_items.inspection_id = transfer_receiving_inspections.id
     WHERE transfer_receiving_inspections.transfer_order_id = ?
     ORDER BY transfer_receiving_inspections.created_at DESC,
              transfer_receiving_inspection_items.id DESC`,
    [transferOrderId]
  );
  const userRole = String(user?.role || "").toLowerCase();
  const canResolveIssues = ["owner", "admin"].includes(userRole) && canAccessTransfer(rows[0], user);

  return Object.assign(mapTransferOrderRow(withTransferPermissions(rows[0], user)), {
    canResolveIssues,
    inspections: inspectionRows.map(mapInspectionItemRow),
    items: items.map(function (item) {
      const quantity = Number(item.quantity || 0);
      const receivedQuantity = Number(item.received_quantity || 0);
      const damagedQuantity = Number(item.damaged_quantity || 0);
      const missingQuantity = Number(item.missing_quantity || 0);
      const pricing = mapTransferItemPricing(item);
      return {
        id: item.id,
        productId: item.product_id === null ? null : Number(item.product_id),
        variantId: item.variant_id === null || item.variant_id === undefined ? null : Number(item.variant_id),
        variantName: item.variant_name || "",
        itemName: item.item_name,
        productName: item.item_name,
        productCode: item.product_code,
        barcode: item.barcode,
        category: item.category,
        stockUnit: item.stock_unit,
        expirationDate: nullableTransferDate(item.expiration_date),
        sourceStock: Number(item.source_stock || 0),
        destinationStock: Number(item.destination_stock || 0),
        quantity,
        receivedQuantity,
        damagedQuantity,
        missingQuantity,
        price: pricing.price,
        cost: pricing.cost,
        margin: pricing.margin,
        issueQuantity: damagedQuantity + missingQuantity,
        remainingQuantity: Math.max(0, quantity - receivedQuantity - damagedQuantity - missingQuantity)
      };
    })
  });
}

async function getTransferEvidenceFile(fileName, user) {
  const input = String(fileName || "").trim();
  const blobPathname = objectStorage.pathnameFromReference(input);
  const safeName = input;
  if (!blobPathname && !/^[a-z0-9][a-z0-9._-]{0,254}\.(?:jpg|jpeg|png|webp)$/i.test(safeName)) {
    throw httpError(404, "Transfer evidence was not found.");
  }
  user = await hydrateTransferUser(user);
  const evidencePath = blobPathname
    ? objectStorage.blobReference(blobPathname)
    : "/assets/uploads/transfer-evidence/" + safeName;
  const [rows] = await pool.execute(
    `SELECT transfer_orders.source_store_id, transfer_orders.destination_store_id
     FROM transfer_orders
     JOIN transfer_receiving_inspections
       ON transfer_receiving_inspections.transfer_order_id = transfer_orders.id
     JOIN transfer_receiving_inspection_items
       ON transfer_receiving_inspection_items.inspection_id = transfer_receiving_inspections.id
     LEFT JOIN transfer_receiving_inspection_evidence
       ON transfer_receiving_inspection_evidence.inspection_item_id = transfer_receiving_inspection_items.id
     WHERE transfer_receiving_inspection_items.evidence_path = ?
        OR transfer_receiving_inspection_evidence.evidence_path = ?
     LIMIT 1`,
    [evidencePath, evidencePath]
  );
  if (!rows.length || !canAccessTransfer(rows[0], user)) {
    throw httpError(404, "Transfer evidence was not found.");
  }
  if (blobPathname) {
    try {
      const image = await objectStorage.readPrivateImage(blobPathname);
      if (!image) throw new Error("not found");
      return { kind: "private-object", image };
    } catch (_error) {
      throw httpError(404, "Transfer evidence was not found.");
    }
  }
  const uploadsRoot = path.resolve(__dirname, "..", "..", "assets", "uploads", "transfer-evidence");
  const absolutePath = path.resolve(uploadsRoot, safeName);
  if (!absolutePath.startsWith(uploadsRoot + path.sep)) {
    throw httpError(404, "Transfer evidence was not found.");
  }
  return absolutePath;
}

function mapInspectionItemRow(row) {
  const evidencePaths = String(row.evidence_paths || "")
    .split("\n")
    .map(function (value) { return value.trim(); })
    .filter(Boolean);
  if (!evidencePaths.length && row.evidence_path) evidencePaths.push(row.evidence_path);
  const protectedEvidencePaths = evidencePaths.map(protectedEvidenceUrl).filter(Boolean);
  return {
    id: Number(row.id),
    inspectionId: Number(row.inspection_id),
    transferOrderItemId: Number(row.transfer_order_item_id),
    productId: row.product_id == null ? null : Number(row.product_id),
    itemName: row.item_name || "",
    inspectedBy: row.inspected_by || "System",
    inspectedByUserId: row.inspected_by_user_id == null ? null : Number(row.inspected_by_user_id),
    inspectedAt: row.inspected_at,
    inspectionNotes: row.inspection_notes || "",
    goodQuantity: Number(row.good_quantity || 0),
    damagedQuantity: Number(row.damaged_quantity || 0),
    missingQuantity: Number(row.missing_quantity || 0),
    issueReason: row.issue_reason || "",
    evidencePath: protectedEvidencePaths[0] || "",
    evidencePaths: protectedEvidencePaths,
    evidenceFiles: protectedEvidencePaths.map(function (evidencePath) {
      return { path: evidencePath };
    }),
    resolutionStatus: row.resolution_status || "not_required",
    resolutionLabel: resolutionLabel(row.resolution_status),
    resolutionNotes: row.resolution_notes || "",
    resolvedBy: row.resolved_by || "",
    resolvedAt: row.resolved_at || null
  };
}

function protectedEvidenceUrl(value) {
  const blobPathname = objectStorage.pathnameFromReference(value);
  if (blobPathname && blobPathname.startsWith("transfer-evidence/")) {
    return "/api/shared/transfer-evidence?pathname=" + encodeURIComponent(blobPathname);
  }
  const match = String(value || "").match(/^\/assets\/uploads\/transfer-evidence\/([a-z0-9][a-z0-9._-]{0,254}\.(?:jpg|jpeg|png|webp))$/i);
  return match ? "/api/shared/transfer-evidence/" + encodeURIComponent(match[1]) : "";
}

function resolutionLabel(value) {
  const status = String(value || "");
  const labels = {
    not_required: "No issue",
    pending: "Pending owner resolution",
    write_off: "Written off",
    return_to_source: "Return to source",
    courier_claim: "Courier/driver claim",
    charge_responsible: "Charge responsible party",
    reclassify_usable: "Reclassified as usable"
  };
  return labels[status] || statusLabel(status);
}

async function createTransferOrder(body, user) {
  const connection = await pool.getConnection();
  try {
    await ensureTransferOrderTables();
    await ensureInventoryBatches();
    user = await hydrateTransferUser(user);
    await assertCanCreateTransferOrder(user, connection);
    const order = normalizeTransferOrder(body || {});
    if (order.status !== "draft") order.status = "approved";
    if (!order.sourceStoreId) throw httpError(400, "Source branch is required.");
    if (!order.destinationStoreId) throw httpError(400, "Destination branch is required.");
    if (order.sourceStoreId === order.destinationStoreId) throw httpError(400, "Source and destination branches must be different.");
    if (!order.items.length) throw httpError(400, "Add at least one item to transfer.");
    if (isRestrictedUser(user)) {
      const allowedIds = accessibleStoreIds(user);
      if (!allowedIds.includes(order.sourceStoreId)) {
        throw httpError(403, "You can only send transfers from a branch assigned to your account.");
      }
    }

    await connection.beginTransaction();

    const sourceStore = await assertActiveBranch(order.sourceStoreId, { connection, notFoundMessage: "Selected source branch was not found." });
    const destinationStore = await assertActiveBranch(order.destinationStoreId, { connection, notFoundMessage: "Selected destination branch was not found." });
    const nearExpiryCutoff = order.status === "draft" ? null : await getTransferNearExpiryCutoff(connection, user);

    const orderNumber = await nextTransferOrderNumber(connection);
    const employeeName = nullableText(user?.fullName || user?.full_name || user?.username || order.createdBy) || "System";
    const employeeId = nullablePositiveInteger(user?.id);
    const [orderResult] = await connection.execute(
      `INSERT INTO transfer_orders
       (order_number, source_store_id, source_store_name, destination_store_id, destination_store_name,
        transfer_date, notes, status, source_deducted, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        orderNumber,
        sourceStore.id,
        sourceStore.name,
        destinationStore.id,
        destinationStore.name,
        order.transferDate,
        order.notes,
        order.status,
        order.status === "draft" ? 0 : 1,
        employeeName
      ]
    );
    const transferOrderId = orderResult.insertId;
    const savedItems = [];
    await writeTransferAudit(connection, {
      order,
      orderId: transferOrderId,
      orderNumber,
      sourceStore,
      destinationStore,
      employeeId,
      employeeName,
      action: "Transfer Created",
      notes: order.status === "draft"
        ? "Transfer draft created. " + (order.notes || "")
        : order.notes
    });

    for (const item of order.items) {
      const [productRows] = await connection.execute(
        `SELECT id, name, in_stock, low_stock, optimal_stock, default_purchase_cost, cost,
                available_all_stores
         FROM products
         WHERE id = ?
         FOR UPDATE`,
        [item.productId]
      );
      const product = productRows[0];
      if (!product) {
        await connection.rollback();
        throw httpError(400, "Selected item was not found.");
      }
      await resolveTransferVariant(connection, product.id, item.variantId);

      const [sourceInventoryRows] = await connection.execute(
        "SELECT product_id FROM product_store_inventory WHERE product_id = ? AND store_id = ? LIMIT 1",
        [product.id, sourceStore.id]
      );
      if (!sourceInventoryRows.length) {
        await connection.rollback();
        throw httpError(400, "Selected item is not available in the source branch.");
      }

      const sourceStock = await lockTransferStoreStock(connection, product, sourceStore.id, false, item.variantId);
      const destinationStock = await readTransferStoreStock(connection, product, destinationStore.id, item.variantId);
      if (item.quantity > sourceStock.inStock) {
        await connection.rollback();
        throw httpError(400, "Transfer quantity is higher than current stock for " + product.name + ".");
      }

      const [transferItemResult] = await connection.execute(
        `INSERT INTO transfer_order_items
         (transfer_order_id, product_id, variant_id, item_name, source_stock, destination_stock, quantity)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [transferOrderId, product.id, item.variantId, product.name, sourceStock.inStock, destinationStock.inStock, item.quantity]
      );

      if (order.status !== "draft") {
        await deductTransferSourceStock(connection, {
          product,
          variantId: item.variantId,
          sourceStore,
          employeeId,
          employeeName,
          notes: order.notes,
          quantity: item.quantity,
          orderNumber,
          transferOrderItemId: Number(transferItemResult.insertId),
          nearExpiryCutoff
        });
      }

      savedItems.push({
        productId: product.id,
        variantId: item.variantId,
        variantName: variant?.variant_name || "",
        itemName: product.name,
        sourceStock: sourceStock.inStock,
        destinationStock: destinationStock.inStock,
        quantity: item.quantity
      });
    }

    if (order.status !== "draft") {
      await writeTransferAudit(connection, {
        order,
        orderId: transferOrderId,
        orderNumber,
        sourceStore,
        destinationStore,
        employeeId,
        employeeName,
        action: "Transfer Approved",
        notes: "Transfer order " + orderNumber + " was approved."
      });
      await writeTransferAudit(connection, {
        order,
        orderId: transferOrderId,
        orderNumber,
        sourceStore,
        destinationStore,
        employeeId,
        employeeName,
        action: "Transfer Dispatched",
        notes: "Source stock was deducted and transfer order " + orderNumber + " is in transit."
      });
    }

    await connection.commit();
    const response = {
      message: order.status === "draft" ? "Transfer draft saved." : "Transfer saved.",
      transferOrder: {
        id: transferOrderId,
        orderNumber,
        sourceStoreId: sourceStore.id,
        destinationStoreId: destinationStore.id,
        sourceStore: sourceStore.name,
        destinationStore: destinationStore.name,
        status: order.status,
        statusLabel: statusLabel(order.status),
        items: savedItems
      }
    };
    queueNotification(async function () {
      await notifyTransferOrderSaved(response, user);
      await syncLowStockNotifications();
    });
    return response;
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

async function createTransferOrderFromRequest(connection, request, requestItems, user) {
  if (!connection || !request || !Number(request.id)) {
    throw httpError(400, "A valid transfer request is required to create a transfer order.");
  }
  const [existingRows] = await connection.execute(
    "SELECT * FROM transfer_orders WHERE transfer_request_id = ? LIMIT 1 FOR UPDATE",
    [request.id]
  );
  if (existingRows.length) {
    return mapTransferOrderRow(existingRows[0]);
  }

  const items = (Array.isArray(requestItems) ? requestItems : []).map(function (item) {
    return {
      productId: nullablePositiveInteger(item.product_id || item.productId),
      variantId: nullablePositiveInteger(item.variant_id || item.variantId),
      itemName: nullableText(item.product_name || item.productName),
      variantName: nullableText(item.variant_name || item.variantName),
      quantity: stockNumber(item.requested_quantity || item.requestedQuantity || item.quantity)
    };
  }).filter(function (item) {
    return item.productId && item.quantity > 0;
  });
  if (!items.length) throw httpError(400, "This transfer request has no items to transfer.");

  const sourceStore = await assertActiveBranch(request.source_store_id, {
    connection,
    notFoundMessage: "The supplying branch was not found."
  });
  const destinationStore = await assertActiveBranch(request.requesting_store_id, {
    connection,
    notFoundMessage: "The requesting branch was not found."
  });
  const orderNumber = await nextTransferOrderNumber(connection);
  const nearExpiryCutoff = await getTransferNearExpiryCutoff(connection, user);
  const createdDate = new Date();
  const transferDate = [
    createdDate.getFullYear(),
    String(createdDate.getMonth() + 1).padStart(2, "0"),
    String(createdDate.getDate()).padStart(2, "0")
  ].join("-");
  const referenceRequestNumber = nullableText(request.request_number) || ("Request #" + request.id);
  const requestReason = nullableText(request.reason);
  const notes = "Generated from transfer request " + referenceRequestNumber + (requestReason ? ". Reason: " + requestReason : ".");
  const createdBy = nullableText(request.created_by) || "System";
  const approverName = nullableText(user?.fullName || user?.full_name || user?.username) || "System";
  const approverId = nullablePositiveInteger(user?.id);
  const [orderResult] = await connection.execute(
    `INSERT INTO transfer_orders
     (order_number, transfer_request_id, reference_request_number,
      source_store_id, source_store_name, destination_store_id, destination_store_name,
      transfer_date, notes, status, source_deducted, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved', 1, ?)`,
    [
      orderNumber,
      request.id,
      referenceRequestNumber,
      sourceStore.id,
      sourceStore.name,
      destinationStore.id,
      destinationStore.name,
      transferDate,
      notes,
      createdBy
    ]
  );
  const transferOrderId = orderResult.insertId;

  for (const item of items) {
    const [productRows] = await connection.execute(
      `SELECT id, name, in_stock, low_stock, optimal_stock, default_purchase_cost, cost,
              available_all_stores, has_variants, is_available
       FROM products
       WHERE id = ?
       FOR UPDATE`,
      [item.productId]
    );
    const product = productRows[0];
    if (!product) {
      throw httpError(400, (item.itemName || "A requested item") + " is no longer available for transfer.");
    }
    if (item.variantId) {
      if (!Number(product.has_variants)) {
        throw httpError(400, (item.itemName || product.name) + " no longer has variants.");
      }
      const variant = await resolveTransferVariant(connection, product.id, item.variantId);
      const [variantInventoryRows] = await connection.execute(
        `SELECT variant_id FROM product_variant_store_inventory
         WHERE variant_id = ? AND store_id = ? LIMIT 1 FOR UPDATE`,
        [item.variantId, sourceStore.id]
      );
      if (!variantInventoryRows.length) {
        throw httpError(400, (item.itemName || product.name) + " is no longer registered in the supplying branch.");
      }
    }
    const sourceStock = await lockTransferStoreStock(connection, product, sourceStore.id, false, item.variantId);
    const destinationStock = await readTransferStoreStock(connection, product, destinationStore.id, item.variantId);
    if (item.quantity > sourceStock.inStock) {
      throw httpError(400, (item.itemName || product.name) + " no longer has enough stock to approve this request.");
    }
    const [transferItemResult] = await connection.execute(
      `INSERT INTO transfer_order_items
       (transfer_order_id, product_id, variant_id, item_name, source_stock, destination_stock, quantity)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [transferOrderId, product.id, item.variantId, product.name, sourceStock.inStock, destinationStock.inStock, item.quantity]
    );
    await deductTransferSourceStock(connection, {
      product,
      variantId: item.variantId,
      sourceStore,
      employeeId: approverId,
      employeeName: approverName,
      notes,
      quantity: item.quantity,
      orderNumber,
      transferOrderItemId: Number(transferItemResult.insertId),
      nearExpiryCutoff
    });
  }

  await writeTransferAudit(connection, {
    order: request,
    orderId: transferOrderId,
    orderNumber,
    sourceStore,
    destinationStore,
    employeeId: approverId,
    employeeName: approverName,
    action: "Transfer Created",
    notes: notes + " Created from transfer request " + referenceRequestNumber + "."
  });
  await writeTransferAudit(connection, {
    order: request,
    orderId: transferOrderId,
    orderNumber,
    sourceStore,
    destinationStore,
    employeeId: approverId,
    employeeName: approverName,
    action: "Transfer Approved",
    notes: "Transfer request " + referenceRequestNumber + " was approved."
  });
  await writeTransferAudit(connection, {
    order: request,
    orderId: transferOrderId,
    orderNumber,
    sourceStore,
    destinationStore,
    employeeId: approverId,
    employeeName: approverName,
    action: "Transfer Dispatched",
    notes: "Source stock was deducted and transfer order " + orderNumber + " is in transit."
  });

  return {
    id: transferOrderId,
    orderNumber,
    reference: orderNumber,
    transferRequestId: Number(request.id),
    referenceRequestNumber,
    sourceStoreId: Number(sourceStore.id),
    sourceStore: sourceStore.name,
    destinationStoreId: Number(destinationStore.id),
    destinationStore: destinationStore.name,
    transferDate,
    notes,
    status: "approved",
    statusLabel: statusLabel("approved"),
    sourceDeducted: true,
    createdBy,
    itemCount: items.length,
    totalQuantity: items.reduce(function (sum, item) { return sum + item.quantity; }, 0)
  };
}

async function syncLinkedTransferRequestStatus(connection, order, transferStatus, remarks) {
  const transferRequestId = nullablePositiveInteger(order && order.transfer_request_id);
  if (!transferRequestId) return;
  const requestStatus = {
    partially_received: "partially_completed",
    completed: "completed",
    completed_with_issues: "completed",
    resolved: "completed",
    rejected: "rejected",
    cancelled: "cancelled"
  }[String(transferStatus || "")];
  if (!requestStatus) return;
  await connection.execute(
    `UPDATE transfer_requests
     SET status = ?,
         status_remarks = CASE WHEN ? <> '' THEN ? ELSE status_remarks END,
         updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [requestStatus, nullableText(remarks) || "", nullableText(remarks) || "", transferRequestId]
  );
}

async function updateTransferOrderStatus(id, status, user) {
  await ensureTransferOrderTables();
  await ensureInventoryBatches();
  user = await hydrateTransferUser(user);
  const transferOrderId = nullablePositiveInteger(id);
  if (!transferOrderId) throw httpError(400, "Valid transfer order id is required.");
  const nextStatus = normalizeTransferStatus(status);
  if (nextStatus === "completed") {
    throw httpError(400, "A transfer can only be completed by saving its receiving inspection.");
  }
  if (!["approved", "rejected"].includes(nextStatus)) {
    throw httpError(400, "Invalid transfer status.");
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [orderRows] = await connection.execute(
      "SELECT * FROM transfer_orders WHERE id = ? FOR UPDATE",
      [transferOrderId]
    );
    const order = orderRows[0];
    if (!order) throw httpError(404, "Transfer order was not found.");
    if (!canAccessTransfer(order, user)) throw httpError(403, "Unauthorized access");
    if (CLOSED_TRANSFER_STATUSES.has(String(order.status || ""))) {
      throw httpError(400, "This transfer is already closed.");
    }

    const isDispatch = ["draft", "pending_approval"].includes(String(order.status || "")) && nextStatus === "approved";
    const isRejection = nextStatus === "rejected" &&
      ["pending_approval", "approved"].includes(String(order.status || ""));
    if (!isDispatch && !isRejection) {
      throw httpError(
        400,
        "This transfer cannot move from " + statusLabel(order.status) + " to " + statusLabel(nextStatus) + "."
      );
    }
    if (isDispatch && !canSendTransfer(order, user)) throw httpError(403, "Unauthorized access");
    if (isRejection && order.status === "approved" && !canReceiveTransfer(order, user)) {
      throw httpError(403, "Unauthorized access");
    }
    if (isRejection && order.status === "pending_approval" && !canSendTransfer(order, user)) {
      throw httpError(403, "Unauthorized access");
    }

    if (isDispatch) {
      await deductTransferOrderItems(connection, order, user);
      order.source_deducted = 1;
      await markTransferSourceDeducted(connection, transferOrderId);
    }

    if (isRejection) {
      const [inspectionRows] = await connection.execute(
        `SELECT COALESCE(SUM(received_quantity), 0) AS received_quantity,
                COALESCE(SUM(damaged_quantity), 0) AS damaged_quantity,
                COALESCE(SUM(missing_quantity), 0) AS missing_quantity
         FROM transfer_order_items
         WHERE transfer_order_id = ?`,
        [transferOrderId]
      );
      const inspection = inspectionRows[0] || {};
      if (Number(inspection.received_quantity || 0) > 0 ||
          Number(inspection.damaged_quantity || 0) > 0 ||
          Number(inspection.missing_quantity || 0) > 0) {
        throw httpError(400, "A transfer cannot be rejected after receiving has started.");
      }
      const sourceWasDeducted = Number(order.source_deducted || 0) === 1;
      if (sourceWasDeducted) {
        await returnRejectedTransferItems(connection, order, user);
        order.source_deducted = 0;
      }
      order.source_was_deducted = sourceWasDeducted;
    }

    const employeeName = nullableText(user?.fullName || user?.full_name || user?.username) || "System";
    const employeeId = nullablePositiveInteger(user?.id);
    const effectiveStatus = nextStatus;
    await connection.execute(
      `UPDATE transfer_orders
       SET status = ?,
           source_deducted = ?,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [effectiveStatus, Number(order.source_deducted || 0), transferOrderId]
    );
    if (isDispatch) {
      await writeTransferAudit(connection, {
        order,
        orderId: transferOrderId,
        orderNumber: order.order_number,
        sourceStore: { id: order.source_store_id, name: order.source_store_name },
        destinationStore: { id: order.destination_store_id, name: order.destination_store_name },
        employeeId,
        employeeName,
        action: "Transfer Approved",
        notes: "Transfer order " + order.order_number + " was approved."
      });
      await writeTransferAudit(connection, {
        order,
        orderId: transferOrderId,
        orderNumber: order.order_number,
        sourceStore: { id: order.source_store_id, name: order.source_store_name },
        destinationStore: { id: order.destination_store_id, name: order.destination_store_name },
        employeeId,
        employeeName,
        action: "Transfer Dispatched",
        notes: "Source stock was deducted and the transfer is in transit."
      });
    } else {
      await writeTransferAudit(connection, {
        order,
        orderId: transferOrderId,
        orderNumber: order.order_number,
        sourceStore: { id: order.source_store_id, name: order.source_store_name },
        destinationStore: { id: order.destination_store_id, name: order.destination_store_name },
        employeeId,
        employeeName,
        action: "Rejected Transfer",
        notes: order.source_was_deducted
          ? "Transfer rejected and undelivered stock returned to the source branch."
          : "Transfer rejected before source stock was dispatched."
      });
    }
    await syncLinkedTransferRequestStatus(connection, order, effectiveStatus, "Transfer order " + order.order_number + " changed to " + statusLabel(effectiveStatus) + ".");
    await connection.commit();
    const response = {
      message: "Transfer status updated.",
      transferOrder: {
        id: transferOrderId,
        orderNumber: order.order_number,
        sourceStoreId: order.source_store_id,
        destinationStoreId: order.destination_store_id,
        sourceStore: order.source_store_name,
        destinationStore: order.destination_store_name,
        status: effectiveStatus,
        statusLabel: statusLabel(effectiveStatus)
      }
    };
    queueNotification(async function () {
      await notifyTransferOrderStatusChanged(response.transferOrder, user);
      await syncLowStockNotifications();
    });
    return response;
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

async function receiveTransferOrder(id, body, user) {
  await ensureTransferOrderTables();
  await ensureInventoryBatches();
  user = await hydrateTransferUser(user);
  const transferOrderId = nullablePositiveInteger(id);
  if (!transferOrderId) throw httpError(400, "Valid transfer order id is required.");

  const connection = await pool.getConnection();
  const savedEvidencePaths = [];
  try {
    await connection.beginTransaction();
    const [orderRows] = await connection.execute(
      "SELECT * FROM transfer_orders WHERE id = ? FOR UPDATE",
      [transferOrderId]
    );
    const order = orderRows[0];
    if (!order) throw httpError(404, "Transfer order was not found.");
    if (!canAccessTransfer(order, user) || !canReceiveTransfer(order, user)) throw httpError(403, "Unauthorized access");
    if (CLOSED_TRANSFER_STATUSES.has(String(order.status || ""))) {
      throw httpError(400, "This transfer is already closed.");
    }
    if (!RECEIVABLE_TRANSFER_STATUSES.has(String(order.status || ""))) {
      throw httpError(400, "Only an approved, dispatched transfer can be received.");
    }
    await assertActiveBranch(order.destination_store_id, { connection });

    const employeeName = nullableText(user?.fullName || user?.full_name || user?.username || order.created_by) || "System";
    const employeeId = nullablePositiveInteger(user?.id);
    const sourceDeductedNow = await ensureTransferSourceStockDeducted(connection, order, user);
    if (sourceDeductedNow) {
      await writeTransferAudit(connection, {
        order,
        orderId: transferOrderId,
        orderNumber: order.order_number,
        sourceStore: { id: order.source_store_id, name: order.source_store_name },
        destinationStore: { id: order.destination_store_id, name: order.destination_store_name },
        employeeId,
        employeeName,
        action: "Transfer Dispatched",
        notes: "Recovered a legacy approved transfer by deducting source stock before receiving."
      });
    }
    const receiveResult = await receiveTransferItems(
      connection,
      order,
      normalizeReceiveItems(body?.items || []),
      user,
      body?.inspectionNotes || body?.inspection_notes,
      savedEvidencePaths
    );
    await connection.execute(
      `UPDATE transfer_orders
       SET status = ?, received_by = ?, received_date = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [receiveResult.status, employeeName, transferOrderId]
    );
    await writeTransferAudit(connection, {
      order,
      orderId: transferOrderId,
      orderNumber: order.order_number,
      sourceStore: { id: order.source_store_id, name: order.source_store_name },
      destinationStore: { id: order.destination_store_id, name: order.destination_store_name },
      employeeId,
      employeeName,
      action: "Receiving Saved",
      notes: "Inspection recorded " + receiveResult.receivedNow + " good, " +
        receiveResult.damagedNow + " damaged, and " + receiveResult.missingNow +
        " missing item(s). Total accounted: " +
        (receiveResult.receivedQuantity + receiveResult.damagedQuantity + receiveResult.missingQuantity) +
        " of " + receiveResult.totalQuantity + "."
    });
    await syncLinkedTransferRequestStatus(
      connection,
      order,
      receiveResult.status,
      "Transfer order " + order.order_number + " accounted for " +
        (receiveResult.receivedQuantity + receiveResult.damagedQuantity + receiveResult.missingQuantity) +
        " of " + receiveResult.totalQuantity + " items."
    );
    await connection.commit();
    const response = {
      message: receiveResult.status === "completed"
        ? "Transfer received."
        : (receiveResult.status === "completed_with_issues"
          ? "Receiving inspection completed with issues pending owner resolution."
          : "Receiving inspection saved."),
      autoRegisteredItems: receiveResult.autoRegisteredItems,
      transferOrder: {
        id: transferOrderId,
        orderNumber: order.order_number,
        sourceStoreId: order.source_store_id,
        destinationStoreId: order.destination_store_id,
        sourceStore: order.source_store_name,
        destinationStore: order.destination_store_name,
        status: receiveResult.status,
        statusLabel: statusLabel(receiveResult.status),
        inspectionId: receiveResult.inspectionId,
        receivedNow: receiveResult.receivedNow,
        damagedNow: receiveResult.damagedNow,
        missingNow: receiveResult.missingNow,
        receivedQuantity: receiveResult.receivedQuantity,
        damagedQuantity: receiveResult.damagedQuantity,
        missingQuantity: receiveResult.missingQuantity,
        remainingQuantity: receiveResult.remainingQuantity,
        totalQuantity: receiveResult.totalQuantity,
        autoRegisteredItems: receiveResult.autoRegisteredItems
      }
    };
    queueNotification(async function () {
      await notifyTransferOrderStatusChanged(response.transferOrder, user);
      await syncLowStockNotifications();
    });
    return response;
  } catch (error) {
    await connection.rollback().catch(function () {});
    await removeTransferEvidenceFiles(savedEvidencePaths);
    throw error;
  } finally {
    connection.release();
  }
}

async function resolveTransferException(id, exceptionId, body, user) {
  await ensureTransferOrderTables();
  user = await hydrateTransferUser(user);
  const transferOrderId = nullablePositiveInteger(id);
  const inspectionItemId = nullablePositiveInteger(exceptionId);
  const resolution = String(body?.resolution || body?.resolutionStatus || body?.resolution_status || "").trim().toLowerCase();
  const resolutionNotes = nullableText(body?.notes || body?.resolutionNotes || body?.resolution_notes);
  const role = String(user?.role || "").toLowerCase();
  if (!transferOrderId || !inspectionItemId) throw httpError(400, "Valid transfer and exception ids are required.");
  if (!["owner", "admin"].includes(role)) throw httpError(403, "Only an owner can resolve transfer issues.");
  if (!TRANSFER_RESOLUTIONS.has(resolution)) throw httpError(400, "Select a valid issue resolution.");
  if (!resolutionNotes) throw httpError(400, "Resolution notes are required.");

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute(
      `SELECT transfer_orders.*,
              transfer_receiving_inspection_items.id AS exception_id,
              transfer_receiving_inspection_items.product_id AS exception_product_id,
              transfer_receiving_inspection_items.item_name AS exception_item_name,
              transfer_receiving_inspection_items.damaged_quantity AS exception_damaged_quantity,
              transfer_receiving_inspection_items.missing_quantity AS exception_missing_quantity,
              transfer_receiving_inspection_items.resolution_status AS exception_resolution_status
       FROM transfer_receiving_inspection_items
       JOIN transfer_receiving_inspections
         ON transfer_receiving_inspections.id = transfer_receiving_inspection_items.inspection_id
       JOIN transfer_orders
         ON transfer_orders.id = transfer_receiving_inspections.transfer_order_id
       WHERE transfer_orders.id = ?
         AND transfer_receiving_inspection_items.id = ?
       LIMIT 1
       FOR UPDATE`,
      [transferOrderId, inspectionItemId]
    );
    const order = rows[0];
    if (!order) throw httpError(404, "Transfer receiving issue was not found.");
    if (!canAccessTransfer(order, user)) throw httpError(403, "Unauthorized access");
    if (order.exception_resolution_status !== "pending") {
      throw httpError(400, "This transfer issue has already been resolved.");
    }

    const employeeName = nullableText(user?.fullName || user?.full_name || user?.username) || "System";
    const employeeId = nullablePositiveInteger(user?.id);
    await connection.execute(
      `UPDATE transfer_receiving_inspection_items
       SET resolution_status = ?,
           resolution_notes = ?,
           resolved_by_user_id = ?,
           resolved_by = ?,
           resolved_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [resolution, resolutionNotes, employeeId, employeeName, inspectionItemId]
    );
    await writeTransferAudit(connection, {
      order,
      orderId: order.id,
      orderNumber: order.order_number,
      sourceStore: { id: order.source_store_id, name: order.source_store_name },
      destinationStore: { id: order.destination_store_id, name: order.destination_store_name },
      employeeId,
      employeeName,
      action: "Transfer Issue Resolved",
      notes: order.exception_item_name + ": " + resolutionLabel(resolution) + ". " + resolutionNotes
    });

    const [pendingRows] = await connection.execute(
      `SELECT COUNT(*) AS pending_count
       FROM transfer_receiving_inspection_items
       JOIN transfer_receiving_inspections
         ON transfer_receiving_inspections.id = transfer_receiving_inspection_items.inspection_id
       WHERE transfer_receiving_inspections.transfer_order_id = ?
         AND transfer_receiving_inspection_items.resolution_status = 'pending'`,
      [transferOrderId]
    );
    let nextStatus = order.status;
    if (Number(pendingRows[0]?.pending_count || 0) === 0 && order.status === "completed_with_issues") {
      nextStatus = "resolved";
      await connection.execute(
        "UPDATE transfer_orders SET status = 'resolved', updated_at = CURRENT_TIMESTAMP WHERE id = ?",
        [transferOrderId]
      );
      await syncLinkedTransferRequestStatus(
        connection,
        order,
        nextStatus,
        "All receiving issues for transfer order " + order.order_number + " were resolved."
      );
    }
    await connection.commit();

    const response = {
      message: "Transfer issue resolved.",
      transferOrder: {
        id: transferOrderId,
        orderNumber: order.order_number,
        sourceStoreId: order.source_store_id,
        destinationStoreId: order.destination_store_id,
        sourceStore: order.source_store_name,
        destinationStore: order.destination_store_name,
        status: nextStatus,
        statusLabel: statusLabel(nextStatus)
      },
      exception: {
        id: inspectionItemId,
        resolutionStatus: resolution,
        resolutionLabel: resolutionLabel(resolution),
        resolutionNotes,
        resolvedBy: employeeName
      }
    };
    queueNotification(async function () {
      await notifyTransferOrderStatusChanged(response.transferOrder, user);
      await syncLowStockNotifications();
    });
    return response;
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

async function cancelTransferOrder(id, user) {
  await ensureTransferOrderTables();
  user = await hydrateTransferUser(user);
  const transferOrderId = nullablePositiveInteger(id);
  if (!transferOrderId) throw httpError(400, "Valid transfer order id is required.");
  if (noStoreAccess(user)) throw httpError(403, "Unauthorized access");

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [orderRows] = await connection.query(
      `SELECT transfer_orders.*,
              COALESCE(SUM(transfer_order_items.received_quantity), 0) AS received_quantity,
              COALESCE(SUM(transfer_order_items.damaged_quantity), 0) AS damaged_quantity,
              COALESCE(SUM(transfer_order_items.missing_quantity), 0) AS missing_quantity
       FROM transfer_orders
       LEFT JOIN transfer_order_items ON transfer_order_items.transfer_order_id = transfer_orders.id
       WHERE transfer_orders.id = ?
       GROUP BY transfer_orders.id
       LIMIT 1
       FOR UPDATE`,
      [transferOrderId]
    );
    const order = orderRows[0];
    if (!order) throw httpError(404, "Transfer order was not found.");
    if (!canAccessTransfer(order, user)) throw httpError(403, "Unauthorized access");
    if (!["draft", "pending_approval", "approved"].includes(String(order.status || ""))) {
      throw httpError(400, "Only draft, pending, or in transit transfers can be cancelled.");
    }
    if (Number(order.received_quantity || 0) > 0 ||
        Number(order.damaged_quantity || 0) > 0 ||
        Number(order.missing_quantity || 0) > 0) {
      throw httpError(400, "Transfers with a receiving inspection cannot be cancelled from this action.");
    }

    if (Number(order.source_deducted || 0)) {
      await returnCancelledTransferItems(connection, order, user);
    }

    const employeeName = nullableText(user?.fullName || user?.full_name || user?.username) || "System";
    const employeeId = nullablePositiveInteger(user?.id);
    await connection.execute(
      `UPDATE transfer_orders
       SET status = 'cancelled',
           source_deducted = 0,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [transferOrderId]
    );
    await writeTransferAudit(connection, {
      order,
      orderId: transferOrderId,
      orderNumber: order.order_number,
      sourceStore: { id: order.source_store_id, name: order.source_store_name },
      destinationStore: { id: order.destination_store_id, name: order.destination_store_name },
      employeeId,
      employeeName,
      action: "Cancelled Transfer",
      notes: Number(order.source_deducted || 0)
        ? "Cancelled transfer order " + order.order_number + " and restored source branch stock."
        : "Cancelled transfer order " + order.order_number + ". No stock rollback was required."
    });
    await syncLinkedTransferRequestStatus(connection, order, "cancelled", "Generated transfer order " + order.order_number + " was cancelled.");
    await connection.commit();
    const response = {
      message: "Transfer cancelled.",
      transferOrder: {
        id: transferOrderId,
        orderNumber: order.order_number,
        sourceStoreId: order.source_store_id,
        destinationStoreId: order.destination_store_id,
        sourceStore: order.source_store_name,
        destinationStore: order.destination_store_name,
        status: "cancelled",
        statusLabel: statusLabel("cancelled"),
        sourceDeducted: false
      }
    };
    queueNotification(async function () {
      await notifyTransferOrderStatusChanged(response.transferOrder, user);
      await syncLowStockNotifications();
    });
    return response;
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

async function deleteTransferOrders(ids, user) {
  await ensureTransferOrderTables();
  user = await hydrateTransferUser(user);
  const transferOrderIds = Array.from(new Set((Array.isArray(ids) ? ids : []).map(Number).filter(function (id) {
    return Number.isInteger(id) && id > 0;
  })));
  if (!transferOrderIds.length) throw httpError(400, "Select at least one transfer order.");
  if (transferOrderIds.length > 50) throw httpError(400, "You can delete up to 50 selected transfer orders at a time.");
  if (noStoreAccess(user)) throw httpError(403, "Unauthorized access");

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [orders] = await connection.query(
      `SELECT transfer_orders.*,
              COALESCE(SUM(transfer_order_items.received_quantity), 0) AS received_quantity,
              COALESCE(SUM(transfer_order_items.damaged_quantity), 0) AS damaged_quantity,
              COALESCE(SUM(transfer_order_items.missing_quantity), 0) AS missing_quantity
       FROM transfer_orders
       LEFT JOIN transfer_order_items ON transfer_order_items.transfer_order_id = transfer_orders.id
       WHERE transfer_orders.id IN (?)
       GROUP BY transfer_orders.id
       FOR UPDATE`,
      [transferOrderIds]
    );
    if (orders.length !== transferOrderIds.length) {
      throw httpError(404, "One or more selected transfer orders were not found.");
    }
    const unauthorized = orders.find(function (order) {
      return !canAccessTransfer(order, user);
    });
    if (unauthorized) throw httpError(403, "Unauthorized access");

    const blockedStatuses = new Set(["partially_received", "completed", "completed_with_issues", "resolved", "created", "rejected", "cancelled"]);
    const blocked = orders.filter(function (order) {
      return blockedStatuses.has(String(order.status || "")) ||
        Number(order.received_quantity || 0) > 0 ||
        Number(order.damaged_quantity || 0) > 0 ||
        Number(order.missing_quantity || 0) > 0;
    });
    const cancellable = orders.filter(function (order) {
      return !blocked.some(function (item) { return Number(item.id) === Number(order.id); }) &&
        Number(order.source_deducted || 0) === 1 &&
        ["approved", "pending_approval"].includes(String(order.status || ""));
    });
    const deletable = orders.filter(function (order) {
      return !blocked.some(function (item) { return Number(item.id) === Number(order.id); }) &&
        !cancellable.some(function (item) { return Number(item.id) === Number(order.id); }) &&
        Number(order.source_deducted || 0) === 0 &&
        Number(order.received_quantity || 0) === 0 &&
        Number(order.damaged_quantity || 0) === 0 &&
        Number(order.missing_quantity || 0) === 0 &&
        ["draft", "pending_approval", "approved"].includes(String(order.status || ""));
    });
    const skipped = blocked.concat(orders.filter(function (order) {
      return !blocked.some(function (item) { return Number(item.id) === Number(order.id); }) &&
        !cancellable.some(function (item) { return Number(item.id) === Number(order.id); }) &&
        !deletable.some(function (item) { return Number(item.id) === Number(order.id); });
    })).map(function (order) {
      const status = String(order.status || "");
      const received = Number(order.received_quantity || 0);
      const issues = Number(order.damaged_quantity || 0) + Number(order.missing_quantity || 0);
      let reason = "Transfer cannot be cancelled from its current status";
      if (received > 0 || issues > 0 || status === "partially_received") reason = "Transfer has a receiving inspection";
      if (["completed", "completed_with_issues", "resolved", "created"].includes(status)) reason = "Transfer is completed";
      if (status === "cancelled") reason = "Transfer is already cancelled";
      if (status === "rejected") reason = "Transfer is already rejected";
      return {
        id: order.id,
        orderNumber: order.order_number,
        status: order.status,
        reason
      };
    });
    if (!deletable.length && !cancellable.length) {
      throw httpError(400, "Selected transfer orders cannot be cancelled because they are partially received, completed, or already closed.");
    }

    const employeeName = nullableText(user?.fullName || user?.full_name || user?.username) || "System";
    const employeeId = nullablePositiveInteger(user?.id);
    for (const order of cancellable) {
      await returnCancelledTransferItems(connection, order, user);
      await connection.execute(
        `UPDATE transfer_orders
         SET status = 'cancelled',
             source_deducted = 0,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [order.id]
      );
      await writeTransferAudit(connection, {
        order,
        orderId: order.id,
        orderNumber: order.order_number,
        sourceStore: { id: order.source_store_id, name: order.source_store_name },
        destinationStore: { id: order.destination_store_id, name: order.destination_store_name },
        employeeId,
        employeeName,
        action: "Cancelled Transfer",
        notes: "Cancelled transfer order " + order.order_number + " and restored source branch stock."
      });
      await syncLinkedTransferRequestStatus(connection, order, "cancelled", "Generated transfer order " + order.order_number + " was cancelled.");
    }

    for (const order of deletable) {
      await writeTransferAudit(connection, {
        order,
        orderId: order.id,
        orderNumber: order.order_number,
        sourceStore: { id: order.source_store_id, name: order.source_store_name },
        destinationStore: { id: order.destination_store_id, name: order.destination_store_name },
        employeeId,
        employeeName,
        action: "Transfer Deleted",
        notes: "Deleted transfer order " + order.order_number + ". No stock movement had been applied."
      });
    }

    if (deletable.length) {
      await connection.query(
        "DELETE FROM transfer_orders WHERE id IN (?)",
        [deletable.map(function (order) { return order.id; })]
      );
    }
    await connection.commit();
    return {
      message: "Transfer order selection processed.",
      deletedCount: deletable.length,
      deletedIds: deletable.map(function (order) { return order.id; }),
      cancelledCount: cancellable.length,
      cancelledIds: cancellable.map(function (order) { return order.id; }),
      skipped
    };
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

async function returnCancelledTransferItems(connection, order, user) {
  const [items] = await connection.execute(
    `SELECT product_id, variant_id, item_name, quantity, received_quantity, damaged_quantity, missing_quantity
     FROM transfer_order_items
     WHERE transfer_order_id = ?`,
    [order.id]
  );
  if (!items.length) throw httpError(400, "This transfer has no items to cancel.");

  const employeeName = nullableText(user?.fullName || user?.full_name || user?.username || order.created_by) || "System";
  const employeeId = nullablePositiveInteger(user?.id);
  for (const item of items) {
    if (Number(item.received_quantity || 0) > 0 ||
        Number(item.damaged_quantity || 0) > 0 ||
        Number(item.missing_quantity || 0) > 0) {
      throw httpError(400, "Transfers with a receiving inspection require controlled reversal handling.");
    }
    const quantity = Number(item.quantity || 0);
    if (!quantity) continue;
    const [productRows] = await connection.execute(
      `SELECT id, name, in_stock, low_stock, optimal_stock, default_purchase_cost, cost, expiration_date
       FROM products
       WHERE id = ?
       FOR UPDATE`,
      [item.product_id]
    );
    const product = productRows[0] || { id: item.product_id, name: item.item_name, in_stock: 0 };
    await returnTransferSourceStock(connection, {
      product,
      variantId: item.variant_id == null ? null : Number(item.variant_id),
      sourceStore: { id: order.source_store_id, name: order.source_store_name },
      employeeId,
      employeeName,
      notes: order.notes,
      quantity,
      orderNumber: order.order_number,
      reason: "Transfer Cancelled"
    });
  }
}

async function repairUndeductedTransferSources(user) {
  await ensureTransferOrderTables();
  user = await hydrateTransferUser(user || { role: "owner", username: "System" });
  const [orders] = await pool.execute(
    `SELECT id
     FROM transfer_orders
     WHERE source_deducted = 0
       AND status NOT IN ('draft', 'rejected', 'cancelled')
     ORDER BY id ASC`
  );
  const repaired = [];
  const failed = [];

  for (const candidate of orders) {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [orderRows] = await connection.execute(
        `SELECT *
         FROM transfer_orders
         WHERE id = ?
           AND source_deducted = 0
           AND status NOT IN ('draft', 'rejected', 'cancelled')
         FOR UPDATE`,
        [candidate.id]
      );
      const order = orderRows[0];
      if (!order) {
        await connection.rollback();
        continue;
      }
      await ensureTransferSourceStockDeducted(connection, order, user);
      repaired.push({
        id: order.id,
        orderNumber: order.order_number,
        status: order.status
      });
      await connection.commit();
    } catch (error) {
      await connection.rollback().catch(function () {});
      failed.push({
        id: candidate.id,
        message: error.message || "Unable to deduct source stock."
      });
    } finally {
      connection.release();
    }
  }

  return { repairedCount: repaired.length, failedCount: failed.length, repaired, failed };
}

function normalizeReceiveItems(items) {
  let aggregateEvidenceBytes = 0;
  const normalized = (Array.isArray(items) ? items : []).map(function (item, index) {
    item = item || {};
    const itemId = nullablePositiveInteger(item.id || item.itemId || item.item_id || item.transferOrderItemId || item.transfer_order_item_id);
    if (!itemId) throw httpError(400, "Each receiving item must reference a valid transfer item.");
    const received = normalizeReceiveQuantity(
      item.received ?? item.receivedQuantity ?? item.received_quantity ?? item.goodQuantity ?? item.good_quantity ?? item.quantity,
      "Good",
      index
    );
    const damaged = normalizeReceiveQuantity(
      item.damaged ?? item.damagedQuantity ?? item.damaged_quantity,
      "Damaged",
      index
    );
    const missing = normalizeReceiveQuantity(
      item.missing ?? item.missingQuantity ?? item.missing_quantity,
      "Missing",
      index
    );
    const issueReason = nullableText(item.issueReason || item.issue_reason || item.damageReason || item.damage_reason);
    const evidence = normalizeReceiveEvidence(item);
    evidence.forEach(function (photo) {
      aggregateEvidenceBytes += estimateTransferEvidenceBytes(photo.data);
    });
    if (aggregateEvidenceBytes > MAX_TRANSFER_EVIDENCE_TOTAL_BYTES) {
      throw httpError(400, "Transfer evidence photos exceed the 40 MB total limit. Remove photos or choose smaller images.");
    }
    return { itemId, received, damaged, missing, issueReason, evidence };
  });
  const seenItemIds = new Set();
  normalized.forEach(function (item) {
    if (seenItemIds.has(item.itemId)) {
      throw httpError(400, "Each transfer item may appear only once in a receiving inspection.");
    }
    seenItemIds.add(item.itemId);
  });
  return normalized;
}

function estimateTransferEvidenceBytes(dataUrl) {
  const value = String(dataUrl || "");
  const comma = value.indexOf(",");
  if (comma < 0) return 0;
  const encoded = value.slice(comma + 1).replace(/\s/g, "");
  if (!encoded.length) return 0;
  const padding = encoded.endsWith("==") ? 2 : encoded.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor(encoded.length * 3 / 4) - padding);
}

function normalizeReceiveQuantity(value, label, index) {
  const supplied = value !== undefined && value !== null && value !== "";
  if (!supplied) return 0;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || !Number.isInteger(number)) {
    throw httpError(400, label + " quantity must be a non-negative whole number for receiving item " + (index + 1) + ".");
  }
  return number;
}

function normalizeReceiveEvidence(item) {
  const suppliedEvidence = item.evidence ?? item.evidenceFiles ?? item.evidence_files ?? item.photos;
  let entries = Array.isArray(suppliedEvidence) ? suppliedEvidence : [];
  const legacyData = nullableText(item.evidenceData || item.evidence_data || item.imageData || item.image_data);
  const legacyName = nullableText(item.evidenceName || item.evidence_name || item.fileName || item.file_name);
  if (!entries.length && legacyData) entries = [{ data: legacyData, name: legacyName }];
  if (entries.length > MAX_TRANSFER_EVIDENCE_FILES) {
    throw httpError(400, "A maximum of 3 evidence photos is allowed per inspected item.");
  }
  return entries.map(function (entry) {
    const value = typeof entry === "string" ? { data: entry } : (entry || {});
    const data = nullableText(value.data || value.dataUrl || value.data_url || value.evidenceData || value.evidence_data);
    const blobPathname = nullableText(value.blobPathname || value.blob_pathname);
    const name = nullableText(value.name || value.fileName || value.file_name || value.evidenceName || value.evidence_name);
    if (!data && !blobPathname) throw httpError(400, "Each evidence photo must include valid image data.");
    if (data && objectStorage.isVercelBlobEnabled()) {
      throw httpError(400, "Upload transfer evidence directly to private storage and retry.");
    }
    return { data, blobPathname, name };
  });
}

async function receiveTransferItems(connection, order, receiveItems, user, inspectionNotes, savedEvidencePaths = []) {
  const [items] = await connection.execute(
    `SELECT id, product_id, variant_id, item_name, quantity, received_quantity, damaged_quantity, missing_quantity
     FROM transfer_order_items
     WHERE transfer_order_id = ?
     FOR UPDATE`,
    [order.id]
  );
  if (!items.length) throw httpError(400, "This transfer has no items to receive.");

  const requestedById = new Map(receiveItems.map(function (item) {
    return [Number(item.itemId), item];
  }));
  const knownItemIds = new Set(items.map(function (item) { return Number(item.id); }));
  const unknownItem = receiveItems.find(function (item) {
    return !knownItemIds.has(Number(item.itemId));
  });
  if (unknownItem) throw httpError(400, "The receiving inspection contains an item that is not part of this transfer.");
  const receives = [];
  let storedEvidenceBytes = 0;
  for (const item of items) {
    const ordered = Number(item.quantity || 0);
    const alreadyReceived = Number(item.received_quantity || 0);
    const alreadyDamaged = Number(item.damaged_quantity || 0);
    const alreadyMissing = Number(item.missing_quantity || 0);
    if (ordered < 0 || alreadyReceived < 0 || alreadyDamaged < 0 || alreadyMissing < 0 ||
        alreadyReceived + alreadyDamaged + alreadyMissing > ordered) {
      throw httpError(409, "Transfer accounting is inconsistent for " + item.item_name + ". No stock was changed.");
    }
    const remaining = Math.max(0, ordered - alreadyReceived - alreadyDamaged - alreadyMissing);
    const request = requestedById.get(Number(item.id));
    if (!remaining) {
      if (request && Number(request.received || 0) + Number(request.damaged || 0) + Number(request.missing || 0) > 0) {
        throw httpError(400, item.item_name + " has already been fully accounted for.");
      }
      continue;
    }
    if (!request) {
      throw httpError(400, "Complete the receiving inspection for " + item.item_name + ".");
    }
    const received = Number(request.received || 0);
    const damaged = Number(request.damaged || 0);
    const missing = Number(request.missing || 0);
    const accounted = received + damaged + missing;
    if (accounted !== remaining) {
      throw httpError(
        400,
        "Good, damaged, and missing quantities must equal the remaining sent quantity of " +
          remaining + " for " + item.item_name + "."
      );
    }
    if ((damaged > 0 || missing > 0) && !nullableText(request?.issueReason)) {
      throw httpError(400, "Enter an issue reason for " + item.item_name + ".");
    }
    const evidence = Array.isArray(request?.evidence) ? request.evidence.map(function (photo) {
      return {
        data: photo.data,
        name: photo.name,
        payload: normalizeTransferEvidence(photo.data)
      };
    }) : [];
    if (evidence.length > MAX_TRANSFER_EVIDENCE_FILES) {
      throw httpError(400, "A maximum of 3 evidence photos is allowed for " + item.item_name + ".");
    }
    if ((damaged > 0 || missing > 0) && evidence.length === 0) {
      throw httpError(400, "Add at least one evidence photo for " + item.item_name + " when damaged or missing quantities are reported.");
    }
    receives.push({
      item,
      received,
      damaged,
      missing,
      issueReason: nullableText(request?.issueReason),
      evidence,
      remaining
    });
  }

  if (!receives.length) throw httpError(400, "Enter at least one good, damaged, or missing quantity.");

  const employeeName = nullableText(user?.fullName || user?.full_name || user?.username || order.created_by) || "System";
  const employeeId = nullablePositiveInteger(user?.id);
  const totalGoodNow = receives.reduce(function (sum, receive) { return sum + receive.received; }, 0);
  const totalDamagedNow = receives.reduce(function (sum, receive) { return sum + receive.damaged; }, 0);
  const totalMissingNow = receives.reduce(function (sum, receive) { return sum + receive.missing; }, 0);
  const [inspectionResult] = await connection.execute(
    `INSERT INTO transfer_receiving_inspections
     (transfer_order_id, destination_store_id, inspected_by_user_id, inspected_by,
      inspection_notes, total_good_quantity, total_damaged_quantity, total_missing_quantity)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      order.id,
      order.destination_store_id,
      employeeId,
      employeeName,
      nullableText(inspectionNotes),
      totalGoodNow,
      totalDamagedNow,
      totalMissingNow
    ]
  );
  const inspectionId = Number(inspectionResult.insertId);
  let autoRegisteredItems = 0;
  for (const receive of receives) {
    const item = receive.item;
    const [productRows] = await connection.execute(
      `SELECT id, name, in_stock, low_stock, optimal_stock, default_purchase_cost, cost, expiration_date
       FROM products
       WHERE id = ?
       FOR UPDATE`,
      [item.product_id]
    );
    const product = productRows[0] || { id: item.product_id, name: item.item_name, in_stock: 0 };
    if (Number(receive.received || 0) > 0) {
      const stockResult = await receiveTransferDestinationStock(connection, {
        product,
        variantId: item.variant_id == null ? null : Number(item.variant_id),
        transferOrderItemId: Number(item.id),
        sourceStore: { id: order.source_store_id, name: order.source_store_name },
        destinationStore: { id: order.destination_store_id, name: order.destination_store_name },
        employeeId,
        employeeName,
        notes: order.notes,
        quantity: Number(receive.received || 0),
        orderNumber: order.order_number
      });
      if (stockResult.registered) autoRegisteredItems += 1;
    }
    const storedEvidence = [];
    for (const photo of receive.evidence) {
      const storedPhoto = await saveTransferEvidence({
        dataUrl: photo.data,
        blobPathname: photo.blobPathname,
        fileName: photo.name,
        normalizedPayload: photo.payload,
        orderNumber: order.order_number,
        itemId: item.id,
        transferId: order.id,
        userId: user && user.id
      });
      storedEvidenceBytes += Number(storedPhoto.fileSize || 0);
      if (storedEvidenceBytes > MAX_TRANSFER_EVIDENCE_TOTAL_BYTES) {
        throw httpError(400, "Transfer evidence photos exceed the 40 MB total limit. Remove photos or choose smaller images.");
      }
      storedEvidence.push(storedPhoto);
      savedEvidencePaths.push(storedPhoto.path);
    }
    const evidencePath = storedEvidence[0]?.path || "";
    const hasIssue = receive.damaged > 0 || receive.missing > 0;
    const [inspectionItemResult] = await connection.execute(
      `INSERT INTO transfer_receiving_inspection_items
       (inspection_id, transfer_order_item_id, product_id, item_name,
        good_quantity, damaged_quantity, missing_quantity, issue_reason,
        evidence_path, resolution_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        inspectionId,
        item.id,
        item.product_id,
        item.item_name,
        receive.received,
        receive.damaged,
        receive.missing,
        receive.issueReason,
        evidencePath || null,
        hasIssue ? "pending" : "not_required"
      ]
    );
    for (const storedPhoto of storedEvidence) {
      await connection.execute(
        `INSERT INTO transfer_receiving_inspection_evidence
         (inspection_item_id, evidence_path, original_file_name, mime_type, file_size)
         VALUES (?, ?, ?, ?, ?)`,
        [
          inspectionItemResult.insertId,
          storedPhoto.path,
          storedPhoto.originalName,
          storedPhoto.mimeType,
          storedPhoto.fileSize
        ]
      );
    }
    const [itemUpdateResult] = await connection.execute(
      `UPDATE transfer_order_items
       SET received_quantity = received_quantity + ?,
           damaged_quantity = damaged_quantity + ?,
           missing_quantity = missing_quantity + ?
       WHERE id = ?
         AND received_quantity + damaged_quantity + missing_quantity + ? = quantity`,
      [
        receive.received,
        receive.damaged,
        receive.missing,
        item.id,
        receive.received + receive.damaged + receive.missing
      ]
    );
    if (Number(itemUpdateResult.affectedRows || 0) !== 1) {
      throw httpError(409, "The receiving quantities changed while saving. No stock was changed.");
    }
    if (hasIssue) {
      await recordTransferExceptionAudit(connection, {
        product,
        destinationStore: { id: order.destination_store_id, name: order.destination_store_name },
        employeeId,
        employeeName,
        damaged: receive.damaged,
        missing: receive.missing,
        issueReason: receive.issueReason,
        orderNumber: order.order_number
      });
    }
  }

  const totalQuantity = items.reduce(function (sum, item) {
    return sum + Number(item.quantity || 0);
  }, 0);
  const receivedQuantity = items.reduce(function (sum, item) {
    const additional = receives.find(function (receive) { return Number(receive.item.id) === Number(item.id); });
    return sum + Number(item.received_quantity || 0) + Number(additional?.received || 0);
  }, 0);
  const damagedQuantity = items.reduce(function (sum, item) {
    const additional = receives.find(function (receive) { return Number(receive.item.id) === Number(item.id); });
    return sum + Number(item.damaged_quantity || 0) + Number(additional?.damaged || 0);
  }, 0);
  const missingQuantity = items.reduce(function (sum, item) {
    const additional = receives.find(function (receive) { return Number(receive.item.id) === Number(item.id); });
    return sum + Number(item.missing_quantity || 0) + Number(additional?.missing || 0);
  }, 0);
  const accountedQuantity = receivedQuantity + damagedQuantity + missingQuantity;
  if (accountedQuantity !== totalQuantity) {
    throw httpError(409, "The receiving inspection did not account for every sent item. No stock was changed.");
  }
  const hasIssues = damagedQuantity + missingQuantity > 0;
  let pendingResolutionCount = 0;
  if (hasIssues) {
    const [pendingRows] = await connection.execute(
      `SELECT COUNT(*) AS pending_count
       FROM transfer_receiving_inspection_items
       JOIN transfer_receiving_inspections
         ON transfer_receiving_inspections.id = transfer_receiving_inspection_items.inspection_id
       WHERE transfer_receiving_inspections.transfer_order_id = ?
         AND transfer_receiving_inspection_items.resolution_status = 'pending'`,
      [order.id]
    );
    pendingResolutionCount = Number(pendingRows[0]?.pending_count || 0);
  }
  return {
    inspectionId,
    totalQuantity,
    receivedNow: totalGoodNow,
    damagedNow: totalDamagedNow,
    missingNow: totalMissingNow,
    receivedQuantity,
    damagedQuantity,
    missingQuantity,
    remainingQuantity: Math.max(0, totalQuantity - accountedQuantity),
    autoRegisteredItems,
    status: hasIssues ? (pendingResolutionCount > 0 ? "completed_with_issues" : "resolved") : "completed"
  };
}

async function deductTransferOrderItems(connection, order, user) {
  const [items] = await connection.execute(
    "SELECT id, product_id, variant_id, item_name, quantity FROM transfer_order_items WHERE transfer_order_id = ?",
    [order.id]
  );
  if (!items.length) throw httpError(400, "This transfer has no items to send.");

  const employeeName = nullableText(user?.fullName || user?.full_name || user?.username || order.created_by) || "System";
  const employeeId = nullablePositiveInteger(user?.id);
  const nearExpiryCutoff = await getTransferNearExpiryCutoff(connection, user);
  for (const item of items) {
    const [productRows] = await connection.execute(
      `SELECT id, name, in_stock, low_stock, optimal_stock, default_purchase_cost, cost
       FROM products
       WHERE id = ?
       FOR UPDATE`,
      [item.product_id]
    );
    const product = productRows[0] || { id: item.product_id, name: item.item_name, in_stock: 0 };
    await deductTransferSourceStock(connection, {
      product,
      variantId: item.variant_id == null ? null : Number(item.variant_id),
      sourceStore: { id: order.source_store_id, name: order.source_store_name },
      employeeId,
      employeeName,
      notes: order.notes,
      quantity: Number(item.quantity || 0),
      orderNumber: order.order_number,
      transferOrderItemId: Number(item.id),
      nearExpiryCutoff
    });
  }
}

async function getTransferNearExpiryCutoff(connection, user) {
  const settingsResult = await getStoreConfiguration("settings", user);
  const configuredMonths = Number(settingsResult && settingsResult.settings && settingsResult.settings.nearExpiryAlertMonths);
  const nearExpiryMonths = Number.isInteger(configuredMonths) && configuredMonths >= 3 && configuredMonths <= 6 ? configuredMonths : 3;
  const [dateRows] = await connection.execute("SELECT DATE_FORMAT(CURRENT_DATE, '%Y-%m-%d') AS today");
  return addTransferMonthsClamped(String(dateRows[0]?.today || ""), nearExpiryMonths);
}

function addTransferMonthsClamped(dateString, months) {
  const match = String(dateString || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return "9999-12-31";
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const targetMonth = month + Number(months || 0);
  const targetYear = year + Math.floor(targetMonth / 12);
  const normalizedMonth = targetMonth % 12;
  const lastDay = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate();
  return [targetYear, String(normalizedMonth + 1).padStart(2, "0"), String(Math.min(day, lastDay)).padStart(2, "0")].join("-");
}

async function ensureTransferSourceStockDeducted(connection, order, user) {
  if (Number(order.source_deducted || 0)) return false;
  await deductTransferOrderItems(connection, order, user);
  await markTransferSourceDeducted(connection, order.id);
  order.source_deducted = 1;
  return true;
}

async function markTransferSourceDeducted(connection, transferOrderId) {
  await connection.execute(
    "UPDATE transfer_orders SET source_deducted = 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
    [transferOrderId]
  );
}

async function returnRejectedTransferItems(connection, order, user) {
  const [items] = await connection.execute(
    `SELECT product_id, variant_id, item_name, quantity, received_quantity, damaged_quantity, missing_quantity
     FROM transfer_order_items
     WHERE transfer_order_id = ?`,
    [order.id]
  );
  if (!items.length) throw httpError(400, "This transfer has no items to reject.");

  const employeeName = nullableText(user?.fullName || user?.full_name || user?.username || order.created_by) || "System";
  const employeeId = nullablePositiveInteger(user?.id);
  for (const item of items) {
    const remaining = Math.max(
      0,
      Number(item.quantity || 0) -
        Number(item.received_quantity || 0) -
        Number(item.damaged_quantity || 0) -
        Number(item.missing_quantity || 0)
    );
    if (!remaining) continue;
    const [productRows] = await connection.execute(
      `SELECT id, name, in_stock, low_stock, optimal_stock, default_purchase_cost, cost
       FROM products
       WHERE id = ?
       FOR UPDATE`,
      [item.product_id]
    );
    const product = productRows[0] || { id: item.product_id, name: item.item_name, in_stock: 0 };
    await returnTransferSourceStock(connection, {
      product,
      variantId: item.variant_id == null ? null : Number(item.variant_id),
      sourceStore: { id: order.source_store_id, name: order.source_store_name },
      employeeId,
      employeeName,
      notes: order.notes,
      quantity: remaining,
      orderNumber: order.order_number
    });
  }
}

async function resolveTransferVariant(connection, productId, variantId) {
  if (!variantId) return null;
  const [rows] = await connection.execute(
    "SELECT id, variant_name FROM product_variants WHERE id = ? AND product_id = ? LIMIT 1 FOR UPDATE",
    [variantId, productId]
  );
  if (!rows[0]) throw httpError(400, "Selected variant does not belong to this item.");
  return rows[0];
}

async function ensureTransferDestinationVariantStock(connection, product, variantId, storeId) {
  await resolveTransferVariant(connection, product.id, variantId);
  const [result] = await connection.execute(
    `INSERT IGNORE INTO product_variant_store_inventory
     (variant_id, store_id, in_stock, is_available)
     VALUES (?, ?, 0, ?)`,
    [variantId, storeId, product.is_available ? 1 : 0]
  );
  return Number(result.affectedRows || 0) > 0;
}

async function lockTransferStoreStock(connection, product, storeId, seedUnallocatedStock, variantId) {
  if (variantId) {
    const stock = await lockVariantStock(connection, product, variantId, storeId);
    if (!stock) throw httpError(400, "Selected variant does not belong to this item.");
    return Object.assign({}, stock, { storeId: Number(storeId) });
  }
  const [rows] = await connection.execute(
    "SELECT store_id, in_stock, default_purchase_cost FROM product_store_inventory WHERE product_id = ? AND store_id = ? FOR UPDATE",
    [product.id, storeId]
  );
  const existing = rows[0];
  if (existing) {
    await connection.execute(
      "INSERT IGNORE INTO product_stores (product_id, store_id) VALUES (?, ?)",
      [product.id, storeId]
    );
    return {
      storeId: Number(storeId),
      inStock: stockNumber(existing.in_stock),
      unitCost: resolveTransferUnitCost(existing.default_purchase_cost, product)
    };
  }

  const initialStock = seedUnallocatedStock && !rows.length ? stockNumber(product.in_stock ?? product.inStock) : 0;
  const registration = await ensureBranchProductRegistration(connection, product, storeId, { initialStock });
  return { storeId: Number(storeId), inStock: registration.inStock, unitCost: registration.unitCost, registered: registration.registered };
}

async function readTransferStoreStock(connection, product, storeId, variantId) {
  if (variantId) {
    const [rows] = await connection.execute(
      `SELECT variant_inventory.in_stock, parent_inventory.default_purchase_cost
       FROM product_variant_store_inventory AS variant_inventory
       LEFT JOIN product_store_inventory AS parent_inventory
         ON parent_inventory.product_id = ? AND parent_inventory.store_id = variant_inventory.store_id
       WHERE variant_inventory.variant_id = ? AND variant_inventory.store_id = ? LIMIT 1`,
      [product.id, variantId, storeId]
    );
    return {
      storeId: Number(storeId),
      inStock: stockNumber(rows[0]?.in_stock),
      unitCost: resolveTransferUnitCost(rows[0]?.default_purchase_cost, product),
      registered: Boolean(rows[0])
    };
  }
  const [rows] = await connection.execute(
    `SELECT in_stock, default_purchase_cost
     FROM product_store_inventory
     WHERE product_id = ? AND store_id = ?
     LIMIT 1`,
    [product.id, storeId]
  );
  const existing = rows[0];
  return {
    storeId: Number(storeId),
    inStock: stockNumber(existing?.in_stock),
    unitCost: resolveTransferUnitCost(existing?.default_purchase_cost, product),
    registered: Boolean(existing)
  };
}

function resolveTransferUnitCost(storeCost, product) {
  return getEffectiveItemCost({
    branchCost: storeCost,
    productManualCost: product?.default_purchase_cost ?? product?.defaultPurchaseCost,
    supplierCost: product?.cost
  }) || null;
}

async function deductTransferSourceStock(connection, context) {
  await ensureInventoryBatches();
  const sourceStock = await lockTransferStoreStock(connection, context.product, context.sourceStore.id, false, context.variantId);
  const quantity = stockNumber(context.quantity);
  if (quantity > sourceStock.inStock) {
    throw httpError(400, "Transfer quantity is higher than current stock for " + context.product.name + ".");
  }
  const allocations = await consumeInventoryBatches(connection, {
    productId: context.product.id,
    variantId: context.variantId,
    storeId: context.sourceStore.id,
    quantity,
    sellableOnly: true,
    preferNonNearExpiryUntil: context.nearExpiryCutoff
  });
  if (!context.transferOrderItemId) {
    throw httpError(500, "Transfer item reference is required for batch tracking.");
  }
  for (const allocation of allocations) {
    await connection.execute(
      `INSERT INTO transfer_order_batch_allocations
         (transfer_order_item_id, source_batch_id, expiration_date, unit_cost, stock_condition, quantity)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [context.transferOrderItemId, allocation.batchId, allocation.expirationDate, allocation.unitCost, allocation.stockCondition || "sellable", allocation.quantity]
    );
  }

  const sourceAfter = stockNumber(sourceStock.inStock - quantity);
  if (context.variantId) {
    await setVariantStoreStock(connection, context.product, context.variantId, context.sourceStore.id, sourceAfter, { skipBatchSync: true });
  } else {
    await connection.execute(
      "UPDATE product_store_inventory SET in_stock = ?, updated_at = CURRENT_TIMESTAMP WHERE product_id = ? AND store_id = ?",
      [sourceAfter, context.product.id, context.sourceStore.id]
    );
    await syncProductStockTotal(connection, context.product.id);
  }
  await connection.execute(
    `INSERT INTO inventory_history
     (product_id, item_name, store_id, store_name, employee_id, employee_name, created_by,
      reason, notes, adjustment, stock_after, unit_cost, reference)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      context.product.id,
      context.product.name,
      context.sourceStore.id,
      context.sourceStore.name,
      context.employeeId,
      context.employeeName,
      context.employeeName,
      "Transfer Out",
      context.notes,
      -quantity,
      sourceAfter,
      sourceStock.unitCost,
      context.orderNumber
    ]
  );
}

async function receiveTransferDestinationStock(connection, context) {
  await ensureInventoryBatches();
  const variantRegistered = context.variantId
    ? await ensureTransferDestinationVariantStock(
      connection,
      context.product,
      context.variantId,
      context.destinationStore.id
    )
    : false;
  const destinationStock = await lockTransferStoreStock(connection, context.product, context.destinationStore.id, false, context.variantId);
  const quantity = stockNumber(context.quantity);
  const [allocationRows] = await connection.execute(
    `SELECT id, source_batch_id, expiration_date, unit_cost, stock_condition, quantity, quantity_received
     FROM transfer_order_batch_allocations
     WHERE transfer_order_item_id = ?
     ORDER BY CASE WHEN expiration_date IS NULL THEN 1 ELSE 0 END, expiration_date ASC, id ASC
     FOR UPDATE`,
    [context.transferOrderItemId]
  );
  if (allocationRows.length) {
    let remaining = quantity;
    for (const allocation of allocationRows) {
      if (remaining <= 0.0001) break;
      const notReceived = Math.max(0, Number(allocation.quantity) - Number(allocation.quantity_received));
      const received = Math.min(notReceived, remaining);
      if (received <= 0) continue;
      await recordInventoryBatch(connection, {
        productId: context.product.id,
        variantId: context.variantId,
        storeId: context.destinationStore.id,
        quantity: received,
        unitCost: allocation.unit_cost,
        expirationDate: allocation.expiration_date,
        stockCondition: allocation.stock_condition || "sellable",
        sourceType: "transfer",
        sourceReference: context.orderNumber
      });
      await connection.execute(
        "UPDATE transfer_order_batch_allocations SET quantity_received = quantity_received + ? WHERE id = ?",
        [received, allocation.id]
      );
      remaining -= received;
    }
    if (remaining > 0.0001) throw httpError(409, "Received transfer quantity exceeds its tracked expiry batches.");
  } else {
    await recordInventoryBatch(connection, {
      productId: context.product.id,
      variantId: context.variantId,
      storeId: context.destinationStore.id,
      quantity,
      unitCost: destinationStock.unitCost || 0,
      expirationDate: context.product.expiration_date || null,
      sourceType: "transfer",
      sourceReference: context.orderNumber
    });
  }
  const destinationAfter = stockNumber(destinationStock.inStock + quantity);
  if (context.variantId) {
    await setVariantStoreStock(connection, context.product, context.variantId, context.destinationStore.id, destinationAfter, { skipBatchSync: true });
  } else {
    await connection.execute(
      "UPDATE product_store_inventory SET in_stock = ?, updated_at = CURRENT_TIMESTAMP WHERE product_id = ? AND store_id = ?",
      [destinationAfter, context.product.id, context.destinationStore.id]
    );
    await syncProductStockTotal(connection, context.product.id);
  }
  await connection.execute(
    `INSERT INTO inventory_history
     (product_id, item_name, store_id, store_name, employee_id, employee_name, created_by,
      reason, notes, adjustment, stock_after, unit_cost, reference)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      context.product.id,
      context.product.name,
      context.destinationStore.id,
      context.destinationStore.name,
      context.employeeId,
      context.employeeName,
      context.employeeName,
      "Transfer In",
      context.notes,
      quantity,
      destinationAfter,
      destinationStock.unitCost,
      context.orderNumber
    ]
  );
  return { registered: variantRegistered || Boolean(destinationStock.registered) };
}

async function recordTransferExceptionAudit(connection, context) {
  const destinationStock = await readTransferStoreStock(
    connection,
    context.product,
    context.destinationStore.id,
    context.variantId
  );
  const auditRows = [];
  if (Number(context.damaged || 0) > 0) {
    auditRows.push({
      reason: "Damaged Quantity",
      notes: context.damaged + " damaged item(s). " + context.issueReason
    });
  }
  if (Number(context.missing || 0) > 0) {
    auditRows.push({
      reason: "Missing Quantity",
      notes: context.missing + " missing item(s). " + context.issueReason
    });
  }
  for (const audit of auditRows) {
    await connection.execute(
      `INSERT INTO inventory_history
       (product_id, item_name, store_id, store_name, employee_id, employee_name, created_by,
        reason, notes, adjustment, stock_after, unit_cost, reference)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        context.product.id,
        context.product.name,
        context.destinationStore.id,
        context.destinationStore.name,
        context.employeeId,
        context.employeeName,
        context.employeeName,
        audit.reason,
        audit.notes,
        0,
        destinationStock.inStock,
        destinationStock.unitCost,
        context.orderNumber
      ]
    );
  }
}

async function returnTransferSourceStock(connection, context) {
  const sourceStock = await lockTransferStoreStock(connection, context.product, context.sourceStore.id, false, context.variantId);
  const quantity = stockNumber(context.quantity);
  const sourceAfter = stockNumber(sourceStock.inStock + quantity);
  if (context.variantId && quantity > 0) {
    await recordInventoryBatch(connection, {
      productId: context.product.id,
      variantId: context.variantId,
      storeId: context.sourceStore.id,
      quantity,
      unitCost: sourceStock.unitCost || 0,
      sourceType: "transfer_return",
      sourceReference: context.orderNumber
    });
  }
  await connection.execute(
    "INSERT IGNORE INTO product_stores (product_id, store_id) VALUES (?, ?)",
    [context.product.id, context.sourceStore.id]
  );
  if (context.variantId) {
    await setVariantStoreStock(connection, context.product, context.variantId, context.sourceStore.id, sourceAfter, { skipBatchSync: true });
  } else {
    await connection.execute(
      "UPDATE product_store_inventory SET in_stock = ?, updated_at = CURRENT_TIMESTAMP WHERE product_id = ? AND store_id = ?",
      [sourceAfter, context.product.id, context.sourceStore.id]
    );
    await syncProductStockTotal(connection, context.product.id);
  }
  await connection.execute(
    `INSERT INTO inventory_history
     (product_id, item_name, store_id, store_name, employee_id, employee_name, created_by,
      reason, notes, adjustment, stock_after, unit_cost, reference)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      context.product.id,
      context.product.name,
      context.sourceStore.id,
      context.sourceStore.name,
      context.employeeId,
      context.employeeName,
      context.employeeName,
      context.reason || "Transfer Rejected",
      context.notes,
      quantity,
      sourceAfter,
      sourceStock.unitCost,
      context.orderNumber
    ]
  );
}

async function writeTransferAudit(connection, context) {
  await connection.execute(
    `INSERT INTO inventory_history
     (product_id, item_name, store_id, store_name, employee_id, employee_name, created_by,
      reason, notes, adjustment, stock_after, reference)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      null,
      context.orderNumber,
      context.sourceStore?.id || null,
      context.sourceStore?.name || null,
      context.employeeId || null,
      context.employeeName || "System",
      context.employeeName || "System",
      context.action,
      context.notes || "",
      0,
      0,
      context.orderNumber
    ]
  );
}

function normalizeTransferEvidence(dataUrl) {
  const value = String(dataUrl || "").trim();
  const match = value.match(/^data:(image\/(?:jpe?g|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) throw httpError(400, "Evidence photos must use JPG, JPEG, PNG, or WEBP format.");
  const mimeType = match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase();
  const extension = TRANSFER_EVIDENCE_TYPES[mimeType];
  if (!extension) throw httpError(400, "Evidence photos must use JPG, JPEG, PNG, or WEBP format.");
  let buffer;
  try {
    buffer = Buffer.from(match[2].replace(/\s/g, ""), "base64");
  } catch (error) {
    throw httpError(400, "An evidence photo could not be read.");
  }
  if (!buffer.length || buffer.length > MAX_TRANSFER_EVIDENCE_BYTES) {
    throw httpError(400, "Each evidence photo must be 5 MB or smaller.");
  }
  if (!matchesTransferEvidenceSignature(mimeType, buffer)) {
    throw httpError(400, "An evidence photo has an invalid image format.");
  }
  return { buffer, extension, mimeType };
}

function matchesTransferEvidenceSignature(mimeType, buffer) {
  if (mimeType === "image/jpeg") {
    return buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === "image/png") {
    return buffer.length > 8 &&
      buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
      buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a;
  }
  if (mimeType === "image/webp") {
    return buffer.length > 12 &&
      buffer.toString("ascii", 0, 4) === "RIFF" &&
      buffer.toString("ascii", 8, 12) === "WEBP";
  }
  return false;
}

async function saveTransferEvidence(context) {
  if (context.blobPathname) {
    const transferId = Number(context.transferId || 0);
    const userId = Number(context.userId || 0);
    const prefix = "transfer-evidence/" + transferId + "/" + userId + "/";
    let uploaded;
    try {
      uploaded = await objectStorage.validatePrivateImage(context.blobPathname, prefix, MAX_TRANSFER_EVIDENCE_BYTES);
    } catch (_error) {
      throw httpError(400, "An evidence photo is missing, invalid, or outside this transfer's upload scope.");
    }
    return {
      path: objectStorage.blobReference(uploaded.pathname),
      originalName: nullableText(context.fileName),
      mimeType: uploaded.contentType,
      fileSize: uploaded.size
    };
  }
  const payload = context.normalizedPayload || normalizeTransferEvidence(context.dataUrl);
  const uploadsRoot = path.join(__dirname, "..", "..", "assets", "uploads", "transfer-evidence");
  await fs.mkdir(uploadsRoot, { recursive: true });
  const orderPart = String(context.orderNumber || "transfer").replace(/[^a-z0-9-]+/gi, "-").replace(/^-+|-+$/g, "").toLowerCase();
  const filePart = String(context.fileName || "evidence").replace(/\.[^.]+$/, "").replace(/[^a-z0-9-]+/gi, "-").replace(/^-+|-+$/g, "").toLowerCase();
  const fileName = [
    orderPart || "transfer",
    "item-" + Number(context.itemId || 0),
    Date.now(),
    Math.random().toString(36).slice(2, 8),
    filePart || "evidence"
  ].join("-") + "." + payload.extension;
  await fs.writeFile(path.join(uploadsRoot, fileName), payload.buffer);
  return {
    path: "/assets/uploads/transfer-evidence/" + fileName,
    originalName: nullableText(context.fileName),
    mimeType: payload.mimeType,
    fileSize: payload.buffer.length
  };
}

async function removeTransferEvidenceFiles(paths) {
  const uploadsRoot = path.resolve(__dirname, "..", "..", "assets", "uploads", "transfer-evidence");
  for (const relativePath of paths || []) {
    const blobPathname = objectStorage.pathnameFromReference(relativePath);
    if (blobPathname) {
      await objectStorage.deletePrivateObject(blobPathname).catch(function () {});
      continue;
    }
    const fileName = path.basename(String(relativePath || ""));
    if (!fileName) continue;
    const absolutePath = path.resolve(uploadsRoot, fileName);
    if (!absolutePath.startsWith(uploadsRoot + path.sep)) continue;
    await fs.unlink(absolutePath).catch(function () {});
  }
}

module.exports = {
  assertCanCreateTransferOrder,
  canReceiveTransfer,
  cancelTransferOrder,
  createTransferOrder,
  createTransferOrderFromRequest,
  deleteTransferOrders,
  getTransferOrder,
  getTransferEvidenceFile,
  listTransferOrders,
  mapTransferItemPricing,
  nullableTransferDate,
  normalizeTransferItem,
  normalizeReceiveItems,
  repairUndeductedTransferSources,
  receiveTransferOrder,
  resolveTransferException,
  updateTransferOrderStatus
};
