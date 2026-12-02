const pool = require("../config/database");
const {
  ensureInventoryAlertDispositionTables,
  ensureInventoryCountTables,
  ensureInventoryHistoryTable,
  ensureStockAdjustmentsTable
} = require("./databaseSchemaService");
const {
  allocateUnassignedBatchesToSoleVariant,
  getCountableStock,
  lockStoreStock,
  lockVariantStock,
  setStoreStock,
  setVariantStoreStock,
  setStoreUnitCost
} = require("./productStockService");
const {
  effectiveItemCostSql,
  getEffectiveItemCost,
  latestInventoryCostJoin,
  latestInventoryUnitCost,
  totalInventoryValue
} = require("./inventoryCostService");
const {
  nullablePositiveInteger,
  nullableText
} = require("../utils/dataHelpers");
const { httpError } = require("../utils/httpError");
const { nullableDate } = require("../utils/dataHelpers");
const {
  consumeInventoryBatches,
  ensureInventoryBatches,
  recordInventoryBatch
} = require("./inventoryBatchService");
const { accessibleStoreIds, isRestrictedUser, noStoreAccess } = require("../utils/storeAccess");
const { notifyStockAdjustmentSaved, queueNotification, syncLowStockNotifications } = require("./notificationService");
const productService = require("./productService");

async function queryProductInventory(user, options) {
  return productService.queryProductInventoryAttributes(user, options);
}

function mapInventoryHistoryRow(row) {
  const adjustment = Number(row.adjustment || 0);
  const valueImpact = totalInventoryValue(adjustment, row.unit_cost);
  return {
    id: row.id,
    productId: row.product_id === null ? null : Number(row.product_id),
    variantId: row.variant_id === null || row.variant_id === undefined ? null : Number(row.variant_id),
    dateTime: row.created_at,
    item: row.item_name || "Unknown item",
    store: row.store_name || "All branches",
    storeId: row.store_id === null ? null : Number(row.store_id),
    employee: row.created_by || row.employee_name || "System",
    reason: normalizeInventoryHistoryReason(row.reason, adjustment),
    notes: row.notes || "",
    adjustment,
    stockBefore: Number(row.stock_before || 0) || (Number(row.stock_after || 0) - adjustment),
    stockAfter: Number(row.stock_after || 0),
    cost: row.unit_cost === null || row.unit_cost === undefined ? null : Number(row.unit_cost),
    itemCost: row.unit_cost === null || row.unit_cost === undefined ? null : Number(row.unit_cost),
    item_cost: row.unit_cost === null || row.unit_cost === undefined ? null : Number(row.unit_cost),
    totalValue: valueImpact,
    total_value: valueImpact,
    valueImpact,
    value_impact: valueImpact,
    reference: row.reference || ""
  };
}

function stockMovementCostExpression(tableName) {
  return effectiveItemCostSql(`${tableName}.unit_cost`);
}

function inventoryCountMovement(row) {
  return stockAdjustmentMovement(row);
}

function stockAdjustmentMovement(row) {
  if (row.stock_before !== null && row.stock_before !== undefined &&
      row.stock_after !== null && row.stock_after !== undefined) {
    const stockBefore = Number(row.stock_before);
    const stockAfter = Number(row.stock_after);
    if (Number.isFinite(stockBefore) && Number.isFinite(stockAfter)) return stockAfter - stockBefore;
  }
  return Number(row.quantity_adjustment ?? row.adjustment ?? 0);
}

function stockAdjustmentStockLevels(row, movement) {
  const rawBefore = row.stock_before === null || row.stock_before === undefined ? null : Number(row.stock_before);
  const rawAfter = row.stock_after === null || row.stock_after === undefined ? null : Number(row.stock_after);
  let stockBefore = Number.isFinite(rawBefore) ? rawBefore : null;
  let stockAfter = Number.isFinite(rawAfter) ? rawAfter : null;
  if (stockBefore === null && stockAfter !== null) stockBefore = stockAfter - movement;
  if (stockAfter === null && stockBefore !== null) stockAfter = stockBefore + movement;
  if (stockBefore === null && stockAfter === null) {
    return { stockBefore: null, stockAfter: null };
  }
  return {
    stockBefore,
    stockAfter
  };
}

function normalizeInventoryHistoryReason(reason, adjustment) {
  const key = String(reason || "").trim().toLowerCase();
  if ((key === "transfer sent" || key === "transfer out") && Number(adjustment || 0) < 0) return "Transfer Out";
  if ((key === "transfer received" || key === "transfer in") && Number(adjustment || 0) > 0) return "Transfer In";
  return reason;
}

function mapStockAdjustmentRow(row) {
  const quantityAdjustment = stockAdjustmentMovement(row);
  const stockLevels = stockAdjustmentStockLevels(row, quantityAdjustment);
  const valueImpact = totalInventoryValue(quantityAdjustment, row.cost);
  return {
    id: row.id,
    source: "stock_adjustments",
    reference: row.reference || "",
    dateTime: row.created_at,
    item: row.item_name || "Unknown item",
    productId: row.product_id === null ? null : Number(row.product_id),
    variantId: row.variant_id === null || row.variant_id === undefined ? null : Number(row.variant_id),
    store: row.store_name || "All branches",
    storeId: row.store_id === null ? null : Number(row.store_id),
    storeIds: Array.isArray(row.store_ids) ? row.store_ids.map(Number).filter(Boolean) : (row.store_id ? [Number(row.store_id)] : []),
    createdBy: row.created_by || row.employee_name || "System",
    employeeId: row.employee_id === null ? null : Number(row.employee_id),
    reason: row.reason,
    quantityAdjustment,
    stockBefore: stockLevels.stockBefore,
    stockAfter: stockLevels.stockAfter,
    cost: row.cost === null ? 0 : Number(row.cost),
    itemCost: row.cost === null ? 0 : Number(row.cost),
    item_cost: row.cost === null ? 0 : Number(row.cost),
    totalValue: valueImpact,
    total_value: valueImpact,
    valueImpact,
    value_impact: valueImpact,
    notes: row.adjustment_status ? "" : row.notes || "",
    expectedStock: row.expected_stock === null || row.expected_stock === undefined ? null : Number(row.expected_stock),
    liveStock: row.validated_stock === null || row.validated_stock === undefined ? null : Number(row.validated_stock),
    countedStock: row.counted_stock === null || row.counted_stock === undefined ? null : Number(row.counted_stock),
    discrepancyQuantity: row.discrepancy_quantity === null || row.discrepancy_quantity === undefined ? null : Number(row.discrepancy_quantity),
    costDifference: row.cost_difference === null || row.cost_difference === undefined ? null : Number(row.cost_difference),
    discrepancyReason: row.discrepancy_reason || "",
    createdAt: row.created_at,
    status: row.adjustment_status || "Completed",
    completedAt: row.adjustment_completed_at || row.created_at
  };
}

function mapInventoryHistoryAdjustmentRow(row) {
  const movement = Number(row.adjustment || 0);
  const stockAfter = Number(row.stock_after || 0);
  const valueImpact = totalInventoryValue(movement, row.unit_cost);
  return {
    id: "history-" + row.id,
    source: "inventory_history",
    reference: row.reference || "",
    dateTime: row.created_at,
    item: row.item_name || "Unknown item",
    productId: row.product_id === null ? null : Number(row.product_id),
    variantId: row.variant_id === null || row.variant_id === undefined ? null : Number(row.variant_id),
    store: row.store_name || "All branches",
    storeId: row.store_id === null ? null : Number(row.store_id),
    createdBy: row.created_by || row.employee_name || "System",
    employeeId: row.employee_id === null ? null : Number(row.employee_id),
    reason: row.reason,
    quantityAdjustment: movement,
    stockBefore: stockAfter - movement,
    stockAfter,
    cost: row.unit_cost === null || row.unit_cost === undefined ? null : Number(row.unit_cost),
    itemCost: row.unit_cost === null || row.unit_cost === undefined ? null : Number(row.unit_cost),
    item_cost: row.unit_cost === null || row.unit_cost === undefined ? null : Number(row.unit_cost),
    totalValue: valueImpact,
    total_value: valueImpact,
    valueImpact,
    value_impact: valueImpact,
    notes: row.adjustment_status ? "" : row.notes || "",
    createdAt: row.created_at,
    status: row.adjustment_status || "Completed",
    completedAt: row.adjustment_completed_at || row.created_at
  };
}

function mapStockAdjustmentDetailRow(row) {
  const movement = stockAdjustmentMovement(row);
  const stockLevels = stockAdjustmentStockLevels(row, movement);
  const quantityAdjustment = movement;
  const valueImpact = totalInventoryValue(quantityAdjustment, row.cost);
  return {
    id: row.id,
    productId: row.product_id === null ? null : Number(row.product_id),
    variantId: row.variant_id === null || row.variant_id === undefined ? null : Number(row.variant_id),
    item: row.item_name || "Unknown item",
    sku: row.product_code || "",
    barcode: row.barcode || "",
    quantityAdjustment,
    stockBefore: stockLevels.stockBefore,
    stockAfter: stockLevels.stockAfter,
    cost: row.cost === null || row.cost === undefined ? 0 : Number(row.cost),
    itemCost: row.cost === null || row.cost === undefined ? 0 : Number(row.cost),
    item_cost: row.cost === null || row.cost === undefined ? 0 : Number(row.cost),
    totalValue: valueImpact,
    total_value: valueImpact,
    valueImpact,
    value_impact: valueImpact,
    reason: row.reason || "",
    notes: row.notes || ""
  };
}

function mapStockAdjustmentDetail(rows) {
  const first = rows[0];
  if (!first) return null;
  const stores = uniqueStoresFromRows(rows);
  const reasons = Array.from(new Set(rows.map(function (row) {
    return nullableText(row.reason);
  }).filter(Boolean)));
  return {
    id: first.id,
    reference: first.reference || "",
    stockAdjustmentNumber: first.reference || String(first.id),
    dateTime: first.created_at,
    reason: reasons.length > 1 ? "Multiple reasons" : (reasons[0] || ""),
    adjustedBy: first.created_by || first.employee_name || "System",
    storeId: stores[0]?.id || null,
    storeIds: stores.map(function (store) { return store.id; }).filter(Boolean),
    store: stores.map(function (store) { return store.name; }).filter(Boolean).join(", ") || "All branches",
    storeAddress: stores.map(function (store) {
      return store.address || "No address recorded";
    }).join(" | "),
    notes: first.notes || "",
    items: uniqueAdjustmentItemRows(rows).map(mapStockAdjustmentDetailRow)
  };
}

function uniqueAdjustmentItemRows(rows) {
  const seen = new Set();
  return rows.filter(function (row) {
    const key = [
      row.product_id || row.item_name || "",
      row.variant_id || "",
      row.reason || "",
      row.quantity_adjustment ?? row.adjustment ?? "",
      row.stock_before ?? "",
      row.stock_after ?? "",
      row.cost ?? ""
    ].join("|");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function uniqueStoresFromRows(rows) {
  const seen = new Set();
  return rows.reduce(function (items, row) {
    const id = row.store_id === null || row.store_id === undefined ? null : Number(row.store_id);
    const key = id || String(row.store_name || "").trim().toLowerCase();
    if (!key || seen.has(key)) return items;
    seen.add(key);
    items.push({
      id,
      name: row.store_name || "All branches",
      address: [row.address, row.city, row.province, row.postal_code, row.country].filter(Boolean).join(", ")
    });
    return items;
  }, []);
}

function scopedStoreFilter(user, tableName, prefix) {
  if (noStoreAccess(user)) return { sql: `${prefix}1 = 0`, params: [] };
  const storeIds = accessibleStoreIds(user);
  return storeIds.length ? { sql: `${prefix}${tableName}.store_id IN (?)`, params: [storeIds] } : { sql: "", params: [] };
}

async function listInventoryHistory(user, query) {
  await ensureInventoryHistoryTable();
  if (noStoreAccess(user)) return [];
  const storeIds = accessibleStoreIds(user);
  const filters = [
    `NOT (
       inventory_history.product_id IS NULL
       AND inventory_history.adjustment = 0
       AND inventory_history.reason IN (
         'Transfer Draft Created',
         'Transfer Created',
         'Transfer Status Updated',
         'Transfer Completed',
         'Transfer Partially Received',
         'Transfer Cancelled'
       )
     )`
  ];
  const params = [];
  if (storeIds.length) {
    filters.unshift("inventory_history.store_id IN (?)");
    params.push(storeIds);
  }
  applyCreatedAtRange(filters, params, "inventory_history.created_at", query);
  const filter = "WHERE " + filters.join(" AND ");
  const [rows] = await pool.query(
    `SELECT inventory_history.id, inventory_history.product_id, inventory_history.variant_id, inventory_history.store_id,
            inventory_history.reason, inventory_history.adjustment,
            inventory_history.notes, inventory_history.stock_before, inventory_history.stock_after, inventory_history.created_by,
            ${stockMovementCostExpression("inventory_history")} AS unit_cost,
            inventory_history.reference, inventory_history.created_at,
            COALESCE(inventory_history.item_name, products.name) AS item_name,
            COALESCE(inventory_history.store_name, stores.name) AS store_name,
            COALESCE(inventory_history.employee_name, users.full_name) AS employee_name
     FROM inventory_history
     LEFT JOIN products ON products.id = inventory_history.product_id
     LEFT JOIN product_store_inventory
       ON product_store_inventory.product_id = inventory_history.product_id
      AND product_store_inventory.store_id = inventory_history.store_id
     ${latestInventoryCostJoin("inventory_history")}
     LEFT JOIN stores ON stores.id = inventory_history.store_id
     LEFT JOIN users ON users.id = inventory_history.employee_id
     ${filter}
     ORDER BY inventory_history.created_at DESC, inventory_history.id DESC`
    ,
    params
  );
  return rows.map(mapInventoryHistoryRow);
}

async function listStockAdjustments(user, query) {
  await ensureInventoryCountTables();
  if (noStoreAccess(user)) return [];
  const storeIds = accessibleStoreIds(user);
  const adjustmentFilters = [];
  const adjustmentParams = [];
  adjustmentFilters.push("inventory_counts.id IS NULL");
  if (storeIds.length) { adjustmentFilters.push("stock_adjustments.store_id IN (?)"); adjustmentParams.push(storeIds); }
  applyCreatedAtRange(adjustmentFilters, adjustmentParams, "stock_adjustments.created_at", query);
  const adjustmentFilter = adjustmentFilters.length ? "WHERE " + adjustmentFilters.join(" AND ") : "";
  const historyFilters = [];
  const historyParams = [];
  if (storeIds.length) { historyFilters.push("inventory_history.store_id IN (?)"); historyParams.push(storeIds); }
  applyCreatedAtRange(historyFilters, historyParams, "inventory_history.created_at", query);
  const historyExtraFilter = historyFilters.length ? "AND " + historyFilters.join(" AND ") : "";
  const [adjustmentRows] = await pool.query(
    `SELECT stock_adjustments.id, stock_adjustments.reference, stock_adjustments.product_id, stock_adjustments.variant_id,
            stock_adjustments.item_name, stock_adjustments.store_id, stock_adjustments.store_name,
            stock_adjustments.employee_id, stock_adjustments.employee_name, stock_adjustments.created_by,
            stock_adjustments.reason,
            stock_adjustments.quantity_adjustment, stock_adjustments.stock_before,
            stock_adjustments.stock_after,
            COALESCE(NULLIF(stock_adjustments.cost, 0), product_store_inventory.default_purchase_cost, product_store_inventory.supplier_cost, products.default_purchase_cost, products.cost, 0) AS cost,
            stock_adjustments.notes,
            stock_adjustments.created_at,
            inventory_counts.status AS adjustment_status,
            inventory_counts.completed_at AS adjustment_completed_at,
            inventory_count_items.expected_stock, inventory_count_items.validated_stock, inventory_count_items.counted_stock,
            inventory_count_items.discrepancy_quantity, inventory_count_items.cost_difference,
            inventory_count_items.reason AS discrepancy_reason
     FROM stock_adjustments
     LEFT JOIN products ON products.id = stock_adjustments.product_id
     LEFT JOIN product_store_inventory
       ON product_store_inventory.product_id = stock_adjustments.product_id
      AND product_store_inventory.store_id = stock_adjustments.store_id
     ${latestInventoryCostJoin("stock_adjustments")}
     LEFT JOIN inventory_counts
       ON inventory_counts.count_number = stock_adjustments.reference
     LEFT JOIN inventory_count_items
       ON inventory_count_items.inventory_count_id = inventory_counts.id
      AND inventory_count_items.product_id = stock_adjustments.product_id
      AND inventory_count_items.variant_id <=> stock_adjustments.variant_id
     ${adjustmentFilter}
     ORDER BY stock_adjustments.created_at DESC, stock_adjustments.id DESC`
    ,
    adjustmentParams
  );
  const [historyRows] = await pool.query(
    `SELECT inventory_history.id, inventory_history.reference, inventory_history.product_id, inventory_history.variant_id,
            inventory_history.item_name, inventory_history.store_id, inventory_history.store_name,
            inventory_history.employee_id, COALESCE(inventory_history.employee_name, users.full_name) AS employee_name,
            inventory_history.created_by, inventory_history.reason,
            inventory_history.notes, inventory_history.adjustment, inventory_history.stock_after,
            ${stockMovementCostExpression("inventory_history")} AS unit_cost, inventory_history.created_at,
            inventory_counts.status AS adjustment_status,
            inventory_counts.completed_at AS adjustment_completed_at
     FROM inventory_history
     LEFT JOIN products ON products.id = inventory_history.product_id
     LEFT JOIN product_store_inventory
       ON product_store_inventory.product_id = inventory_history.product_id
      AND product_store_inventory.store_id = inventory_history.store_id
     ${latestInventoryCostJoin("inventory_history")}
     LEFT JOIN users ON users.id = inventory_history.employee_id
     LEFT JOIN inventory_counts ON inventory_counts.count_number = inventory_history.reference
     WHERE inventory_counts.id IS NULL
       AND inventory_history.reason IN ('Receive Items', 'Loss', 'Damage', 'Expired', 'Expired Item', 'Donation / Give Away', 'Inventory Disposition', 'Manual Correction', 'Return', 'Return to Supplier', 'Supplier Replacement', 'Receiving Correction', 'System Correction', 'Stock Adjustment', 'Adjustment')
       ${historyExtraFilter}
       AND NOT EXISTS (
         SELECT 1
         FROM stock_adjustments
         WHERE stock_adjustments.reference IS NOT NULL
           AND stock_adjustments.reference = inventory_history.reference
       )
     ORDER BY inventory_history.created_at DESC, inventory_history.id DESC`
    ,
    historyParams
  );

  return aggregateStockAdjustmentRows(adjustmentRows).map(mapStockAdjustmentRow).concat(historyRows.map(mapInventoryHistoryAdjustmentRow)).sort(function (left, right) {
    const leftTime = new Date(left.dateTime || left.createdAt || 0).getTime();
    const rightTime = new Date(right.dateTime || right.createdAt || 0).getTime();
    if (rightTime !== leftTime) return rightTime - leftTime;
    return String(right.id).localeCompare(String(left.id));
  });
}

function applyCreatedAtRange(filters, params, column, query) {
  const source = query || {};
  const startDate = String(source.startDate || source.start_date || "").trim();
  const endDate = String(source.endDate || source.end_date || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(startDate)) { filters.push("DATE(" + column + ") >= ?"); params.push(startDate); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(endDate)) { filters.push("DATE(" + column + ") <= ?"); params.push(endDate); }
}

function aggregateStockAdjustmentRows(rows) {
  const groups = new Map();
  rows.forEach(function (row) {
    const key = [
      row.reference || row.id,
      row.product_id || row.item_name || "",
      row.variant_id || "",
      row.reason || "",
      row.quantity_adjustment ?? "",
      row.stock_before ?? "",
      row.stock_after ?? "",
      row.cost ?? ""
    ].join("|");
    const existing = groups.get(key);
    if (!existing) {
      groups.set(key, Object.assign({}, row, {
        store_ids: row.store_id ? [row.store_id] : [],
        store_names: row.store_name ? [row.store_name] : []
      }));
      return;
    }
    if (row.store_id && !existing.store_ids.includes(row.store_id)) existing.store_ids.push(row.store_id);
    if (row.store_name && !existing.store_names.includes(row.store_name)) existing.store_names.push(row.store_name);
    existing.store_name = existing.store_names.join(", ");
  });
  return Array.from(groups.values());
}

async function getStockAdjustment(id, user) {
  await ensureStockAdjustmentsTable();
  const rawId = String(id || "").trim();
  if (rawId.startsWith("history-")) return getInventoryHistoryAdjustment(rawId.slice("history-".length), user);

  const adjustmentId = nullablePositiveInteger(rawId);
  if (!adjustmentId) throw httpError(400, "Stock adjustment ID is required.");
  if (noStoreAccess(user)) throw httpError(404, "Stock adjustment was not found.");

  const [targetRows] = await pool.execute(
    "SELECT id, reference FROM stock_adjustments WHERE id = ? LIMIT 1",
    [adjustmentId]
  );
  const target = targetRows[0];
  if (!target) throw httpError(404, "Stock adjustment was not found.");

  const params = target.reference ? [target.reference] : [target.id];
  const whereClause = target.reference ? "stock_adjustments.reference = ?" : "stock_adjustments.id = ?";
  const access = scopedStoreFilter(user, "stock_adjustments", " AND ");
  const [rows] = await pool.query(
    `SELECT stock_adjustments.id, stock_adjustments.reference, stock_adjustments.product_id, stock_adjustments.variant_id,
            stock_adjustments.item_name, stock_adjustments.store_id, stock_adjustments.store_name,
            stock_adjustments.employee_id, stock_adjustments.employee_name, stock_adjustments.created_by,
            stock_adjustments.reason, stock_adjustments.quantity_adjustment, stock_adjustments.stock_before,
            stock_adjustments.stock_after,
            COALESCE(NULLIF(stock_adjustments.cost, 0), product_store_inventory.default_purchase_cost, product_store_inventory.supplier_cost, products.default_purchase_cost, products.cost, 0) AS cost,
            stock_adjustments.notes,
            stock_adjustments.created_at, products.product_code, products.barcode,
            stores.address, stores.city, stores.province, stores.postal_code, stores.country
     FROM stock_adjustments
     LEFT JOIN products ON products.id = stock_adjustments.product_id
     LEFT JOIN product_store_inventory
       ON product_store_inventory.product_id = stock_adjustments.product_id
      AND product_store_inventory.store_id = stock_adjustments.store_id
     ${latestInventoryCostJoin("stock_adjustments")}
     LEFT JOIN stores ON stores.id = stock_adjustments.store_id
     WHERE ${whereClause}${access.sql}
     ORDER BY stock_adjustments.id ASC`,
    params.concat(access.params)
  );
  if (!rows.length) throw httpError(404, "Stock adjustment was not found.");

  return mapStockAdjustmentDetail(rows);
}

async function getInventoryHistoryAdjustment(id, user) {
  const historyId = nullablePositiveInteger(id);
  if (!historyId) throw httpError(400, "Stock adjustment ID is required.");
  if (noStoreAccess(user)) throw httpError(404, "Stock adjustment was not found.");

  const [targetRows] = await pool.execute(
    "SELECT id, reference FROM inventory_history WHERE id = ? LIMIT 1",
    [historyId]
  );
  const target = targetRows[0];
  if (!target) throw httpError(404, "Stock adjustment was not found.");

  const params = target.reference ? [target.reference] : [target.id];
  const whereClause = target.reference ? "inventory_history.reference = ?" : "inventory_history.id = ?";
  const access = scopedStoreFilter(user, "inventory_history", " AND ");
  const [rows] = await pool.query(
    `SELECT inventory_history.id, inventory_history.reference, inventory_history.product_id, inventory_history.variant_id,
            inventory_history.item_name, inventory_history.store_id, inventory_history.store_name,
            inventory_history.employee_id, COALESCE(inventory_history.employee_name, users.full_name) AS employee_name,
            inventory_history.created_by, inventory_history.reason,
            inventory_history.notes, inventory_history.adjustment, inventory_history.stock_after,
            ${stockMovementCostExpression("inventory_history")} AS cost, inventory_history.created_at, products.product_code, products.barcode,
            stores.address, stores.city, stores.province, stores.postal_code, stores.country
     FROM inventory_history
     LEFT JOIN products ON products.id = inventory_history.product_id
     LEFT JOIN product_store_inventory
       ON product_store_inventory.product_id = inventory_history.product_id
      AND product_store_inventory.store_id = inventory_history.store_id
     ${latestInventoryCostJoin("inventory_history")}
     LEFT JOIN users ON users.id = inventory_history.employee_id
     LEFT JOIN stores ON stores.id = inventory_history.store_id
     WHERE ${whereClause}${access.sql}
     ORDER BY inventory_history.id ASC`,
    params.concat(access.params)
  );
  if (!rows.length) throw httpError(404, "Stock adjustment was not found.");

  return mapStockAdjustmentDetail(rows);
}

function normalizeAdjustmentItem(item, defaultReason) {
  const reason = nullableText(item.reason) || defaultReason;
  const productId = nullablePositiveInteger(item.productId || item.product_id || item.itemId || item.item_id || item.id);
  const rawVariantId = item.variantId ?? item.variant_id;
  const variantId = nullablePositiveInteger(rawVariantId);
  if (rawVariantId !== undefined && rawVariantId !== null && String(rawVariantId).trim() !== "" && !variantId) {
    throw httpError(400, "Invalid product variant ID.");
  }
  const itemName = nullableText(item.itemName || item.name);
  let quantityAdjustment = stockQuantityNumber(item.quantityAdjustment ?? item.quantity_adjustment ?? item.adjustment);
  if (isDeductReason(reason) && quantityAdjustment !== 0) {
    quantityAdjustment = -Math.abs(quantityAdjustment);
  }
  const stockAfterValue = item.stockAfter ?? item.stock_after;
  const stockBeforeValue = item.stockBefore ?? item.stock_before;
  const rawExpirationDate = item.expirationDate ?? item.expiration_date;
  const expirationDate = normalizeExpirationDate(rawExpirationDate);
  const noExpiryDate = item.noExpiryDate === true || item.no_expiry_date === true;
  const stockAfter = optionalStockNumber(stockAfterValue);
  const stockBefore = optionalStockNumber(stockBeforeValue);
  const salableStockBefore = optionalStockNumber(item.salableStockBefore ?? item.salable_stock_before);
  if (!productId) return null;
  if (quantityAdjustment === 0) return null;
  return {
    reason,
    productId,
    variantId,
    itemName,
    quantityAdjustment,
    stockBefore,
    salableStockBefore,
    stockAfter,
    cost: Math.max(0, Number(item.cost || 0)),
    batchId: nullablePositiveInteger(item.batchId || item.batch_id),
    expirationDate,
    noExpiryDate,
    returnCondition: nullableText(item.returnCondition || item.return_condition || item.condition)
  };
}

function normalizeExpirationDate(value) {
  const text = nullableText(value);
  if (!text) return null;
  const date = nullableDate(text);
  if (!date) throw httpError(400, "Enter a valid expiration date.");
  const parsed = new Date(date + "T00:00:00.000Z");
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw httpError(400, "Enter a valid expiration date.");
  }
  return date;
}

function optionalStockNumber(value) {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, stockQuantityNumber(number)) : null;
}

function stockQuantityNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.round(number * 1000) / 1000 : 0;
}

function normalizeStockAdjustment(body) {
  const reason = nullableText(body.reason);
  const rawStoreIds = Array.isArray(body.storeIds) ? body.storeIds
    : Array.isArray(body.store_ids) ? body.store_ids
      : Array.isArray(body.branchIds) ? body.branchIds
        : Array.isArray(body.branch_ids) ? body.branch_ids
          : [body.storeId || body.store_id || body.branchId || body.branch_id];
  const seenStoreIds = new Set();
  const storeIds = rawStoreIds.map(nullablePositiveInteger).filter(function (storeId) {
    if (!storeId || seenStoreIds.has(storeId)) return false;
    seenStoreIds.add(storeId);
    return true;
  });
  return {
    reason,
    storeId: storeIds[0] || null,
    storeIds,
    storeName: nullableText(body.storeName),
    notes: nullableText(body.notes),
    createdBy: nullableText(body.createdBy || body.created_by),
    items: Array.isArray(body.items) ? body.items.map(function (item) {
      return normalizeAdjustmentItem(item, reason);
    }).filter(Boolean) : []
  };
}

function isDeductReason(reason) {
  return reason === "Damage" || reason === "Expired" || reason === "Return to Supplier" ||
    reason === "Donation / Give Away" || reason === "Inventory Disposition";
}

function calculateStockChange(currentStock, quantityAdjustment, reason) {
  const amount = Number(quantityAdjustment || 0);
  if (isDeductReason(reason)) {
    const movement = -Math.abs(amount);
    return {
      movement,
      stockAfter: currentStock + movement
    };
  }

  if (reason === "Receiving Correction") {
    const movement = amount;
    return {
      movement,
      stockAfter: currentStock + movement
    };
  }

  return {
    movement: amount,
    stockAfter: currentStock + amount
  };
}

function isAllowedStockAdjustmentReason(reason) {
  return [
    "Damage",
    "Expired",
    "Return to Supplier",
    "Donation / Give Away",
    "Inventory Disposition",
    "Receiving Correction",
    "Manual Correction",
    "System Correction"
  ].includes(reason);
}

async function ensureAdjustmentStockBatches(connection, product, item, storeId, currentStock, reference) {
  let allocatedUnassignedBatches = true;
  if (item.variantId) {
    allocatedUnassignedBatches = await allocateUnassignedBatchesToSoleVariant(
      connection,
      product.id,
      item.variantId,
      storeId
    );
  }
  let stock = await getCountableStock(
    connection,
    item.productId,
    storeId,
    item.variantId,
    currentStock.inStock
  );
  if (!stock.hasBatches && currentStock.inStock > 0) {
    if (item.variantId && !allocatedUnassignedBatches) {
      const [unassignedBatches] = await connection.execute(
        `SELECT id
         FROM inventory_batches
         WHERE product_id = ? AND store_id = ? AND variant_id IS NULL AND quantity_remaining > 0
         LIMIT 1
         FOR UPDATE`,
        [item.productId, storeId]
      );
      if (unassignedBatches.length) {
        throw httpError(409, "Unassigned inventory batches must be reconciled before adjusting this variant.");
      }
    }
    await recordInventoryBatch(connection, {
      productId: item.productId,
      variantId: item.variantId,
      storeId,
      quantity: currentStock.inStock,
      unitCost: currentStock.unitCost || product.default_purchase_cost || product.cost || 0,
      sourceType: "legacy",
      sourceReference: reference + "-BASELINE",
      stockCondition: "sellable"
    });
    stock = await getCountableStock(
      connection,
      item.productId,
      storeId,
      item.variantId,
      currentStock.inStock
    );
  }
  return stock;
}

async function nextStockAdjustmentReference(connection) {
  const now = new Date();
  const datePart = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0")
  ].join("");
  const prefix = "SA-" + datePart + "-";
  const [rows] = await connection.execute(
    "SELECT reference FROM inventory_history WHERE reference LIKE ? ORDER BY reference DESC LIMIT 1",
    [prefix + "%"]
  );
  const lastSequence = rows[0] ? Number(String(rows[0].reference).slice(prefix.length)) : 0;
  return prefix + String((Number.isFinite(lastSequence) ? lastSequence : 0) + 1).padStart(4, "0");
}

async function createStockAdjustment(body, user, alertDisposition) {
  const connection = await pool.getConnection();
  try {
    await ensureInventoryHistoryTable();
    await ensureStockAdjustmentsTable();
    await ensureInventoryBatches();
    if (alertDisposition) await ensureInventoryAlertDispositionTables();
    const adjustment = normalizeStockAdjustment(body || {});
    if (!adjustment.storeIds.length) throw httpError(400, "Select a branch.");
    if (adjustment.storeIds.length !== 1) {
      throw httpError(400, "Stock adjustment can only be made for one branch at a time.");
    }
    if (!adjustment.items.length) throw httpError(400, "Add at least one item with a quantity adjustment.");
    adjustment.items.forEach(function (item) {
      if (!item.reason) throw httpError(400, "Select a reason for each item.");
      if (!isAllowedStockAdjustmentReason(item.reason)) {
        throw httpError(400, "Select a valid stock adjustment reason for " + (item.itemName || "this item") + ".");
      }
      if ((item.reason === "Receiving Correction" || item.reason === "Manual Correction") &&
          item.quantityAdjustment > 0) {
        if (item.expirationDate && item.noExpiryDate) {
          throw httpError(400, "Choose either an expiration date or No expiry for " + (item.itemName || "this item") + ".");
        }
        if (!item.expirationDate && !item.noExpiryDate) {
          throw httpError(400, "Enter an expiration date or select No expiry for " + (item.itemName || "this item") + ".");
        }
      }
    });
    if (isRestrictedUser(user)) {
      const allowedIds = accessibleStoreIds(user);
      const hasForbiddenStore = adjustment.storeIds.some(function (storeId) {
        return !allowedIds.includes(Number(storeId));
      });
      if (hasForbiddenStore) throw httpError(403, "You do not have access to one or more selected branches.");
    }

    await connection.beginTransaction();

    const [storeRows] = await connection.query(
      "SELECT id, name FROM stores WHERE id IN (?) AND is_active = 1 ORDER BY FIELD(id, ?)",
      [adjustment.storeIds, adjustment.storeIds]
    );
    if (storeRows.length !== adjustment.storeIds.length) {
      await connection.rollback();
      throw httpError(403, "This branch has been deactivated. Please contact the system administrator.");
    }

    const reference = await nextStockAdjustmentReference(connection);
    const savedItems = [];
    const employeeName = nullableText(user?.fullName || user?.full_name || user?.username || adjustment.createdBy) || "System";
    const employeeId = nullablePositiveInteger(user?.id);

    for (const item of adjustment.items) {
      const [productRows] = await connection.execute(
        "SELECT id, name, in_stock, cost, default_purchase_cost FROM products WHERE id = ? FOR UPDATE",
        [item.productId]
      );
      const product = productRows[0];
      if (!product) {
        await connection.rollback();
        throw httpError(400, "Selected item was not found.");
      }

      const requestedAdjustment = item.quantityAdjustment;
      const reason = item.reason;
      const effectiveMovement = calculateStockChange(0, requestedAdjustment, reason).movement;
      let savedCost = 0;
      let inventoryItemName = product.name || item.itemName;

      for (const store of storeRows) {
        const storeStock = item.variantId
          ? await lockVariantStock(connection, product, item.variantId, store.id)
          : await lockStoreStock(connection, product, store.id, false);
        if (item.variantId && !storeStock) throw httpError(400, "Selected variant is not available in " + store.name + ".");
        inventoryItemName = storeStock && storeStock.variantName
          ? (product.name || item.itemName || "Item") + " - " + storeStock.variantName
          : (product.name || item.itemName);
        let adjustmentBatch = null;
        if (reason === "Return to Supplier") {
          if (!item.batchId) throw httpError(400, "Select the inventory batch being returned for " + (product.name || item.itemName || "this item") + ".");
          if (item.returnCondition !== "Expired" && item.returnCondition !== "Damaged") {
            throw httpError(400, "Select whether the returned item is expired or damaged.");
          }
          const [batchRows] = await connection.execute(
            `SELECT id, quantity_remaining, unit_cost, expiration_date, stock_condition,
                    (expiration_date IS NOT NULL AND expiration_date < CURRENT_DATE) AS is_expired
             FROM inventory_batches
             WHERE id = ? AND product_id = ? AND store_id = ? AND variant_id <=> ?
             FOR UPDATE`,
            [item.batchId, item.productId, store.id, item.variantId]
          );
          adjustmentBatch = batchRows[0];
          if (!adjustmentBatch || Number(adjustmentBatch.quantity_remaining || 0) <= 0) {
            throw httpError(409, "The selected return batch is no longer available. Refresh batches and try again.");
          }
          if (item.returnCondition === "Expired" &&
              (Number(adjustmentBatch.is_expired) !== 1 || String(adjustmentBatch.stock_condition || "").toLowerCase() === "damaged")) {
            throw httpError(400, "The selected batch is not expired.");
          }
          if (item.returnCondition === "Damaged" && String(adjustmentBatch.stock_condition || "").toLowerCase() !== "damaged") {
            throw httpError(400, "The selected batch is not recorded as damaged.");
          }
          if (Math.abs(effectiveMovement) > Number(adjustmentBatch.quantity_remaining || 0)) {
            throw httpError(400, "Return quantity exceeds the selected batch's available quantity for " + (product.name || item.itemName || "this item") + ".");
          }
        }
        const latestCost = await latestInventoryUnitCost(connection, item.productId, store.id);
        const itemCost = getEffectiveItemCost({
          branchCost: adjustmentBatch ? adjustmentBatch.unit_cost : storeStock.unitCost,
          productManualCost: product.default_purchase_cost,
          supplierCost: product.cost,
          latestInventoryCost: latestCost
        });
        if (itemCost <= 0) {
          throw httpError(400, "Item Cost could not be resolved for " + (product.name || item.itemName || "this item") + " in " + store.name + ".");
        }
        if (!savedCost && itemCost > 0) savedCost = itemCost;
        const currentStock = storeStock.inStock;
        const batchManagedReason = reason === "Expired" ||
          reason === "Receiving Correction" ||
          reason === "Manual Correction";
        const batchTotals = batchManagedReason
          ? await ensureAdjustmentStockBatches(connection, product, item, store.id, storeStock, reference)
          : null;
        const currentSalableStock = batchTotals ? batchTotals.sellableStock : currentStock;
        if (reason === "Expired" && Math.abs(effectiveMovement) > currentSalableStock) {
          throw httpError(400, "Expired quantity exceeds salable stock for " + inventoryItemName + ".");
        }
        const result = calculateStockChange(currentStock, requestedAdjustment, reason);
        const movement = result.movement;
        const stockAfter = reason === "Expired" ? currentStock : result.stockAfter;
        const historyStockBefore = reason === "Expired" ? currentSalableStock : currentStock;
        const historyStockAfter = reason === "Expired"
          ? currentSalableStock + movement
          : stockAfter;
        if (stockAfter < 0) {
          await connection.rollback();
          throw httpError(400, reason + " quantity is higher than current stock for " + inventoryItemName + ".");
        }
        if ((reason === "Receiving Correction" || reason === "Manual Correction") &&
            movement < 0 && Math.abs(movement) > currentSalableStock) {
          throw httpError(400, reason + " quantity is higher than salable stock for " + inventoryItemName + ".");
        }

        if (item.stockBefore !== null && item.stockBefore !== currentStock) {
          await connection.rollback();
          throw httpError(409, "Stock Before changed for " + inventoryItemName + " in " + store.name + ". Refresh the item and try again.");
        }
        if (item.salableStockBefore !== null && batchManagedReason &&
            item.salableStockBefore !== currentSalableStock) {
          await connection.rollback();
          throw httpError(409, "Salable stock changed for " + inventoryItemName + " in " + store.name + ". Refresh the item and try again.");
        }

        if (itemCost > 0) {
          await setStoreUnitCost(connection, item.productId, store.id, itemCost);
        }
        let recordedBatchId = null;
        const reclassifiedBatchIds = [];
        if (reason === "Expired") {
          const allocations = await consumeInventoryBatches(connection, {
            productId: item.productId,
            storeId: store.id,
            variantId: item.variantId,
            strictVariant: true,
            quantity: Math.abs(movement),
            sellableOnly: true
          });
          for (const allocation of allocations) {
            const expiredBatchId = await recordInventoryBatch(connection, {
              productId: item.productId,
              variantId: item.variantId,
              storeId: store.id,
              quantity: allocation.quantity,
              unitCost: allocation.unitCost,
              expirationDate: allocation.expirationDate,
              stockCondition: "expired",
              sourceType: "stock_adjustment",
              sourceReference: reference
            });
            if (!recordedBatchId) recordedBatchId = expiredBatchId;
            reclassifiedBatchIds.push({
              source: allocation.batchId,
              expired: expiredBatchId
            });
          }
          if (item.variantId) {
            await setVariantStoreStock(connection, product, item.variantId, store.id, stockAfter, { skipBatchSync: true });
          } else {
            await setStoreStock(connection, product, store.id, stockAfter, false, { skipBatchSync: true });
          }
        } else if (reason === "Receiving Correction" || reason === "Manual Correction") {
          if (movement < 0) {
            await consumeInventoryBatches(connection, {
              productId: item.productId,
              storeId: store.id,
              variantId: item.variantId,
              strictVariant: true,
              quantity: Math.abs(movement),
              sellableOnly: true
            });
          } else if (movement > 0) {
            const [expiryRows] = item.expirationDate
              ? await connection.execute("SELECT CAST(? AS DATE) < CURRENT_DATE AS is_expired", [item.expirationDate])
              : [[{ is_expired: 0 }]];
            recordedBatchId = await recordInventoryBatch(connection, {
              productId: item.productId,
              variantId: item.variantId,
              storeId: store.id,
              quantity: movement,
              unitCost: itemCost,
              expirationDate: item.expirationDate,
              stockCondition: Number(expiryRows[0]?.is_expired) === 1 ? "expired" : "sellable",
              sourceType: "stock_adjustment",
              sourceReference: reference
            });
          }
          if (item.variantId) {
            await setVariantStoreStock(connection, product, item.variantId, store.id, stockAfter, { skipBatchSync: true });
          } else {
            await setStoreStock(connection, product, store.id, stockAfter, false, { skipBatchSync: true });
          }
        } else if (item.variantId) {
          await setVariantStoreStock(connection, product, item.variantId, store.id, stockAfter, { batchId: item.batchId });
        } else {
          await setStoreStock(connection, product, store.id, stockAfter, false, { batchId: item.batchId });
        }
        const notes = reason === "Return to Supplier"
          ? [adjustment.notes, "Return condition: " + item.returnCondition + "; batch ID: " + item.batchId].filter(Boolean).join(" | ")
          : reason === "Expired"
            ? [
                adjustment.notes,
                "Automatically reclassified salable batches by earliest expiration date: " +
                  reclassifiedBatchIds.map(function (batch) {
                    return batch.source + " to expired batch " + batch.expired;
                  }).join(", ")
              ].filter(Boolean).join(" | ")
            : recordedBatchId
              ? [adjustment.notes, "Inventory batch ID: " + recordedBatchId + "; expiration date: " + (item.expirationDate || "none")].filter(Boolean).join(" | ")
            : adjustment.notes;
        await connection.execute(
          `INSERT INTO stock_adjustments
           (reference, product_id, variant_id, item_name, store_id, store_name, employee_id, employee_name, created_by,
            reason, quantity_adjustment, stock_before, stock_after, cost, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            reference,
            item.productId,
            item.variantId,
            inventoryItemName,
            store.id,
            store.name,
            employeeId,
            employeeName,
            employeeName,
            reason,
            movement,
            historyStockBefore,
            historyStockAfter,
            itemCost,
            notes
          ]
        );

        await connection.execute(
          `INSERT INTO inventory_history
           (product_id, variant_id, item_name, store_id, store_name, employee_id, employee_name, created_by, reason, notes, stock_before, adjustment, stock_after, unit_cost, reference)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            item.productId,
            item.variantId,
            inventoryItemName,
            store.id,
            store.name,
            employeeId,
            employeeName,
            employeeName,
            reason,
            notes,
            historyStockBefore,
            movement,
            historyStockAfter,
            itemCost > 0 ? itemCost : null,
            reference
          ]
        );
      }

      savedItems.push({
        productId: item.productId,
        variantId: item.variantId,
        itemName: inventoryItemName,
        reason,
        quantityAdjustment: effectiveMovement,
        stockBefore: item.stockBefore,
        cost: savedCost,
        storeIds: storeRows.map(function (store) { return store.id; })
      });
    }

    if (alertDisposition) {
      const disposition = alertDisposition;
      await connection.execute(
        `INSERT INTO inventory_alert_dispositions
         (request_id, alert_type, source_type, source_id, product_id, variant_id, product_name, store_id, store_name,
          action_type, quantity, stock_unit, reason, safety_confirmed, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          disposition.requestId,
          disposition.alertType,
          disposition.sourceType || null,
          disposition.sourceId || null,
          disposition.productId,
          disposition.variantId || null,
          disposition.productName,
          disposition.storeId,
          disposition.storeName,
          disposition.action,
          disposition.quantity,
          disposition.stockUnit || "pcs",
          disposition.reason || null,
          disposition.safetyConfirmed ? 1 : 0,
          employeeName
        ]
      );
      if (disposition.damageStockSourceType && disposition.damageStockSourceId) {
        const [damageUpdate] = await connection.execute(
          `UPDATE inventory_alert_damage_stock
           SET quantity_remaining = quantity_remaining - ?, updated_at = CURRENT_TIMESTAMP
           WHERE source_type = ? AND source_id = ? AND store_id = ? AND quantity_remaining >= ?`,
          [
            disposition.quantity,
            disposition.damageStockSourceType,
            disposition.damageStockSourceId,
            disposition.storeId,
            disposition.quantity
          ]
        );
        if (Number(damageUpdate.affectedRows || 0) !== 1) {
          throw httpError(409, "Damaged stock changed before the disposition could be saved. Refresh Inventory Alerts.");
        }
      }
    }

    await connection.commit();
    const response = { message: "Stock adjustment saved.", reference, items: savedItems };
    queueNotification(async function () {
      await notifyStockAdjustmentSaved(response, user);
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

module.exports = {
  createStockAdjustment,
  getStockAdjustment,
  listInventoryHistory,
  listStockAdjustments,
  mapInventoryHistoryAdjustmentRow,
  mapStockAdjustmentDetailRow,
  mapStockAdjustmentRow,
  queryProductInventory
};
