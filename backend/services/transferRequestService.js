const pool = require("../config/database");
const { assertActiveBranch } = require("../utils/branchStatus");
const { httpError } = require("../utils/httpError");
const { accessibleStoreIds, hasAllBranchAccess } = require("../utils/storeAccess");
const { ensureTransferOrderTables } = require("./databaseSchemaService");
const { createTransferOrderFromRequest } = require("./transferOrderService");

const REQUEST_STATUSES = ["pending", "approved", "rejected", "in_transit", "partially_completed", "completed", "cancelled"];
let ensurePromise = null;

function positiveId(value) {
  const number = Number(value || 0);
  return Number.isInteger(number) && number > 0 ? number : null;
}

function cleanText(value) {
  return String(value || "").trim();
}

function activeStoreId(user) {
  return positiveId(user && (
    user.activeBranchId || user.active_branch_id || user.branchId || user.branch_id || user.storeId || user.store_id
  ));
}

async function ensureTransferRequestTables() {
  if (ensurePromise) return ensurePromise;
  ensurePromise = (async function () {
    await pool.execute(`CREATE TABLE IF NOT EXISTS transfer_requests (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      request_number VARCHAR(64) NULL,
      source_store_id INT UNSIGNED NOT NULL,
      source_store_name VARCHAR(160) NOT NULL,
      requesting_store_id INT UNSIGNED NOT NULL,
      requesting_store_name VARCHAR(160) NOT NULL,
      reason TEXT NULL,
      rejection_reason TEXT NULL,
      status_remarks TEXT NULL,
      status VARCHAR(40) NOT NULL DEFAULT 'pending',
      created_by_user_id INT UNSIGNED NULL,
      created_by VARCHAR(160) NOT NULL,
      approved_by_user_id INT UNSIGNED NULL,
      approved_by VARCHAR(160) NULL,
      approved_at TIMESTAMP NULL DEFAULT NULL,
      generated_transfer_order_id INT UNSIGNED NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uk_transfer_requests_number (request_number),
      KEY idx_transfer_requests_source (source_store_id),
      KEY idx_transfer_requests_requesting (requesting_store_id),
      KEY idx_transfer_requests_status (status),
      KEY idx_transfer_requests_generated_order (generated_transfer_order_id),
      KEY idx_transfer_requests_created (created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await pool.execute(`CREATE TABLE IF NOT EXISTS transfer_request_items (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      transfer_request_id INT UNSIGNED NOT NULL,
      product_id INT UNSIGNED NOT NULL,
      variant_id BIGINT UNSIGNED DEFAULT NULL,
      product_name VARCHAR(255) NOT NULL,
      variant_name VARCHAR(180) DEFAULT NULL,
      requested_quantity DECIMAL(12,3) NOT NULL,
      source_stock DECIMAL(12,3) NOT NULL DEFAULT 0,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_transfer_request_items_request (transfer_request_id),
      KEY idx_transfer_request_items_product (product_id),
      CONSTRAINT fk_transfer_request_items_request FOREIGN KEY (transfer_request_id) REFERENCES transfer_requests(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await addColumnIfMissing("transfer_requests", "rejection_reason", "TEXT NULL AFTER reason");
    await addColumnIfMissing("transfer_requests", "status_remarks", "TEXT NULL AFTER rejection_reason");
    await addColumnIfMissing("transfer_requests", "approved_by_user_id", "INT UNSIGNED NULL AFTER created_by");
    await addColumnIfMissing("transfer_requests", "approved_by", "VARCHAR(160) NULL AFTER approved_by_user_id");
    await addColumnIfMissing("transfer_requests", "approved_at", "TIMESTAMP NULL DEFAULT NULL AFTER approved_by");
    await addIndexIfMissing("transfer_requests", "idx_transfer_requests_generated_order", "generated_transfer_order_id");
    await addColumnIfMissing("transfer_request_items", "variant_id", "BIGINT UNSIGNED DEFAULT NULL AFTER product_id");
    await addColumnIfMissing("transfer_request_items", "variant_name", "VARCHAR(180) DEFAULT NULL AFTER product_name");
    await ensureTransferOrderTables();
    await addTransferRequestForeignKey();
  })().catch(function (error) {
    ensurePromise = null;
    throw error;
  });
  return ensurePromise;
}

async function addColumnIfMissing(tableName, columnName, definition) {
  try {
    await pool.execute("ALTER TABLE " + tableName + " ADD COLUMN " + columnName + " " + definition);
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
}

async function addIndexIfMissing(tableName, indexName, columnName) {
  try {
    await pool.execute("ALTER TABLE " + tableName + " ADD INDEX " + indexName + " (" + columnName + ")");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_KEYNAME") throw error;
  }
}

async function addTransferRequestForeignKey() {
  const [rows] = await pool.execute(
    `SELECT 1
     FROM information_schema.KEY_COLUMN_USAGE
     WHERE CONSTRAINT_SCHEMA = DATABASE()
       AND TABLE_NAME = 'transfer_orders'
       AND COLUMN_NAME = 'transfer_request_id'
       AND REFERENCED_TABLE_NAME = 'transfer_requests'
       AND REFERENCED_COLUMN_NAME = 'id'
     LIMIT 1`
  );
  if (rows.length) return;
  try {
    await pool.execute(
      "ALTER TABLE transfer_orders ADD CONSTRAINT fk_transfer_orders_request FOREIGN KEY (transfer_request_id) REFERENCES transfer_requests(id)"
    );
  } catch (error) {
    if (!error || !["ER_DUP_KEYNAME", "ER_FK_DUP_NAME"].includes(error.code)) throw error;
  }
}

function normalizeItems(items) {
  const combined = new Map();
  (Array.isArray(items) ? items : []).forEach(function (item) {
    const productId = positiveId(item && (item.productId || item.product_id || item.id));
    const rawVariantId = item && (item.variantId ?? item.variant_id);
    const variantId = rawVariantId === undefined || rawVariantId === null || rawVariantId === ""
      ? null
      : positiveId(rawVariantId);
    const quantity = Number(item && (item.quantity || item.requestedQuantity || item.requested_quantity) || 0);
    if (rawVariantId !== undefined && rawVariantId !== null && rawVariantId !== "" && !variantId) {
      throw httpError(400, "A valid product variant is required.");
    }
    if (!productId || !Number.isFinite(quantity) || quantity <= 0) return;
    const key = productId + ":" + (variantId || "product");
    const current = combined.get(key) || { productId, variantId, quantity: 0 };
    current.quantity += quantity;
    combined.set(key, current);
  });
  return Array.from(combined.values());
}

function requestNumber(id, date) {
  const value = date instanceof Date ? date : new Date();
  const compact = value.getFullYear() + String(value.getMonth() + 1).padStart(2, "0") + String(value.getDate()).padStart(2, "0");
  return "RTI-" + compact + "-" + String(id).padStart(4, "0");
}

async function createTransferRequest(body, user) {
  await ensureTransferRequestTables();
  const sourceStoreId = positiveId(body && (body.sourceStoreId || body.source_store_id || body.requestFromBranchId || body.request_from_branch_id));
  const requestingStoreId = positiveId(body && (body.requestingStoreId || body.requesting_store_id || body.destinationStoreId || body.destination_store_id));
  const items = normalizeItems(body && body.items);
  if (!sourceStoreId) throw httpError(400, "Select a branch where the items will be requested from.");
  if (!requestingStoreId) throw httpError(400, "The requesting branch is required.");
  if (sourceStoreId === requestingStoreId) throw httpError(400, "The requesting branch and source branch must be different.");
  if (!items.length) throw httpError(400, "Add at least one item to the transfer request.");

  const role = cleanText(user && user.role).toLowerCase();
  const allowedIds = accessibleStoreIds(user || {});
  const currentStoreId = activeStoreId(user);
  if (currentStoreId && currentStoreId !== requestingStoreId) {
    throw httpError(403, "Transfer requests can only be created for your current branch.");
  }
  if (role === "manager" && !hasAllBranchAccess(user || {}) && !allowedIds.includes(requestingStoreId)) {
    throw httpError(403, "You can only create requests for a branch assigned to your account.");
  }


  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const sourceStore = await assertActiveBranch(sourceStoreId, { connection });
    const requestingStore = await assertActiveBranch(requestingStoreId, { connection });
    const productLines = new Map();
    for (const item of items) {
      const [productRows] = await connection.execute(
        `SELECT products.id, products.name, products.has_variants,
                product_store_inventory.in_stock
         FROM products
         JOIN product_store_inventory ON product_store_inventory.product_id = products.id
         WHERE products.id = ? AND product_store_inventory.store_id = ?
         FOR UPDATE`,
        [item.productId, sourceStoreId]
      );
      const product = productRows[0];
      if (!product) throw httpError(400, "One or more selected products are not available in the requested branch.");

      let variantName = null;
      let sourceStock = Number(product.in_stock || 0);
      if (item.variantId) {
        if (!Number(product.has_variants)) throw httpError(400, "The selected product does not have variants.");
        const [variantRows] = await connection.execute(
          `SELECT product_variants.variant_name, product_variant_store_inventory.in_stock
           FROM product_variants
           JOIN product_variant_store_inventory
             ON product_variant_store_inventory.variant_id = product_variants.id
           WHERE product_variants.id = ? AND product_variants.product_id = ?
             AND product_variant_store_inventory.store_id = ?
           FOR UPDATE`,
          [item.variantId, item.productId, sourceStoreId]
        );
        const variant = variantRows[0];
        if (!variant) {
          throw httpError(400, "One or more selected variants are not registered in the requested branch.");
        }
        variantName = variant.variant_name;
        sourceStock = Number(variant.in_stock || 0);
      }

      const itemName = variantName ? product.name + " - " + variantName : product.name;
      if (sourceStock < item.quantity) throw httpError(400, itemName + " does not have enough available stock.");
      productLines.set(item.productId + ":" + (item.variantId || "product"), {
        product,
        variantName,
        sourceStock
      });
    }

    const creator = cleanText(user && (user.fullName || user.full_name || user.name || user.username)) || "System";
    const [result] = await connection.execute(
      `INSERT INTO transfer_requests
       (source_store_id, source_store_name, requesting_store_id, requesting_store_name, reason, status, created_by_user_id, created_by)
       VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)`,
      [sourceStore.id, sourceStore.name, requestingStore.id, requestingStore.name, cleanText(body && body.reason) || null, positiveId(user && user.id), creator]
    );
    const number = requestNumber(result.insertId, new Date());
    await connection.execute("UPDATE transfer_requests SET request_number = ? WHERE id = ?", [number, result.insertId]);
    for (const item of items) {
      const line = productLines.get(item.productId + ":" + (item.variantId || "product"));
      await connection.execute(
        `INSERT INTO transfer_request_items
         (transfer_request_id, product_id, variant_id, product_name, variant_name, requested_quantity, source_stock)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [result.insertId, item.productId, item.variantId, line.product.name, line.variantName, item.quantity, line.sourceStock]
      );
    }
    await connection.commit();
    return { transferRequest: await getTransferRequest(result.insertId, user), message: "Transfer request submitted successfully." };
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

function accessFilter(user) {
  const ids = accessibleStoreIds(user || {});
  if (hasAllBranchAccess(user || {})) return { sql: "", params: [] };
  if (!ids.length) return { sql: " AND 1 = 0", params: [] };
  return { sql: " AND (transfer_requests.source_store_id IN (?) OR transfer_requests.requesting_store_id IN (?))", params: [ids, ids] };
}

async function listTransferRequests(user) {
  await ensureTransferRequestTables();
  const access = accessFilter(user);
  const [rows] = await pool.query(
    `SELECT transfer_requests.*,
            CASE WHEN transfer_requests.status = 'pending'
                 THEN COALESCE(source_stores.name, transfer_requests.source_store_name)
                 ELSE transfer_requests.source_store_name
            END AS resolved_source_store_name,
            CASE WHEN transfer_requests.status = 'pending'
                 THEN COALESCE(requesting_stores.name, transfer_requests.requesting_store_name)
                 ELSE transfer_requests.requesting_store_name
            END AS resolved_requesting_store_name,
            MAX(transfer_orders.order_number) AS generated_transfer_order_number,
            COUNT(transfer_request_items.id) AS item_count,
            COALESCE(SUM(transfer_request_items.requested_quantity), 0) AS total_quantity
     FROM transfer_requests
     LEFT JOIN stores AS source_stores ON source_stores.id = transfer_requests.source_store_id
     LEFT JOIN stores AS requesting_stores ON requesting_stores.id = transfer_requests.requesting_store_id
     LEFT JOIN transfer_request_items ON transfer_request_items.transfer_request_id = transfer_requests.id
     LEFT JOIN transfer_orders ON transfer_orders.id = transfer_requests.generated_transfer_order_id
     WHERE 1 = 1${access.sql}
     GROUP BY transfer_requests.id, source_stores.name, requesting_stores.name
     ORDER BY transfer_requests.created_at DESC, transfer_requests.id DESC`,
    access.params
  );
  return rows.map(function (row) { return mapRequest(row, user); });
}

async function getTransferRequest(id, user) {
  await ensureTransferRequestTables();
  const requestId = positiveId(id);
  if (!requestId) throw httpError(400, "A valid transfer request is required.");
  const access = accessFilter(user);
  const [rows] = await pool.query(
    `SELECT transfer_requests.*,
            CASE WHEN transfer_requests.status = 'pending'
                 THEN COALESCE(source_stores.name, transfer_requests.source_store_name)
                 ELSE transfer_requests.source_store_name
            END AS resolved_source_store_name,
            CASE WHEN transfer_requests.status = 'pending'
                 THEN COALESCE(requesting_stores.name, transfer_requests.requesting_store_name)
                 ELSE transfer_requests.requesting_store_name
            END AS resolved_requesting_store_name,
            MAX(transfer_orders.order_number) AS generated_transfer_order_number,
            COUNT(transfer_request_items.id) AS item_count,
            COALESCE(SUM(transfer_request_items.requested_quantity), 0) AS total_quantity
     FROM transfer_requests
     LEFT JOIN stores AS source_stores ON source_stores.id = transfer_requests.source_store_id
     LEFT JOIN stores AS requesting_stores ON requesting_stores.id = transfer_requests.requesting_store_id
     LEFT JOIN transfer_request_items ON transfer_request_items.transfer_request_id = transfer_requests.id
     LEFT JOIN transfer_orders ON transfer_orders.id = transfer_requests.generated_transfer_order_id
     WHERE transfer_requests.id = ?${access.sql}
     GROUP BY transfer_requests.id, source_stores.name, requesting_stores.name
     LIMIT 1`,
    [requestId].concat(access.params)
  );
  if (!rows.length) throw httpError(404, "Transfer request was not found.");
  const transferRequest = mapRequest(rows[0], user);
  const [items] = await pool.query(
    `SELECT id, product_id, variant_id, product_name, variant_name, requested_quantity, source_stock
     FROM transfer_request_items
     WHERE transfer_request_id = ?
     ORDER BY id ASC`,
    [requestId]
  );
  transferRequest.items = items.map(function (item) {
    return {
      id: Number(item.id),
      productId: Number(item.product_id),
      variantId: item.variant_id == null ? null : Number(item.variant_id),
      productName: item.product_name,
      variantName: item.variant_name || "",
      requestedQuantity: Number(item.requested_quantity || 0),
      sourceStock: Number(item.source_stock || 0)
    };
  });
  return transferRequest;
}

function canUpdateTransferRequestStatus(row, user) {
  const role = cleanText(user && user.role).toLowerCase();
  if (!["owner", "manager", "admin"].includes(role)) return false;
  if (hasAllBranchAccess(user || {})) return true;
  return accessibleStoreIds(user || {}).includes(Number(row && (row.source_store_id || row.sourceStoreId) || 0));
}

async function updateTransferRequestStatus(id, status, user, details) {
  await ensureTransferRequestTables();
  const requestId = positiveId(id);
  const nextStatus = cleanText(status).toLowerCase().replace(/[\s-]+/g, "_");
  const statusNote = cleanText(details && (details.note || details.reason || details.remarks));
  if (!requestId) throw httpError(400, "A valid transfer request is required.");
  if (!REQUEST_STATUSES.includes(nextStatus)) throw httpError(400, "Invalid transfer request status.");

  const connection = await pool.getConnection();
  let generatedTransferOrder = null;
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute(
      "SELECT * FROM transfer_requests WHERE id = ? FOR UPDATE",
      [requestId]
    );
    const request = rows[0];
    if (!request) throw httpError(404, "Transfer request was not found.");
    if (!canUpdateTransferRequestStatus(request, user)) {
      throw httpError(403, "Only users with access to the supplying branch can update this request.");
    }
    const currentStatus = cleanText(request.status).toLowerCase().replace(/[\s-]+/g, "_");
    const isApprovalRepair = currentStatus === "approved" && nextStatus === "approved" && !positiveId(request.generated_transfer_order_id);
    if (currentStatus !== nextStatus && !(REQUEST_STATUS_TRANSITIONS[currentStatus] || []).includes(nextStatus)) {
      throw httpError(400, "This transfer request cannot move from " + statusLabel(currentStatus) + " to " + statusLabel(nextStatus) + ".");
    }
    if (nextStatus === "rejected" && !statusNote) {
      throw httpError(400, "A rejection reason is required.");
    }

    if (nextStatus === "approved" && (currentStatus === "pending" || isApprovalRepair)) {
      const [requestItems] = await connection.execute(
        `SELECT id, product_id, variant_id, product_name, variant_name, requested_quantity, source_stock
         FROM transfer_request_items
         WHERE transfer_request_id = ?
         ORDER BY id ASC
         FOR UPDATE`,
        [requestId]
      );
      generatedTransferOrder = await createTransferOrderFromRequest(connection, request, requestItems, user);
      const approver = cleanText(user && (user.fullName || user.full_name || user.name || user.username)) || "System";
      await connection.execute(
        `UPDATE transfer_requests
         SET status = 'approved',
             generated_transfer_order_id = ?,
             approved_by_user_id = ?,
             approved_by = ?,
             approved_at = COALESCE(approved_at, CURRENT_TIMESTAMP),
             rejection_reason = NULL,
             status_remarks = NULL,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [generatedTransferOrder.id, positiveId(user && user.id), approver, requestId]
      );
    } else if (currentStatus !== nextStatus) {
      await connection.execute(
        `UPDATE transfer_requests
         SET status = ?,
             rejection_reason = CASE WHEN ? = 'rejected' THEN ? ELSE rejection_reason END,
             status_remarks = CASE WHEN ? <> '' THEN ? ELSE status_remarks END,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [nextStatus, nextStatus, statusNote || null, statusNote, statusNote, requestId]
      );
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }

  const transferRequest = await getTransferRequest(requestId, user);
  return {
    transferRequest,
    transferOrder: generatedTransferOrder,
    message: generatedTransferOrder
      ? "Transfer request approved and transfer order " + generatedTransferOrder.orderNumber + " created."
      : "Transfer request status updated successfully."
  };
}

const REQUEST_STATUS_TRANSITIONS = {
  pending: ["approved", "rejected", "cancelled"]
};

function mapRequest(row, user) {
  return {
    id: Number(row.id),
    requestNumber: row.request_number,
    request_number: row.request_number,
    sourceStoreId: Number(row.source_store_id),
    sourceStore: row.resolved_source_store_name,
    sourceBranch: row.resolved_source_store_name,
    requestingStoreId: Number(row.requesting_store_id),
    requestingStore: row.resolved_requesting_store_name,
    requestingBranch: row.resolved_requesting_store_name,
    destinationStoreId: Number(row.requesting_store_id),
    destinationStore: row.resolved_requesting_store_name,
    destinationBranch: row.resolved_requesting_store_name,
    reason: row.reason || "",
    rejectionReason: row.rejection_reason || "",
    statusRemarks: row.status_remarks || "",
    status: row.status,
    statusLabel: statusLabel(row.status),
    createdBy: row.created_by,
    createdAt: row.created_at,
    requestDate: row.created_at,
    itemCount: Number(row.item_count || 0),
    totalQuantity: Number(row.total_quantity || 0),
    generatedTransferOrderId: row.generated_transfer_order_id ? Number(row.generated_transfer_order_id) : null,
    generatedTransferOrderNumber: row.generated_transfer_order_number || "",
    approvedBy: row.approved_by || "",
    approvedAt: row.approved_at || null,
    canUpdateStatus: canUpdateTransferRequestStatus(row, user),
    canCancel: row.status === "pending" && canUpdateTransferRequestStatus(row, user)
  };
}

function statusLabel(status) {
  const labels = {
    pending: "Pending",
    approved: "Approved",
    rejected: "Rejected",
    in_transit: "In Transit",
    partially_completed: "Partially Completed",
    completed: "Completed",
    cancelled: "Cancelled"
  };
  return labels[status] || status;
}

module.exports = {
  REQUEST_STATUSES,
  createTransferRequest,
  canUpdateTransferRequestStatus,
  ensureTransferRequestTables,
  getTransferRequest,
  listTransferRequests,
  normalizeItems,
  updateTransferRequestStatus
};
