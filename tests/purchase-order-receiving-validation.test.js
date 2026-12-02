const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("purchase order detail pages link to the dedicated receiving page", function () {
  const pages = [
    read("views/owner/inventory/purchase-order-details.html"),
    read("views/manager/inventory-management/purchase-order-details.html")
  ];

  pages.forEach(function (page) {
    assert.match(page, /purchase-order-receiving\.html\?id=/);
    assert.match(page, /<th>Received Qty<\/th>/);
    assert.match(page, /<td>\$\{Number\(item\.receivedQuantity \|\| 0\)\}<\/td>/);
    assert.match(page, /<th>Missing reported<\/th>/);
    assert.match(page, /item\.missingQuantity/);
  });

  const receivingPages = [
    read("views/owner/inventory/purchase-order-receiving.html"),
    read("views/manager/inventory-management/purchase-order-receiving.html")
  ];
  receivingPages.forEach(function (page) {
    assert.match(page, /data-hide-user-profile="true"/);
    assert.match(page, /<template id="receiving-page-template">[\s\S]*data-receiving-page/);
    assert.match(page, /data-owner-layout|data-manager-layout/);
    assert.match(page, /purchase-order-receiving-page\.js/);
    assert.match(page, /receiving-workflow-page/);
    assert.match(page, /data-order-date/);
    assert.match(page, /data-expected-date/);
    assert.match(page, /data-order-status/);
    assert.match(page, /data-order-number/);
    assert.match(page, /data-order-supplier/);
    assert.match(page, /data-order-store/);
    assert.match(page, /<h2 class="receiving-items-title">Items<\/h2>\s*<div data-receiving-items><\/div>/);
    assert.match(page, /receiving-modal-item-stats \{\s*grid-column: 1 \/ -1;\s*display: grid;\s*grid-template-columns: repeat\(4, minmax\(0, 1fr\)\);/);
    assert.match(page, /receiving-modal-item-stat \{[^}]*border-left: 1px solid/);
    assert.match(page, /data-modal-item-barcode/);
    assert.match(page, /data-modal-ordered/);
    assert.match(page, /data-modal-received/);
    assert.match(page, /data-modal-item-remaining/);
    assert.match(page, /data-modal-po-cost/);
    assert.match(page, /<th>Selling price \(PHP\)<\/th>\s*<th>Actual unit cost \(PHP\)<\/th>/);
    assert.match(page, /<th>Batch quantity<\/th>[\s\S]*<th>Item condition<\/th>[\s\S]*<th data-modal-expiry-label>Expiry date<\/th>[\s\S]*<th>Selling price \(PHP\)<\/th>[\s\S]*<th>Actual unit cost \(PHP\)<\/th>[\s\S]*<th>Difference vs\. PO<\/th>[\s\S]*<th>Actions<\/th>/);
    assert.match(page, /<colgroup><col><col><col><col><col><col><col><\/colgroup>/);
    assert.match(page, /@media \(max-width: 640px\)[\s\S]*?\.receiving-modal-item-stats \{\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
    assert.match(page, /\.receiving-context \{\s*display: grid;\s*grid-template-columns: repeat\(4, minmax\(0, 1fr\)\);/);
    assert.match(page, /\.receiving-context-item \{[^}]*border-left: 1px solid/);
    assert.match(page, /<div class="receiving-order-identity">[\s\S]*data-order-number[\s\S]*data-order-status/);
    assert.match(page, /<div class="receiving-context">[\s\S]*Supplier[\s\S]*data-order-supplier[\s\S]*Destination[\s\S]*data-order-store[\s\S]*PO date[\s\S]*data-order-date[\s\S]*Expected delivery[\s\S]*data-expected-date/);
    assert.match(page, /@media \(max-width: 640px\)[\s\S]*?\.receiving-context \{\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
    assert.doesNotMatch(page, /data-back-details|Back to PO details/);
    assert.match(page, /receiving-modal-overlay\.open[\s\S]*display: flex/);
    assert.match(page, /backdrop-filter: blur\(3px\)/);
    assert.match(page, /max-height: calc\(100dvh - 32px\)/);
    assert.match(page, /receiving-modal-header[\s\S]*background: #fff;/);
    assert.match(page, /receiving-modal-footer[\s\S]*background: #fafafa/);
    assert.match(page, /border-radius: 4px/);
    assert.match(page, /receiving-modal-header h2[\s\S]*font-size: 1rem;[\s\S]*font-weight: 700/);
    assert.match(page, /\.receiving-modal \.batch-table thead th[\s\S]*background: #fff1f3 !important;[\s\S]*color: #4b5563 !important/);
    assert.match(page, /font-size: 0\.88rem;[\s\S]*font-weight: 800/);
    assert.match(page, /max-width: none !important/);
    assert.match(page, /\.receiving-items-table[\s\S]*width: calc\(100% \+ 48px\)/);
    assert.match(page, /receiving-item-row td[\s\S]*background: #fff/);
    assert.match(page, /receiving-batches-row\[hidden\][\s\S]*display: none !important/);
    assert.match(page, /table-layout: fixed/);
    assert.match(page, /min-width: 1000px/);
    assert.match(page, /padding: 14px 24px/);
    assert.match(page, /\.receiving-items-table \.receiving-item-row td:nth-child\(n\+2\) \{\s*text-align: center;/);
    assert.match(page, /\.receiving-action-cell \{[^}]*justify-content: center;/);
    assert.match(page, /batch-table input[\s\S]*box-sizing: border-box/);
    assert.match(page, /batch-table input[\s\S]*min-width: 0/);
    assert.match(page, /\.receiving-modal \.batch-remove-button \{[\s\S]*border-radius: 6px;[\s\S]*background: #fff;[\s\S]*color: #20242a;/);
    assert.match(page, /receiving-modal \.batch-table col:nth-child\(7\)[\s\S]*width: 11% !important/);
    assert.match(page, /receiving-modal \.batch-table th,[\s\S]*receiving-modal \.batch-table td,[\s\S]*white-space: nowrap !important/);
    assert.match(page, /\.receiving-item-header[\s\S]*background: #fff;/);
    assert.doesNotMatch(page, /\.receiving-item-header[\s\S]*background: #fff1f3/);
  });

  const ownerNavigation = read("views/owner/assets/owner-nav.js");
  const managerNavigation = read("views/manager/assets/manager-nav.js");
  assert.match(ownerNavigation, /"inventory\/purchase-orders\.html": \[[\s\S]*?"inventory\/purchase-order-receiving\.html"/);
  assert.match(managerNavigation, /"inventory-management\/purchase-order\.html": \[[\s\S]*?"inventory-management\/purchase-order-receiving\.html"/);

  const script = read("assets/js/purchase-order-receiving-page.js");
  assert.match(script, /workspace\.appendChild\(template\.content\.cloneNode\(true\)\)/);
  assert.match(script, /new MutationObserver/);
  assert.match(script, /SakamotoApi\.getPurchaseOrder\(orderId\)/);
  assert.match(script, /SakamotoApi\.getPurchaseOrder\(orderId\)/);
  assert.doesNotMatch(script, /data-back-details|backLink/);
  assert.match(script, /page\.querySelector\("\[data-order-date\]"\)\.textContent = formatDate\(order\.orderDate\)/);
  assert.match(script, /page\.querySelector\("\[data-expected-date\]"\)\.textContent = formatDate\(order\.expectedDeliveryDate\)/);
  assert.match(script, /page\.querySelector\("\[data-order-status\]"\)\.textContent = formatStatus\(order\.status\)/);
  assert.match(script, /page\.querySelector\("\[data-modal-ordered\]"\)\.textContent = String\(activeItem\.ordered\)/);
  assert.match(script, /page\.querySelector\("\[data-modal-received\]"\)\.textContent = String\(activeItem\.received\)/);
  assert.match(script, /page\.querySelector\("\[data-modal-item-remaining\]"\)\.textContent = String\(/);
  assert.match(script, /page\.querySelector\("\[data-modal-po-cost\]"\)\.textContent = formatPeso\(activeItem\.purchaseCost\)/);
  assert.match(script, /workspace\.classList\.add\("receiving-workflow-page"\)/);
  [".owner-notification-shell", ".owner-user-card", ".manager-notification-shell", ".manager-user-card"].forEach(function (selector) {
    receivingPages.forEach(function (page) {
      assert.ok(page.includes(selector) || !selector.startsWith(".owner"));
    });
  });
});

test("receiving page supports multiple expiry and cost batches per PO item", function () {
  const script = read("assets/js/purchase-order-receiving-page.js");
  const receivingPages = [
    read("views/owner/inventory/purchase-order-receiving.html"),
    read("views/manager/inventory-management/purchase-order-receiving.html")
  ];
  const ownerPage = receivingPages[0];
  assert.match(script, /data-add-batch/);
  assert.match(script, /data-batch-expiry/);
  assert.match(script, /data-batch-condition/);
  assert.match(script, /const stockCondition = conditionSelect\.value/);
  assert.match(script, /<option value="missing"/);
  assert.doesNotMatch(script, /data-follow-up-missing|Receive missing follow-up/);
  assert.doesNotMatch(script, /const followUpButton = event\.target\.closest/);
  assert.match(script, /Submit the existing receipt draft before switching between a regular receipt and a missing-item follow-up/);
  assert.match(script, /resolveMissing: activeItem\.resolveMissingFollowUp/);
  assert.match(script, /A follow-up delivery must be recorded as physically received/);
  assert.match(script, /stockCondition === "missing" \? "" : expiryInput\.value/);
  assert.match(script, /expiryInput\.required = expired;[\s\S]*if \(missing\) expiryInput\.value = "";/);
  assert.match(script, /data-batch-cost aria-label="Actual unit cost, including for missing items"/);
  assert.match(script, /function renderBatchRow\(poCost, batch, sellingPrice\)/);
  assert.match(script, /<td><input type="number" min="0" step="0\.01" value="\$\{sellingPrice/);
  assert.match(script, /if \(input !== event\.target\) input\.value = event\.target\.value/);
  assert.match(script, /row\.querySelector\("\[data-batch-cost\]"\)\.disabled = false/);
  assert.match(script, /sum\.missingValue \+= quantity \* unitCost/);
  assert.match(script, /data-missing-total/);
  assert.match(script, /Missing reported<\/th>/);
  assert.doesNotMatch(script, /SakamotoTablePagination|itemsPagination|data-receiving-pagination/);
  assert.match(script, /data-receiving-items-wrap/);
  assert.match(script, /receivingItems\.map\(renderItem\)\.join\(""\)/);
  assert.match(script, /data-batch-cost/);
  assert.match(script, /savePurchaseOrderReceiptDraft\([\s\S]*order\.id \|\| orderId,[\s\S]*itemId,[\s\S]*batches,[\s\S]*sellingPrice/);
  assert.match(script, /data-selling-price/);
  assert.match(script, /sellingPriceDrafts\.set\(itemId, Math\.round\(sellingPrice \* 100\) \/ 100\)/);
  assert.match(script, /savedSellingPrice !== undefined[\s\S]*activeItem\.sellingPrice/);
  assert.match(script, /getPurchaseOrderReceiptDraft\(orderId\)/);
  assert.match(script, /getProducts\(\{ storeId: order\.storeId \}\)/);
  assert.match(script, /stock\.storeId \|\| stock\.store_id\) === Number\(order\.storeId\)/);
  assert.match(script, /sellingPrice: branchPrice/);
  assert.match(script, /batchDrafts\.set\(itemId, batches\)/);
  assert.match(script, /Array\.from\(batchDrafts/);
  assert.match(script, /const accountedTotal = receivedTotal \+ missingTotal/);
  assert.match(script, /saveButton\.disabled = savingBatchDraft \|\| overLimit/);
  assert.match(script, /"Quantity exceeds remaining by " \+ overage \+ "\. Please adjust\."/);
  assert.match(script, /saveButton\.disabled = savingBatchDraft \|\| overLimit/);
  assert.match(ownerPage, /Fill remaining quantity/);
  receivingPages.forEach(function (page) {
    assert.match(page, /<footer class="receiving-modal-footer">\s*<button class="receiving-button primary" type="button" data-add-batch>\+ Add batch<\/button>/);
    assert.doesNotMatch(page, /<div class="receiving-item-footer">\s*<button[^>]*data-add-batch/);
    assert.doesNotMatch(page, /<header class="receiving-modal-header">[\s\S]*?<button[^>]*data-cancel-batch-edit[^>]*>Close<\/button>/);
    assert.match(page, /<footer class="receiving-modal-footer">[\s\S]*?<button class="receiving-button" type="button" data-cancel-batch-edit>Cancel<\/button>/);
  });
  assert.match(ownerPage, /<colgroup><col><col><col><col><col><col><col><\/colgroup>/);
  assert.match(ownerPage, /<th>Item condition<\/th>/);
  assert.match(ownerPage, /<th>Batch quantity<\/th>/);
  assert.match(ownerPage, /<th data-modal-expiry-label>Expiry date<\/th>/);
  assert.doesNotMatch(ownerPage, /Expiry date \(optional\)/);
  assert.match(ownerPage, /Missing reported:/);
  assert.match(ownerPage, /receiving-items-table-wrap[\s\S]*overflow-x: auto/);
  assert.match(ownerPage, /\.owner-page \.receiving-items-table,[\s\S]*width: 1700px !important;[\s\S]*min-width: 1700px !important/);
  assert.match(ownerPage, /\.owner-page \.receiving-items-table th,[\s\S]*white-space: nowrap !important;[\s\S]*overflow-wrap: normal !important;[\s\S]*word-break: normal !important/);
  assert.match(script, /<col style="width:300px"><col style="width:100px"><col style="width:100px">/);
  assert.match(script, /<col style="width:180px"><col style="width:180px"><col style="width:170px">/);
  receivingPages.forEach(function (page) {
    assert.doesNotMatch(page, /receiving-pagination|table-pagination\.js/);
    assert.match(page, /<span class="receiving-message" data-receipt-item-count><\/span>/);
    assert.match(page, /\.receiving-actions \{[^}]*justify-content: space-between;[^}]*border-top: 1px solid #edf0f3;/);
    assert.doesNotMatch(page, /\.receiving-actions \{[^}]*position: fixed/);
    assert.match(page, /\.receiving-actions \.receiving-button\.primary \{[^}]*min-height: 38px;[^}]*padding: 0 13px;[^}]*border-radius: 6px;[^}]*font-family: inherit;[^}]*font-size: 0\.88rem;[^}]*font-weight: 800;/);
    assert.match(page, /@media \(max-width: 640px\) \{[\s\S]*?\.receiving-actions \.receiving-button\.primary \{\s*width: 100%;/);
    assert.match(page, /<div class="receiving-content" data-receiving-content hidden>[\s\S]*<div data-receiving-items><\/div>\s*<footer class="receiving-actions">[\s\S]*data-submit-receipt/);
    assert.match(page, /\.receiving-page \{[^}]*background: transparent;/);
    assert.match(page, /\.receiving-heading,\s*\.receiving-content \{\s*background: #fff;/);
    assert.match(page, /purchase-order-receiving-page\.js\?v=receiving-selling-price-column-2/);
    assert.doesNotMatch(page, /missing-report-records|Records \(/);
  });
  assert.doesNotMatch(script, /receiving-pagination table-pagination table-footer/);
  assert.match(script, /<th>Item Name<\/th><th>Ordered<\/th><th>Received<\/th><th>Missing reported<\/th><th>Damaged received<\/th><th>Expired received<\/th><th>Remaining<\/th><th>PO Unit Cost<\/th><th>Actual Unit Cost<\/th><th>Action<\/th>/);
  assert.match(script, /damagedReported: Number\(item\.damagedQuantity \|\| 0\)/);
  assert.match(script, /expiredReported: Number\(item\.expiredQuantity \|\| 0\)/);
  assert.match(script, /<td>\$\{item\.damagedReported\}<\/td>/);
  assert.match(script, /<td>\$\{item\.expiredReported\}<\/td>/);
  assert.match(script, /<td>\$\{item\.missingReported\}<\/td>/);
  assert.doesNotMatch(script, /missing-report-records|renderMissingReports|Records \(/);
  assert.match(script, /missingReported = Number\(item\.missingQuantity \|\| 0\)/);
  assert.match(script, /ordered - received - missingReported/);
  assert.match(script, /<td colspan="10" class="receiving-empty">No items are recorded on this purchase order\.<\/td>/);
  assert.doesNotMatch(script, /No receipt details selected/);
  assert.match(script, /itemCount\s*\?[\s\S]*: "";/);
  assert.match(script, /data-toggle-item-receiving/);
  assert.match(ownerPage, /data-save-batch-draft/);
  assert.match(script, /data-save-batch-draft/);
  assert.match(script, /requestItemReceiving\(Number\(receiveItemButton\.closest\("\[data-item-card\]"\)\.dataset\.itemId\), false\)/);
  assert.match(script, /modal\.hidden = false/);
  assert.match(script, /modal\.classList\.add\("open"\)/);
  assert.match(script, /modal\.classList\.remove\("open"\)/);
  assert.match(script, /batches: batches\.map\(function \(batch\)/);
  assert.match(script, /if \(item\.batches\.length === 1\)[\s\S]*item\.received = item\.batches\[0\]\.quantity/);
  assert.match(script, /Number\.isSafeInteger\(batch\.quantity\).*batch\.quantity <= 0/s);
  assert.match(script, /Each selected item must have at least one batch/);
  assert.match(script, /productLinked: Number\(item\.productId\) > 0/);
  assert.match(script, /Link .* to a product before receiving S(?:ell|al)able, Damaged, or Expired quantities/);
  assert.match(script, /<option value="expired"/);
  assert.match(script, /expiryInput\.required = expired/);
  assert.match(script, /Enter an expiry date before today for expired items/);
  receivingPages.forEach(function (page) {
    assert.match(page, /purchase-order-receiving-page\.js\?v=receiving-selling-price-column-2/);
    assert.match(page, /Estimated refund value:/);
    assert.match(page, /Select item condition and quantity\. Expiry dates are optional for S(?:ell|al)able and Damaged items; Expired items require a past expiry date, while Missing items need no expiry date\. Changes are saved when you click Save Receipt\./);
    assert.match(page, /<th data-modal-expiry-label>Expiry date<\/th>/);
    assert.doesNotMatch(page, /Expiry date \(optional\)/);
  });
});

test("purchase order receipt batches persist as drafts without updating inventory", function () {
  const service = read("backend/services/purchaseOrderService.js");
  assert.match(service, /resolvedQuantity: Number\(report\.resolved_quantity \|\| 0\)/);
  const schema = read("backend/services/databaseSchemaService.js");
  const api = read("backend/api/shared/inventoryManagementApi.js");
  const clientApi = read("assets/js/api.js");
  const draftGetter = service.slice(
    service.indexOf("async function getPurchaseOrderReceiptDraft"),
    service.indexOf("async function savePurchaseOrderReceiptDraft")
  );
  const draftSaver = service.slice(
    service.indexOf("async function savePurchaseOrderReceiptDraft"),
    service.indexOf("async function receivePurchaseOrder")
  );

  assert.match(schema, /CREATE TABLE IF NOT EXISTS purchase_order_receipt_drafts/);
  assert.match(schema, /missing_quantity INT NOT NULL DEFAULT 0/);
  assert.match(schema, /missing_actual_cost DECIMAL\(12,2\) DEFAULT NULL/);
  assert.match(schema, /"missing_actual_cost",\s*"DECIMAL\(12,2\) DEFAULT NULL AFTER missing_quantity"/);
  assert.match(schema, /stock_condition VARCHAR\(20\) NOT NULL DEFAULT 'sellable'/);
  assert.match(schema, /selling_price DECIMAL\(10,2\) DEFAULT NULL/);
  assert.match(schema, /"selling_price",\s*"DECIMAL\(10,2\) DEFAULT NULL AFTER unit_cost"/);
  assert.match(draftGetter, /selling_price/);
  assert.match(schema, /FOREIGN KEY \(purchase_order_item_id\) REFERENCES purchase_order_items\(id\) ON DELETE CASCADE/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS purchase_order_missing_reports/);
  assert.match(schema, /resolved_quantity INT UNSIGNED NOT NULL DEFAULT 0/);
  assert.match(schema, /"resolved_quantity",\s*"INT UNSIGNED NOT NULL DEFAULT 0 AFTER quantity"/);
  assert.match(schema, /resolves_missing TINYINT\(1\) NOT NULL DEFAULT 0/);
  assert.match(schema, /reported_by_user_id INT UNSIGNED DEFAULT NULL/);
  assert.match(draftGetter, /FROM purchase_order_receipt_drafts/);
  assert.match(draftGetter, /resolves_missing/);
  assert.match(draftGetter, /selling_price/);
  assert.match(draftGetter, /FROM purchase_order_receipt_drafts/);
  assert.match(service, /missingQuantity: Number\(row\.missing_quantity \|\| 0\)/);
  assert.match(draftSaver, /INSERT INTO purchase_order_receipt_drafts/);
  assert.match(draftSaver, /selling_price/);
  assert.match(draftSaver, /valid non-negative selling price/);
  assert.match(draftSaver, /stock_condition/);
  assert.match(draftSaver, /"expired"/);
  assert.match(draftSaver, /stockCondition === "expired" && \(!expirationDate \|\| expirationDate >= localDateString\(\)\)/);
  assert.match(draftSaver, /stockCondition === "missing" \? "" : batch\.expirationDate/);
  assert.match(draftSaver, /unitCost: Math\.round\(unitCost \* 100\) \/ 100/);
  assert.match(draftSaver, /!item\.product_id && batches\.some\(function \(batch\) \{ return batch\.stockCondition !== "missing"; \}\)/);
  assert.match(draftSaver, /Combined received and missing quantity exceeds the remaining quantity/);
  assert.match(draftSaver, /Follow-up quantity exceeds the outstanding missing quantity/);
  assert.match(draftSaver, /resolves_missing/);
  assert.match(draftSaver, /purchase_order_items\.missing_quantity/);
  assert.match(draftSaver, /received_quantity[\s\S]*missing_quantity/);
  assert.doesNotMatch(draftSaver, /setStoreStock|recordInventoryBatch|stock_adjustments/);
  assert.match(api, /router\.get\("\/purchase-orders\/:id\/receipt-draft"/);
  assert.match(api, /router\.put\("\/purchase-orders\/:id\/receipt-draft\/items\/:itemId"/);
  assert.match(clientApi, /getPurchaseOrderReceiptDraft\(id\)/);
  assert.match(clientApi, /savePurchaseOrderReceiptDraft\(id, itemId, batches, sellingPrice\)/);
  assert.match(service, /DELETE FROM purchase_order_receipt_drafts WHERE purchase_order_id = \? AND purchase_order_item_id = \?/);
  assert.match(service, /if \(body\.useSavedDraft === true\)/);
  assert.match(service, /FROM purchase_order_receipt_drafts AS drafts/);
});

test("purchase order receipt endpoint validates batch quantities and records actual batch costs", function () {
  const service = read("backend/services/purchaseOrderService.js");
  const inventoryBatches = read("backend/services/inventoryBatchService.js");
  const receiveFunction = service.slice(
    service.indexOf("async function receivePurchaseOrder"),
    service.indexOf("async function cancelRemainingPurchaseOrderItems")
  );

  assert.match(receiveFunction, /Number\.isSafeInteger\(received\)/);
  assert.match(receiveFunction, /"expired"/);

  assert.match(receiveFunction, /stockCondition === "expired" && \(!expirationDate \|\| expirationDate >= localDateString\(\)\)/);
  assert.match(receiveFunction, /receivedQuantitiesById\.get\(itemId\)/);
  assert.match(receiveFunction, /missingQuantitiesById\.get\(itemId\)/);
  assert.match(receiveFunction, /Array\.isArray\(item\.batches\)/);
  assert.match(receiveFunction, /body\.useSavedDraft === true/);
  assert.match(receiveFunction, /if \(itemQuantity > maximumQuantity\)/);
  assert.match(receiveFunction, /Follow-up quantity exceeds the outstanding missing quantity/);
  assert.match(receiveFunction, /resolveMissingById/);
  assert.match(receiveFunction, /SET resolved_quantity = resolved_quantity \+ \?/);
  assert.match(receiveFunction, /missing_quantity = missing_quantity - \?/);
  assert.match(receiveFunction, /Follow-up delivery received; missing quantities updated/);
  assert.match(receiveFunction, /resolvedMissing: totalResolvedMissing/);
  assert.match(receiveFunction, /Combined received and missing quantity exceeds the remaining quantity/);
  assert.match(receiveFunction, /if \(received > 0 && !row\.product_id\)[\s\S]*Link .* to a product before receiving it so inventory stock and batches can be updated/);
  assert.doesNotMatch(receiveFunction, /row\.expiration_date && itemEntries\.some/);
  assert.match(receiveFunction, /SET missing_actual_cost = \?, missing_quantity = missing_quantity \+ \?/);
  assert.match(receiveFunction, /missing_actual_cost = \?, missing_quantity = missing_quantity \+ \?/);
  assert.match(receiveFunction, /INSERT INTO purchase_order_missing_reports/);
  assert.match(receiveFunction, /reported_by_user_id, reported_by_name/);
  assert.match(receiveFunction, /quantity - receivedQuantity - Number\(row\.missing_quantity \|\| 0\)/);
  assert.match(receiveFunction, /batch\.received \* unitCost/);
  assert.match(receiveFunction, /if \(stockCondition === "missing"\)/);
  assert.match(receiveFunction, /stockCondition === "missing" \? "" : batch\.expirationDate/);
  assert.match(receiveFunction, /itemEntries\.filter\(function \(batch\) \{ return batch\.stockCondition !== "missing"; \}\)/);
  assert.match(receiveFunction, /totalMissing/);
  assert.match(receiveFunction, /expirationDate: entry\.expirationDate \|\| row\.expiration_date \|\| null/);
  assert.match(receiveFunction, /entry\.unitCost === null \? Number\(row\.purchase_cost \|\| 0\) : entry\.unitCost/);
  assert.match(receiveFunction, /sellingPricesById\.set\(itemId, Math\.round\(sellingPrice \* 100\) \/ 100\)/);
  assert.match(receiveFunction, /setStoreSellingPrice\(connection, row\.product_id, order\.store_id, sellingPricesById\.get\(itemId\)\)/);
  assert.match(service, /COALESCE\(product_variants\.selling_price, branch_inventory\.price, products\.price\) AS selling_price/);
  assert.match(receiveFunction, /unitCost,\s*expirationDate: entry\.expirationDate/s);
  assert.match(receiveFunction, /stockCondition: entry\.stockCondition/);
  assert.match(receiveFunction, /itemEntries\.filter\(function \(batch\) \{ return batch\.stockCondition !== "missing"; \}\)[\s\S]*setVariantStoreStock\([\s\S]*setStoreStock\(connection, product, order\.store_id[\s\S]*stockCondition: entry\.stockCondition/);
  assert.match(inventoryBatches, /stock_condition, received_at/);
  assert.match(inventoryBatches, /\["sellable", "damaged", "expired"\]\.includes\(stockCondition\)/);
  assert.match(inventoryBatches, /if \(options\.sellableOnly\) \{\s*conditions\.push\("stock_condition = 'sellable'"\);\s*conditions\.push\("\(expiration_date IS NULL OR expiration_date >= CURRENT_DATE\)"\);/);
  assert.doesNotMatch(receiveFunction, /A purchase order item can only have one batch expiry/);
  assert.match(receiveFunction, /FOR UPDATE/);
  const detailsPages = [
    read("views/owner/inventory/purchase-order-details.html"),
    read("views/manager/inventory-management/purchase-order-details.html")
  ];
  detailsPages.forEach(function (page) {
    assert.match(page, /<td>\$\{Number\(item\.missingQuantity \|\| 0\)\}<\/td>/);
    assert.doesNotMatch(page, /missing-report-records|renderMissingReports|Records \(/);
    assert.match(page, /Batch expiry \(optional\)/);
    assert.doesNotMatch(page, /expiryInput\.required|expirationDate \? "required"/);
  });
});

test("receiving a variant purchase initializes inventory registration for the destination branch", function () {
  const service = read("backend/services/purchaseOrderService.js");
  const receiveFunction = service.slice(
    service.indexOf("async function receivePurchaseOrder"),
    service.indexOf("async function cancelRemainingPurchaseOrderItems")
  );
  const registration = receiveFunction.indexOf("INSERT IGNORE INTO product_variant_store_inventory");
  const stockLock = receiveFunction.indexOf("await lockVariantStock(connection, product, Number(row.variant_id), order.store_id)");

  assert.ok(registration >= 0);
  assert.ok(stockLock > registration);
  assert.match(receiveFunction, /SELECT id FROM product_variants[\s\S]*WHERE id = \? AND product_id = \? LIMIT 1 FOR UPDATE/);
  assert.match(receiveFunction, /VALUES \(\?, \?, 0, 1\)/);
});

test("purchase order schema initialization is single-flight and runs before acquiring transaction connections", function () {
  const schema = read("backend/services/databaseSchemaService.js");
  const service = read("backend/services/purchaseOrderService.js");

  [
    "ensureProductStoreAvailability",
    "ensureInventoryBatchTables",
    "ensureManualPurchaseTables",
    "ensureInventoryHistoryTable",
    "ensureStockAdjustmentsTable",
    "ensurePurchaseOrderTables"
  ].forEach(function (name) {
    assert.match(schema, new RegExp("const " + name + " = oncePerProcess\\("));
  });

  ["createPurchaseOrder", "updatePurchaseOrder", "receivePurchaseOrder"].forEach(function (name) {
    const start = service.indexOf("async function " + name + "(");
    const body = service.slice(start, service.indexOf("\nasync function ", start + 1));
    assert.ok(body.indexOf("await ensurePurchaseOrderTables();") < body.indexOf("await pool.getConnection();"));
  });

  const receiveStart = service.indexOf("async function receivePurchaseOrder(");
  const receiveEnd = service.indexOf("\nasync function ", receiveStart + 1);
  const receiveBody = service.slice(receiveStart, receiveEnd);
  assert.ok(receiveBody.indexOf("await ensureInventoryHistoryTable();") < receiveBody.indexOf("await pool.getConnection();"));
  assert.ok(receiveBody.indexOf("await ensureStockAdjustmentsTable();") < receiveBody.indexOf("await pool.getConnection();"));
  assert.ok(receiveBody.indexOf("await ensureInventoryBatches();") < receiveBody.indexOf("await pool.getConnection();"));
});

test("inventory batch backfill runs only once after successful initialization", function () {
  const service = read("backend/services/inventoryBatchService.js");
  const ensureFunction = service.slice(
    service.indexOf("function ensureInventoryBatches()"),
    service.indexOf("async function recordInventoryBatch")
  );

  assert.match(ensureFunction, /if \(!ensurePromise\)/);
  assert.match(ensureFunction, /ensureInventoryBatchTables\(\)\s*\.then\(function \(\)/);
  assert.match(ensureFunction, /pool\.execute\([\s\S]*SELECT inventory\.product_id/);
  assert.match(ensureFunction, /return ensurePromise;/);
  assert.match(ensureFunction, /ensurePromise = null;\s*throw error;/);
  assert.doesNotMatch(ensureFunction, /return ensurePromise\.then/);
});
