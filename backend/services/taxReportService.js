const pool = require("../config/database");
const { ensureCashierTransactionTables } = require("./databaseSchemaService");
const { getStoreConfiguration } = require("./storeConfigurationService");
const { accessibleStoreIds, noStoreAccess } = require("../utils/storeAccess");
const { buildReportTransactionFilters } = require("./reportFilterService");
const {
  lineMetrics,
  money,
  reportableSaleStatuses,
  saleStatusPlaceholders,
  taxProfileForTransaction
} = require("./reportCalculationService");

async function listTaxReport(query, user) {
  await ensureCashierTransactionTables();
  if (noStoreAccess(user)) return emptyReport(query);

  const safeQuery = query || {};
  const accessIds = accessibleStoreIds(user);
  const commonFilters = buildReportTransactionFilters(safeQuery, accessIds);
  const storeId = commonFilters.storeId;
  const employeeId = commonFilters.employeeId;
  const search = clean(safeQuery.search).toLowerCase();
  const page = Math.max(1, positiveId(safeQuery.page) || 1);
  const pageSize = clamp(positiveId(safeQuery.pageSize || safeQuery.limit || safeQuery.perPage || safeQuery.per_page) || 10, 5, 100);

  if (commonFilters.invalidStore) return emptyReport(safeQuery);

  const filters = [
    "cashier_transactions.status IN (" + saleStatusPlaceholders() + ")",
    "(cashier_transactions.store_id IS NULL OR EXISTS (" +
      "SELECT 1 FROM stores report_store " +
      "WHERE report_store.id = cashier_transactions.store_id AND report_store.is_active = 1))"
  ].concat(commonFilters.filters);
  const params = reportableSaleStatuses().concat(commonFilters.params);

  const [items] = await pool.execute(
    `SELECT cashier_transactions.id AS transaction_id,
            cashier_transactions.reference_number,
            cashier_transactions.created_at,
            DATE_FORMAT(cashier_transactions.created_at, '%Y-%m-%d') AS sale_date,
            cashier_transactions.store_id,
            cashier_transactions.store_name,
            cashier_transactions.cashier_id,
            cashier_transactions.cashier_name,
            cashier_transactions.status,
            cashier_transactions.tax_profile_json,
            cashier_transactions.discount_amount,
            cashier_transaction_items.quantity,
            cashier_transaction_items.returned_quantity,
            cashier_transaction_items.unit_price,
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
     ORDER BY cashier_transactions.created_at DESC, cashier_transactions.id DESC`,
    params
  );

  const taxSettings = await loadTaxSettings();
  const rows = aggregateTaxRows(items, taxSettings, search);
  const summary = summarize(rows);
  const total = rows.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(page, totalPages);
  const offset = (currentPage - 1) * pageSize;

  return {
    summary,
    rows: rows.slice(offset, offset + pageSize),
    pagination: {
      page: currentPage,
      pageSize,
      total,
      totalPages
    },
    filters: await listFilterOptions(user, storeId)
  };
}

async function loadTaxSettings() {
  const result = await getStoreConfiguration("tax-info", null);
  return result.settings || {};
}

function aggregateTaxRows(items, taxSettings, search) {
  const grouped = new Map();
  items.forEach(function (item) {
    const profile = taxProfileForTransaction(item, taxSettings);
    const label = taxLabel(profile);
    const rate = taxRate(profile);
    const searchText = [
      item.transaction_id,
      item.reference_number,
      item.store_name,
      item.cashier_name,
      item.status,
      formatSqlDate(item.sale_date),
      label,
      profile.taxType,
      profile.taxStatus,
      rate
    ].join(" ").toLowerCase();
    if (search && !searchText.includes(search)) return;

    const date = formatSqlDate(item.sale_date);
    const key = [date, item.store_id || 0, label, rate, String(profile.taxStatus || "")].join("|");
    const row = grouped.get(key) || emptyTaxRow({
      date,
      storeId: item.store_id,
      storeName: item.store_name,
      taxName: label,
      taxRate: rate,
      taxStatus: profile.taxStatus,
      taxType: profile.taxType
    });
    const metrics = lineMetrics(item, { taxProfile: profile, taxSettings });
    row.grossSales += metrics.grossSales;
    row.refunds += metrics.refunds;
    row.discounts += metrics.discounts;
    row.netSales += metrics.netSales;
    row.taxAmount += metrics.taxes;
    if (metrics.taxes > 0) row.taxableSales += metrics.netSales;
    else row.nonTaxableSales += metrics.netSales;
    row.transactionIds.add(String(item.transaction_id));
    grouped.set(key, row);
  });

  return Array.from(grouped.values()).map(finalizeTaxRow).sort(function (a, b) {
    const byDate = b.date.localeCompare(a.date);
    if (byDate) return byDate;
    const byStore = String(a.storeName || "").localeCompare(String(b.storeName || ""));
    if (byStore) return byStore;
    return String(a.taxName || "").localeCompare(String(b.taxName || ""));
  });
}

function emptyTaxRow(base) {
  return Object.assign({
    date: "",
    storeId: null,
    storeName: "Unassigned Branch",
    branchId: null,
    branchName: "Unassigned Branch",
    taxName: "Non-VAT",
    taxRate: 0,
    taxStatus: "",
    taxType: "",
    taxableSales: 0,
    nonTaxableSales: 0,
    totalNetSales: 0,
    netSales: 0,
    grossSales: 0,
    refunds: 0,
    discounts: 0,
    taxAmount: 0,
    receiptCount: 0,
    transactionCount: 0,
    transactionIds: new Set()
  }, base || {});
}

function finalizeTaxRow(row) {
  row.branchId = row.storeId;
  row.branchName = row.storeName || "Unassigned Branch";
  row.taxableSales = money(row.taxableSales);
  row.nonTaxableSales = money(row.nonTaxableSales);
  row.grossSales = money(row.grossSales);
  row.refunds = money(row.refunds);
  row.discounts = money(row.discounts);
  row.netSales = money(row.netSales);
  row.totalNetSales = row.netSales;
  row.taxAmount = money(row.taxAmount);
  row.receiptCount = row.transactionIds.size;
  row.transactionCount = row.transactionIds.size;
  delete row.transactionIds;
  return row;
}

function summarize(rows) {
  const summary = rows.reduce(function (total, row) {
    total.taxableSales += Number(row.taxableSales || 0);
    total.nonTaxableSales += Number(row.nonTaxableSales || 0);
    total.totalNetSales += Number(row.netSales || row.totalNetSales || 0);
    total.netSales += Number(row.netSales || 0);
    total.grossSales += Number(row.grossSales || 0);
    total.refunds += Number(row.refunds || 0);
    total.discounts += Number(row.discounts || 0);
    total.taxAmount += Number(row.taxAmount || 0);
    total.taxes += Number(row.taxAmount || 0);
    total.receiptCount += Number(row.receiptCount || 0);
    total.transactionCount += Number(row.transactionCount || 0);
    return total;
  }, emptySummary());
  Object.keys(summary).forEach(function (key) {
    if (!key.endsWith("Count")) summary[key] = money(summary[key]);
  });
  return summary;
}

function emptySummary() {
  return {
    taxableSales: 0,
    nonTaxableSales: 0,
    totalNetSales: 0,
    netSales: 0,
    grossSales: 0,
    refunds: 0,
    discounts: 0,
    taxAmount: 0,
    taxes: 0,
    receiptCount: 0,
    transactionCount: 0
  };
}

async function listFilterOptions(user, selectedStoreId) {
  const accessIds = accessibleStoreIds(user);
  const storeParams = [];
  const storeWhere = "WHERE stores.is_active = 1" +
    (accessIds.length ? " AND stores.id IN (" + accessIds.map(() => "?").join(",") + ")" : "");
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

function taxLabel(profile) {
  const type = String(profile && profile.taxType || "").trim().toLowerCase().replace(/\s+/g, "-");
  const status = String(profile && profile.taxStatus || "").trim().toLowerCase();
  const rate = taxRate(profile);
  if (status === "exempt") return "Tax Exempt";
  if (type === "vat" && rate > 0) return "VAT";
  if (type === "vat") return "Zero-Rated";
  if (type.includes("non")) return "Non-VAT";
  return profile && profile.taxType ? String(profile.taxType) : "Non-VAT";
}

function taxRate(profile) {
  const value = Number(profile && profile.taxRate || 0);
  return Number.isFinite(value) ? money(value) : 0;
}

function positiveId(value) {
  const id = Number(value || 0);
  return Number.isInteger(id) && id > 0 ? id : 0;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function formatSqlDate(value) {
  if (!value) return "";
  if (value instanceof Date) {
    return [
      String(value.getFullYear()).padStart(4, "0"),
      String(value.getMonth() + 1).padStart(2, "0"),
      String(value.getDate()).padStart(2, "0")
    ].join("-");
  }
  return String(value).slice(0, 10);
}

function clean(value) {
  return String(value || "").trim();
}

function emptyReport(query) {
  const pageSize = clamp(positiveId(query && (query.pageSize || query.limit || query.perPage || query.per_page)) || 10, 5, 100);
  return {
    summary: emptySummary(),
    rows: [],
    pagination: { page: 1, pageSize, total: 0, totalPages: 1 },
    filters: { stores: [], employees: [] }
  };
}

module.exports = { listTaxReport };
