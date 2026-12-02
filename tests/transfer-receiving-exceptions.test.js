const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { canReceiveTransfer } = require("../backend/services/transferOrderService");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("receiving permission depends on destination branch access rather than role", function () {
  const transfer = { source_store_id: 1, destination_store_id: 3 };

  assert.equal(canReceiveTransfer(transfer, { role: "manager", storeIds: [3] }), true);
  assert.equal(canReceiveTransfer(transfer, { role: "owner", storeIds: [3] }), true);
  assert.equal(canReceiveTransfer(transfer, { role: "manager", storeIds: [1] }), false);
  assert.equal(canReceiveTransfer(transfer, { role: "owner", storeIds: [1] }), false);
  assert.equal(canReceiveTransfer(transfer, { role: "manager", availableAllStores: true }), true);
  assert.equal(canReceiveTransfer(transfer, { role: "owner" }), false);
  assert.equal(canReceiveTransfer(transfer, { role: "owner", availableAllStores: true }), true);
});

test("schema preserves inspection events, quarantined damage, missing items, and owner resolutions", function () {
  const schemaService = read("backend/services/databaseSchemaService.js");
  const schema = read("database/schema.sql");
  const migration = read("database/migrations/20260727_transfer_receiving_exceptions.sql");

  [schemaService, schema, migration].forEach(function (source) {
    assert.match(source, /transfer_receiving_inspections/);
    assert.match(source, /transfer_receiving_inspection_items/);
    assert.match(source, /damaged_quantity/);
    assert.match(source, /missing_quantity/);
    assert.match(source, /evidence_path/);
    assert.match(source, /resolution_status/);
    assert.match(source, /completed_with_issues/);
  });
});

test("receiving inspection adds only good quantities to sellable destination stock", function () {
  const service = read("backend/services/transferOrderService.js");
  const receiveStart = service.indexOf("async function receiveTransferItems");
  const receiveEnd = service.indexOf("async function deductTransferOrderItems", receiveStart);
  const receiveFunction = service.slice(receiveStart, receiveEnd);

  assert.match(receiveFunction, /received \+ damaged \+ missing/);
  assert.match(receiveFunction, /Enter an issue reason/);
  assert.match(receiveFunction, /resolution_status/);
  assert.match(receiveFunction, /receiveTransferDestinationStock/);
  assert.match(receiveFunction, /quantity: Number\(receive\.received/);
  assert.doesNotMatch(receiveFunction, /quantity: Number\(receive\.damaged/);
  assert.doesNotMatch(receiveFunction, /quantity: Number\(receive\.missing/);
  assert.match(receiveFunction, /recordTransferExceptionAudit/);
});

test("receiving a valid variant registers missing destination stock before adding inventory", async function () {
  const service = read("backend/services/transferOrderService.js");
  const helperStart = service.indexOf("async function ensureTransferDestinationVariantStock");
  const helperEnd = service.indexOf("\nasync function lockTransferStoreStock", helperStart);
  const helperSource = service.slice(helperStart, helperEnd);
  const ensureDestinationVariantStock = vm.runInNewContext(`(function () {
    ${helperSource}
    return ensureTransferDestinationVariantStock;
  })()`, {
    resolveTransferVariant: async function (connection, productId, variantId) {
      assert.equal(productId, 42);
      assert.equal(variantId, 17);
    }
  });
  let inserted;
  const registered = await ensureDestinationVariantStock({
    execute: async function (sql, parameters) {
      inserted = { sql, parameters };
      return [{ affectedRows: 1 }];
    }
  }, { id: 42, is_available: 1 }, 17, 3);
  const receivingStart = service.indexOf("async function receiveTransferDestinationStock");
  const receivingEnd = service.indexOf("async function recordTransferExceptionAudit", receivingStart);
  const receivingSource = service.slice(receivingStart, receivingEnd);

  assert.equal(registered, true);
  assert.match(inserted.sql, /INSERT IGNORE INTO product_variant_store_inventory/);
  assert.deepEqual(Array.from(inserted.parameters), [17, 3, 1]);
  assert.match(receivingSource, /ensureTransferDestinationVariantStock\([\s\S]*?context\.destinationStore\.id/);
});

test("transfers preserve a batch stock condition at the destination", function () {
  const service = read("backend/services/transferOrderService.js");
  const schema = read("backend/services/databaseSchemaService.js");

  assert.match(schema, /transfer_order_batch_allocations[\s\S]*stock_condition VARCHAR\(20\) NOT NULL DEFAULT 'sellable'/);
  assert.match(service, /allocation\.stockCondition \|\| "sellable"/);
  assert.match(service, /SELECT id, source_batch_id, expiration_date, unit_cost, stock_condition/);
  assert.match(service, /stockCondition: allocation\.stock_condition \|\| "sellable"/);
});

test("receiving evidence is validated and stored as up to three photos per inspected item", function () {
  const service = read("backend/services/transferOrderService.js");
  const schemaService = read("backend/services/databaseSchemaService.js");
  const schema = read("database/schema.sql");
  const migration = read("database/migrations/20260729_transfer_receiving_multiple_evidence.sql");
  const app = read("backend/app.js");

  assert.match(service, /MAX_TRANSFER_EVIDENCE_FILES = 3/);
  assert.match(service, /MAX_TRANSFER_EVIDENCE_BYTES = 5 \* 1024 \* 1024/);
  assert.match(service, /MAX_TRANSFER_EVIDENCE_TOTAL_BYTES = 40 \* 1024 \* 1024/);
  assert.match(service, /Add at least one evidence photo/);
  assert.match(service, /Evidence photos must use JPG, JPEG, PNG, or WEBP format/);
  assert.match(service, /Each evidence photo must be 5 MB or smaller/);
  assert.match(service, /INSERT INTO transfer_receiving_inspection_evidence/);
  assert.match(service, /inspectionItemResult\.insertId/);
  assert.match(service, /evidencePaths/);
  [schemaService, schema, migration].forEach(function (source) {
    assert.match(source, /transfer_receiving_inspection_evidence/);
    assert.match(source, /inspection_item_id/);
    assert.match(source, /original_file_name/);
    assert.match(source, /mime_type/);
    assert.match(source, /file_size/);
    assert.match(source, /ON DELETE CASCADE/);
  });
  assert.match(app, /transfer-orders\/:id\/receive/);
  assert.match(app, /express\.json\(\{ limit: "64mb" \}\)/);
  assert.ok(app.indexOf("transferUploadConcurrency, express.json({ limit: \"64mb\" })") > app.indexOf("allowRoles(\"owner\")"));
  assert.match(read("assets/js/transfer-receiving-page.js"), /MAX_TOTAL_EVIDENCE_BYTES = 40 \* 1024 \* 1024/);
});

test("owner resolution never promotes damaged or missing quantities into available stock", function () {
  const service = read("backend/services/transferOrderService.js");
  const api = read("backend/api/shared/inventoryManagementApi.js");
  const browserApi = read("assets/js/api.js");

  ["write_off", "return_to_source", "courier_claim", "charge_responsible"].forEach(function (resolution) {
    assert.match(service, new RegExp('"' + resolution + '"'));
  });
  const resolutionSet = service.slice(
    service.indexOf("const TRANSFER_RESOLUTIONS"),
    service.indexOf("const RECEIVABLE_TRANSFER_STATUSES")
  );
  assert.doesNotMatch(resolutionSet, /reclassify_usable/);
  assert.match(service, /Only an owner can resolve transfer issues/);
  assert.doesNotMatch(service, /function addReclassifiedTransferStock/);
  assert.match(service, /Transfer Issue Resolved/);
  assert.match(api, /\/transfer-orders\/:id\/exceptions\/:exceptionId\/resolve/);
  assert.match(browserApi, /resolveTransferException\(id, exceptionId, payload\)/);
});

test("shared Owner and Manager interface captures good, damaged, missing, reason, and evidence", function () {
  const page = read("assets/js/transfer-orders-list-page.js");
  const styles = read("assets/css/transfer-orders-list.css");
  const owner = read("views/owner/inventory/transfer-items.html");
  const manager = read("views/manager/inventory-management/transfer-items.html");

  assert.match(page, /data-transfer-receive-input/);
  assert.match(page, /data-transfer-damaged-input/);
  assert.match(page, /data-transfer-missing-input/);
  assert.match(page, /data-transfer-issue-reason/);
  assert.match(page, /data-transfer-evidence/);
  assert.match(page, /Only good quantities enter salable inventory/);
  assert.match(page, /data-resolve-transfer-exception/);
  assert.match(page, /Pending owner resolution/);
  assert.match(page, /transfer-receiving-panel/);
  assert.match(page, /transfer-receiving-card/);
  assert.match(page, /data-transfer-desktop-accordion/);
  assert.match(page, /data-transfer-accordion-trigger/);
  assert.match(page, /data-transfer-accordion-panel/);
  assert.match(page, /window\.matchMedia\("\(min-width: 961px\)"\)/);
  assert.match(styles, /\.transfer-details-modal\s*\{[^}]*width:\s*min\(1040px,\s*100%\)/s);
  assert.match(styles, /\.transfer-items-detail-table\s*\{[^}]*min-width:\s*760px/s);
  assert.match(styles, /\.transfer-inspection-fields\s*\{[^}]*grid-template-columns:/s);
  assert.match(styles, /@media \(min-width: 961px\)[\s\S]*grid-template-columns:\s*repeat\(7,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(styles, /@media \(min-width: 961px\)[\s\S]*transfer-desktop-accordion[\s\S]*overflow-y:\s*auto/);
  assert.match(styles, /transfer-items-classic-layout[\s\S]*display:\s*none/);
  assert.match(styles, /transfer-accordion-panel\[hidden\][\s\S]*display:\s*none\s*!important/);
  assert.match(styles, /transfer-details-modal > \.transfer-details-body[\s\S]*overflow:\s*hidden\s*!important/);
  assert.doesNotMatch(page, /Inspection Progress/);
  assert.doesNotMatch(styles, /min-width:\s*1420px/);
  assert.match(owner, /transfer-calendar-nowrap-1/);
  assert.match(manager, /transfer-calendar-nowrap-1/);
});
