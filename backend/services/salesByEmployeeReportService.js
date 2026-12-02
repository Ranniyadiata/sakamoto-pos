const pool = require("../config/database");
const { ensureCashierTransactionTables } = require("./databaseSchemaService");
const storeService = require("./storeService");
const { accessibleStoreIds, noStoreAccess } = require("../utils/storeAccess");
const { buildReportTransactionFilters } = require("./reportFilterService");
const {
  lineMetrics,
  money,
  reportableSaleStatuses,
  saleStatusPlaceholders
} = require("./reportCalculationService");

async function listSalesByEmployeeReport(query, user) {
  await ensureCashierTransactionTables();
  if (noStoreAccess(user)) return emptyReport();

  const accessIds = accessibleStoreIds(user);
  const commonFilters = buildReportTransactionFilters(query, accessIds);
  if (commonFilters.invalidStore) return emptyReport();
  const filters = ["cashier_transactions.status IN (" + saleStatusPlaceholders() + ")"].concat(commonFilters.filters);
  const params = reportableSaleStatuses().concat(commonFilters.params);
  const storeId = commonFilters.storeId;
  const employeeId = commonFilters.employeeId;
  const rankingLimit = Number(query && query.rankingLimit) === 10 ? 10 : 5;

  const [items] = await pool.execute(
    `SELECT cashier_transactions.id AS transaction_id,
            cashier_transactions.cashier_id AS employee_id,
            COALESCE(users.full_name, cashier_transactions.cashier_name, 'Unknown') AS employee_name,
            cashier_transactions.store_id,
            COALESCE(stores.name, cashier_transactions.store_name, 'Unassigned Branch') AS branch_name,
            cashier_transactions.discount_amount,
            cashier_transactions.transaction_type,
            cashier_transactions.tax_profile_json,
            cashier_transaction_items.quantity,
            cashier_transaction_items.returned_quantity,
            cashier_transaction_items.unit_price,
            cashier_transaction_items.line_type,
            transaction_financials.gross_sales AS transaction_gross
     FROM cashier_transactions
     JOIN users ON users.id = cashier_transactions.cashier_id AND users.is_active = 1
     JOIN roles ON roles.id = users.role_id AND roles.name = 'cashier'
     JOIN cashier_transaction_items ON cashier_transaction_items.transaction_id = cashier_transactions.id
     LEFT JOIN stores ON stores.id = cashier_transactions.store_id
     JOIN (
       SELECT transaction_id,
              SUM(CASE WHEN line_type = 'sale' THEN quantity * unit_price ELSE 0 END) AS gross_sales
       FROM cashier_transaction_items
       GROUP BY transaction_id
     ) transaction_financials ON transaction_financials.transaction_id = cashier_transactions.id
     WHERE ${filters.join(" AND ")}
       AND (
         users.available_all_stores = 1 OR
         EXISTS (
           SELECT 1 FROM user_stores cashier_store_scope
           WHERE cashier_store_scope.user_id = users.id
             AND cashier_store_scope.store_id = cashier_transactions.store_id
         )
       )
     ORDER BY branch_name, employee_name`,
    params
  );

  const reportRows = mergeEmployeeScope(
    await listEmployeeBranchScope(user, storeId, employeeId),
    aggregateCashierRows(items)
  );
  return {
    rows: reportRows,
    summary: summarize(reportRows),
    rankings: buildCashierRankings(reportRows, rankingLimit),
    filters: await listFilterOptions(user, storeId)
  };
}

async function listEmployeeBranchScope(user, selectedStoreId, selectedEmployeeId) {
  const accessIds = accessibleStoreIds(user);
  const filters = ["users.is_active = 1", "roles.name = 'cashier'"];
  const params = [];
  if (accessIds.length) {
    filters.push("stores.id IN (" + accessIds.map(() => "?").join(",") + ")");
    params.push(...accessIds);
  }
  if (selectedStoreId) {
    filters.push("stores.id = ?");
    params.push(selectedStoreId);
  }
  if (selectedEmployeeId) {
    filters.push("users.id = ?");
    params.push(selectedEmployeeId);
  }
  const [rows] = await pool.execute(
    `SELECT DISTINCT users.id AS employee_id,
            COALESCE(users.full_name, users.username) AS employee_name,
            stores.id AS store_id,
            stores.name AS branch_name
     FROM users
     JOIN roles ON roles.id = users.role_id
     CROSS JOIN stores
     LEFT JOIN user_stores ON user_stores.user_id = users.id AND user_stores.store_id = stores.id
     WHERE stores.is_active = 1
       AND ${filters.join(" AND ")}
       AND (users.available_all_stores = 1 OR user_stores.store_id IS NOT NULL)
     ORDER BY stores.name, employee_name`,
    params
  );
  return rows.map(function (row) {
    return {
      employeeId: Number(row.employee_id || 0),
      employeeName: row.employee_name,
      storeId: Number(row.store_id || 0),
      branchName: row.branch_name,
      receipts: 0,
      grossSales: 0,
      discounts: 0,
      refunds: 0,
      netSales: 0,
      averageSale: 0
    };
  });
}

function mergeEmployeeScope(scopeRows, transactionRows) {
  const rows = new Map();
  scopeRows.forEach(function (row) {
    rows.set(row.employeeId + ":" + row.storeId, row);
  });
  transactionRows.forEach(function (row) {
    rows.set(row.employeeId + ":" + row.storeId, row);
  });
  return Array.from(rows.values()).sort(function (a, b) {
    return a.branchName.localeCompare(b.branchName) || a.employeeName.localeCompare(b.employeeName);
  });
}

function aggregateCashierRows(items) {
  const groups = new Map();
  items.forEach(function (item) {
    const employeeId = Number(item.employee_id || 0);
    const storeId = Number(item.store_id || 0);
    const key = employeeId + ":" + storeId;
    const row = groups.get(key) || {
      employeeId,
      employeeName: item.employee_name,
      storeId,
      branchName: item.branch_name,
      transactionIds: new Set(),
      grossSales: 0,
      discounts: 0,
      refunds: 0
    };
    const metrics = lineMetrics(item);
    row.transactionIds.add(Number(item.transaction_id));
    row.grossSales += metrics.grossSales;
    row.discounts += metrics.discounts;
    row.refunds += metrics.refunds;
    groups.set(key, row);
  });

  return Array.from(groups.values()).map(function (row) {
    const receipts = row.transactionIds.size;
    const grossSales = money(row.grossSales);
    const discounts = money(row.discounts);
    const refunds = money(row.refunds);
    const netSales = money(grossSales - discounts - refunds);
    return {
      employeeId: row.employeeId,
      employeeName: row.employeeName,
      storeId: row.storeId,
      branchName: row.branchName,
      receipts,
      grossSales,
      discounts,
      refunds,
      netSales,
      averageSale: receipts ? money(netSales / receipts) : 0
    };
  });
}

function buildCashierRankings(rows, limit) {
  const cashiers = new Map();
  rows.forEach(function (row) {
    const cashier = cashiers.get(row.employeeId) || {
      employeeId: row.employeeId,
      employeeName: row.employeeName,
      branchName: row.branchName,
      receipts: 0,
      grossSales: 0,
      discounts: 0,
      refunds: 0,
      netSales: 0,
      averageSale: 0
    };
    cashier.receipts += row.receipts;
    if (cashier.branchName !== row.branchName) cashier.branchName = "Multiple Stores";
    cashier.grossSales += row.grossSales;
    cashier.discounts += row.discounts;
    cashier.refunds += row.refunds;
    cashier.netSales += row.netSales;
    cashiers.set(row.employeeId, cashier);
  });

  const totals = Array.from(cashiers.values()).map(function (cashier) {
    cashier.grossSales = money(cashier.grossSales);
    cashier.discounts = money(cashier.discounts);
    cashier.refunds = money(cashier.refunds);
    cashier.netSales = money(cashier.netSales);
    cashier.averageSale = cashier.receipts ? money(cashier.netSales / cashier.receipts) : 0;
    return cashier;
  });
  const totalNetSales = money(totals.reduce(function (total, cashier) {
    return total + cashier.netSales;
  }, 0));
  totals.forEach(function (cashier) {
    cashier.totalNetSales = totalNetSales;
  });
  const byBestSales = totals.filter(function (cashier) {
    return cashier.netSales > 0;
  }).sort(function (a, b) {
    return b.netSales - a.netSales ||
      String(a.employeeName || "").localeCompare(String(b.employeeName || "")) ||
      a.employeeId - b.employeeId;
  });
  const top = byBestSales.slice(0, limit).map(function (cashier, index) {
    return Object.assign({}, cashier, { rank: index + 1 });
  });
  const topCashierIds = new Set(top.map(function (cashier) {
    return cashier.employeeId;
  }));
  const attention = totals.filter(function (cashier) {
    return cashier.netSales === 0 && !topCashierIds.has(cashier.employeeId);
  }).sort(function (a, b) {
    return a.netSales - b.netSales ||
      String(a.employeeName || "").localeCompare(String(b.employeeName || "")) ||
      a.employeeId - b.employeeId;
  }).map(function (cashier, index) {
    return Object.assign({}, cashier, { rank: totals.length - index });
  });

  return { limit, totalCashiers: totals.length, top, attention };
}

async function listFilterOptions(user, selectedStoreId) {
  const accessIds = accessibleStoreIds(user);
  const stores = await storeService.listStores(user);

  const employeeWhere = ["users.is_active = 1", "roles.name = 'cashier'"];
  const employeeParams = [];
  let employeeJoin = "JOIN roles ON roles.id = users.role_id LEFT JOIN user_stores ON user_stores.user_id = users.id";
  const scopedIds = selectedStoreId ? [selectedStoreId] : accessIds;
  if (scopedIds.length) {
    employeeWhere.push("(users.available_all_stores = 1 OR user_stores.store_id IN (" + scopedIds.map(() => "?").join(",") + "))");
    employeeParams.push(...scopedIds);
  }
  const [employees] = await pool.execute(
    `SELECT DISTINCT users.id, COALESCE(users.full_name, users.username) AS name
     FROM users ${employeeJoin}
     WHERE ${employeeWhere.join(" AND ")}
     ORDER BY name`,
    employeeParams
  );
  return {
    stores: stores.map(row => ({ id: row.id, name: row.name })),
    employees: employees.map(row => ({ id: row.id, name: row.name }))
  };
}

function summarize(rows) {
  return rows.reduce(function (total, row) {
    total.receipts += row.receipts;
    total.grossSales = money(total.grossSales + row.grossSales);
    total.discounts = money(total.discounts + row.discounts);
    total.refunds = money(total.refunds + row.refunds);
    total.netSales = money(total.netSales + row.netSales);
    total.averageSale = total.receipts ? money(total.netSales / total.receipts) : 0;
    return total;
  }, { receipts: 0, grossSales: 0, discounts: 0, refunds: 0, netSales: 0, averageSale: 0 });
}

function positiveId(value) {
  const number = Number(value || 0);
  return Number.isInteger(number) && number > 0 ? number : 0;
}

function clean(value) {
  return String(value || "").trim();
}

function emptyReport() {
  return {
    rows: [],
    summary: { receipts: 0, grossSales: 0, discounts: 0, refunds: 0, netSales: 0, averageSale: 0 },
    rankings: { limit: 5, totalCashiers: 0, top: [], attention: [] },
    filters: { stores: [], employees: [] }
  };
}

module.exports = { aggregateCashierRows, buildCashierRankings, listSalesByEmployeeReport };
