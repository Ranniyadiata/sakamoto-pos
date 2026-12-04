const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const pool = require("../backend/config/database");
const schemaService = require("../backend/services/databaseSchemaService");
const storeService = require("../backend/services/storeService");

let stores = [
  { id: 101, name: "North Branch" },
  { id: 102, name: "South Branch" }
];
let records = [
  makeReport(1, 101, "2026-10-05", "Alice", "completed"),
  makeReport(2, 101, "2026-10-06", "Alice", "partially_received"),
  makeReport(3, 102, "2026-10-06", "Bob", "rejected"),
  makeReport(4, 102, "2026-10-07", "Bob", "completed_with_issues"),
  makeReport(5, 102, "2026-10-08", "Cara", "resolved"),
  makeReport(99, 999, "2026-10-08", "Out of Scope Receiver", "completed")
];

schemaService.ensureTransferOrderTables = async function () {};
storeService.listStores = async function (user) {
  assert.equal(user.role, "owner");
  assert.equal(arguments.length, 1, "use the shared service defaults, which return active authorized stores");
  return stores.map(function (store) { return Object.assign({}, store); });
};
pool.execute = async function (sql, params) {
  const isCount = sql.includes("COUNT(*) AS total");
  const isReceiverOptions = sql.includes("SELECT DISTINCT transfer_orders.received_by AS name");
  const values = params;
  const matching = filterRecords(sql, values);
  if (isCount) return [[{ total: matching.length }]];
  if (isReceiverOptions) {
    return [Array.from(new Set(matching.map(function (row) { return row.received_by; })))
      .filter(Boolean).map(function (name) { return { name: name }; })];
  }
  matching.sort(function (left, right) {
    return right.transfer_date.localeCompare(left.transfer_date) || right.id - left.id;
  });
  const pagination = sql.match(/LIMIT (\d+) OFFSET (\d+)/);
  assert.ok(pagination, "pagination values are validated integers in SQL for TiDB compatibility");
  const pageSize = Number(pagination[1]);
  const offset = Number(pagination[2]);
  return [matching.slice(offset, offset + pageSize)];
};

const { listReceivingReports } = require("../backend/services/receivingReportService");
const owner = { role: "owner" };

test.after(async function () {
  await pool.end();
});

test("date, store, receiver, status, search, and combined filters constrain report rows", async function () {
  assert.deepEqual(numbers(await query({ startDate: "2026-10-06", endDate: "2026-10-06" })), [2, 3]);
  assert.deepEqual(numbers(await query({ branchId: "101" })), [1, 2]);
  assert.deepEqual(numbers(await query({ receivedBy: "Bob" })), [3, 4]);
  assert.deepEqual(numbers(await query({ status: "completed" })), [1, 4, 5]);
  assert.deepEqual(numbers(await query({ status: "partial" })), [2]);
  assert.deepEqual(numbers(await query({ status: "rejected" })), [3]);
  assert.deepEqual(numbers(await query({ search: "TO-003" })), [3]);
  assert.deepEqual(numbers(await query({
    startDate: "2026-10-06",
    endDate: "2026-10-06",
    branchId: "102",
    receivedBy: "Bob",
    status: "rejected",
    search: "TO-003"
  })), [3]);
});

test("All Stores includes records from all currently authorized stores", async function () {
  const result = await query({});
  assert.deepEqual(numbers(result), [1, 2, 3, 4, 5]);
  assert.equal(Object.prototype.hasOwnProperty.call(result.filters, "branches"), false);
  assert.ok(!numbers(result).includes(99), "records outside the active authorized store set are excluded");
  assert.ok(!result.filters.receivers.some(function (receiver) { return receiver.name === "Out of Scope Receiver"; }));
});

test("new receiving transactions and authorized branches appear on the next fetch", async function () {
  const before = await query({});
  assert.deepEqual(numbers(before), [1, 2, 3, 4, 5]);

  stores = stores.concat({ id: 103, name: "East Branch" });
  const branchWithoutReceivingData = await query({});
  assert.ok(!numbers(branchWithoutReceivingData).includes(6));
  assert.equal(stores.find(function (store) { return store.id === 103; }).name, "East Branch");
  records = records.concat(makeReport(6, 103, "2026-10-09", "Dana", "completed"));

  const after = await query({});
  assert.deepEqual(numbers(after), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(numbers(await query({ branchId: "103" })), [6]);
});

test("pagination and Rows per page return the requested slice and total pages", async function () {
  stores = [{ id: 101, name: "North Branch" }];
  records = Array.from({ length: 25 }, function (_, index) {
    return makeReport(index + 1, 101, "2026-10-05", "Alice", "completed");
  });

  const secondPage = await query({ page: "2", pageSize: "10" });
  assert.equal(secondPage.pagination.page, 2);
  assert.equal(secondPage.pagination.pageSize, 10);
  assert.equal(secondPage.pagination.total, 25);
  assert.equal(secondPage.pagination.totalPages, 3);
  assert.equal(secondPage.rows.length, 10);
  assert.deepEqual(numbers(secondPage), [6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);

  const largerPage = await query({ page: "1", pageSize: "25" });
  assert.equal(largerPage.pagination.totalPages, 1);
  assert.equal(largerPage.rows.length, 25);
  for (const pageSize of [50, 100]) {
    const expandedPage = await query({ page: "1", pageSize: String(pageSize) });
    assert.equal(expandedPage.pagination.pageSize, pageSize);
    assert.equal(expandedPage.pagination.totalPages, 1);
    assert.equal(expandedPage.rows.length, 25);
  }
});

test("the page re-fetches without browser caching after inventory and branch changes", function () {
  const api = read("assets/js/api.js");
  const page = read("assets/js/receiving-reports.js");
  const workspace = read("assets/js/role-workspace.js");
  const service = read("backend/services/receivingReportService.js");
  const storesService = read("backend/services/storeService.js");
  assert.match(api, /getReceivingReports\(params\)\s*\{\s*return request\(roleBase \+ "\/reports\/receiving-reports" \+ queryString\(params \|\| \{\}\), \{ cache: "no-store" \}\);/);
  assert.match(api, /getStores\(params\)\s*\{\s*return request\("\/api\/shared\/stores" \+ queryString\(params \|\| \{\}\), \{ cache: "no-store" \}\);/);
  assert.match(page, /sakamoto:inventory-updated/);
  assert.match(page, /sakamoto:stores-changed/);
  assert.match(page, /storeAccess\.getAccessibleStores\(true\)/);
  assert.match(page, /function populateFilters\(page, filters\)\s*\{\s*populateSelect\(page\.querySelector\("\[data-received-by\]"\)/);
  assert.match(page, /function refreshStoreOptions\(page\)/);
  assert.match(page, /refreshStoreOptions\(page\);\s*load\(page, state\)/);
  assert.match(page, /sakamoto:stores-changed[\s\S]*?refreshStoreOptions\(page\)/);
  assert.match(workspace, /select\[data-branch-filter\]:not\(\[data-page-managed-store-filter='true'\]\)/);
  assert.match(workspace, /defaultSelect\.dataset\.pageManagedStoreFilter !== "true"/);
  assert.doesNotMatch(page, /Loading stores/);
  assert.match(page, /function refreshSelects\(page\)\s*\{\s*if \(window\.SakamotoResizeFilterSelects\) window\.SakamotoResizeFilterSelects\(page\);/);
  assert.match(page, /sakamotoInventoryUpdatedAt"\s*\|\|\s*event\.key === "sakamotoStoresUpdatedAt"/);
  assert.match(page, /branchId: value\(page, "\[data-branch-filter\]"\)/);
  assert.match(page, /receivedBy: value\(page, "\[data-received-by\]"\)/);
  assert.match(page, /status: value\(page, "\[data-status\]"\)/);
  assert.match(page, /search: value\(page, "\[data-search\]"\)/);
  assert.match(page, /pageSize: state\.pageSize/);
  assert.match(service, /const stores = await listStores\(user\);/);
  assert.match(service, /applyActiveStoreScope\(filters, params, stores\)/);
  assert.doesNotMatch(service, /branches:\s*stores\.map/);
  assert.match(service, /transfer_orders\.destination_store_id = \?/);
  assert.match(storesService, /const activeFilter = includeInactive \? "" : " AND stores\.is_active = 1"/);
  assert.match(storesService, /if \(!unrestricted && noStoreAccess\(user\)\) return \[\]/);
});

function query(filters) {
  return listReceivingReports(Object.assign({ page: "1", pageSize: "100" }, filters), owner);
}

function numbers(result) {
  return result.rows.map(function (row) { return Number(row.transferNumber.replace("TO-", "")); })
    .sort(function (left, right) { return left - right; });
}

function filterRecords(sql, params) {
  let index = 5;
  if (sql.includes("1 = 0")) return [];
  const storeScope = sql.match(/transfer_orders\.destination_store_id IN \(([\?, ]+)\)/);
  const storeIdCount = storeScope ? (storeScope[1].match(/\?/g) || []).length : 0;
  const storeIds = params.slice(index, index + storeIdCount).map(Number);
  index += storeIdCount;
  const hasStartDate = sql.includes("DATE(COALESCE(transfer_orders.received_date");
  const startDate = hasStartDate && sql.includes(") >= ?") ? params[index++] : "";
  const endDate = sql.includes(") <= ?") ? params[index++] : "";
  const branchId = sql.includes("transfer_orders.destination_store_id = ?") ? Number(params[index++]) : 0;
  const receiver = sql.includes("transfer_orders.received_by = ?") ? params[index++] : "";
  const search = sql.includes("transfer_orders.order_number LIKE ?") ? String(params[index] || "").replace(/%/g, "") : "";

  return records.filter(function (row) {
    if (!["partially_received", "completed", "completed_with_issues", "resolved", "rejected"].includes(row.status)) return false;
    if (storeIdCount && !storeIds.includes(row.destination_store_id)) return false;
    if (startDate && row.received_date.slice(0, 10) < startDate) return false;
    if (endDate && row.received_date.slice(0, 10) > endDate) return false;
    if (branchId && row.destination_store_id !== branchId) return false;
    if (receiver && row.received_by !== receiver) return false;
    if (sql.includes("transfer_orders.status IN ('completed'") &&
        !["completed", "completed_with_issues", "resolved"].includes(row.status)) return false;
    if (sql.includes("transfer_orders.status = 'partially_received'") && row.status !== "partially_received") return false;
    if (sql.includes("transfer_orders.status = 'rejected'") && row.status !== "rejected") return false;
    if (search && ![
      row.order_number,
      row.source_store_name,
      row.destination_store_name,
      row.created_by,
      row.received_by
    ].some(function (value) { return String(value || "").toLowerCase().includes(search.toLowerCase()); })) return false;
    return true;
  });
}

function makeReport(id, storeId, date, receiver, status) {
  const store = storeId === 101 ? "North Branch" : storeId === 102 ? "South Branch" : "East Branch";
  return {
    id: id,
    order_number: "TO-" + String(id).padStart(3, "0"),
    transfer_date: date,
    source_store_id: 1,
    source_store_name: "Main Branch",
    destination_store_id: storeId,
    destination_store_name: store,
    created_by: "Owner",
    received_by: receiver,
    received_date: date + " 12:00:00",
    status: status,
    created_at: date + " 08:00:00",
    updated_at: date + " 12:00:00",
    total_quantity: 5,
    good_quantity: 5,
    damaged_quantity: 0,
    missing_quantity: 0
  };
}

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}
