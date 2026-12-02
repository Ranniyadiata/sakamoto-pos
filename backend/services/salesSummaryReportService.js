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

async function listSalesSummaryReport(query, user, options) {
  const settings = options || {};
  await ensureCashierTransactionTables();
  if (noStoreAccess(user)) return emptyReport();

  const accessIds = accessibleStoreIds(user);
  const commonFilters = buildReportTransactionFilters(query, accessIds, {
    indexFriendlyDateRange: true
  });
  if (commonFilters.invalidStore) return emptyReport();
  const filters = ["cashier_transactions.status IN (" + saleStatusPlaceholders() + ")"].concat(commonFilters.filters);
  const params = reportableSaleStatuses().concat(commonFilters.params);
  const totalFilters = buildReportTransactionFilters(query, accessIds, {
    transactionAlias: "filtered_transactions",
    indexFriendlyDateRange: true
  });
  const transactionTotalFilters = ["filtered_transactions.status IN (" + saleStatusPlaceholders() + ")"]
    .concat(totalFilters.filters);
  const transactionTotalParams = reportableSaleStatuses().concat(totalFilters.params);
  const storeId = commonFilters.storeId;

  const [items] = await pool.execute(
    `SELECT DATE_FORMAT(cashier_transactions.created_at, '%Y-%m-%d') AS sale_date,
            cashier_transactions.store_id,
            cashier_transactions.tax_profile_json,
            cashier_transactions.discount_amount,
            cashier_transactions.transaction_type,
            cashier_transaction_items.quantity,
            cashier_transaction_items.returned_quantity,
            cashier_transaction_items.unit_price,
            cashier_transaction_items.line_type,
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
      SELECT transaction_totals_items.transaction_id,
             SUM(CASE WHEN transaction_totals_items.line_type = 'sale'
                      THEN transaction_totals_items.quantity * transaction_totals_items.unit_price
                      ELSE 0 END) AS gross_amount
       FROM cashier_transaction_items AS transaction_totals_items
       JOIN cashier_transactions AS filtered_transactions
         ON filtered_transactions.id = transaction_totals_items.transaction_id
       WHERE ${transactionTotalFilters.join(" AND ")}
       GROUP BY transaction_totals_items.transaction_id
     ) transaction_totals ON transaction_totals.transaction_id = cashier_transactions.id
     WHERE ${filters.join(" AND ")}
     ORDER BY sale_date`,
    transactionTotalParams.concat(params)
  );

  const taxSettings = Object.prototype.hasOwnProperty.call(settings, "taxSettings")
    ? settings.taxSettings || {}
    : await loadTaxSettings();
  const seriesRows = aggregateDailyRows(items, taxSettings);
  const rows = seriesRows.slice().sort(function (a, b) {
    return b.date.localeCompare(a.date);
  });
  const report = {
    summary: summarize(rows),
    rows,
    series: seriesRows.map(function (row) {
      return {
        date: row.date,
        grossSales: row.grossSales,
        refunds: row.refunds,
        discounts: row.discounts,
        netSales: row.netSales,
        grossProfit: row.grossProfit,
        taxes: row.taxes
      };
    })
  };
  if (settings.includeFilterOptions !== false) {
    report.filters = await listFilterOptions(user, storeId);
  }
  return report;
}

async function loadTaxSettings() {
  const result = await getStoreConfiguration("tax-info", null);
  return result.settings || {};
}

function aggregateDailyRows(items, taxSettings) {
  const daily = new Map();
  items.forEach(function (item) {
    const date = formatSqlDate(item.sale_date);
    const row = daily.get(date) || emptyFinancialRow(date);
    const metrics = lineMetrics(item, { taxSettings });
    row.itemsSold += metrics.quantitySold;
    row.itemsRefunded += metrics.quantityRefunded;
    row.grossSales += metrics.grossSales;
    row.refunds += metrics.refunds;
    row.discounts += metrics.discounts;
    row.costOfGoods += metrics.costOfGoods;
    const lineType = String(item.line_type || "").trim().toLowerCase();
    row.redemptionQuantity += (lineType
      ? lineType === "redemption"
      : String(item.transaction_type || "").trim().toLowerCase() === "redemption") ? metrics.quantitySold : 0;
    row.taxes += metrics.taxes;
    daily.set(date, row);
  });
  return Array.from(daily.values()).map(finalizeFinancialRow).sort(function (a, b) {
    return a.date.localeCompare(b.date);
  });
}

function summarize(rows) {
  const summary = rows.reduce(function (total, row) {
    total.grossSales += row.grossSales;
    total.refunds += row.refunds;
    total.discounts += row.discounts;
    total.netSales += row.netSales;
    total.costOfGoods += row.costOfGoods;
    total.redemptionQuantity += row.redemptionQuantity;
    total.grossProfit += row.grossProfit;
    total.taxes += row.taxes;
    return total;
  }, emptyFinancialRow(""));
  summary.margin = summary.netSales ? money((summary.grossProfit / summary.netSales) * 100) : 0;
  Object.keys(summary).forEach(function (key) {
    if (key !== "date" && key !== "itemsSold" && key !== "itemsRefunded" && key !== "redemptionQuantity") summary[key] = money(summary[key]);
  });
  delete summary.date;
  delete summary.itemsSold;
  delete summary.itemsRefunded;
  return summary;
}

async function listFilterOptions(user, selectedStoreId) {
  const accessIds = accessibleStoreIds(user);
  const storeParams = [];
  const storeWhere = accessIds.length ? "WHERE stores.id IN (" + accessIds.map(() => "?").join(",") + ")" : "";
  storeParams.push(...accessIds);
  const [stores] = await pool.execute(`SELECT stores.id, stores.name FROM stores ${storeWhere} ORDER BY stores.name`, storeParams);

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

function emptyFinancialRow(date) {
  return {
    date,
    itemsSold: 0,
    itemsRefunded: 0,
    redemptionQuantity: 0,
    grossSales: 0,
    refunds: 0,
    discounts: 0,
    netSales: 0,
    costOfGoods: 0,
    grossProfit: 0,
    margin: 0,
    taxes: 0
  };
}

function formatSqlDate(value) {
  if (!value) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function emptyReport() {
  return { summary: summarize([]), rows: [], series: [], filters: { stores: [], employees: [] } };
}

module.exports = {
  listSalesSummaryReport,
  loadSalesSummaryTaxSettings: loadTaxSettings
};
