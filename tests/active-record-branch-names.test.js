const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("active purchase orders resolve the current branch name and received orders retain their snapshot", function () {
  const service = read("backend/services/purchaseOrderService.js");

  assert.match(service, /CASE WHEN purchase_orders\.status = 'received' THEN purchase_orders\.store_name[\s\S]*COALESCE\(destination_stores\.name, purchase_orders\.store_name\)/);
  assert.match(service, /LEFT JOIN stores AS destination_stores ON destination_stores\.id = purchase_orders\.store_id/);
});

test("in-progress inventory counts resolve current name and address while completed counts retain snapshots", function () {
  const service = read("backend/services/inventoryCountService.js");

  assert.equal((service.match(/CASE WHEN inventory_counts\.status = 'In Progress'/g) || []).length, 4);
  assert.match(service, /LEFT JOIN stores AS count_stores ON count_stores\.id = inventory_counts\.store_id/);
  assert.match(service, /CONCAT_WS\(', ',[\s\S]*count_stores\.address[\s\S]*count_stores\.postal_code/);
  assert.match(service, /CASE WHEN count_stores\.id IS NULL THEN inventory_counts\.store_address/);
  assert.doesNotMatch(service, /UPDATE inventory_counts SET[^`]*store_name/);
});

test("open transfer orders use current endpoint names and closed orders retain snapshots", function () {
  const service = read("backend/services/transferOrderService.js");

  const closedStatusCases = service.match(/CASE WHEN transfer_orders\.status IN \('created', 'completed', 'completed_with_issues', 'resolved', 'rejected', 'cancelled'\)/g) || [];
  assert.equal(closedStatusCases.length, 4);
  assert.match(service, /LEFT JOIN stores AS source_stores ON source_stores\.id = transfer_orders\.source_store_id/);
  assert.match(service, /LEFT JOIN stores AS destination_stores ON destination_stores\.id = transfer_orders\.destination_store_id/);
});

test("pending transfer requests and on-hold transactions resolve current branch names", function () {
  const requests = read("backend/services/transferRequestService.js");
  const holds = read("backend/services/holdTransactionService.js");

  assert.match(requests, /CASE WHEN transfer_requests\.status = 'pending'[\s\S]*COALESCE\(source_stores\.name, transfer_requests\.source_store_name\)/);
  assert.match(requests, /COALESCE\(requesting_stores\.name, transfer_requests\.requesting_store_name\)/);
  assert.match(requests, /LEFT JOIN stores AS source_stores ON source_stores\.id = transfer_requests\.source_store_id/);
  assert.match(requests, /LEFT JOIN stores AS requesting_stores ON requesting_stores\.id = transfer_requests\.requesting_store_id/);
  assert.match(holds, /COALESCE\(hold_stores\.name, cashier_transactions\.store_name\) AS resolved_store_name/);
  assert.match(holds, /LEFT JOIN stores AS hold_stores ON hold_stores\.id = cashier_transactions\.store_id/);
  assert.match(holds, /row\.resolved_store_name === null \|\| row\.resolved_store_name === undefined \? row\.store_name : row\.resolved_store_name/);
});
