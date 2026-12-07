const pool = require("../config/database");
const {
  ensureInventoryBatchTables,
  ensureManualPurchaseTables,
  ensurePurchaseOrderTables,
  ensureTransferOrderTables
} = require("./databaseSchemaService");
const { httpError } = require("../utils/httpError");
const { accessibleStoreIds, noStoreAccess } = require("../utils/storeAccess");

let ensurePromise = null;

function ensureInventoryBatches() {
  if (!ensurePromise) {
    ensurePromise = ensureInventoryBatchTables()
      .then(function () {
        return pool.execute(
          `INSERT INTO inventory_batches
             (product_id, store_id, source_type, source_reference, quantity_received, quantity_remaining,
              unit_cost, expiration_date)
           SELECT inventory.product_id, inventory.store_id, 'legacy', 'INITIAL-STOCK',
                  inventory.in_stock, inventory.in_stock,
                  COALESCE(inventory.default_purchase_cost, products.default_purchase_cost, products.cost, 0),
                  products.expiration_date
           FROM product_store_inventory AS inventory
           JOIN products ON products.id = inventory.product_id
           WHERE inventory.in_stock > 0
             AND NOT EXISTS (
               SELECT 1 FROM inventory_batches AS batch
               WHERE batch.product_id = inventory.product_id AND batch.store_id = inventory.store_id
             )`
        );
      })
      .catch(function (error) {
        ensurePromise = null;
        throw error;
      });
  }
  return ensurePromise;
}

async function recordInventoryBatch(connection, batch) {
  const quantity = Number(batch.quantity);
  const unitCost = Math.max(0, Number(batch.unitCost || 0));
  const stockCondition = String(batch.stockCondition || "sellable").trim().toLowerCase();
  if (!Number.isFinite(quantity) || quantity <= 0) {
    throw httpError(400, "Batch quantity must be greater than zero.");
  }
  if (!["sellable", "damaged", "expired"].includes(stockCondition)) {
    throw httpError(400, "Select a valid inventory batch condition.");
  }
  const [result] = await connection.execute(
    `INSERT INTO inventory_batches
       (product_id, variant_id, store_id, source_type, source_reference, supplier_id, quantity_received, quantity_remaining,
        unit_cost, expiration_date, stock_condition, received_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, CURRENT_TIMESTAMP))`,
    [
      Number(batch.productId),
      Number.isInteger(Number(batch.variantId)) && Number(batch.variantId) > 0 ? Number(batch.variantId) : null,
      Number(batch.storeId),
      String(batch.sourceType || "manual_purchase").slice(0, 40),
      batch.sourceReference ? String(batch.sourceReference).slice(0, 80) : null,
      Number.isInteger(Number(batch.supplierId)) && Number(batch.supplierId) > 0
        ? Number(batch.supplierId)
        : null,
      quantity,
      quantity,
      unitCost,
      batch.expirationDate || null,
      stockCondition,
      batch.receivedAt || null
    ]
  );
  return Number(result.insertId);
}

async function consumeInventoryBatches(connection, options) {
  const productId = Number(options.productId);
  const storeId = Number(options.storeId);
  const requested = Number(options.quantity);
  if (!Number.isFinite(requested) || requested <= 0) {
    throw httpError(400, "Batch quantity must be greater than zero.");
  }
  const conditions = [
    "product_id = ?",
    "store_id = ?",
    "quantity_remaining > 0"
  ];
  const params = [productId, storeId];
  const variantId = Number(options.variantId);
  if (options.strictVariant) {
    if (Number.isInteger(variantId) && variantId > 0) {
      conditions.push("variant_id = ?");
      params.push(variantId);
    } else {
      conditions.push("variant_id IS NULL");
    }
  } else if (Number.isInteger(variantId) && variantId > 0) {
    conditions.push("(variant_id = ? OR variant_id IS NULL)");
    params.push(variantId);
  }
  if (options.batchId) {
    conditions.push("id = ?");
    params.push(Number(options.batchId));
  }
  if (options.sellableOnly) {
    conditions.push("stock_condition = 'sellable'");
    conditions.push("(expiration_date IS NULL OR expiration_date >= CURRENT_DATE)");
  }
  let batchOrder = `CASE WHEN expiration_date IS NULL THEN 1 ELSE 0 END,
                    expiration_date ASC, received_at ASC, id ASC`;
  const nearExpiryCutoff = String(options.preferNonNearExpiryUntil || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(nearExpiryCutoff)) {
    batchOrder = `CASE WHEN expiration_date IS NULL OR expiration_date > ? THEN 0 ELSE 1 END ASC,
                   CASE WHEN expiration_date IS NULL THEN 1 ELSE 0 END ASC,
                   CASE WHEN expiration_date > ? THEN expiration_date END ASC,
                   CASE WHEN expiration_date <= ? THEN expiration_date END DESC,
                   received_at ASC, id ASC`;
    params.push(nearExpiryCutoff, nearExpiryCutoff, nearExpiryCutoff);
  }
  const [rows] = await connection.execute(
    `SELECT id, quantity_remaining, unit_cost, expiration_date, stock_condition
     FROM inventory_batches
     WHERE ${conditions.join(" AND ")}
     ORDER BY ${batchOrder}
     FOR UPDATE`,
    params
  );
  const available = rows.reduce(function (total, row) {
    return total + Number(row.quantity_remaining || 0);
  }, 0);
  if (available + 0.0001 < requested) {
    if (options.sellableOnly) {
      throw httpError(400, "Not enough unexpired stock is available for sale.");
    }
    throw httpError(409, "Batch quantities do not match the recorded stock. Reconcile inventory before continuing.");
  }

  let remaining = requested;
  const allocations = [];
  for (const row of rows) {
    if (remaining <= 0.0001) break;
    const take = Math.min(remaining, Number(row.quantity_remaining || 0));
    if (take <= 0) continue;
    await connection.execute(
      `UPDATE inventory_batches
       SET quantity_remaining = quantity_remaining - ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND quantity_remaining >= ?`,
      [take, row.id, take]
    );
    allocations.push({
      batchId: Number(row.id),
      quantity: take,
      unitCost: Number(row.unit_cost || 0),
      expirationDate: row.expiration_date || null,
      stockCondition: row.stock_condition || "sellable"
    });
    remaining -= take;
  }
  return allocations;
}

async function restoreInventoryBatchAllocations(connection, transactionItemId, quantity) {
  const [rows] = await connection.execute(
    `SELECT sold.batch_id, sold.quantity AS sold_quantity,
            COALESCE(SUM(refund.quantity), 0) AS refunded_quantity
     FROM inventory_batch_movements sold
     LEFT JOIN inventory_batch_movements refund
       ON refund.movement_type = 'refund'
      AND refund.reference_type = sold.reference_type
      AND refund.reference_id = sold.reference_id
      AND refund.batch_id = sold.batch_id
     WHERE sold.movement_type = 'sale'
       AND sold.reference_type = 'cashier_transaction_item'
       AND sold.reference_id = ?
     GROUP BY sold.batch_id, sold.quantity
     ORDER BY sold.batch_id`,
    [Number(transactionItemId)]
  );
  if (!rows.length) return false;
  const requested = Number(quantity);
  const restorable = rows.reduce(function (total, row) {
    return total + Math.max(0, Number(row.sold_quantity || 0) - Number(row.refunded_quantity || 0));
  }, 0);
  if (restorable + 0.0001 < requested) {
    throw httpError(409, "Returned quantity exceeds the remaining original sold batches.");
  }
  let remaining = requested;
  for (const row of rows) {
    if (remaining <= 0.0001) break;
    const available = Math.max(0, Number(row.sold_quantity || 0) - Number(row.refunded_quantity || 0));
    const restore = Math.min(available, remaining);
    if (restore <= 0) continue;
    await connection.execute(
      `UPDATE inventory_batches
       SET quantity_remaining = quantity_remaining + ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [restore, row.batch_id]
    );
    await connection.execute(
      `INSERT INTO inventory_batch_movements
         (movement_type, reference_type, reference_id, batch_id, quantity)
       VALUES ('refund', 'cashier_transaction_item', ?, ?, ?)`,
      [Number(transactionItemId), Number(row.batch_id), restore]
    );
    remaining -= restore;
  }
  return true;
}

async function listInventoryBatches(user, expiryOnly) {
  await ensureInventoryBatches();
  await ensurePurchaseOrderTables();
  await ensureManualPurchaseTables();
  if (user && noStoreAccess(user)) return [];
  const storeIds = user ? accessibleStoreIds(user) : [];
  const filters = ["b.quantity_remaining > 0"];
  if (expiryOnly) filters.push("b.expiration_date IS NOT NULL");
  const params = [];
  if (storeIds.length) {
    filters.push("b.store_id IN (?)");
    params.push(storeIds);
  }
  const [rows] = await pool.query(
    `SELECT b.id AS batch_id, b.product_id, b.variant_id, v.variant_name, p.name AS product_name, p.stock_unit,
            b.store_id, s.name AS store_name, b.quantity_remaining, b.unit_cost,
            b.expiration_date, b.stock_condition, b.source_type, b.source_reference,
            COALESCE(b.received_at, b.created_at) AS received_at,
            COALESCE(suppliers.name, po.supplier_name, mp.merchant_name) AS source_name
     FROM inventory_batches b
     JOIN products p ON p.id = b.product_id
     LEFT JOIN product_variants v ON v.id = b.variant_id
     JOIN stores s ON s.id = b.store_id AND s.is_active = 1
     LEFT JOIN purchase_orders po
       ON b.source_type = 'supplier_purchase_order'
      AND po.order_number = b.source_reference
     LEFT JOIN manual_purchases mp
       ON b.source_type = 'manual_purchase'
      AND mp.purchase_number = b.source_reference
     LEFT JOIN suppliers
       ON suppliers.id = b.supplier_id
     WHERE ${filters.join(" AND ")}
     ORDER BY b.expiration_date ASC, p.name ASC, s.name ASC`,
    params
  );
  return rows.map(function (row) {
    return {
      batchId: Number(row.batch_id),
      productId: Number(row.product_id),
      variantId: row.variant_id === null ? null : Number(row.variant_id),
      variantName: row.variant_name || "",
      productName: row.product_name,
      stockUnit: row.stock_unit || "pcs",
      storeId: Number(row.store_id),
      storeName: row.store_name,
      stock: Number(row.quantity_remaining),
      unitCost: Number(row.unit_cost || 0),
      receivedAt: row.received_at,
      expirationDate: row.expiration_date instanceof Date
        ? row.expiration_date.toISOString().slice(0, 10)
        : String(row.expiration_date || "").slice(0, 10),
      stockCondition: row.stock_condition || "sellable",
      sourceType: row.source_type,
      sourceReference: row.source_reference,
      sourceName: row.source_name || null
    };
  });
}

async function listInventoryBatchUsageForValuation(user, filters) {
  const query = filters || {};
  const productId = Number(query.productId);
  const requestedStoreId = query.storeId ? Number(query.storeId) : null;
  if (!Number.isInteger(productId) || productId <= 0) {
    throw httpError(400, "A valid product ID is required.");
  }
  if (requestedStoreId !== null && (!Number.isInteger(requestedStoreId) || requestedStoreId <= 0)) {
    throw httpError(400, "A valid branch ID is required.");
  }
  if (user && noStoreAccess(user)) return [];

  const storeIds = accessibleStoreIds(user);
  if (requestedStoreId && storeIds.length && !storeIds.includes(requestedStoreId)) {
    throw httpError(403, "You do not have access to this branch.");
  }

  await ensureInventoryBatchTables();

  const where = [
    "b.product_id = ?",
    "m.reference_type = 'cashier_transaction_item'",
    "m.movement_type IN ('sale', 'refund')"
  ];
  const params = [productId];
  if (requestedStoreId) {
    where.push("ct.store_id = ?");
    params.push(requestedStoreId);
  } else if (storeIds.length) {
    where.push("ct.store_id IN (" + storeIds.map(() => "?").join(",") + ")");
    params.push(...storeIds);
  }

  const [rows] = await pool.query(
    `SELECT m.id AS movement_id, m.created_at AS movement_date, m.movement_type, m.quantity,
            b.id AS batch_id, b.unit_cost, b.source_type, b.source_reference,
            DATE_FORMAT(b.expiration_date, '%Y-%m-%d') AS expiration_date,
            cti.variant_id, COALESCE(NULLIF(cti.variant_name, ''), variants.variant_name) AS variant_name,
            cti.unit_price AS selling_price,
            COALESCE(NULLIF(ct.store_name, ''), stores.name) AS store_name,
            ct.reference_number, ct.status AS transaction_status
     FROM inventory_batch_movements AS m
     JOIN inventory_batches AS b ON b.id = m.batch_id
     JOIN cashier_transaction_items AS cti
       ON m.reference_type = 'cashier_transaction_item'
      AND cti.id = m.reference_id
     JOIN cashier_transactions AS ct ON ct.id = cti.transaction_id
     LEFT JOIN product_variants AS variants ON variants.id = cti.variant_id
     LEFT JOIN stores ON stores.id = ct.store_id
     WHERE ${where.join(" AND ")}
     ORDER BY m.created_at DESC, m.id DESC`,
    params
  );

  return rows.map(function (row) {
    const quantity = Number(row.quantity || 0);
    const unitCost = Number(row.unit_cost || 0);
    const isRefund = String(row.movement_type || "").toLowerCase() === "refund";
    return {
      movementId: Number(row.movement_id),
      date: row.movement_date,
      movementType: isRefund ? "refund" : "sale",
      quantity,
      unitCost,
      costImpact: Number((quantity * unitCost * (isRefund ? -1 : 1)).toFixed(2)),
      batchId: Number(row.batch_id),
      batchSourceType: row.source_type || "",
      batchSourceReference: row.source_reference || "",
      expirationDate: row.expiration_date || "",
      sellingPrice: Number(row.selling_price || 0),
      variantName: row.variant_name || "",
      storeName: row.store_name || "",
      referenceNumber: row.reference_number || "",
      transactionStatus: row.transaction_status || ""
    };
  });
}

async function listInventoryTransferBatchSourcesForValuation(user, filters) {
  const query = filters || {};
  const productId = Number(query.productId);
  const requestedStoreId = query.storeId ? Number(query.storeId) : null;
  if (!Number.isInteger(productId) || productId <= 0) {
    throw httpError(400, "A valid product ID is required.");
  }
  if (requestedStoreId !== null && (!Number.isInteger(requestedStoreId) || requestedStoreId <= 0)) {
    throw httpError(400, "A valid branch ID is required.");
  }
  if (user && noStoreAccess(user)) return [];

  const accessibleIds = accessibleStoreIds(user);
  if (requestedStoreId && accessibleIds.length && !accessibleIds.includes(requestedStoreId)) {
    throw httpError(403, "You do not have access to this branch.");
  }

  await ensureTransferOrderTables();
  await ensureInventoryBatches();

  const where = ["items.product_id = ?"];
  const params = [productId];
  if (requestedStoreId) {
    where.push("(orders.source_store_id = ? OR orders.destination_store_id = ?)");
    params.push(requestedStoreId, requestedStoreId);
  } else if (accessibleIds.length) {
    where.push("(orders.source_store_id IN (?) OR orders.destination_store_id IN (?))");
    params.push(accessibleIds, accessibleIds);
  }

  const [rows] = await pool.query(
    `SELECT items.id AS transfer_item_id, items.product_id, items.variant_id,
            orders.order_number, orders.source_store_id, orders.destination_store_id,
            allocations.source_batch_id, allocations.expiration_date, allocations.quantity,
            allocations.quantity_received,
            source_batch.source_type AS source_batch_source_type,
            source_batch.source_reference AS source_batch_source_reference,
            destination_batch.id AS destination_batch_id
     FROM transfer_order_items AS items
     JOIN transfer_orders AS orders ON orders.id = items.transfer_order_id
     JOIN transfer_order_batch_allocations AS allocations ON allocations.transfer_order_item_id = items.id
     LEFT JOIN inventory_batches AS source_batch ON source_batch.id = allocations.source_batch_id
     LEFT JOIN inventory_batches AS destination_batch
       ON destination_batch.product_id = items.product_id
      AND destination_batch.store_id = orders.destination_store_id
      AND destination_batch.variant_id <=> items.variant_id
      AND destination_batch.source_type = 'transfer'
      AND destination_batch.source_reference = orders.order_number
      AND destination_batch.expiration_date <=> allocations.expiration_date
     WHERE ${where.join(" AND ")}
     ORDER BY orders.id DESC, items.id, allocations.id, destination_batch.id`,
    params
  );

  const movements = new Map();
  rows.forEach(function (row) {
    const transferItemId = Number(row.transfer_item_id);
    const orderNumber = String(row.order_number || "");
    const sourceBatchId = Number(row.source_batch_id || 0);
    if (sourceBatchId > 0) {
      const key = ["out", transferItemId, sourceBatchId].join(":");
      movements.set(key, {
        movementType: "transfer_out",
        transferItemId,
        productId: Number(row.product_id),
        variantId: row.variant_id === null ? null : Number(row.variant_id),
        orderNumber,
        storeId: Number(row.source_store_id),
        batchId: sourceBatchId,
        batchSourceType: row.source_batch_source_type || "",
        batchSourceReference: row.source_batch_source_reference || "",
        quantity: Number(row.quantity || 0)
      });
    }
    const destinationBatchId = Number(row.destination_batch_id || 0);
    if (destinationBatchId > 0 && Number(row.quantity_received || 0) > 0) {
      const key = ["in", transferItemId, destinationBatchId].join(":");
      movements.set(key, {
        movementType: "transfer_in",
        transferItemId,
        productId: Number(row.product_id),
        variantId: row.variant_id === null ? null : Number(row.variant_id),
        orderNumber,
        storeId: Number(row.destination_store_id),
        batchId: destinationBatchId,
        batchSourceType: "transfer",
        batchSourceReference: orderNumber,
        quantity: Number(row.quantity_received || 0)
      });
    }
  });
  return Array.from(movements.values());
}

function listInventoryExpiryBatches(user) {
  return listInventoryBatches(user, true);
}

function listInventoryBatchesForValuation(user) {
  return listInventoryBatches(user, false);
}

module.exports = {
  consumeInventoryBatches,
  ensureInventoryBatches,
  listInventoryBatchUsageForValuation,
  listInventoryTransferBatchSourcesForValuation,
  listInventoryBatchesForValuation,
  listInventoryExpiryBatches,
  recordInventoryBatch,
  restoreInventoryBatchAllocations
};
