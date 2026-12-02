const pool = require("../config/database");
const { ensureCashierTransactionTables } = require("./databaseSchemaService");
const { getStoreConfiguration } = require("./storeConfigurationService");
const { accessibleStoreIds, noStoreAccess } = require("../utils/storeAccess");
const { buildReportTransactionFilters } = require("./reportFilterService");
const {
  finalizeFinancialRow,
  lineMetrics,
  reportableSaleStatuses,
  saleStatusPlaceholders
} = require("./reportCalculationService");

async function listSalesByCategoryReport(query, user) {
  await ensureCashierTransactionTables();
  if (noStoreAccess(user)) return emptyReport();

  const accessIds = accessibleStoreIds(user);
  const commonFilters = buildReportTransactionFilters(query, accessIds);
  if (commonFilters.invalidStore) return emptyReport();
  const filters = ["cashier_transactions.status IN (" + saleStatusPlaceholders() + ")"].concat(commonFilters.filters);
  const params = reportableSaleStatuses().concat(commonFilters.params);
  const storeId = commonFilters.storeId;

  const [items] = await pool.execute(
    `SELECT cashier_transactions.id AS transaction_id,
            cashier_transactions.store_id,
            cashier_transactions.tax_profile_json,
            cashier_transactions.discount_amount,
            cashier_transactions.transaction_type,
            cashier_transaction_items.quantity,
            cashier_transaction_items.returned_quantity,
            cashier_transaction_items.unit_price,
            cashier_transaction_items.line_type,
            COALESCE(NULLIF(cashier_transaction_items.category, ''), NULLIF(products.category, ''), 'Uncategorized') AS category,
            COALESCE(NULLIF(cashier_transaction_items.unit_cost, 0),
                     product_store_inventory.default_purchase_cost,
                     product_store_inventory.supplier_cost,
                     products.default_purchase_cost,
                     products.cost, 0) AS unit_cost,
            transaction_totals.gross_amount AS transaction_gross
     FROM cashier_transactions
     JOIN cashier_transaction_items ON cashier_transaction_items.transaction_id = cashier_transactions.id
     LEFT JOIN products ON products.id = cashier_transaction_items.product_id
     LEFT JOIN product_store_inventory
       ON product_store_inventory.product_id = cashier_transaction_items.product_id
      AND product_store_inventory.store_id = cashier_transactions.store_id
     JOIN (
      SELECT transaction_id, SUM(CASE WHEN line_type = 'sale' THEN quantity * unit_price ELSE 0 END) AS gross_amount
       FROM cashier_transaction_items
       GROUP BY transaction_id
     ) transaction_totals ON transaction_totals.transaction_id = cashier_transactions.id
     WHERE ${filters.join(" AND ")}
     ORDER BY category`,
    params
  );

  const taxSettings = await loadTaxSettings();
  return {
    rows: aggregateCategories(items, taxSettings),
    filters: await listFilterOptions(user, storeId)
  };
}

async function loadTaxSettings() {
  const result = await getStoreConfiguration("tax-info", null);
  return result.settings || {};
}

function aggregateCategories(items, taxSettings) {
  const categories = new Map();
  items.forEach(function (item) {
    const category = clean(item.category) || "Uncategorized";
    const lineType = String(item.line_type || "").trim().toLowerCase();
    const type = lineType === "redemption" ? "Redemption" : "Sale";
    const isRedemption = type === "Redemption";
    const key = category + ":" + type;
    const row = categories.get(key) || {
      category,
      type,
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
    const metrics = lineMetrics(item, { taxSettings });
    row.itemsSold += metrics.quantitySold;
    row.grossSales += metrics.grossSales;
    row.itemsRefunded += metrics.quantityRefunded;
    row.refunds += metrics.refunds;
    row.discounts += metrics.discounts;
    row.costOfGoods += metrics.costOfGoods;
    row.taxes += metrics.taxes;
    categories.set(key, row);
  });
  return Array.from(categories.values()).map(function (row) {
    return finalizeFinancialRow(row);
  }).sort(function (a, b) {
    return b.netSales - a.netSales || a.category.localeCompare(b.category);
  });
}

async function listFilterOptions(user, selectedStoreId) {
  const accessIds = accessibleStoreIds(user);
  const storeParams = [];
  const where = accessIds.length ? "WHERE stores.id IN (" + accessIds.map(() => "?").join(",") + ")" : "";
  storeParams.push(...accessIds);
  const [stores] = await pool.execute(`SELECT stores.id, stores.name FROM stores ${where} ORDER BY stores.name`, storeParams);

  const employeeFilters = ["users.is_active = 1", "roles.name = 'cashier'"];
  const employeeParams = [];
  const scopedIds = selectedStoreId ? [selectedStoreId] : accessIds;
  if (scopedIds.length) {
    employeeFilters.push("(users.available_all_stores = 1 OR user_stores.store_id IN (" + scopedIds.map(() => "?").join(",") + "))");
    employeeParams.push(...scopedIds);
  }
  const [employees] = await pool.execute(
    `SELECT DISTINCT users.id, COALESCE(users.full_name, users.username) AS name
     FROM users
     JOIN roles ON roles.id = users.role_id
     LEFT JOIN user_stores ON user_stores.user_id = users.id
     WHERE ${employeeFilters.join(" AND ")}
     ORDER BY name`,
    employeeParams
  );

  return {
    stores: stores.map(row => ({ id: row.id, name: row.name })),
    employees: employees.map(row => ({ id: row.id, name: row.name }))
  };
}

function clean(value) {
  return String(value || "").trim();
}

function emptyReport() {
  return { rows: [], filters: { stores: [], employees: [] } };
}

module.exports = { aggregateCategories, listSalesByCategoryReport };
