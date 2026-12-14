const pool = require("../config/database");
const {
  ensureInventoryAlertDispositionTables,
  ensureInventoryCountTables,
  ensurePurchaseOrderTables,
  ensureSupplierReturnClaimTables,
  ensureStockAdjustmentsTable,
  ensureTransferOrderTables
} = require("./databaseSchemaService");
const { createStockAdjustment } = require("./inventoryService");
const { ensureInventoryBatches } = require("./inventoryBatchService");
const { getStoreConfiguration } = require("./storeConfigurationService");
const { nullablePositiveInteger, nullableText } = require("../utils/dataHelpers");
const { httpError } = require("../utils/httpError");
const { accessibleStoreIds, noStoreAccess } = require("../utils/storeAccess");

let ensureDamageAlertTablesPromise = null;

function ensureDamageAlertTables() {
  if (!ensureDamageAlertTablesPromise) {
    ensureDamageAlertTablesPromise = (async function () {
      await ensureTransferOrderTables();
      await ensureInventoryCountTables();
      await ensureStockAdjustmentsTable();
      await ensureInventoryAlertDispositionTables();
    })().catch(function (error) {
      ensureDamageAlertTablesPromise = null;
      throw error;
    });
  }
  return ensureDamageAlertTablesPromise;
}

function storeFilter(user, column) {
  if (user && noStoreAccess(user)) return { sql: " AND 1 = 0", params: [] };
  const storeIds = user ? accessibleStoreIds(user) : [];
  return storeIds.length
    ? {
      sql: " AND " + column + " IN (" + storeIds.map(function () { return "?"; }).join(", ") + ")",
      params: storeIds
    }
    : { sql: "", params: [] };
}

function dateOnly(value) {
  if (!value) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function productDisplayName(productName, variantName) {
  const name = String(productName || "Unnamed product");
  const variant = String(variantName || "").trim();
  if (!variant || name.toLowerCase().endsWith(" - " + variant.toLowerCase())) return name;
  return name + " - " + variant;
}

function mapDamageAlert(row, sourceType, remainingQuantity) {
  const quantity = Number(row.damaged_quantity || 0);
  const productName = String(row.product_name || row.item_name || "Unnamed product");
  const storeName = String(row.store_name || "Branch");
  return {
    id: sourceType + ":" + row.source_id,
    productId: row.product_id === null || row.product_id === undefined ? null : Number(row.product_id),
    variantId: row.variant_id === null || row.variant_id === undefined ? null : Number(row.variant_id),
    sourceId: Number(row.source_id),
    productName,
    storeId: Number(row.store_id || 0),
    storeName,
    stock: Number(remainingQuantity === undefined ? quantity : remainingQuantity),
    stockUnit: row.stock_unit || "pcs",
    batchId: row.batch_id === null || row.batch_id === undefined ? null : Number(row.batch_id),
    expirationDate: dateOnly(row.expiration_date),
    type: "damaged",
    sourceType,
    createdAt: row.created_at || null,
    message: "Damaged stock recorded for " + productName + " at " + storeName +
      ": " + quantity + " " + String(row.stock_unit || "pcs") + " (" + sourceType + ")."
  };
}

async function listDamageAlerts(user) {
  if (user && noStoreAccess(user)) return [];
  await ensureDamageAlertTables();
  await ensureInventoryBatches();

  const transferFilter = storeFilter(user, "transfer_receiving_inspections.destination_store_id");
  const [transferRows] = await pool.execute(
    `SELECT transfer_receiving_inspection_items.id AS source_id,
            transfer_receiving_inspection_items.item_name,
            transfer_receiving_inspection_items.damaged_quantity,
            transfer_receiving_inspection_items.created_at,
            transfer_receiving_inspections.destination_store_id AS store_id,
            COALESCE(stores.name, transfer_orders.destination_store_name) AS store_name,
            products.id AS product_id,
            transfer_order_items.variant_id,
            products.stock_unit,
            COALESCE(
              (
                SELECT CASE
                         WHEN COUNT(DISTINCT DATE(transfer_order_batch_allocations.expiration_date)) = 1
                           THEN DATE_FORMAT(MIN(transfer_order_batch_allocations.expiration_date), '%Y-%m-%d')
                         ELSE NULL
                       END
                FROM transfer_order_batch_allocations
                WHERE transfer_order_batch_allocations.transfer_order_item_id =
                  transfer_receiving_inspection_items.transfer_order_item_id
              ),
              DATE_FORMAT(products.expiration_date, '%Y-%m-%d')
            ) AS expiration_date
     FROM transfer_receiving_inspection_items
     JOIN transfer_receiving_inspections
       ON transfer_receiving_inspections.id = transfer_receiving_inspection_items.inspection_id
     JOIN transfer_orders ON transfer_orders.id = transfer_receiving_inspections.transfer_order_id
     LEFT JOIN transfer_order_items ON transfer_order_items.id = transfer_receiving_inspection_items.transfer_order_item_id
     LEFT JOIN stores ON stores.id = transfer_receiving_inspections.destination_store_id
     LEFT JOIN products ON products.id = transfer_receiving_inspection_items.product_id
     WHERE transfer_receiving_inspection_items.damaged_quantity > 0
       AND transfer_receiving_inspection_items.resolution_status = 'pending'
       ${transferFilter.sql}`,
    transferFilter.params
  );

  const adjustmentFilter = storeFilter(user, "stock_adjustments.store_id");
  const [adjustmentRows] = await pool.execute(
    `SELECT stock_adjustments.id AS source_id,
            COALESCE(stock_adjustments.item_name, products.name) AS item_name,
            ABS(stock_adjustments.quantity_adjustment) AS damaged_quantity,
            stock_adjustments.created_at,
            stock_adjustments.store_id,
            COALESCE(stores.name, stock_adjustments.store_name) AS store_name,
            products.id AS product_id,
            stock_adjustments.variant_id,
            products.stock_unit,
            COALESCE(
              (
                SELECT CASE
                         WHEN COUNT(DISTINCT DATE(batches.expiration_date)) = 1
                           THEN DATE_FORMAT(MIN(batches.expiration_date), '%Y-%m-%d')
                         ELSE NULL
                       END
                FROM inventory_batches AS batches
                WHERE batches.product_id = stock_adjustments.product_id
                  AND batches.store_id = stock_adjustments.store_id
                  AND batches.quantity_remaining > 0
                  AND batches.expiration_date IS NOT NULL
              ),
              DATE_FORMAT(products.expiration_date, '%Y-%m-%d')
            ) AS expiration_date
     FROM stock_adjustments
     LEFT JOIN products ON products.id = stock_adjustments.product_id
     LEFT JOIN stores ON stores.id = stock_adjustments.store_id
     WHERE stock_adjustments.reason = 'Damage'
       AND stock_adjustments.quantity_adjustment <> 0
       ${adjustmentFilter.sql}`,
    adjustmentFilter.params
  );

  const purchaseBatchFilter = storeFilter(user, "inventory_batches.store_id");
  const [purchaseDamageRows] = await pool.execute(
    `SELECT inventory_batches.id AS source_id,
            inventory_batches.id AS batch_id,
            inventory_batches.quantity_remaining AS damaged_quantity,
            COALESCE(inventory_batches.received_at, inventory_batches.created_at) AS created_at,
            inventory_batches.store_id,
            stores.name AS store_name,
            inventory_batches.product_id,
            inventory_batches.variant_id,
            COALESCE(CONCAT(products.name, ' - ', product_variants.variant_name), products.name) AS item_name,
            products.stock_unit,
            DATE_FORMAT(inventory_batches.expiration_date, '%Y-%m-%d') AS expiration_date
     FROM inventory_batches
     JOIN products ON products.id = inventory_batches.product_id
     LEFT JOIN product_variants ON product_variants.id = inventory_batches.variant_id
     JOIN stores ON stores.id = inventory_batches.store_id AND stores.is_active = 1
     WHERE inventory_batches.source_type IN ('supplier_purchase_order', 'manual_purchase')
       AND inventory_batches.stock_condition = 'damaged'
       AND inventory_batches.quantity_remaining > 0
       ${purchaseBatchFilter.sql}`,
    purchaseBatchFilter.params
  );

  const countFilter = storeFilter(user, "inventory_count_item_reasons.store_id");
  const [countReasonRows] = await pool.execute(
    `SELECT inventory_count_item_reasons.id AS source_id,
            inventory_count_items.item_name,
            inventory_count_item_reasons.quantity AS damaged_quantity,
            inventory_count_item_reasons.created_at,
            inventory_count_item_reasons.store_id,
            COALESCE(stores.name, inventory_counts.store_name) AS store_name,
            inventory_count_item_reasons.product_id AS product_id,
            inventory_count_items.variant_id AS variant_id,
            products.stock_unit,
            DATE_FORMAT(products.expiration_date, '%Y-%m-%d') AS expiration_date
     FROM inventory_count_item_reasons
     JOIN inventory_counts ON inventory_counts.id = inventory_count_item_reasons.inventory_count_id
     JOIN inventory_count_items ON inventory_count_items.id = inventory_count_item_reasons.inventory_count_item_id
     LEFT JOIN stores ON stores.id = inventory_count_item_reasons.store_id
     LEFT JOIN products ON products.id = inventory_count_item_reasons.product_id
     WHERE inventory_counts.status = 'Completed'
       AND inventory_count_item_reasons.reason = 'Damage'
       AND inventory_count_item_reasons.adjustment_direction = 'decrease'
       AND inventory_count_item_reasons.quantity > 0
       ${countFilter.sql}`,
    countFilter.params
  );

  const legacyCountFilter = storeFilter(user, "inventory_counts.store_id");
  const [legacyCountRows] = await pool.execute(
    `SELECT inventory_count_items.id AS source_id,
            inventory_count_items.item_name,
            ABS(inventory_count_items.discrepancy_quantity) AS damaged_quantity,
            inventory_counts.completed_at AS created_at,
            inventory_counts.store_id,
            COALESCE(stores.name, inventory_counts.store_name) AS store_name,
            inventory_count_items.product_id AS product_id,
            inventory_count_items.variant_id AS variant_id,
            products.stock_unit,
            DATE_FORMAT(products.expiration_date, '%Y-%m-%d') AS expiration_date
     FROM inventory_count_items
     JOIN inventory_counts ON inventory_counts.id = inventory_count_items.inventory_count_id
     LEFT JOIN stores ON stores.id = inventory_counts.store_id
     LEFT JOIN products ON products.id = inventory_count_items.product_id
     WHERE inventory_counts.status = 'Completed'
       AND inventory_count_items.reason = 'Damage'
       AND inventory_count_items.discrepancy_quantity < 0
       AND NOT EXISTS (
         SELECT 1
         FROM inventory_count_item_reasons
         WHERE inventory_count_item_reasons.inventory_count_item_id = inventory_count_items.id
           AND inventory_count_item_reasons.reason = 'Damage'
       )
       ${legacyCountFilter.sql}`,
    legacyCountFilter.params
  );

  const sources = transferRows.map(function (row) { return { row, sourceType: "Transfer Items" }; })
    .concat(adjustmentRows.map(function (row) { return { row, sourceType: "Stock Adjustments" }; }))
    .concat(purchaseDamageRows.map(function (row) {
      return {
        row,
        sourceType: row.source_type === "manual_purchase" ? "Manual Purchase Batches" : "Purchase Order Batches"
      };
    }))
    .concat(countReasonRows.map(function (row) { return { row, sourceType: "Inventory Counts" }; }))
    .concat(legacyCountRows.map(function (row) { return { row, sourceType: "Inventory Counts" }; }));
  for (let offset = 0; offset < sources.length; offset += 100) {
    const batch = sources.slice(offset, offset + 100);
    const placeholders = batch.map(function () { return "(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"; }).join(", ");
    const parameters = [];
    batch.forEach(function (source) {
      const row = source.row;
      parameters.push(
        source.sourceType,
        Number(row.source_id),
        nullablePositiveInteger(row.product_id),
        nullablePositiveInteger(row.variant_id),
        String(row.item_name || row.product_name || "Unnamed product"),
        nullablePositiveInteger(row.store_id),
        String(row.store_name || "Branch"),
        String(row.stock_unit || "pcs"),
        dateOnly(row.expiration_date) || null,
        Number(row.damaged_quantity || 0),
        Number(row.damaged_quantity || 0)
      );
    });
    await pool.execute(
      `INSERT INTO inventory_alert_damage_stock
       (source_type, source_id, product_id, variant_id, product_name, store_id, store_name, stock_unit,
        expiration_date, quantity_initial, quantity_remaining) VALUES ${placeholders}
       ON DUPLICATE KEY UPDATE expiration_date = COALESCE(VALUES(expiration_date), expiration_date)`,
      parameters
    );
  }
  const damageBalanceFilter = storeFilter(user, "inventory_alert_damage_stock.store_id");
  const [damageBalances] = await pool.execute(
    `SELECT inventory_alert_damage_stock.source_type, inventory_alert_damage_stock.source_id,
            inventory_alert_damage_stock.product_id, inventory_alert_damage_stock.variant_id,
            inventory_alert_damage_stock.product_name AS item_name,
            inventory_alert_damage_stock.quantity_initial AS damaged_quantity,
            CASE
              WHEN inventory_alert_damage_stock.source_type IN ('Purchase Order Batches', 'Manual Purchase Batches')
                THEN LEAST(inventory_alert_damage_stock.quantity_remaining, purchase_batches.quantity_remaining)
              WHEN inventory_alert_damage_stock.source_type = 'Refund Batches'
                THEN LEAST(inventory_alert_damage_stock.quantity_remaining, refund_batches.quantity_remaining)
              ELSE inventory_alert_damage_stock.quantity_remaining
            END AS quantity_remaining,
            inventory_alert_damage_stock.created_at, inventory_alert_damage_stock.store_id,
            inventory_alert_damage_stock.store_name, inventory_alert_damage_stock.stock_unit,
            DATE_FORMAT(inventory_alert_damage_stock.expiration_date, '%Y-%m-%d') AS expiration_date
     FROM inventory_alert_damage_stock
     LEFT JOIN inventory_batches AS purchase_batches
       ON purchase_batches.id = inventory_alert_damage_stock.source_id
      AND purchase_batches.stock_condition = 'damaged'
      AND (
        (inventory_alert_damage_stock.source_type = 'Purchase Order Batches'
          AND purchase_batches.source_type = 'supplier_purchase_order')
        OR
        (inventory_alert_damage_stock.source_type = 'Manual Purchase Batches'
          AND purchase_batches.source_type = 'manual_purchase')
      )
     LEFT JOIN inventory_batches AS refund_batches
       ON refund_batches.id = inventory_alert_damage_stock.source_id
      AND refund_batches.source_type = 'refund'
      AND refund_batches.stock_condition = 'damaged'
     WHERE inventory_alert_damage_stock.quantity_remaining > 0
       AND (
         inventory_alert_damage_stock.source_type NOT IN ('Purchase Order Batches', 'Manual Purchase Batches', 'Refund Batches')
         OR (inventory_alert_damage_stock.source_type IN ('Purchase Order Batches', 'Manual Purchase Batches')
             AND purchase_batches.quantity_remaining > 0)
         OR (inventory_alert_damage_stock.source_type = 'Refund Batches'
             AND refund_batches.quantity_remaining > 0)
       )
       ${damageBalanceFilter.sql}`,
    damageBalanceFilter.params
  );
  return damageBalances.map(function (row) {
    return mapDamageAlert(row, row.source_type, Number(row.quantity_remaining || 0));
  })
    .sort(function (left, right) {
      return String(right.createdAt || "").localeCompare(String(left.createdAt || ""));
    });
}

async function listMissingAlerts(user) {
  if (user && noStoreAccess(user)) return [];
  await ensurePurchaseOrderTables();
  await ensureSupplierReturnClaimTables();
  await ensureTransferOrderTables();
  await ensureInventoryCountTables();
  const missingFilter = storeFilter(user, "purchase_orders.store_id");
  const [rows] = await pool.execute(
    `SELECT purchase_order_missing_reports.id AS report_id,
            purchase_orders.order_number,
            purchase_orders.supplier_name,
            purchase_orders.store_id,
            COALESCE(stores.name, purchase_orders.store_name) AS store_name,
            COALESCE(products.name, purchase_order_items.item_name) AS product_name,
            purchase_order_items.product_id,
            purchase_order_items.variant_id,
            product_variants.variant_name,
            products.stock_unit,
            GREATEST(0, purchase_order_missing_reports.quantity
              - COALESCE(purchase_order_missing_reports.resolved_quantity, 0)
              - COALESCE(completed_claims.quantity, 0)) AS quantity,
            purchase_order_missing_reports.unit_cost,
            purchase_order_missing_reports.reported_by_name,
            purchase_order_missing_reports.created_at
     FROM purchase_order_missing_reports
     JOIN purchase_orders ON purchase_orders.id = purchase_order_missing_reports.purchase_order_id
     JOIN purchase_order_items ON purchase_order_items.id = purchase_order_missing_reports.purchase_order_item_id
     LEFT JOIN products ON products.id = purchase_order_items.product_id
     LEFT JOIN product_variants ON product_variants.id = purchase_order_items.variant_id
     LEFT JOIN stores ON stores.id = purchase_orders.store_id
     LEFT JOIN (
       SELECT source_id, SUM(quantity) AS quantity
       FROM supplier_return_claims
       WHERE source_type = 'purchase_order_missing'
         AND status IN ('refunded', 'replaced')
         AND response_completed_at IS NOT NULL
       GROUP BY source_id
     ) AS completed_claims
       ON completed_claims.source_id = CONCAT('report:', purchase_order_missing_reports.id)
     WHERE purchase_order_missing_reports.quantity
       - COALESCE(purchase_order_missing_reports.resolved_quantity, 0)
       - COALESCE(completed_claims.quantity, 0) > 0
       ${missingFilter.sql}
     ORDER BY purchase_order_missing_reports.created_at DESC, purchase_order_missing_reports.id DESC`,
    missingFilter.params
  );
  const purchaseOrderAlerts = rows.map(function (row) {
    const quantity = Number(row.quantity || 0);
    const unitCost = Number(row.unit_cost || 0);
    const estimatedValue = Math.round(quantity * unitCost * 100) / 100;
    return {
      id: "missing:" + Number(row.report_id),
      reportId: Number(row.report_id),
      orderNumber: String(row.order_number || ""),
      supplierName: String(row.supplier_name || ""),
      productName: productDisplayName(row.product_name, row.variant_name),
      productId: nullablePositiveInteger(row.product_id),
      variantId: nullablePositiveInteger(row.variant_id),
      variantName: String(row.variant_name || ""),
      storeId: Number(row.store_id || 0),
      storeName: String(row.store_name || "Branch"),
      quantity,
      stockUnit: row.stock_unit || "pcs",
      unitCost,
      estimatedValue: row.estimated_value === null || row.estimated_value === undefined
        ? estimatedValue
        : Number(row.estimated_value || 0),
      valueDescription: "Supplier refund estimate",
      sourceLabel: "Supplier PO",
      reportedBy: String(row.reported_by_name || "System"),
      createdAt: row.created_at || null,
      expirationDate: "",
      type: "missing"
    };
  });
  const legacyPurchaseOrderFilter = storeFilter(user, "purchase_orders.store_id");
  const [legacyPurchaseOrderRows] = await pool.execute(
    `SELECT purchase_order_items.id AS report_id,
            purchase_orders.order_number,
            purchase_orders.supplier_name,
            purchase_orders.store_id,
            COALESCE(stores.name, purchase_orders.store_name) AS store_name,
            COALESCE(products.name, purchase_order_items.item_name) AS product_name,
            purchase_order_items.product_id,
            purchase_order_items.variant_id,
            product_variants.variant_name,
            products.stock_unit,
            GREATEST(0, purchase_order_items.missing_quantity
              - COALESCE(completed_claims.quantity, 0)) AS quantity,
            purchase_order_items.purchase_cost AS unit_cost,
            GREATEST(0,
              COALESCE(purchase_order_items.missing_actual_cost,
                purchase_order_items.missing_quantity * purchase_order_items.purchase_cost)
              - COALESCE(completed_claims.claimed_value, 0)) AS estimated_value,
            COALESCE(purchase_orders.created_by_name, 'System') AS reported_by_name,
            purchase_orders.updated_at AS created_at
     FROM purchase_order_items
     JOIN purchase_orders ON purchase_orders.id = purchase_order_items.purchase_order_id
     LEFT JOIN products ON products.id = purchase_order_items.product_id
     LEFT JOIN product_variants ON product_variants.id = purchase_order_items.variant_id
     LEFT JOIN stores ON stores.id = purchase_orders.store_id
     LEFT JOIN (
       SELECT source_id, SUM(quantity) AS quantity,
              SUM(quantity * unit_cost) AS claimed_value
       FROM supplier_return_claims
       WHERE source_type = 'purchase_order_missing'
         AND status IN ('refunded', 'replaced')
         AND response_completed_at IS NOT NULL
       GROUP BY source_id
     ) AS completed_claims
       ON completed_claims.source_id = CONCAT('item:', purchase_order_items.id)
     WHERE purchase_order_items.missing_quantity - COALESCE(completed_claims.quantity, 0) > 0
       AND NOT EXISTS (
         SELECT 1
         FROM purchase_order_missing_reports
         WHERE purchase_order_missing_reports.purchase_order_item_id = purchase_order_items.id
       )
       ${legacyPurchaseOrderFilter.sql}
     ORDER BY purchase_orders.updated_at DESC, purchase_order_items.id DESC`,
    legacyPurchaseOrderFilter.params
  );
  const legacyPurchaseOrderAlerts = legacyPurchaseOrderRows.map(function (row) {
    const quantity = Number(row.quantity || 0);
    const unitCost = Number(row.unit_cost || 0);
    return {
      id: "missing:purchase-order-item:" + Number(row.report_id),
      reportId: Number(row.report_id),
      orderNumber: String(row.order_number || ""),
      supplierName: String(row.supplier_name || ""),
      productName: productDisplayName(row.product_name, row.variant_name),
      productId: nullablePositiveInteger(row.product_id),
      variantId: nullablePositiveInteger(row.variant_id),
      variantName: String(row.variant_name || ""),
      storeId: Number(row.store_id || 0),
      storeName: String(row.store_name || "Branch"),
      quantity,
      stockUnit: row.stock_unit || "pcs",
      unitCost,
      estimatedValue: row.estimated_value === null || row.estimated_value === undefined
        ? Math.round(quantity * unitCost * 100) / 100
        : Number(row.estimated_value || 0),
      valueDescription: "Supplier refund estimate",
      sourceLabel: "Supplier PO",
      reportedBy: String(row.reported_by_name || "System"),
      createdAt: row.created_at || null,
      expirationDate: "",
      type: "missing"
    };
  });
  const transferFilter = storeFilter(user, "transfer_receiving_inspections.destination_store_id");
  const [transferRows] = await pool.execute(
    `SELECT transfer_receiving_inspection_items.id AS report_id,
            transfer_orders.order_number,
            transfer_orders.destination_store_id AS store_id,
            COALESCE(stores.name, transfer_orders.destination_store_name) AS store_name,
            COALESCE(products.name, transfer_receiving_inspection_items.item_name) AS product_name,
            transfer_receiving_inspection_items.product_id,
            transfer_order_items.variant_id,
            product_variants.variant_name,
            products.stock_unit,
            transfer_receiving_inspection_items.missing_quantity AS quantity,
            COALESCE(
              CASE
                WHEN products.primary_supplier IS NOT NULL AND TRIM(products.primary_supplier) <> ''
                  THEN COALESCE(source_inventory.supplier_cost, products.cost,
                                source_inventory.default_purchase_cost, products.default_purchase_cost)
                ELSE COALESCE(source_inventory.default_purchase_cost, products.default_purchase_cost,
                              source_inventory.supplier_cost, products.cost)
              END,
              0
            ) AS unit_cost,
            transfer_receiving_inspections.inspected_by AS reported_by_name,
            transfer_receiving_inspection_items.created_at
     FROM transfer_receiving_inspection_items
     JOIN transfer_receiving_inspections
       ON transfer_receiving_inspections.id = transfer_receiving_inspection_items.inspection_id
     JOIN transfer_orders ON transfer_orders.id = transfer_receiving_inspections.transfer_order_id
     LEFT JOIN transfer_order_items
       ON transfer_order_items.id = transfer_receiving_inspection_items.transfer_order_item_id
     LEFT JOIN stores ON stores.id = transfer_receiving_inspections.destination_store_id
     LEFT JOIN products ON products.id = transfer_receiving_inspection_items.product_id
     LEFT JOIN product_variants ON product_variants.id = transfer_order_items.variant_id
     LEFT JOIN product_store_inventory AS source_inventory
       ON source_inventory.product_id = transfer_receiving_inspection_items.product_id
      AND source_inventory.store_id = transfer_orders.source_store_id
     WHERE transfer_receiving_inspection_items.missing_quantity > 0
       ${transferFilter.sql}
     ORDER BY transfer_receiving_inspection_items.created_at DESC,
              transfer_receiving_inspection_items.id DESC`,
    transferFilter.params
  );
  const transferAlerts = transferRows.map(function (row) {
    const quantity = Number(row.quantity || 0);
    const unitCost = Number(row.unit_cost || 0);
    return {
      id: "missing:transfer:" + Number(row.report_id),
      reportId: Number(row.report_id),
      orderNumber: String(row.order_number || ""),
      productName: productDisplayName(row.product_name, row.variant_name),
      productId: nullablePositiveInteger(row.product_id),
      variantId: nullablePositiveInteger(row.variant_id),
      storeId: Number(row.store_id || 0),
      storeName: String(row.store_name || "Branch"),
      quantity,
      stockUnit: row.stock_unit || "pcs",
      unitCost,
      estimatedValue: Math.round(quantity * unitCost * 100) / 100,
      valueDescription: "Estimated inventory value",
      sourceLabel: "Transfer",
      reportedBy: String(row.reported_by_name || "System"),
      createdAt: row.created_at || null,
      expirationDate: "",
      type: "missing"
    };
  });
  const legacyTransferFilter = storeFilter(user, "transfer_orders.destination_store_id");
  const [legacyTransferRows] = await pool.execute(
    `SELECT transfer_order_items.id AS report_id,
            transfer_orders.order_number,
            transfer_orders.destination_store_id AS store_id,
            COALESCE(stores.name, transfer_orders.destination_store_name) AS store_name,
            transfer_order_items.item_name AS product_name,
            transfer_order_items.product_id,
            transfer_order_items.variant_id,
            product_variants.variant_name,
            products.stock_unit,
            transfer_order_items.missing_quantity AS quantity,
            COALESCE(
              CASE
                WHEN products.primary_supplier IS NOT NULL AND TRIM(products.primary_supplier) <> ''
                  THEN COALESCE(source_inventory.supplier_cost, products.cost,
                                source_inventory.default_purchase_cost, products.default_purchase_cost)
                ELSE COALESCE(source_inventory.default_purchase_cost, products.default_purchase_cost,
                              source_inventory.supplier_cost, products.cost)
              END,
              0
            ) AS unit_cost,
            transfer_orders.received_by AS reported_by_name,
            COALESCE(transfer_orders.received_date, transfer_orders.updated_at) AS created_at
     FROM transfer_order_items
     JOIN transfer_orders ON transfer_orders.id = transfer_order_items.transfer_order_id
     LEFT JOIN stores ON stores.id = transfer_orders.destination_store_id
     LEFT JOIN products ON products.id = transfer_order_items.product_id
     LEFT JOIN product_variants ON product_variants.id = transfer_order_items.variant_id
     LEFT JOIN product_store_inventory AS source_inventory
       ON source_inventory.product_id = transfer_order_items.product_id
      AND source_inventory.store_id = transfer_orders.source_store_id
     WHERE transfer_order_items.missing_quantity > 0
       AND NOT EXISTS (
         SELECT 1
         FROM transfer_receiving_inspection_items
         WHERE transfer_receiving_inspection_items.transfer_order_item_id = transfer_order_items.id
           AND transfer_receiving_inspection_items.missing_quantity > 0
       )
       ${legacyTransferFilter.sql}
     ORDER BY transfer_orders.received_date DESC, transfer_order_items.id DESC`,
    legacyTransferFilter.params
  );
  const legacyTransferAlerts = legacyTransferRows.map(function (row) {
    const quantity = Number(row.quantity || 0);
    const unitCost = Number(row.unit_cost || 0);
    return {
      id: "missing:transfer-item:" + Number(row.report_id),
      reportId: Number(row.report_id),
      orderNumber: String(row.order_number || ""),
      productName: productDisplayName(row.product_name, row.variant_name),
      productId: nullablePositiveInteger(row.product_id),
      variantId: nullablePositiveInteger(row.variant_id),
      storeId: Number(row.store_id || 0),
      storeName: String(row.store_name || "Branch"),
      quantity,
      stockUnit: row.stock_unit || "pcs",
      unitCost,
      estimatedValue: Math.round(quantity * unitCost * 100) / 100,
      valueDescription: "Estimated inventory value",
      sourceLabel: "Transfer",
      reportedBy: String(row.reported_by_name || "System"),
      createdAt: row.created_at || null,
      expirationDate: "",
      type: "missing"
    };
  });
  const countFilter = storeFilter(user, "inventory_count_item_reasons.store_id");
  const [countRows] = await pool.execute(
    `SELECT inventory_count_item_reasons.id AS report_id,
            inventory_counts.count_number AS order_number,
            inventory_count_item_reasons.store_id,
            COALESCE(stores.name, inventory_counts.store_name) AS store_name,
            inventory_count_items.item_name AS product_name,
            inventory_count_items.product_id,
            inventory_count_items.variant_id,
            product_variants.variant_name,
            products.stock_unit,
            inventory_count_item_reasons.quantity,
            inventory_count_items.unit_cost,
            COALESCE(inventory_counts.created_by, 'System') AS reported_by_name,
            inventory_count_item_reasons.created_at
     FROM inventory_count_item_reasons
     JOIN inventory_counts ON inventory_counts.id = inventory_count_item_reasons.inventory_count_id
     JOIN inventory_count_items ON inventory_count_items.id = inventory_count_item_reasons.inventory_count_item_id
     LEFT JOIN stores ON stores.id = inventory_count_item_reasons.store_id
     LEFT JOIN products ON products.id = inventory_count_item_reasons.product_id
     LEFT JOIN product_variants ON product_variants.id = inventory_count_items.variant_id
     WHERE inventory_counts.status = 'Completed'
       AND inventory_count_item_reasons.reason = 'Loss'
       AND inventory_count_item_reasons.adjustment_direction = 'decrease'
       AND inventory_count_item_reasons.quantity > 0
       ${countFilter.sql}
     ORDER BY inventory_count_item_reasons.created_at DESC,
              inventory_count_item_reasons.id DESC`,
    countFilter.params
  );
  const countAlerts = countRows.map(function (row) {
    const quantity = Number(row.quantity || 0);
    const unitCost = Number(row.unit_cost || 0);
    return {
      id: "missing:inventory-count:" + Number(row.report_id),
      reportId: Number(row.report_id),
      orderNumber: String(row.order_number || ""),
      productName: productDisplayName(row.product_name, row.variant_name),
      productId: nullablePositiveInteger(row.product_id),
      variantId: nullablePositiveInteger(row.variant_id),
      storeId: Number(row.store_id || 0),
      storeName: String(row.store_name || "Branch"),
      quantity,
      stockUnit: row.stock_unit || "pcs",
      unitCost,
      estimatedValue: Math.round(quantity * unitCost * 100) / 100,
      valueDescription: "Estimated inventory loss",
      sourceLabel: "Inventory Count",
      reportedBy: String(row.reported_by_name || "System"),
      createdAt: row.created_at || null,
      expirationDate: "",
      type: "missing"
    };
  });

  const legacyCountFilter = storeFilter(user, "inventory_counts.store_id");
  const [legacyCountRows] = await pool.execute(
    `SELECT inventory_count_items.id AS report_id,
            inventory_counts.count_number AS order_number,
            inventory_counts.store_id,
            COALESCE(stores.name, inventory_counts.store_name) AS store_name,
            inventory_count_items.item_name AS product_name,
            inventory_count_items.product_id,
            inventory_count_items.variant_id,
            product_variants.variant_name,
            products.stock_unit,
            ABS(inventory_count_items.discrepancy_quantity) AS quantity,
            inventory_count_items.unit_cost,
            COALESCE(inventory_counts.created_by, 'System') AS reported_by_name,
            inventory_counts.completed_at AS created_at
     FROM inventory_count_items
     JOIN inventory_counts ON inventory_counts.id = inventory_count_items.inventory_count_id
     LEFT JOIN stores ON stores.id = inventory_counts.store_id
     LEFT JOIN products ON products.id = inventory_count_items.product_id
     LEFT JOIN product_variants ON product_variants.id = inventory_count_items.variant_id
     WHERE inventory_counts.status = 'Completed'
       AND inventory_count_items.reason IN ('Loss', 'Loss/Missing')
       AND inventory_count_items.discrepancy_quantity < 0
       AND NOT EXISTS (
         SELECT 1
         FROM inventory_count_item_reasons
         WHERE inventory_count_item_reasons.inventory_count_item_id = inventory_count_items.id
           AND inventory_count_item_reasons.reason = 'Loss'
       )
       ${legacyCountFilter.sql}
     ORDER BY inventory_counts.completed_at DESC, inventory_count_items.id DESC`,
    legacyCountFilter.params
  );
  const legacyCountAlerts = legacyCountRows.map(function (row) {
    const quantity = Number(row.quantity || 0);
    const unitCost = Number(row.unit_cost || 0);
    return {
      id: "missing:inventory-count-legacy:" + Number(row.report_id),
      reportId: Number(row.report_id),
      orderNumber: String(row.order_number || ""),
      productName: productDisplayName(row.product_name, row.variant_name),
      productId: nullablePositiveInteger(row.product_id),
      variantId: nullablePositiveInteger(row.variant_id),
      storeId: Number(row.store_id || 0),
      storeName: String(row.store_name || "Store"),
      quantity,
      stockUnit: row.stock_unit || "pcs",
      unitCost,
      estimatedValue: Math.round(quantity * unitCost * 100) / 100,
      valueDescription: "Estimated inventory loss",
      sourceLabel: "Inventory Count",
      reportedBy: String(row.reported_by_name || "System"),
      createdAt: row.created_at || null,
      expirationDate: "",
      type: "missing"
    };
  });
  return purchaseOrderAlerts.concat(
    legacyPurchaseOrderAlerts,
    transferAlerts,
    legacyTransferAlerts,
    countAlerts,
    legacyCountAlerts
  )
    .sort(function (left, right) {
      return String(right.createdAt || "").localeCompare(String(left.createdAt || ""));
    });
}

function localDateString(date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")
  ].join("-");
}

function clampedMonthWindow(dateString, months) {
  const parts = dateString.split("-").map(Number);
  const targetMonth = parts[1] - 1 + months;
  const targetYear = parts[0] + Math.floor(targetMonth / 12);
  const month = ((targetMonth % 12) + 12) % 12;
  const lastDay = new Date(targetYear, month + 1, 0).getDate();
  return localDateString(new Date(targetYear, month, Math.min(parts[2], lastDay)));
}

function positiveQuantity(value) {
  const quantity = Number(value);
  if (!Number.isFinite(quantity) || quantity <= 0) return 0;
  return Math.round(quantity * 1000) / 1000;
}

function validateDispositionQuantityUnit(quantity, stockUnit) {
  if (!/^(kg|g|l|ml)$/i.test(String(stockUnit || "").trim()) && !Number.isInteger(quantity)) {
    throw httpError(400, "Enter a whole-number quantity for items measured in pieces.");
  }
}

function validateStoreAccess(user, storeId) {
  if (noStoreAccess(user)) throw httpError(403, "You do not have access to this branch.");
  if (accessibleStoreIds(user).length && !accessibleStoreIds(user).includes(storeId)) {
    throw httpError(403, "You do not have access to this branch.");
  }
}

async function saveDispositionRecord(connection, disposition, user) {
  const employeeName = nullableText(user?.fullName || user?.full_name || user?.username || user?.email) || "System";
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
      disposition.productId || null,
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
}

async function recordInventoryAlertDisposition(body, user) {
  const input = body || {};
  const alertType = nullableText(input.alertType);
  const action = nullableText(input.action);
  const requestId = nullableText(input.requestId);
  const quantity = positiveQuantity(input.quantity);
  const storeId = nullablePositiveInteger(input.storeId);
  const reason = nullableText(input.reason);
  const safetyConfirmed = input.safetyConfirmed === true;
  const validActions = {
    "near-expiry": ["donation", "disposal"],
    expired: ["disposal"],
    damaged: ["donation", "disposal"]
  };
  if (!requestId || requestId.length > 64) throw httpError(400, "A valid action request ID is required.");
  if (!validActions[alertType] || !validActions[alertType].includes(action)) {
    throw httpError(400, "This action is not available for the selected alert.");
  }
  if (!quantity || quantity > 999999999.999) throw httpError(400, "Enter a valid quantity.");
  if (!storeId) throw httpError(400, "A branch is required.");
  if (action === "donation" && !safetyConfirmed) {
    throw httpError(400, "Confirm that the item is safe and eligible before continuing.");
  }
  validateStoreAccess(user, storeId);
  await ensureDamageAlertTables();

  const duplicateRows = await pool.execute(
    "SELECT id FROM inventory_alert_dispositions WHERE request_id = ? LIMIT 1",
    [requestId]
  );
  if (duplicateRows[0][0]) return { message: "This action was already recorded.", duplicate: true };

  if (alertType === "damaged") {
    const sourceType = nullableText(input.sourceType);
    const sourceId = nullablePositiveInteger(input.sourceId);
    if (!["Transfer Items", "Stock Adjustments", "Purchase Order Batches", "Manual Purchase Batches", "Inventory Counts", "Refund Batches"].includes(sourceType) || !sourceId) {
      throw httpError(400, "The selected damage record is invalid.");
    }
    await listDamageAlerts(user);
    if (sourceType === "Purchase Order Batches" || sourceType === "Manual Purchase Batches" || sourceType === "Refund Batches") {
      const inventorySourceType = sourceType === "Manual Purchase Batches"
        ? "manual_purchase"
        : sourceType === "Refund Batches" ? "refund" : "supplier_purchase_order";
      const [batchRows] = await pool.execute(
        `SELECT inventory_alert_damage_stock.quantity_remaining,
                inventory_alert_damage_stock.product_id,
                  inventory_alert_damage_stock.variant_id,
                inventory_alert_damage_stock.product_name,
                inventory_alert_damage_stock.store_id,
                inventory_alert_damage_stock.store_name,
                inventory_alert_damage_stock.stock_unit,
                inventory_batches.quantity_remaining AS batch_quantity,
                products.name AS current_product_name,
                product_variants.variant_name
         FROM inventory_alert_damage_stock
         JOIN inventory_batches
           ON inventory_batches.id = inventory_alert_damage_stock.source_id
          AND inventory_batches.source_type = ?
          AND inventory_batches.stock_condition = 'damaged'
         JOIN products ON products.id = inventory_batches.product_id
         LEFT JOIN product_variants ON product_variants.id = inventory_batches.variant_id
         WHERE inventory_alert_damage_stock.source_type = ?
           AND inventory_alert_damage_stock.source_id = ?
           AND inventory_alert_damage_stock.store_id = ?
         LIMIT 1`,
        [inventorySourceType, sourceType, sourceId, storeId]
      );
      const batch = batchRows[0];
      if (!batch || Number(batch.quantity_remaining) <= 0) {
        throw httpError(404, "The damaged purchase batch was not found.");
      }
      if (quantity > Math.min(Number(batch.quantity_remaining), Number(batch.batch_quantity))) {
        throw httpError(400, "The quantity is higher than the remaining damaged stock.");
      }
      validateDispositionQuantityUnit(quantity, batch.stock_unit);
      const disposition = {
        requestId,
        alertType,
        sourceType,
        sourceId,
        productId: Number(batch.product_id),
        variantId: batch.variant_id === null ? null : Number(batch.variant_id),
        productName: batch.variant_name
          ? (batch.current_product_name || "Item") + " - " + batch.variant_name
          : batch.current_product_name || batch.product_name,
        storeId,
        storeName: batch.store_name || "Branch",
        action,
        quantity,
        stockUnit: String(input.stockUnit || batch.stock_unit || "pcs").slice(0, 30),
        reason,
        safetyConfirmed,
        damageStockSourceType: sourceType,
        damageStockSourceId: sourceId
      };
      const stockAdjustmentReason = action === "donation" ? "Donation / Give Away" : "Inventory Disposition";
      const result = await createStockAdjustment({
        reason: stockAdjustmentReason,
        storeId,
        notes: ["Inventory Alerts: " + action, reason].filter(Boolean).join(". "),
        items: [{
          productId: Number(batch.product_id),
          variantId: batch.variant_id === null ? null : Number(batch.variant_id),
          itemName: batch.variant_name
            ? (batch.current_product_name || "Item") + " - " + batch.variant_name
            : batch.current_product_name || batch.product_name,
          quantityAdjustment: quantity,
          batchId: sourceId
        }]
      }, user, disposition);
      return { message: "Action recorded and stock updated.", reference: result.reference, items: result.items };
    }
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [rows] = await connection.execute(
        `SELECT inventory_alert_damage_stock.*, stores.name AS current_store_name
         FROM inventory_alert_damage_stock
         LEFT JOIN stores ON stores.id = inventory_alert_damage_stock.store_id
         WHERE inventory_alert_damage_stock.source_type = ? AND inventory_alert_damage_stock.source_id = ?
         FOR UPDATE`,
        [sourceType, sourceId]
      );
      const damage = rows[0];
      if (!damage || Number(damage.store_id) !== storeId) throw httpError(404, "The damaged stock record was not found.");
      const remaining = Number(damage.quantity_remaining || 0);
      if (quantity > remaining) throw httpError(400, "The quantity is higher than the remaining damaged stock.");
      validateDispositionQuantityUnit(quantity, damage.stock_unit);
      const updateAmount = action === "donation" || action === "disposal" ? quantity : 0;
      if (updateAmount > 0) {
        await connection.execute(
          `UPDATE inventory_alert_damage_stock
           SET quantity_remaining = quantity_remaining - ?, updated_at = CURRENT_TIMESTAMP
           WHERE id = ? AND quantity_remaining >= ?`,
          [updateAmount, damage.id, updateAmount]
        );
      }
      await saveDispositionRecord(connection, {
        requestId,
        alertType,
        sourceType,
        sourceId,
        productId: damage.product_id,
        variantId: damage.variant_id,
        productName: damage.product_name,
        storeId,
        storeName: damage.current_store_name || damage.store_name || "Branch",
        action,
        quantity,
        stockUnit: damage.stock_unit,
        reason,
        safetyConfirmed
      }, user);
      await connection.commit();
      return {
        message: "Damage disposition recorded. This quantity remains excluded from sellable stock.",
        remainingQuantity: remaining - updateAmount
      };
    } catch (error) {
      await connection.rollback().catch(function () {});
      if (error && error.code === "ER_DUP_ENTRY") {
        return { message: "This action was already recorded.", duplicate: true };
      }
      throw error;
    } finally {
      connection.release();
    }
  }

  const batchId = nullablePositiveInteger(input.batchId || input.batch_id);
  if (batchId) {
    await ensureInventoryBatches();
    const [batchRows] = await pool.execute(
      `SELECT b.id, b.product_id, b.variant_id, b.store_id, b.quantity_remaining, b.expiration_date,
              p.name AS product_name, product_variants.variant_name, p.stock_unit, s.name AS store_name
       FROM inventory_batches b
       JOIN products p ON p.id = b.product_id
       LEFT JOIN product_variants ON product_variants.id = b.variant_id
       JOIN stores s ON s.id = b.store_id AND s.is_active = 1
       WHERE b.id = ? AND b.product_id = ? AND b.store_id = ?
       LIMIT 1`,
      [batchId, nullablePositiveInteger(input.productId), storeId]
    );
    const batch = batchRows[0];
    if (!batch || Number(batch.quantity_remaining) <= 0) {
      throw httpError(409, "This inventory batch is no longer available. Refresh Inventory Alerts.");
    }
    const today = localDateString(new Date());
    const expirationDate = batch.expiration_date instanceof Date
      ? batch.expiration_date.toISOString().slice(0, 10)
      : String(batch.expiration_date || "").slice(0, 10);
    const settingsResult = await getStoreConfiguration("settings", user);
    const configuredMonths = Number(settingsResult && settingsResult.settings && settingsResult.settings.nearExpiryAlertMonths);
    const alertMonths = Number.isInteger(configuredMonths) && configuredMonths >= 3 && configuredMonths <= 6 ? configuredMonths : 3;
    if (!expirationDate ||
        (alertType === "expired" && expirationDate >= today) ||
        (alertType === "near-expiry" && (expirationDate < today || expirationDate > clampedMonthWindow(today, alertMonths)))) {
      throw httpError(409, "The inventory batch alert has changed. Refresh Inventory Alerts and try again.");
    }
    if (quantity > Number(batch.quantity_remaining)) {
      throw httpError(400, "The quantity is higher than the remaining stock in this batch.");
    }
    validateDispositionQuantityUnit(quantity, batch.stock_unit);
    const disposition = {
      requestId,
      alertType,
      productId: Number(batch.product_id),
      variantId: batch.variant_id === null ? null : Number(batch.variant_id),
      productName: batch.variant_name ? batch.product_name + " - " + batch.variant_name : batch.product_name,
      storeId,
      storeName: batch.store_name,
      sourceType: "Inventory Batch",
      sourceId: batchId,
      action,
      quantity,
      stockUnit: String(input.stockUnit || batch.stock_unit || "pcs").slice(0, 30),
      reason,
      safetyConfirmed
    };
    const stockAdjustmentReason = action === "donation" ? "Donation / Give Away" : "Inventory Disposition";
    const result = await createStockAdjustment({
      reason: stockAdjustmentReason,
      storeId,
      notes: ["Inventory Alerts: " + action, reason].filter(Boolean).join(". "),
      items: [{
        productId: Number(batch.product_id),
        variantId: batch.variant_id === null ? null : Number(batch.variant_id),
        itemName: batch.variant_name ? batch.product_name + " - " + batch.variant_name : batch.product_name,
        quantityAdjustment: quantity,
        batchId
      }]
    }, user, disposition);
    return { message: "Action recorded and stock updated.", reference: result.reference, items: result.items };
  }

  const productId = nullablePositiveInteger(input.productId);
  const variantId = nullablePositiveInteger(input.variantId || input.variant_id);
  if (!productId) throw httpError(400, "A product is required.");
  const [products] = await pool.execute(
    `SELECT products.id, products.name, products.expiration_date, products.cost, products.stock_unit,
            products.default_purchase_cost, product_store_inventory.in_stock,
            product_variants.id AS variant_id, product_variants.variant_name,
            product_variant_store_inventory.in_stock AS variant_in_stock,
            product_store_inventory.default_purchase_cost AS branch_cost,
            product_store_inventory.supplier_cost AS branch_supplier_cost,
            stores.name AS store_name
     FROM products
     JOIN product_store_inventory
       ON product_store_inventory.product_id = products.id AND product_store_inventory.store_id = ?
     JOIN stores ON stores.id = product_store_inventory.store_id AND stores.is_active = 1
     LEFT JOIN product_variants
       ON product_variants.id = ? AND product_variants.product_id = products.id
     LEFT JOIN product_variant_store_inventory
       ON product_variant_store_inventory.variant_id = product_variants.id
      AND product_variant_store_inventory.store_id = product_store_inventory.store_id
     WHERE products.id = ?
     LIMIT 1`,
    [storeId, variantId || null, productId]
  );
  const product = products[0];
  if (!product) throw httpError(404, "The product is no longer stocked at this branch.");
  if (variantId && Number(product.variant_id || 0) !== variantId) {
    throw httpError(404, "The product variant is no longer stocked at this branch.");
  }
  const today = localDateString(new Date());
  const expirationDate = product.expiration_date instanceof Date
    ? product.expiration_date.toISOString().slice(0, 10)
    : String(product.expiration_date || "").slice(0, 10);
  const settingsResult = await getStoreConfiguration("settings", user);
  const configuredMonths = Number(settingsResult && settingsResult.settings && settingsResult.settings.nearExpiryAlertMonths);
  const alertMonths = Number.isInteger(configuredMonths) && configuredMonths >= 3 && configuredMonths <= 6 ? configuredMonths : 3;
  if (!expirationDate ||
      (alertType === "expired" && expirationDate >= today) ||
      (alertType === "near-expiry" && (expirationDate < today || expirationDate > clampedMonthWindow(today, alertMonths)))) {
    throw httpError(409, "The product alert has changed. Refresh Inventory Alerts and try again.");
  }
  const currentStock = variantId ? Number(product.variant_in_stock || 0) : Number(product.in_stock || 0);
  if (quantity > currentStock) {
    throw httpError(400, "The quantity is higher than the current stock at this branch.");
  }
  validateDispositionQuantityUnit(quantity, product.stock_unit);

  const disposition = {
    requestId,
    alertType,
    productId,
    variantId: variantId || null,
    productName: variantId ? product.name + " - " + product.variant_name : product.name,
    storeId,
    storeName: product.store_name,
    sourceType: "Product Expiration",
    sourceId: productId,
    action,
    quantity,
    stockUnit: String(input.stockUnit || "pcs").slice(0, 30),
    reason,
    safetyConfirmed
  };
  const stockAdjustmentReason = action === "donation" ? "Donation / Give Away" : "Inventory Disposition";
  const result = await createStockAdjustment({
    reason: stockAdjustmentReason,
    storeId,
    notes: "Inventory Alerts: " + action + ". " + reason,
    items: [{
      productId,
      variantId: variantId || null,
      itemName: variantId ? product.name + " - " + product.variant_name : product.name,
      quantityAdjustment: quantity
    }]
  }, user, disposition);
  return { message: "Action recorded and stock updated.", reference: result.reference, items: result.items };
}

module.exports = { listDamageAlerts, listMissingAlerts, recordInventoryAlertDisposition };
