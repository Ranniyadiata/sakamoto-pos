const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const pool = require("../backend/config/database");
const schema = require("../backend/services/databaseSchemaService");
const storeService = require("../backend/services/storeService");
const capturedQueries = [];
let stores;
let discountRows;

schema.ensureCashierTransactionTables = async function () {};
schema.ensureEmployeeTables = async function () {};
storeService.listStores = async function (user) {
  assert.ok(["owner", "manager"].includes(user.role));
  assert.equal(arguments.length, 1, "use the shared active, authorized store source");
  const authorizedStores = user.role === "manager" ? stores.filter(function (store) { return store.id === 7; }) : stores;
  return authorizedStores.map(function (store) { return Object.assign({}, store); });
};
pool.execute = async function (sql, params) {
  capturedQueries.push({ sql, params });
  if (sql.includes("COUNT(*) AS total_requests")) return [[{ total_requests: 0, approved_requests: 0 }]];
  if (sql.includes("GROUP BY CASE")) return [[]];
  if (sql.includes("FROM cashier_transactions")) return [discountRows.map(function (row) { return Object.assign({}, row); })];
  throw new Error("Unexpected discount-report query: " + sql.slice(0, 120));
};

const { listDiscountReport } = require("../backend/services/discountReportService");
const owner = { role: "owner", available_all_stores: 1 };

test.after(async function () {
  await pool.end();
});

test.beforeEach(function () {
  stores = [
    { id: 7, name: "North Branch" },
    { id: 8, name: "South Branch" }
  ];
  discountRows = [makeDiscount("Senior Discount", 12)];
  capturedQueries.length = 0;
});

test("discount filters reuse shared inclusive date and overnight predicates", async function () {
  await listDiscountReport({
    startDate: "2026-10-01",
    endDate: "2026-10-02",
    timeFilter: "allDay"
  }, owner);
  const allDay = capturedQueries.find(function (query) {
    return query.sql.startsWith("SELECT COALESCE(cashier_transactions.discount_id");
  });
  assert.match(allDay.sql, /DATE\(cashier_transactions\.created_at\) >= \?/);
  assert.match(allDay.sql, /DATE\(cashier_transactions\.created_at\) <= \?/);
  assert.ok(allDay.params.includes("2026-10-01"));
  assert.ok(allDay.params.includes("2026-10-02"));

  capturedQueries.length = 0;
  await listDiscountReport({
    startDate: "2026-10-01",
    endDate: "2026-10-02",
    startHour: "20",
    endHour: "8"
  }, owner);
  const overnight = capturedQueries.find(function (query) {
    return query.sql.startsWith("SELECT COALESCE(cashier_transactions.discount_id");
  });
  assert.match(overnight.sql, /cashier_transactions\.created_at BETWEEN \? AND \?/);
  assert.ok(overnight.params.includes("2026-10-01 20:00:00"));
  assert.ok(overnight.params.includes("2026-10-02 08:00:00"));
  const auditQueries = capturedQueries.filter(function (query) {
    return query.sql.includes("pos_authorization_audit_logs.action_type = ?");
  });
  assert.equal(auditQueries.length, 3, "approval analytics use the same overnight date window");
  auditQueries.forEach(function (query) {
    assert.match(query.sql, /pos_authorization_audit_logs\.created_at BETWEEN \? AND \?/);
    assert.ok(query.params.includes("2026-10-01 20:00:00"));
    assert.ok(query.params.includes("2026-10-02 08:00:00"));
  });
});

test("all authorized active stores are options regardless of discount activity", async function () {
  discountRows = [];
  const result = await listDiscountReport({}, owner);
  assert.deepEqual(result.filters.stores, stores);
  const tableQuery = capturedQueries.find(function (query) {
    return query.sql.startsWith("SELECT COALESCE(cashier_transactions.discount_id");
  });
  assert.match(tableQuery.sql, /cashier_transactions\.store_id IN \(\?,\?\)/);
  assert.deepEqual(tableQuery.params.slice(4, 6), [7, 8]);
  assert.deepEqual(result.filters, {
    stores: [{ id: 7, name: "North Branch" }, { id: 8, name: "South Branch" }]
  });
  assert.equal(capturedQueries.some(function (query) {
    return query.sql.includes("SELECT DISTINCT users.id");
  }), false, "filter options must not be derived from employee or transaction records");
});

test("store, calendar, and overnight filters constrain the table and all approval summaries", async function () {
  await listDiscountReport({
    startDate: "2026-09-07",
    endDate: "2026-10-06",
    startHour: "20",
    endHour: "8",
    storeId: "7"
  }, owner);

  const tableQuery = capturedQueries.find(function (query) {
    return query.sql.startsWith("SELECT COALESCE(cashier_transactions.discount_id");
  });
  assert.match(tableQuery.sql, /cashier_transactions\.store_id IN \(\?,\?\)/);
  assert.match(tableQuery.sql, /cashier_transactions\.store_id = \?/);
  assert.doesNotMatch(tableQuery.sql, /cashier_transactions\.cashier_id = \?/);
  assert.match(tableQuery.sql, /cashier_transactions\.created_at BETWEEN \? AND \?/);
  assert.ok(tableQuery.params.includes(7));
  assert.equal(tableQuery.params.includes(11), false);

  const approvalQueries = capturedQueries.filter(function (query) {
    return query.sql.includes("pos_authorization_audit_logs.action_type = ?");
  });
  assert.equal(approvalQueries.length, 3);
  approvalQueries.forEach(function (query) {
    assert.match(query.sql, /pos_authorization_audit_logs\.store_id IN \(\?,\?\)/);
    assert.match(query.sql, /pos_authorization_audit_logs\.store_id = \?/);
    assert.match(query.sql, /pos_authorization_audit_logs\.created_at BETWEEN \? AND \?/);
    assert.ok(query.params.includes(7));
  });
});

test("new branch and discount rows appear on a fresh report request", async function () {
  const first = await listDiscountReport({}, owner);
  assert.deepEqual(first.filters.stores.map(function (store) { return store.id; }), [7, 8]);
  assert.equal(first.rows.length, 1);

  stores.push({ id: 9, name: "East Branch" });
  discountRows.push(makeDiscount("New Branch Discount", 6));
  const refreshed = await listDiscountReport({ storeId: "9" }, owner);
  assert.deepEqual(refreshed.filters.stores.map(function (store) { return store.id; }), [7, 8, 9]);
  assert.equal(refreshed.rows.length, 2);
  const query = capturedQueries.filter(function (entry) {
    return entry.sql.startsWith("SELECT COALESCE(cashier_transactions.discount_id");
  }).at(-1);
  assert.match(query.sql, /cashier_transactions\.store_id = \?/);
  assert.ok(query.params.includes(9));
});

test("manager report rows, approval summaries, and store options stay within authorized stores", async function () {
  const report = await listDiscountReport({}, { role: "manager", accessibleBranches: [7] });
  assert.deepEqual(report.filters.stores, [{ id: 7, name: "North Branch" }]);
  const tableQuery = capturedQueries.find(function (query) {
    return query.sql.startsWith("SELECT COALESCE(cashier_transactions.discount_id");
  });
  assert.match(tableQuery.sql, /cashier_transactions\.store_id IN \(\?\)/);
  assert.deepEqual(tableQuery.params.slice(4, 5), [7]);
  const approvalQueries = capturedQueries.filter(function (query) {
    return query.sql.includes("pos_authorization_audit_logs.action_type = ?");
  });
  approvalQueries.forEach(function (query) {
    assert.match(query.sql, /pos_authorization_audit_logs\.store_id IN \(\?\)/);
    assert.deepEqual(query.params.slice(1, 2), [7]);
  });
});

test("employee query parameters do not filter the report or approval summaries", async function () {
  discountRows = [makeDiscount("Senior Discount", 12)];
  const report = await listDiscountReport(
    { employeeId: "999", employee_id: "998" },
    owner
  );
  assert.equal(report.rows.length, 1);
  const tableQuery = capturedQueries.find(function (query) {
    return query.sql.startsWith("SELECT COALESCE(cashier_transactions.discount_id");
  });

  test("restricted discount report displays the authorizing account name from approved authorization records", async function () {
    discountRows = [Object.assign(makeDiscount("Manager Discount", 12), {
      restricted_count: 1,
      open_access_count: 0,
      approved_by_names: "Actual Manager"
    })];

    const report = await listDiscountReport({}, owner);
    const transactionQuery = capturedQueries.find(function (query) {
      return query.sql.startsWith("SELECT COALESCE(cashier_transactions.discount_id");
    });

    assert.deepEqual(report.rows[0].approvedByNames, ["Actual Manager"]);
    assert.equal(report.rows[0].approvedBy, "Approved by Actual Manager");
    assert.match(transactionQuery.sql, /GROUP_CONCAT\(DISTINCT approved_by_name ORDER BY approved_by_name SEPARATOR ', '\) AS approved_by_names/);
    assert.match(transactionQuery.sql, /authorization_status = 'approved'/);
    assert.match(read("assets/js/discounts-report.js"), /row\.approvedBy \|\| "Unknown cashier"/);
  });
  assert.doesNotMatch(tableQuery.sql, /cashier_transactions\.cashier_id = \?/);
  const approvalQueries = capturedQueries.filter(function (query) {
    return query.sql.includes("pos_authorization_audit_logs.action_type = ?");
  });
  approvalQueries.forEach(function (query) {
    assert.doesNotMatch(query.sql, /pos_authorization_audit_logs\.requested_by = \?/);
    assert.doesNotMatch(query.sql, /pos_authorization_audit_logs\.approved_by = \?/);
  });
});

test("discount page refreshes store options and report results from shared store and inventory events", function () {
  const page = read("assets/js/discounts-report.js");
  const api = read("assets/js/api.js");
  const storeServiceSource = read("backend/services/storeService.js");
  const ownerPage = read("views/owner/reports/discounts.html");
  const managerPage = read("views/manager/reports/Discount.html");
  const categoryService = read("backend/services/salesByCategoryReportService.js");
  const salesByItemService = read("backend/services/salesByItemReportService.js");
  assert.match(page, /storeAccess\.getAccessibleStores\(true\)/);
  assert.match(page, /sakamoto:stores-changed/);
  assert.match(page, /sakamoto:inventory-updated/);
  assert.match(page, /sakamotoStoresUpdatedAt/);
  assert.match(page, /function refreshStoreOptions\(page, state\)/);
  assert.match(page, /refreshStoreOptions\(page, state\)\.then\(function \(\) \{\s*state\.page = 1;\s*load\(page, state\);/);
  assert.match(page, /storeAccess\.refreshAccessibleStores\(\)/);
  assert.doesNotMatch(page, /employee-filter|All Employees|data-employee-filter|sakamoto:employees-changed|sakamotoEmployeesUpdatedAt/);
  assert.match(page, /id="store-filter"[\s\S]*?id="time-filter"/);
  assert.match(page, /populateSelect\([\s\S]*?"All Stores"[\s\S]*?result\.filters && result\.filters\.stores/);
  assert.match(page, /Unable to load filtered report/);
  assert.match(api, /getDiscountReport\(params\)\s*\{\s*return request\(roleBase \+ "\/reports\/discounts" \+ queryString\(params \|\| \{\}\), \{ cache: "no-store" \}\);/);
  [ownerPage, managerPage].forEach(function (reportPage) {
    assert.match(reportPage, /api\.js\?v=discounts-report-live-5/);
  });
  assert.match(ownerPage, /discounts-report\.js\?v=global-discounts-filters-5[^"]*approval-limit-20261007-1/);
  assert.match(managerPage, /discounts-report\.js\?v=global-discounts-filters-5[^"]*approval-limit-20261007-3/);
  assert.match(ownerPage, /pdf-direct-download=20261129-1/);
  assert.match(managerPage, /pdf-direct-download=20261129-1/);
  assert.match(page, /@media\(min-width:1024px\)\{[\s\S]*?\.owner-page\.owner-page \.discounts-live-page \.discount-limit select\[data-approval-limit\],[\s\S]*?\.manager-page\.manager-page \.discounts-live-page \.discount-limit select\[data-approval-limit\]\{[\s\S]*?width:82px!important;min-width:82px!important;max-width:82px!important;[\s\S]*?background-position:right 10px center!important/);
  assert.match(storeServiceSource, /const activeFilter = includeInactive \? "" : " AND stores\.is_active = 1"/);
  assert.match(categoryService, /buildReportTransactionFilters\(query, accessIds\)/);
  const discountService = read("backend/services/discountReportService.js");
  assert.match(discountService, /buildReportTransactionFilters\(filtersQuery, accessIds\)/);
  assert.match(discountService, /function listFilterOptions\(stores\)/);
  assert.doesNotMatch(discountService, /buildDiscountEmployeeOptionsQuery|employeeFilter|filterOptions\.employees/);
  assert.match(salesByItemService, /function buildEmployeeOptionsQuery\(accessIds, selectedStoreId\)/);
});

function makeDiscount(name, amount) {
  return {
    discount_id: 1,
    discount_name: name,
    discount_type: "amount",
    discount_value: amount,
    discounts_applied: 1,
    amount_discounted: amount,
    restricted_count: 0,
    open_access_count: 1,
    open_applied_by_names: "Cashier",
    applied_by_names: "Cashier",
    approved_by_names: ""
  };
}

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}
