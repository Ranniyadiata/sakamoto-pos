const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { normalizeReceiveItems } = require("../backend/services/transferOrderService");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("receiving input rejects negative, fractional, duplicate, and invalid transfer-item quantities", function () {
  assert.throws(
    function () { normalizeReceiveItems([{ itemId: 1, received: -1 }]); },
    /non-negative whole number/
  );
  assert.throws(
    function () { normalizeReceiveItems([{ itemId: 1, received: 1.5 }]); },
    /non-negative whole number/
  );
  assert.throws(
    function () {
      normalizeReceiveItems([
        { itemId: 1, received: 1 },
        { itemId: 1, received: 1 }
      ]);
    },
    /only once/
  );
  assert.throws(
    function () { normalizeReceiveItems([{ itemId: 0, received: 1 }]); },
    /valid transfer item/
  );
});

test("receiving is final, transactional, and cannot be bypassed through the status endpoint", function () {
  const service = read("backend/services/transferOrderService.js");
  const receiveStart = service.indexOf("async function receiveTransferOrder");
  const receiveEnd = service.indexOf("async function resolveTransferException", receiveStart);
  const receiveOrder = service.slice(receiveStart, receiveEnd);
  const receiveItemsStart = service.indexOf("async function receiveTransferItems");
  const receiveItemsEnd = service.indexOf("async function deductTransferOrderItems", receiveItemsStart);
  const receiveItems = service.slice(receiveItemsStart, receiveItemsEnd);
  const statusStart = service.indexOf("async function updateTransferOrderStatus");
  const statusEnd = service.indexOf("async function receiveTransferOrder", statusStart);
  const statusUpdate = service.slice(statusStart, statusEnd);

  assert.match(receiveOrder, /beginTransaction\(\)/);
  assert.match(receiveOrder, /connection\.commit\(\)/);
  assert.match(receiveOrder, /connection\.rollback\(\)/);
  assert.match(receiveItems, /must equal the remaining sent quantity/);
  assert.match(receiveItems, /accountedQuantity !== totalQuantity/);
  assert.match(receiveItems, /received_quantity \+ damaged_quantity \+ missing_quantity \+ \? = quantity/);
  assert.match(statusUpdate, /can only be completed by saving its receiving inspection/);
  assert.doesNotMatch(statusUpdate, /receiveTransferItems\(connection, order, \[\]/);
});

test("only good quantities can update destination available stock", function () {
  const service = read("backend/services/transferOrderService.js");
  const receiveStart = service.indexOf("async function receiveTransferItems");
  const receiveEnd = service.indexOf("async function deductTransferOrderItems", receiveStart);
  const receiveItems = service.slice(receiveStart, receiveEnd);
  const exceptionStart = service.indexOf("async function recordTransferExceptionAudit");
  const exceptionEnd = service.indexOf("async function returnTransferSourceStock", exceptionStart);
  const exceptionAudit = service.slice(exceptionStart, exceptionEnd);
  const createStart = service.indexOf("async function createTransferOrder");
  const createEnd = service.indexOf("async function createTransferOrderFromRequest", createStart);
  const createOrder = service.slice(createStart, createEnd);

  assert.match(receiveItems, /quantity: Number\(receive\.received/);
  assert.doesNotMatch(receiveItems, /quantity: Number\(receive\.damaged/);
  assert.doesNotMatch(receiveItems, /quantity: Number\(receive\.missing/);
  assert.match(exceptionAudit, /adjustment,[\s\S]*0,/);
  assert.doesNotMatch(exceptionAudit, /UPDATE product_store_inventory/);
  assert.doesNotMatch(service, /function addReclassifiedTransferStock/);
  assert.match(createOrder, /readTransferStoreStock\(connection, product, destinationStore\.id(?:, item\.variantId)?\)/);
});

test("dispatch, rejection, cancellation, and receiving write the required audit trail", function () {
  const service = read("backend/services/transferOrderService.js");
  [
    "Transfer Created",
    "Transfer Approved",
    "Transfer Dispatched",
    "Receiving Saved",
    "Damaged Quantity",
    "Missing Quantity",
    "Rejected Transfer",
    "Cancelled Transfer"
  ].forEach(function (eventName) {
    assert.match(service, new RegExp('"' + eventName + '"'));
  });
  assert.match(service, /source_deducted = \?/);
  assert.match(service, /returnRejectedTransferItems/);
  assert.match(service, /returnCancelledTransferItems/);
});

test("transfer UI supports dispatch and uses project dialogs without browser alerts", function () {
  const receivingPage = read("assets/js/transfer-receiving-page.js");
  const listPage = read("assets/js/transfer-orders-list-page.js");
  const reportsPage = read("assets/js/receiving-reports.js");

  assert.match(receivingPage, /data-dispatch-transfer/);
  assert.match(receivingPage, /Approve and Dispatch Transfer/);
  assert.match(receivingPage, /updateTransferOrderStatus\(transferId, "approved"\)/);
  assert.match(receivingPage, /Complete and save the receiving inspection/);
  assert.match(receivingPage, /openTransferDecisionDialog/);
  [receivingPage, listPage, reportsPage].forEach(function (source) {
    assert.doesNotMatch(source, /window\.(?:alert|confirm)\s*\(/);
  });
});

test("database and reports preserve sent, good, damaged, missing, and received totals", function () {
  const migration = read("database/migrations/20260730_transfer_workflow_integrity.sql");
  const schema = read("database/schema.sql");
  const receivingReports = read("backend/services/receivingReportService.js");
  const intelligence = read("backend/services/businessIntelligenceService.js");
  const emailReports = read("backend/services/businessReportEmailService.js");

  [migration, schema].forEach(function (source) {
    assert.match(source, /received_quantity \+ damaged_quantity \+ missing_quantity <= quantity/);
    assert.match(source, /quantities_nonnegative/);
  });
  [receivingReports, intelligence, emailReports].forEach(function (source) {
    assert.match(source, /good_quantity/);
    assert.match(source, /damaged_quantity/);
    assert.match(source, /missing_quantity/);
  });
  assert.match(receivingReports, /sentQuantity/);
  assert.match(receivingReports, /totalReceivedQuantity/);
  assert.match(intelligence, /status IN \('completed', 'completed_with_issues', 'resolved'\)/);
  assert.match(emailReports, /status IN \('completed', 'completed_with_issues', 'resolved'\)/);
});
