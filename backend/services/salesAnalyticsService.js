const pool = require("../config/database");
const {
  listSalesSummaryReport,
  loadSalesSummaryTaxSettings
} = require("./salesSummaryReportService");
const storeService = require("./storeService");
const { accessibleStoreIds, noStoreAccess } = require("../utils/storeAccess");
const { reportableSaleStatuses, saleStatusPlaceholders, money } = require("./reportCalculationService");

function createSalesAnalyticsService(options) {
  const providers = Object.assign({ pool, listSalesSummaryReport, listStores: storeService.listStores }, options && options.providers);
  return {
    getHighestSalesDay(query, user) { return getSalesDayExtreme(providers, query, user, "highest"); },
    getLowestSalesDay(query, user) { return getSalesDayExtreme(providers, query, user, "lowest"); },
    getBranchSalesRanking(query, user) { return getBranchSalesRanking(providers, query, user); },
    getSalesByPaymentMethod(query, user) { return getSalesByPaymentMethod(providers, query, user); },
    comparePeriods(ranges, user) { return comparePeriods(providers, ranges, user); },
    getBusiestHour(query, user) { return getBusiestHour(providers, query, user); }
  };
}

async function getSalesDayExtreme(providers, query, user, direction) {
  const report = await providers.listSalesSummaryReport(query || {}, user);
  const rows = (report.rows || []).filter(function (row) { return Number.isFinite(Number(row.netSales)); });
  rows.sort(function (a, b) {
    const difference = Number(a.netSales || 0) - Number(b.netSales || 0);
    return direction === "lowest" ? difference || String(a.date).localeCompare(String(b.date)) : -difference || String(a.date).localeCompare(String(b.date));
  });
  return { direction, row: rows[0] || null, rowsAnalyzed: rows.length, query: query || {} };
}

async function getBranchSalesRanking(providers, query, user) {
  if (noStoreAccess(user)) return { rows: [], query: query || {} };
  const stores = await providers.listStores(user, { includeInactive: false });
  const reportOptions = { includeFilterOptions: false };
  if (providers.listSalesSummaryReport === listSalesSummaryReport) {
    reportOptions.taxSettings = await loadSalesSummaryTaxSettings();
  }
  const rows = await Promise.all(stores.map(async function (store) {
    const report = await providers.listSalesSummaryReport(
      Object.assign({}, query || {}, { storeId: store.id }),
      user,
      reportOptions
    );
    return Object.assign({ branchId: store.id, branchName: store.name }, report.summary || {});
  }));
  rows.sort(function (a, b) { return Number(b.netSales || 0) - Number(a.netSales || 0) || String(a.branchName).localeCompare(String(b.branchName)); });
  return { rows: rows.map(function (row, index) { return Object.assign({ rank: index + 1 }, row); }), query: query || {} };
}

async function getSalesByPaymentMethod(providers, query, user) {
  if (noStoreAccess(user)) return { rows: [], summary: emptyPaymentSummary(), query: query || {} };
  const filters = ["cashier_transactions.status IN (" + saleStatusPlaceholders() + ")"];
  const params = reportableSaleStatuses();
  applyTransactionFilters(filters, params, query, user);
  const label = `COALESCE(NULLIF(cashier_transactions.payment_provider, ''),
    NULLIF(cashier_transactions.wallet_provider, ''), NULLIF(cashier_transactions.payment_method, ''), 'Unknown')`;
  const [rows] = await providers.pool.execute(
    `SELECT ${label} AS payment_method,
            COUNT(*) AS transaction_count,
            COALESCE(SUM(GREATEST(cashier_transactions.total_amount - COALESCE(cashier_transactions.refund_amount, 0), 0)), 0) AS net_sales,
            COALESCE(SUM(cashier_transactions.discount_amount), 0) AS discounts,
            COALESCE(SUM(cashier_transactions.refund_amount), 0) AS refunds
     FROM cashier_transactions
     WHERE ${filters.join(" AND ")}
     GROUP BY ${label}
     ORDER BY net_sales DESC, transaction_count DESC, payment_method ASC`,
    params
  );
  const mapped = rows.map(function (row) {
    return { paymentMethod: row.payment_method || "Unknown", transactions: Number(row.transaction_count || 0), netSales: money(row.net_sales), discounts: money(row.discounts), refunds: money(row.refunds) };
  });
  return {
    rows: mapped,
    summary: mapped.reduce(function (total, row) { total.transactions += row.transactions; total.netSales = money(total.netSales + row.netSales); return total; }, emptyPaymentSummary()),
    query: query || {}
  };
}

async function comparePeriods(providers, ranges, user) {
  const periods = Array.isArray(ranges) ? ranges.slice(0, 2) : [];
  if (periods.length < 2) return { periods: [], difference: emptyDifference() };
  const reports = await Promise.all(periods.map(function (period) {
    return providers.listSalesSummaryReport({ startDate: period.startDate, endDate: period.endDate }, user);
  }));
  const normalized = reports.map(function (report, index) {
    return { label: periods[index].label || periods[index].originalExpression || "Period " + (index + 1), startDate: periods[index].startDate, endDate: periods[index].endDate, summary: report.summary || {} };
  }).sort(comparePeriodDates);
  const previous = Number(normalized[0].summary.netSales || 0);
  const current = Number(normalized[1].summary.netSales || 0);
  const amount = money(current - previous);
  return {
    periods: normalized,
    difference: {
      amount,
      absoluteAmount: money(Math.abs(amount)),
      percentage: previous ? money((amount / previous) * 100) : current ? 100 : 0,
      direction: amount > 0 ? "increased" : amount < 0 ? "decreased" : "remained stable"
    }
  };
}

async function getBusiestHour(providers, query, user) {
  if (noStoreAccess(user)) return { rows: [], busiest: null, query: query || {} };
  const filters = ["cashier_transactions.status IN (" + saleStatusPlaceholders() + ")"];
  const params = reportableSaleStatuses();
  applyTransactionFilters(filters, params, query, user);
  const [rows] = await providers.pool.execute(
    `SELECT HOUR(cashier_transactions.created_at) AS sale_hour,
            COUNT(*) AS transaction_count,
            COALESCE(SUM(GREATEST(cashier_transactions.total_amount - COALESCE(cashier_transactions.refund_amount, 0), 0)), 0) AS net_sales
     FROM cashier_transactions
     WHERE ${filters.join(" AND ")}
     GROUP BY HOUR(cashier_transactions.created_at)
     ORDER BY transaction_count DESC, net_sales DESC, sale_hour ASC`,
    params
  );
  const mapped = rows.map(function (row) { return { hour: Number(row.sale_hour), transactions: Number(row.transaction_count || 0), netSales: money(row.net_sales) }; });
  return { rows: mapped, busiest: mapped[0] || null, query: query || {} };
}

function applyTransactionFilters(filters, params, query, user) {
  const storeIds = accessibleStoreIds(user || {});
  if (storeIds.length) { filters.push("cashier_transactions.store_id IN (" + storeIds.map(function () { return "?"; }).join(",") + ")"); params.push.apply(params, storeIds); }
  const selectedStoreId = Number(query && (query.storeId || query.store_id) || 0);
  if (selectedStoreId > 0) { filters.push("cashier_transactions.store_id = ?"); params.push(selectedStoreId); }
  const startDate = String(query && (query.startDate || query.start_date) || "").trim();
  const endDate = String(query && (query.endDate || query.end_date) || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(startDate)) { filters.push("DATE(cashier_transactions.created_at) >= ?"); params.push(startDate); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(endDate)) { filters.push("DATE(cashier_transactions.created_at) <= ?"); params.push(endDate); }
}
function emptyPaymentSummary() { return { transactions: 0, netSales: 0 }; }
function emptyDifference() { return { amount: 0, absoluteAmount: 0, percentage: 0, direction: "remained stable" }; }
function comparePeriodDates(a, b) {
  const start = String(a.startDate || "").localeCompare(String(b.startDate || ""));
  if (start) return start;
  return String(a.endDate || "").localeCompare(String(b.endDate || ""));
}

module.exports = createSalesAnalyticsService();
module.exports.createSalesAnalyticsService = createSalesAnalyticsService;
