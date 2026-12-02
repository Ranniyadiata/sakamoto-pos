const pool = require("../config/database");
const { ensureCashierTransactionTables } = require("./databaseSchemaService");
const { getStoreConfiguration } = require("./storeConfigurationService");
const storeService = require("./storeService");
const { accessibleStoreIds, noStoreAccess } = require("../utils/storeAccess");
const { buildReportTransactionFilters } = require("./reportFilterService");
const { lineMetrics, money, reportableSaleStatuses, saleStatusPlaceholders } = require("./reportCalculationService");
const { paymentMethodTypeLabel } = require("./receiptReportService");

async function listSalesByPaymentTypeReport(query, user) {
  await ensureCashierTransactionTables();
  if (noStoreAccess(user)) return emptyReport();
  const commonFilters = buildReportTransactionFilters(query || {}, accessibleStoreIds(user));
  if (commonFilters.invalidStore) return emptyReport();
  const filters = ["cashier_transactions.status IN (" + saleStatusPlaceholders() + ")"].concat(commonFilters.filters);
  const params = reportableSaleStatuses().concat(commonFilters.params);
  const [items] = await pool.execute(
    `SELECT cashier_transactions.id AS transaction_id,
            cashier_transactions.store_id,
            cashier_transactions.payment_method,
            cashier_transactions.payment_provider,
            cashier_transactions.wallet_provider,
            cashier_transactions.tax_profile_json,
            cashier_transactions.discount_amount,
            cashier_transactions.transaction_type,
            cashier_transaction_items.quantity,
            cashier_transaction_items.returned_quantity,
            cashier_transaction_items.unit_price,
            cashier_transaction_items.line_type,
            totals.gross_sales AS transaction_gross
     FROM cashier_transactions
     JOIN cashier_transaction_items ON cashier_transaction_items.transaction_id = cashier_transactions.id
     JOIN (
       SELECT transaction_id,
              SUM(CASE WHEN line_type = 'sale' THEN quantity * unit_price ELSE 0 END) AS gross_sales
       FROM cashier_transaction_items
       GROUP BY transaction_id
     ) totals ON totals.transaction_id = cashier_transactions.id
     WHERE ${filters.join(" AND ")}
     ORDER BY cashier_transactions.id` ,
    params
  );
  const taxResult = await getStoreConfiguration("tax-info", null);
  const rows = aggregatePaymentTypeRows(items, taxResult.settings || {});
  const stores = await storeService.listStores(user);
  return { rows, summary: summarizeRows(rows), filters: { stores } };
}

function aggregatePaymentTypeRows(items, taxSettings) {
  const grouped = new Map();
  for (const item of items || []) {
    const paymentType = paymentMethodTypeLabel(item.payment_method || item.payment_provider || item.wallet_provider);
    const row = grouped.get(paymentType) || {
      paymentType,
      transactions: new Set(),
      itemsSold: 0,
      itemsRefunded: 0,
      grossSales: 0,
      refunds: 0,
      discounts: 0,
      netSales: 0,
      taxes: 0
    };
    row.transactions.add(Number(item.transaction_id));
    const metrics = lineMetrics(item, { taxSettings });
    row.itemsSold += metrics.quantitySold;
    row.itemsRefunded += metrics.quantityRefunded;
    row.grossSales += metrics.grossSales;
    row.refunds += metrics.refunds;
    row.discounts += metrics.discounts;
    row.netSales += metrics.netSales;
    row.taxes += metrics.taxes;
    grouped.set(paymentType, row);
  }
  return Array.from(grouped.values()).map(function (row) {
    return {
      paymentType: row.paymentType,
      transactions: row.transactions.size,
      itemsSold: row.itemsSold,
      itemsRefunded: row.itemsRefunded,
      grossSales: money(row.grossSales),
      refunds: money(row.refunds),
      discounts: money(row.discounts),
      netSales: money(row.netSales),
      taxes: money(row.taxes)
    };
  }).sort(function (a, b) { return a.paymentType.localeCompare(b.paymentType); });
}

function summarizeRows(rows) {
  return (rows || []).reduce(function (summary, row) {
    summary.transactions += row.transactions;
    summary.itemsSold += row.itemsSold;
    summary.itemsRefunded += row.itemsRefunded;
    summary.grossSales = money(summary.grossSales + row.grossSales);
    summary.refunds = money(summary.refunds + row.refunds);
    summary.discounts = money(summary.discounts + row.discounts);
    summary.netSales = money(summary.netSales + row.netSales);
    summary.taxes = money(summary.taxes + row.taxes);
    return summary;
  }, { transactions: 0, itemsSold: 0, itemsRefunded: 0, grossSales: 0, refunds: 0, discounts: 0, netSales: 0, taxes: 0 });
}

function emptyReport() {
  return { rows: [], summary: summarizeRows([]), filters: { stores: [] } };
}

module.exports = { aggregatePaymentTypeRows, listSalesByPaymentTypeReport, summarizeRows };
