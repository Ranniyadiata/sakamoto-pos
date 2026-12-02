const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { canUpdateTransferRequestStatus } = require("../backend/services/transferRequestService");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("transfer request list displays branch names from the request API response", function () {
  const page = read("assets/js/transfer-requests-page.js");
  const helperStart = page.indexOf("    function sourceBranch(request)");
  const helperEnd = page.indexOf("\n    function findRequest(key)", helperStart);
  const helpers = page.slice(helperStart, helperEnd);
  const branchNames = vm.runInNewContext(`(function () {
    ${helpers}
    return { sourceBranch, destinationBranch };
  })()`);

  assert.equal(branchNames.sourceBranch({ sourceStore: "Second Branch" }), "Second Branch");
  assert.equal(branchNames.destinationBranch({ requestingStore: "ranniya diata store" }), "ranniya diata store");
  assert.equal(branchNames.sourceBranch({ source_store_name: "Legacy source" }), "Legacy source");
  assert.equal(branchNames.destinationBranch({ destination_store_name: "Legacy destination" }), "Legacy destination");
});

test("transfer request API exposes branch names using the list page field names", function () {
  const service = read("backend/services/transferRequestService.js");
  const mapperStart = service.indexOf("function mapRequest(row, user)");
  const mapperEnd = service.indexOf("\nmodule.exports", mapperStart);
  const mapperSource = service.slice(mapperStart, mapperEnd);
  const mapRequest = vm.runInNewContext(`(function () {
    function canUpdateTransferRequestStatus() { return false; }
    ${mapperSource}
    return mapRequest;
  })()`);
  const request = mapRequest({
    id: 17,
    request_number: "RTI-17",
    source_store_id: 2,
    resolved_source_store_name: "Second Branch",
    requesting_store_id: 1,
    resolved_requesting_store_name: "ranniya diata store",
    status: "pending"
  }, {});

  assert.equal(request.sourceBranch, "Second Branch");
  assert.equal(request.requestingBranch, "ranniya diata store");
  assert.equal(request.destinationBranch, "ranniya diata store");
});

test("Transfer Requests uses a dedicated API and never loads transfer orders", function () {
  const page = read("assets/js/transfer-requests-page.js");
  const api = read("assets/js/api.js");

  assert.match(page, /SakamotoApi\.getTransferRequests\(\)/);
  assert.match(page, /result\.transferRequests/);
  assert.doesNotMatch(page, /getTransferOrders\(\)/);
  assert.doesNotMatch(page, /result\.transferOrders/);
  assert.match(api, /getTransferRequests\(\)[\s\S]*\/inventory\/transfer-requests/);
});

test("request submission writes only dedicated transfer request records", function () {
  const service = read("backend/services/transferRequestService.js");
  const requestPage = read("assets/js/request-transfer-items-page-v4.js");
  const createStart = service.indexOf("async function createTransferRequest");
  const createEnd = service.indexOf("function accessFilter", createStart);
  const createFunction = service.slice(createStart, createEnd);

  assert.match(service, /CREATE TABLE IF NOT EXISTS transfer_requests/);
  assert.match(service, /CREATE TABLE IF NOT EXISTS transfer_request_items/);
  assert.match(createFunction, /INSERT INTO transfer_requests/);
  assert.match(createFunction, /INSERT INTO transfer_request_items/);
  assert.doesNotMatch(createFunction, /INSERT INTO transfer_orders/);
  assert.doesNotMatch(createFunction, /createTransferOrderFromRequest/);
  assert.match(requestPage, /SakamotoApi\.saveTransferRequest\(/);
  assert.doesNotMatch(requestPage, /saveTransferOrder/);
});

test("new transfer requests start Pending and support the request lifecycle statuses", function () {
  const service = read("backend/services/transferRequestService.js");
  const expected = ["pending", "approved", "rejected", "in_transit", "partially_completed", "completed", "cancelled"];

  expected.forEach(function (status) {
    assert.match(service, new RegExp('"' + status + '"'));
  });
  assert.match(service, /VALUES \(\?, \?, \?, \?, \?, 'pending', \?, \?\)/);
});

test("only the supplying branch can update a transfer request status", function () {
  const request = { source_store_id: 1, requesting_store_id: 3 };

  assert.equal(canUpdateTransferRequestStatus(request, { role: "manager", storeIds: [1] }), true);
  assert.equal(canUpdateTransferRequestStatus(request, { role: "manager", storeIds: [3] }), false);
  assert.equal(canUpdateTransferRequestStatus(request, { role: "manager", storeIds: [2] }), false);
  assert.equal(canUpdateTransferRequestStatus(request, { role: "owner" }), false);
  assert.equal(canUpdateTransferRequestStatus(request, { role: "owner", availableAllStores: true }), true);
  assert.equal(canUpdateTransferRequestStatus(request, { role: "owner", storeIds: [2] }), false);
});

test("request listing is branch-scoped and status review stays inside the details modal", function () {
  const service = read("backend/services/transferRequestService.js");
  const api = read("backend/api/shared/inventoryManagementApi.js");
  const browserApi = read("assets/js/api.js");
  const page = read("assets/js/transfer-requests-page.js");
  const updateStart = service.indexOf("async function updateTransferRequestStatus");
  const updateEnd = service.indexOf("function mapRequest", updateStart);
  const updateFunction = service.slice(updateStart, updateEnd);

  assert.match(service, /source_store_id IN \(\?\) OR transfer_requests\.requesting_store_id IN \(\?\)/);
  assert.match(service, /canUpdateStatus: canUpdateTransferRequestStatus\(row, user\)/);
  assert.match(updateFunction, /SET status = 'approved'/);
  assert.match(updateFunction, /generated_transfer_order_id = \?/);
  assert.match(updateFunction, /createTransferOrderFromRequest\(connection, request, requestItems, user\)/);
  assert.match(api, /router\.patch\("\/transfer-requests\/:id\/status"/);
  assert.match(browserApi, /updateTransferRequestStatus\(id, status, details\)/);
  assert.doesNotMatch(page, /data-request-status-id/);
  assert.match(page, /SakamotoApi\.updateTransferRequestStatus/);
  assert.match(page, /const statusControl = '<span class="status-pill/);
});

test("approval creates one linked in-transit transfer order and preserves both histories", function () {
  const requests = read("backend/services/transferRequestService.js");
  const orders = read("backend/services/transferOrderService.js");
  const schema = read("backend/services/databaseSchemaService.js");
  const sql = read("database/schema.sql");
  const migration = read("database/migrations/20260724_transfer_request_workflow.sql");

  assert.match(requests, /REQUEST_STATUS_TRANSITIONS = \{\s*pending: \["approved", "rejected", "cancelled"\]/);
  assert.match(requests, /SELECT \* FROM transfer_requests WHERE id = \? FOR UPDATE/);
  assert.match(requests, /generated_transfer_order_id = \?/);
  assert.match(orders, /async function createTransferOrderFromRequest/);
  assert.match(orders, /WHERE transfer_request_id = \? LIMIT 1 FOR UPDATE/);
  assert.match(orders, /\(order_number, transfer_request_id, reference_request_number,/);
  assert.match(orders, /VALUES \(\?, \?, \?, \?, \?, \?, \?, \?, \?, 'approved', 1, \?\)/);
  assert.match(orders, /INSERT INTO transfer_order_items/);
  assert.match(orders, /deductTransferSourceStock/);
  assert.match(orders, /referenceRequestNumber: row\.reference_request_number/);
  assert.match(schema, /UNIQUE INDEX uk_transfer_orders_request \(transfer_request_id\)/);
  assert.match(sql, /CONSTRAINT fk_transfer_orders_request FOREIGN KEY \(transfer_request_id\) REFERENCES transfer_requests\(id\)/);
  assert.match(migration, /ADD UNIQUE INDEX IF NOT EXISTS uk_transfer_orders_request \(transfer_request_id\)/);
});

test("physical transfer completion synchronizes the linked request without merging records", function () {
  const orders = read("backend/services/transferOrderService.js");
  const requestPage = read("assets/js/transfer-requests-page.js");
  const transferPage = read("assets/js/transfer-orders-list-page.js");

  assert.match(orders, /partially_received: "partially_completed"/);
  assert.match(orders, /completed: "completed"/);
  assert.match(orders, /cancelled: "cancelled"/);
  assert.match(orders, /UPDATE transfer_requests[\s\S]*WHERE id = \?/);
  assert.match(requestPage, /generatedTransferOrderNumber/);
  assert.match(transferPage, /Reference request:/);
  assert.doesNotMatch(requestPage, /getTransferOrders\(\)/);
});

test("all Request Transfer Items return paths lead to Transfer Requests", function () {
  const requestScripts = [
    "assets/js/request-transfer-items-page.js",
    "assets/js/request-transfer-items-page-v2.js",
    "assets/js/request-transfer-items-page-v3.js",
    "assets/js/request-transfer-items-page-v4.js"
  ];
  const managerPage = read("views/manager/inventory-management/request-transfer-items-v3.html");
  const ownerPage = read("views/owner/inventory/request-transfer-items-v3.html");

  requestScripts.forEach(function (scriptPath) {
    const script = read(scriptPath);
    assert.doesNotMatch(script, /window\.location\.href = "transfer-items\.html"/);
    assert.match(script, /window\.location\.href = "transfer-requests\.html"/);
  });
  assert.match(managerPage, /request-transfer-items-page-v4\.js\?v=transfer-request-variants-8/);
  assert.match(ownerPage, /request-transfer-items-page-v4\.js\?v=transfer-request-variants-8/);
});
