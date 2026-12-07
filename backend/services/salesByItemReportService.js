const pool = require("../config/database");
const { ensureCashierTransactionTables } = require("./databaseSchemaService");
const { getStoreConfiguration } = require("./storeConfigurationService");
const { accessibleStoreIds, noStoreAccess } = require("../utils/storeAccess");
const { buildReportTransactionFilters } = require("./reportFilterService");
const {
  finalizeFinancialRow,
  lineMetrics,
  money,
  reportableSaleStatuses,
  saleStatusPlaceholders
} = require("./reportCalculationService");

async function listSalesByItemReport(query, user) {
  return buildSalesByItemReport(query, user, true);
}

async function listSalesByItemDetailsReport(query, user) {
  return buildSalesByItemReport(query, user, false);
}

async function listSalesByItemPerformanceReport(query, user) {
  const report = await buildSalesByItemReport(query, user, true);
  return {
    topItems: report.topItems,
    needsAttention: report.needsAttention,
    itemPerformanceLimit: report.itemPerformanceLimit,
    filters: report.filters
  };
}

async function buildSalesByItemReport(query, user, includePerformance) {
  await ensureCashierTransactionTables();
  const itemPerformanceLimit = normalizeItemPerformanceLimit(query.limit);
  if (noStoreAccess(user)) return emptyReport(itemPerformanceLimit, includePerformance);

  const accessIds = accessibleStoreIds(user);
  const transactionFilter = buildTransactionFilter(query, accessIds);
  const filters = transactionFilter.filters;
  const params = transactionFilter.params;
  const storeId = transactionFilter.storeId;
  if (storeId && accessIds.length && !accessIds.includes(storeId)) return emptyReport(itemPerformanceLimit, includePerformance);

  const [items] = await pool.execute(
    `SELECT cashier_transactions.id AS transaction_id,
            cashier_transactions.created_at AS transaction_at,
            cashier_transactions.store_id,
            cashier_transactions.tax_profile_json,
            cashier_transactions.discount_amount,
            cashier_transactions.transaction_type,
            cashier_transaction_items.product_id,
            cashier_transaction_items.variant_id,
            cashier_transaction_items.variant_name,
            cashier_transaction_items.item_name,
            cashier_transaction_items.category,
            cashier_transaction_items.line_type,
            cashier_transaction_items.reward_claim_id,
            cashier_transaction_items.redemption_code,
            cashier_transaction_items.quantity,
            cashier_transaction_items.returned_quantity,
              CASE WHEN cashier_transaction_items.line_type = 'redemption'
                THEN COALESCE(NULLIF(products.price, 0), cashier_transaction_items.unit_price)
                ELSE cashier_transaction_items.unit_price
              END AS unit_price,
            COALESCE(NULLIF(sale_variant.barcode, ''), NULLIF(products.barcode, ''), NULLIF(products.product_code, ''), CONCAT('ITEM-', COALESCE(cashier_transaction_items.product_id, cashier_transaction_items.id))) AS barcode,
            COALESCE(NULLIF(cashier_transaction_items.unit_cost, 0),
                     product_store_inventory.default_purchase_cost,
                     product_store_inventory.supplier_cost,
                     products.default_purchase_cost,
                     products.cost, 0) AS unit_cost,
            transaction_totals.gross_amount AS transaction_gross
     FROM cashier_transactions
     JOIN cashier_transaction_items ON cashier_transaction_items.transaction_id = cashier_transactions.id
     LEFT JOIN products ON products.id = cashier_transaction_items.product_id
     LEFT JOIN product_variants sale_variant
       ON sale_variant.id = cashier_transaction_items.variant_id
      AND sale_variant.product_id = cashier_transaction_items.product_id
     LEFT JOIN product_store_inventory
       ON product_store_inventory.product_id = cashier_transaction_items.product_id
      AND product_store_inventory.store_id = cashier_transactions.store_id
     JOIN (
      SELECT transaction_items.transaction_id,
             SUM(CASE
               WHEN transaction_items.line_type = 'sale'
                AND ${registeredItemScopeSql("total_transactions", "transaction_items")}
               THEN transaction_items.quantity * transaction_items.unit_price
               ELSE 0
             END) AS gross_amount
       FROM cashier_transaction_items transaction_items
       JOIN cashier_transactions total_transactions
         ON total_transactions.id = transaction_items.transaction_id
       GROUP BY transaction_items.transaction_id
     ) transaction_totals ON transaction_totals.transaction_id = cashier_transactions.id
     WHERE ${filters.join(" AND ")}
       AND ${registeredItemScopeSql("cashier_transactions", "cashier_transaction_items")}
     ORDER BY cashier_transaction_items.item_name`,
    params
  );

  const taxSettings = await loadTaxSettings();
  const report = aggregateItems(items, taxSettings);
  let itemPerformanceRankings = null;
  let performanceRows = null;
  if (includePerformance) {
    performanceRows = buildItemPerformanceRows(report.rows);
    const [registeredProducts] = await loadRegisteredProducts(accessIds, storeId);
    itemPerformanceRankings = buildItemPerformanceRankings(
      performanceRows,
      registeredProducts,
      report.rows,
      itemPerformanceLimit
    );
  }
  const result = {
    rows: report.rows.map(function (row) {
      const reportRow = Object.assign({}, row);
      delete reportRow.productId;
      delete reportRow.latestTransactionAt;
      delete reportRow.latestTransactionId;
      return reportRow;
    }),
    series: report.series,
    filters: await listFilterOptions(user, storeId)
  };
  if (includePerformance) {
    result.performanceRows = performanceRows;
    result.topItems = itemPerformanceRankings.topItems;
    result.needsAttention = itemPerformanceRankings.needsAttention;
    result.itemPerformanceLimit = itemPerformanceLimit;
  }
  return result;
}

function buildTransactionFilter(query, accessIds) {
  const filters = ["cashier_transactions.status IN (" + saleStatusPlaceholders() + ")"];
  const params = reportableSaleStatuses();
  const commonFilters = buildReportTransactionFilters(query, accessIds);
  filters.push(...commonFilters.filters);
  params.push(...commonFilters.params);
  return { filters, params, storeId: commonFilters.storeId };
}

function registeredItemScopeSql(transactionAlias, itemAlias) {
  const transaction = transactionAlias || "cashier_transactions";
  const item = itemAlias || "cashier_transaction_items";
  return `(EXISTS (
       SELECT 1
       FROM product_store_inventory registered_inventory
       JOIN products registered_product
         ON registered_product.id = registered_inventory.product_id
        AND (
          registered_product.is_available = 1
          OR (${item}.variant_id IS NOT NULL AND registered_product.has_variants = 1)
        )
       JOIN stores registered_store
         ON registered_store.id = registered_inventory.store_id
        AND registered_store.is_active = 1
       WHERE registered_inventory.product_id = ${item}.product_id
         AND registered_inventory.store_id = ${transaction}.store_id
     )
     OR (
       ${item}.product_id IS NULL
       AND EXISTS (
         SELECT 1
         FROM products registered_product
         JOIN product_store_inventory registered_inventory
           ON registered_inventory.product_id = registered_product.id
         JOIN stores registered_store
           ON registered_store.id = registered_inventory.store_id
          AND registered_store.is_active = 1
         WHERE registered_product.is_available = 1
           AND registered_product.name = ${item}.item_name
           AND registered_inventory.store_id = ${transaction}.store_id
       )
     ))`;
}

function buildItemPerformanceRows(salesRows) {
  const merged = new Map();
  (salesRows || []).filter(function (sale) {
    return String(sale.type || "").toLowerCase() !== "redemption" &&
      Number(sale.itemsSold) > 0;
  }).forEach(function (sale) {
    const productId = sale.productId == null ? null : Number(sale.productId);
    const name = clean(sale.item) || "Unknown Item";
    const variantName = clean(sale.variantName);
    const parentName = productId > 0 && variantName
      ? name.replace(new RegExp(" - " + escapeRegularExpression(variantName) + "$", "i"), "").trim() || name
      : name;
    const key = productId > 0 ? "product:" + productId : "name:" + parentName.toLocaleLowerCase();
    const current = merged.get(key) || {
      productId: sale.productId == null ? null : Number(sale.productId),
      variantId: sale.variantId == null ? null : Number(sale.variantId),
      item: parentName,
      category: clean(sale.category) || "Uncategorized",
      barcode: clean(sale.barcode || sale.sku) || "N/A",
      sellingPrice: money(sale.sellingPrice),
      itemsSold: 0,
      netSales: 0
    };
    current.itemsSold += Number(sale.itemsSold || 0);
    current.netSales = money(Number(current.netSales || 0) + Number(sale.netSales || 0));
    merged.set(key, current);
  });
  return Array.from(merged.values());
}

function escapeRegularExpression(value) {
  return String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function loadRegisteredProducts(accessIds, selectedStoreId) {
  const query = buildRegisteredProductsQuery(accessIds, selectedStoreId);
  return pool.execute(query.sql, query.params);
}

function buildRegisteredProductsQuery(accessIds, selectedStoreId) {
  const storeIds = selectedStoreId ? [selectedStoreId] : accessIds;
  const storeScope = storeIds.length
    ? "AND product_store_inventory.store_id IN (" + storeIds.map(() => "?").join(",") + ")"
    : "";
  return {
    sql: `SELECT DISTINCT products.id AS product_id,
            products.name AS item,
            products.category,
            COALESCE(NULLIF(products.barcode, ''), NULLIF(products.product_code, ''), CONCAT('ITEM-', products.id)) AS barcode,
            products.price AS selling_price
     FROM products
     JOIN product_store_inventory
       ON product_store_inventory.product_id = products.id
     JOIN stores
       ON stores.id = product_store_inventory.store_id
      AND stores.is_active = 1
     WHERE (
       products.is_available = 1
       OR (
         products.has_variants = 1
         AND EXISTS (
           SELECT 1
           FROM product_variants registered_variant
           JOIN product_variant_store_inventory registered_variant_inventory
             ON registered_variant_inventory.variant_id = registered_variant.id
            AND registered_variant_inventory.is_available = 1
           WHERE registered_variant.product_id = products.id
             AND registered_variant_inventory.store_id = product_store_inventory.store_id
         )
       )
      )
       ${storeScope}
     ORDER BY products.name, products.id`,
    params: storeIds
  };
}

function selectTopItems(rows, limit) {
  const uniqueRows = new Map();
  (rows || []).filter(function (row) {
    return String(row.type || "").toLowerCase() !== "redemption" &&
      Number(row.itemsSold) > 0;
  }).forEach(function (row) {
    const productId = Number(row.productId || 0);
    const key = productId > 0
      ? "product:" + productId
      : "name:" + clean(row.item).toLocaleLowerCase();
    if (!uniqueRows.has(key)) {
      uniqueRows.set(key, Object.assign({}, row));
      return;
    }
    const current = uniqueRows.get(key);
    current.itemsSold = Number(current.itemsSold || 0) + Number(row.itemsSold || 0);
    current.netSales = money(Number(current.netSales || 0) + Number(row.netSales || 0));
  });

  return Array.from(uniqueRows.values()).sort(function (a, b) {
    return Number(b.netSales || 0) - Number(a.netSales || 0) ||
      Number(b.itemsSold || 0) - Number(a.itemsSold || 0) ||
      String(a.item || "").localeCompare(String(b.item || "")) ||
      String(a.category || "").localeCompare(String(b.category || ""));
  }).slice(0, normalizeItemPerformanceLimit(limit));
}

function selectNeedsAttention(registeredProducts, salesRows, limit) {
  const productSales = new Map();
  const legacyNameSales = new Map();
  (salesRows || []).forEach(function (sale) {
    if (String(sale.type || "").toLowerCase() === "redemption" || Number(sale.itemsSold) <= 0) return;
    const productId = Number(sale.productId || 0);
    if (productId > 0) {
      productSales.set(productId, (productSales.get(productId) || 0) + Number(sale.itemsSold));
      return;
    }
    const name = clean(sale.item).toLocaleLowerCase();
    legacyNameSales.set(name, (legacyNameSales.get(name) || 0) + Number(sale.itemsSold));
  });

  const uniqueProducts = new Map();
  (registeredProducts || []).forEach(function (product) {
    const productId = Number(product.product_id || 0);
    const key = productId > 0
      ? "product:" + productId
      : "name:" + clean(product.item).toLocaleLowerCase();
    if (!uniqueProducts.has(key)) uniqueProducts.set(key, product);
  });

  return Array.from(uniqueProducts.values()).filter(function (product) {
    const productId = Number(product.product_id || 0);
    const name = clean(product.item).toLocaleLowerCase();
    const soldQuantity = (productId > 0 ? productSales.get(productId) || 0 : 0) +
      (legacyNameSales.get(name) || 0);
    return soldQuantity <= 0;
  }).map(function (product) {
    return {
      productId: Number(product.product_id),
      item: clean(product.item) || "Unknown Item",
      category: clean(product.category) || "Uncategorized",
      barcode: clean(product.barcode) || "N/A",
      sellingPrice: money(product.selling_price),
      itemsSold: 0,
      netSales: 0
    };
  }).sort(function (a, b) {
    return String(a.item || "").localeCompare(String(b.item || "")) ||
      String(a.category || "").localeCompare(String(b.category || ""));
  }).slice(0, normalizeItemPerformanceLimit(limit));
}

function buildItemPerformanceRankings(performanceRows, registeredProducts, salesRows, limit) {
  const selectedLimit = normalizeItemPerformanceLimit(limit);
  return {
    topItems: selectTopItems(performanceRows, selectedLimit).slice(0, selectedLimit),
    needsAttention: selectNeedsAttention(registeredProducts, salesRows, selectedLimit).slice(0, selectedLimit)
  };
}

function normalizeItemPerformanceLimit(value) {
  return Number(value) === 5 ? 5 : 10;
}

async function loadTaxSettings() {
  const result = await getStoreConfiguration("tax-info", null);
  return result.settings || {};
}

function aggregateItems(items, taxSettings) {
  const itemRows = new Map();

  items.forEach(function (item) {
    const lineType = String(item.line_type || "").trim().toLowerCase();
    const transactionType = lineType === "redemption"
      ? "Redemption"
      : "Sale";
    const isRedemption = transactionType === "Redemption";
    const variantId = item.variant_id === null || item.variant_id === undefined
      ? null
      : Number(item.variant_id);
    const productKey = item.product_id
      ? "product:" + item.product_id + (variantId ? ":variant:" + variantId : "")
      : "name:" + clean(item.item_name).toLowerCase();
    const key = productKey + ":" + transactionType;
    const row = itemRows.get(key) || {
      item: clean(item.item_name) || "Unknown Item",
      productId: item.product_id ? Number(item.product_id) : null,
      variantId,
      variantName: clean(item.variant_name) || "",
      type: transactionType,
      latestTransactionAt: item.transaction_at || null,
      latestTransactionId: Number(item.transaction_id || 0),
      barcode: clean(item.barcode) || "N/A",
      sku: clean(item.barcode) || "N/A",
      category: clean(item.category) || "Uncategorized",
      sellingPrice: money(item.unit_price),
      itemsSold: 0,
      grossSales: 0,
      itemsRefunded: 0,
      refunds: 0,
      discounts: 0,
      netSales: 0,
      costOfGoods: 0,
      grossProfit: 0,
      margin: 0,
      taxes: 0
    };
    const nextTransactionAt = item.transaction_at || null;
    const nextTimestamp = transactionTimestamp(nextTransactionAt);
    const currentTimestamp = transactionTimestamp(row.latestTransactionAt);
    if (nextTimestamp > currentTimestamp || (
      nextTimestamp === currentTimestamp && Number(item.transaction_id || 0) > Number(row.latestTransactionId || 0)
    )) {
      row.latestTransactionAt = nextTransactionAt;
      row.latestTransactionId = Number(item.transaction_id || 0);
    }
    row.sellingPrice = money(item.unit_price);
    const metrics = lineMetrics(item, { taxSettings });
    row.itemsSold += metrics.quantitySold;
    row.grossSales += metrics.grossSales;
    row.itemsRefunded += metrics.quantityRefunded;
    row.refunds += metrics.refunds;
    row.discounts += metrics.discounts;
    row.costOfGoods += metrics.costOfGoods;
    row.taxes += metrics.taxes;
    itemRows.set(key, row);
  });

  const rows = Array.from(itemRows.values()).map(function (row) {
    return finalizeFinancialRow(row);
  }).sort(function (a, b) {
    return transactionTimestamp(b.latestTransactionAt) - transactionTimestamp(a.latestTransactionAt) ||
      Number(b.latestTransactionId || 0) - Number(a.latestTransactionId || 0) ||
      a.item.localeCompare(b.item);
  });

  const series = rows.slice().sort(function (a, b) {
    return b.netSales - a.netSales || a.item.localeCompare(b.item);
  }).slice(0, 10).map(function (row) {
    return {
      item: row.item,
      type: row.type,
      netSales: money(row.netSales)
    };
  });

  return { rows, series };
}

function transactionTimestamp(value) {
  if (value instanceof Date) return value.getTime();
  const parsed = Date.parse(String(value || ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

async function listFilterOptions(user, selectedStoreId) {
  const accessIds = accessibleStoreIds(user);
  const storeQuery = buildStoreOptionsQuery(accessIds);
  const employeeQuery = buildEmployeeOptionsQuery(accessIds, selectedStoreId);
  const [stores] = await pool.execute(storeQuery.sql, storeQuery.params);
  const [employees] = await pool.execute(employeeQuery.sql, employeeQuery.params);

  return {
    stores: stores.map(row => ({ id: row.id, name: row.name })),
    employees: employees.map(row => ({ id: row.id, name: row.name }))
  };
}

function buildStoreOptionsQuery(accessIds) {
  const storeScope = accessIds.length
    ? " AND stores.id IN (" + accessIds.map(() => "?").join(",") + ")"
    : "";
  return {
    sql: "SELECT stores.id, stores.name FROM stores WHERE stores.is_active = 1" + storeScope + " ORDER BY stores.name",
    params: accessIds
  };
}

function buildEmployeeOptionsQuery(accessIds, selectedStoreId) {
  const scopedIds = selectedStoreId ? [selectedStoreId] : accessIds;
  const storeScope = scopedIds.length
    ? " AND (users.available_all_stores = 1 OR user_stores.store_id IN (" + scopedIds.map(() => "?").join(",") + "))"
    : "";
  return {
    sql: `SELECT DISTINCT users.id, COALESCE(users.full_name, users.username) AS name
     FROM users
     JOIN roles ON roles.id = users.role_id
     LEFT JOIN user_stores ON user_stores.user_id = users.id
     WHERE users.is_active = 1
       AND roles.name = 'cashier'${storeScope}
     ORDER BY name`,
    params: scopedIds
  };
}

function buildHourRangeCondition(startHour, endHour) {
  const timeExpression = "TIME(cashier_transactions.created_at)";
  const startTime = formatHour(startHour);
  const endTime = formatHour(endHour);
  if (startHour <= endHour) {
    return {
      sql: timeExpression + " BETWEEN ? AND ?",
      params: [startTime, endTime]
    };
  }
  return {
    sql: "(" + timeExpression + " >= ? OR " + timeExpression + " <= ?)",
    params: [startTime, endTime]
  };
}

function formatHour(hour) {
  return String(hour).padStart(2, "0") + ":00:00";
}

function clean(value) {
  return String(value || "").trim();
}

function emptyReport(itemPerformanceLimit, includePerformance) {
  const report = {
    rows: [],
    series: [],
    filters: { stores: [], employees: [] }
  };
  if (includePerformance) {
    report.performanceRows = [];
    report.topItems = [];
    report.needsAttention = [];
    report.itemPerformanceLimit = normalizeItemPerformanceLimit(itemPerformanceLimit);
  }
  return report;
}

module.exports = {
  aggregateItems,
  buildItemPerformanceRows,
  buildItemPerformanceRankings,
  buildRegisteredProductsQuery,
  buildHourRangeCondition,
  buildTransactionFilter,
  buildStoreOptionsQuery,
  buildEmployeeOptionsQuery,
  listSalesByItemReport,
  listSalesByItemDetailsReport,
  listSalesByItemPerformanceReport,
  registeredItemScopeSql,
  selectNeedsAttention,
  selectTopItems
};
