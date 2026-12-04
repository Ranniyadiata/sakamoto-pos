const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const stockFilter = require("../assets/js/product-list-stock-filter");
const valuationMath = require("../assets/js/inventory-valuation-math");

function read(relativePath) {
  return fs.readFileSync(path.join(__dirname, "..", relativePath), "utf8");
}

test("item list uses unexpired batch stock instead of a product's old expiry date", () => {
  const product = {
    expirationDate: "2026-01-01",
    trackStock: true,
    sellableInStock: 4,
    expiredInStock: 2,
    storeStocks: [{
      storeId: 1,
      inStock: 6,
      sellableStock: 4,
      expiredStock: 2,
      lowStock: 1
    }]
  };

  assert.equal(stockFilter.sellableQuantity(product, product.storeStocks[0], new Date("2026-10-28T00:00:00")), 4);
  assert.equal(stockFilter.status(product, "All Stores").label, "In Stock");
  assert.equal(stockFilter.status(product, 1).label, "In Stock");
});

test("item list marks a branch expired only when its remaining batches are expired", () => {
  const product = {
    expirationDate: "2027-01-01",
    trackStock: true,
    sellableInStock: 0,
    expiredInStock: 3,
    storeStocks: [{
      storeId: 1,
      inStock: 3,
      sellableStock: 0,
      expiredStock: 3,
      lowStock: 1
    }]
  };

  assert.equal(stockFilter.status(product, 1).label, "Expired - Not for Sale");
  assert.equal(stockFilter.matches(product, 1, "Expired - Not for Sale"), true);
});

test("item list expiry dates use the nearest remaining upcoming batch per branch", () => {
  const index = stockFilter.indexBatchExpiries([
    { productId: 7, storeId: 2, expirationDate: "2026-12-10", stock: 3 },
    { productId: 7, storeId: 2, expirationDate: "2026-11-05", stock: 1 },
    { productId: 7, storeId: 2, expirationDate: "2026-10-27", stock: 4 },
    { productId: 7, storeId: 3, expirationDate: "2026-09-10", stock: 1 },
    { productId: 7, storeId: 3, expirationDate: "2026-10-20", stock: 2 },
    { productId: 7, storeId: 4, expirationDate: "2026-11-01", stock: 0 },
    { productId: 7, storeId: 5, expirationDate: "invalid", stock: 1 }
  ], new Date(2026, 9, 28));

  assert.equal(stockFilter.batchExpiryDate(index, 7, 2), "2026-11-05");
  assert.equal(stockFilter.batchExpiryDate(index, 7, 3), "2026-10-20");
  assert.equal(stockFilter.batchExpiryDate(index, 7, 4), null);
  assert.equal(stockFilter.batchExpiryDate(index, 7, 5), null);
  assert.equal(stockFilter.batchExpiryDate(index, 8, 2), null);
});

test("valuation totals use remaining batch costs and exclude damaged batches from sellable stock", () => {
  const batches = [
    { stock: 2, unitCost: 5, stockCondition: "sellable" },
    { stock: 3, unitCost: 7, stockCondition: "sellable", expirationDate: "2026-12-01" },
    { stock: 1, unitCost: 9, stockCondition: "sellable", expirationDate: "2026-10-27" },
    { stock: 4, unitCost: 4, stockCondition: "damaged", expirationDate: "2026-12-01" }
  ];

  assert.equal(valuationMath.inventoryValue(batches, 12, 100), 56);
  assert.equal(valuationMath.inventoryValue([], 12, 100), 1200);
  assert.equal(valuationMath.inventoryValue(batches, 12, 100, true), null);
  assert.deepEqual(
    valuationMath.summarizeStock(batches, 12, "2026-10-28", "2027-01-28"),
    {
      sellableQuantity: 7,
      expiredQuantity: 1,
      damagedQuantity: 4,
      nearExpiryQuantity: 3
    }
  );
});

test("manual purchases and expiry actions are wired to per-batch data", () => {
  const schema = read("backend/services/databaseSchemaService.js");
  const ownerDesktopLayout = read("assets/js/owner-desktop-layout.js");
  const batches = read("backend/services/inventoryBatchService.js");
  const products = read("backend/services/productService.js");
  const manualService = read("backend/services/manualPurchaseService.js");
  const inventoryApi = read("backend/api/shared/inventoryManagementApi.js");
  const productStock = read("backend/services/productStockService.js");
  const manualPage = read("assets/js/manual-purchases-page.js");
  const alerts = read("backend/services/inventoryAlertService.js");
  const alertPage = read("assets/js/inventory-alerts-page.js");
  const adjustmentPage = read("assets/js/stock-adjustment-page.js");
  const valuationPage = read("assets/js/inventory-valuation-page.js");
  const valuationMath = read("assets/js/inventory-valuation-math.js");
  const api = read("assets/js/api.js");
  const createManualPurchase = manualService.slice(
    manualService.indexOf("async function createManualPurchase"),
    manualService.indexOf("async function listManualPurchases")
  );

  assert.match(schema, /CREATE TABLE IF NOT EXISTS inventory_batches/);
  assert.match(schema, /ALTER TABLE inventory_batches ADD COLUMN stock_condition/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS manual_purchases/);
  assert.match(batches, /expiration_date >= CURRENT_DATE/);
  assert.match(batches, /stock_condition = 'sellable'/);
  assert.match(batches, /\["sellable", "damaged", "expired"\]\.includes\(stockCondition\)/);
  assert.match(products, /batch\.stock_condition = 'expired'[\s\S]*batch\.stock_condition = 'sellable' AND batch\.expiration_date < CURRENT_DATE/);
  assert.match(manualService, /sourceType: "manual_purchase"/);
  assert.match(manualService, /stockCondition: batch\.stockCondition/);
  assert.match(manualService, /item\.batches\.some\(function \(batch\) \{ return !batch\.expirationDate; \}\)/);
  assert.match(manualService, /const receivedQuantity = item\.quantity/);
  assert.match(manualService, /stockAfter = Number\(\(stockBefore \+ receivedQuantity\)\.toFixed\(3\)\)/);
  assert.match(manualService, /selling_price, line_total/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS manual_purchase_receipt_drafts/);
  assert.match(manualService, /async function getManualPurchaseReceiptDraft/);
  assert.match(manualService, /async function saveManualPurchaseReceiptDraft/);
  assert.match(manualService, /INSERT INTO manual_purchase_receipt_drafts/);
  assert.match(manualService, /SELECT product_id, variant_id, quantity, expiration_date, unit_cost, selling_price, stock_condition\s+FROM manual_purchase_receipt_drafts/);
  assert.match(manualService, /normalized\.quantity > remainingQuantity/);
  assert.match(manualService, /DELETE FROM manual_purchase_receipt_drafts WHERE purchase_list_id = \? AND product_id = \? AND \(variant_id <=> \?\)/);
  assert.match(inventoryApi, /router\.get\("\/manual-purchase-lists\/:id\/receipt-draft"/);
  assert.match(inventoryApi, /router\.put\("\/manual-purchase-lists\/:id\/receipt-draft\/items\/:productId"/);
  assert.match(api, /getManualPurchaseReceiptDraft\(id\)/);
  assert.match(api, /saveManualPurchaseReceiptDraft\(id, productId, variantId, batches, sellingPrice\)/);
  assert.match(manualService, /setStoreSellingPrice\(connection, item\.productId, storeId, item\.sellingPrice\)/);
  assert.ok(createManualPurchase.indexOf("setStoreSellingPrice(connection, item.productId, storeId, item.sellingPrice)") <
    createManualPurchase.indexOf("await connection.commit()"));
  assert.match(manualService, /item\.selling_price/);
  assert.match(productStock, /async function setStoreSellingPrice\(connection, productId, storeId, sellingPrice\)/);
  assert.match(productStock, /UPDATE product_store_inventory SET price = \?/);
  assert.match(schema, /selling_price DECIMAL\(10,2\) DEFAULT NULL/);
  assert.match(schema, /ALTER TABLE manual_purchase_items ADD COLUMN selling_price/);
  assert.match(manualPage, /SakamotoReportDateRangePicker\.bind/);
  assert.match(manualPage, /manual-purchase-filters-bar\.owner-profile-toolbar-host[^"]*padding-top:8px!important/);
  assert.match(manualPage, /\.manual-purchases-page \.manual-purchase-status\{[^}]*border-radius:2px/);
  assert.match(manualPage, /\.owner-page\.owner-page\.owner-page \.manual-purchases-page \.manual-purchase-status,[\s\S]*?font-family:Arial,Helvetica,sans-serif!important;font-size:\.76rem!important;font-weight:600!important/);
  assert.match(ownerDesktopLayout, /po-page, \.manual-purchases-page/);
  assert.match(manualPage, /manual-purchase-store-filter/);
  assert.match(manualPage, /const matchesStore = !selectedStoreId/);
  assert.match(manualPage, /const matchesStart = !startDate/);
  assert.match(manualPage, /function purchaseItemRows\(\)/);
  assert.match(manualPage, /purchaseItemRows\(\)\.map/);
  assert.match(manualPage, /\[manual-purchase\] Unable to save purchase/);
  assert.match(manualPage, /isLinkedPurchaseRecord && error && error\.status === 409/);
  assert.match(manualPage, /This save did not add stock or change the price/);
  assert.match(manualPage, /View purchase list details/);
  assert.match(manualPage, /saveButton\.disabled = linkedPurchaseUnavailable/);
  assert.match(alerts, /WHERE b\.id = \? AND b\.product_id = \? AND b\.store_id = \?/);
  assert.match(alertPage, /getInventoryExpiryBatches/);
  assert.match(valuationPage, /Batch Expiry Details/);
  assert.match(valuationPage, /Restart the backend server, then reload this page/);
  assert.match(valuationPage, /Your session has expired\. Sign in again to view batch expiry details/);
  assert.match(valuationPage, /"Expired"/);
  assert.match(valuationPage, /near-expiry batches should also appear in Inventory Alerts/);
  assert.match(batches, /COALESCE\(suppliers\.name, po\.supplier_name, mp\.merchant_name\) AS source_name/);
  assert.match(batches, /LEFT JOIN suppliers\s+ON suppliers\.id = b\.supplier_id/);
  assert.match(batches, /receivedAt: row\.received_at/);
  assert.match(batches, /function listInventoryBatchesForValuation\(user\)/);
  assert.match(inventoryApi, /router\.get\("\/batches"/);
  assert.match(api, /getInventoryBatches\(\)/);
  assert.match(valuationMath, /quantityOf\(batch\) \* costOf\(batch\)/);
  assert.match(valuationMath, /condition === "damaged"/);
  assert.match(valuationMath, /nearExpiryQuantity \+= quantity/);
  assert.match(valuationPage, /SakamotoInventoryValuationMath\.inventoryValue/);
  assert.match(valuationPage, /totalValue === null \? "Unavailable"/);
  assert.match(valuationPage, /" · Damaged: " \+ formatStock\(damagedQuantity\)/);
  [
    "views/owner/inventory/inventory-valuation.html",
    "views/owner/inventory/inventory-valuation-details.html",
    "views/manager/inventory-management/Inventory-valuation.html",
    "views/manager/inventory-management/inventory-valuation-details.html"
  ].forEach(function (pagePath) {
    assert.match(read(pagePath), /inventory-valuation-math\.js/);
  });
  assert.doesNotMatch(adjustmentPage, /<option value="Manual Correction">/);
  assert.doesNotMatch(adjustmentPage, /<option value="System Correction">/);
});

test("valuation item details show live expiry status without mislabeling it as a movement", () => {
  const page = read("assets/js/inventory-valuation-page.js");
  const api = read("assets/js/api.js");
  const ownerDetails = read("views/owner/inventory/inventory-valuation-details.html");
  const managerDetails = read("views/manager/inventory-management/inventory-valuation-details.html");

  assert.match(page, /fragment\.appendChild\(expiryBatchSection\(product, batchData\)\)/);
  assert.match(page, /window\.SakamotoApi\.getInventoryBatches\(\)/);
  assert.match(page, /summaryCard\("On-Hand Stock", formatStock\(stock\), expirySummary\.stockNote\)/);
  assert.match(page, /"Sellable: " \+ formatStock\(sellableQuantity\)/);
  assert.match(page, /label: "Expired", note: "All on-hand stock is expired"/);
  assert.match(page, /label: "Mixed Stock", note: "Sellable and excluded batches remain"/);
  assert.match(page, /"Qty\. Remaining"/);
  assert.match(page, /label: "Damaged"/);
  assert.match(page, /"Batch Value"/);
  assert.match(page, /statusBadge\(status\.label, status\.className\)/);
  assert.match(page, /createInnerPagination\("batch"\)/);
  assert.match(page, /function renderBatchExpiryPage\(tbody, token\)/);
  assert.match(page, /batchRowsPerPage = 10/);
  assert.doesNotMatch(page, /Export to PDF|valuation-export-pdf|exportValuationTableToPdf|printWindow\.print\(\)/);
  assert.match(page, /Near-expiry window: " \+ batchData\.alertMonths \+ " months/);
  assert.match(api, /getInventoryBatches\(\)/);
  assert.match(ownerDetails, /inventory-valuation-page\.js/);
  assert.match(managerDetails, /inventory-valuation-page\.js/);
  assert.match(ownerDetails, /inventory-valuation-page\.js\?v=batch-usage-expiry-date-20261202-1/);
  assert.match(managerDetails, /inventory-valuation-page\.js\?v=batch-usage-expiry-date-20261202-1/);
});

test("valuation details show branch-scoped batch usage after batch expiry details", () => {
  const page = read("assets/js/inventory-valuation-page.js");
  const api = read("assets/js/api.js");
  const inventoryApi = read("backend/api/shared/inventoryManagementApi.js");
  const batchService = read("backend/services/inventoryBatchService.js");
  const expiryPosition = page.indexOf("fragment.appendChild(expiryBatchSection(product, batchData))");
  const usagePosition = page.indexOf("fragment.appendChild(await batchUsageSection(product, token))");

  assert.ok(expiryPosition >= 0);
  assert.ok(usagePosition > expiryPosition);
  assert.match(page, /"Batch Usage History"/);
  assert.match(page, /"Reference",\s*"Batch",\s*"Qty\. Remaining"/);
  assert.match(page, /"#" \+ \(batch\.batchId \|\| batch\.batch_id\)/);
  assert.match(page, /"Receipt #"/);
  assert.match(page, /"Expiry Date"/);
  assert.match(page, /"Selling Price"/);
  assert.match(page, /"Total Cost"/);
  assert.match(page, /Checkout uses FEFO: the sellable batch with the nearest expiry is used first/);
  assert.match(page, /window\.SakamotoApi\.getInventoryBatchUsage\(product\.id, selectedBranchId\)/);
  assert.match(page, /valuation-batch-usage \.valuation-inner-table/);
  assert.match(api, /getInventoryBatchUsage\(productId, storeId\)/);
  assert.match(inventoryApi, /router\.get\("\/batch-usage"/);
  assert.match(batchService, /async function listInventoryBatchUsageForValuation\(user, filters\)/);
  assert.match(batchService, /m\.movement_type IN \('sale', 'refund'\)/);
  assert.match(batchService, /b\.source_reference/);
  assert.match(batchService, /DATE_FORMAT\(b\.expiration_date, '%Y-%m-%d'\) AS expiration_date/);
  assert.match(batchService, /expirationDate: row\.expiration_date \|\| ""/);
  assert.match(batchService, /accessibleStoreIds\(user\)/);
});

test("manual purchase history has Add Stock and Purchase Orders-style search controls", () => {
  const page = read("assets/js/manual-purchases-page.js");
  const workspace = read("assets/js/role-workspace.js");
  const ownerPage = read("views/owner/purchasing/manual-purchase-history.html");
  const managerPage = read("views/manager/purchasing/manual-purchase-history.html");
  const ownerAddPage = read("views/owner/purchasing/manual-purchases.html");
  const managerAddPage = read("views/manager/purchasing/manual-purchases.html");
  const ownerNav = read("views/owner/assets/owner-nav.js");
  const managerNav = read("views/manager/assets/manager-nav.js");
  const ownerPickerPage = read("views/owner/purchasing/manual-purchase-create-list.html");
  const managerPickerPage = read("views/manager/purchasing/manual-purchase-create-list.html");
  const addStockPosition = page.indexOf('class="primary-button system-add-button add-stock-button"');
  const searchPosition = page.indexOf('id="manual-purchase-search"');

  assert.ok(addStockPosition >= 0);
  assert.ok(searchPosition > addStockPosition);
  assert.match(page, /class="panel manual-purchase-history-panel"/);
  assert.match(page, /isAddPage && !purchaseListId/);
  assert.match(page, /isLinkedPurchaseRecord = isAddPage && Boolean\(purchaseListId\)/);
  assert.match(page, /isLinkedPurchaseRecord \? '' : '<label class="manual-purchase-notes">Notes/);
  assert.match(page, /manual-purchase-record-save-row[\s\S]*data-receipt-item-count aria-live="polite"[\s\S]*data-save-purchase>Save Purchase<\/button>/);
  assert.match(page, /manual-purchase-record-save-row\{display:grid;grid-template-columns:minmax\(0,1fr\) auto minmax\(0,1fr\)/);
  assert.match(page, /manual-purchase-receipt-details-count\{grid-column:2;[^"]*text-align:center/);
  assert.doesNotMatch(page, /The current branch POS price is prefilled and editable\. It updates across this branch only after Save Purchase succeeds\./);
  assert.match(page, /function updateReceiptDetailsCount\(\)[\s\S]*item with receipt details[\s\S]*items with receipt details/);
  assert.match(page, /row\.dataset\.hasReceiptDetails = "true"/);
  assert.match(page, /updateReceiptDetailsCount\(\);/);
  assert.match(page, /isLinkedPurchaseRecord \? '' : '<div class="manual-purchase-actions">/);
  assert.match(page, /isLinkedPurchaseRecord \? '' : '<div class="manual-purchase-actions"><button class="secondary-button" type="button" data-reset-purchase>Clear<\/button>/);
  assert.match(page, /if \(resetPurchaseButton\) resetPurchaseButton\.addEventListener\("click", resetForm\)/);
  assert.match(page, /notes: form\.elements\.notes \? form\.elements\.notes\.value\.trim\(\) : ""/);
  assert.match(page, /document\.documentElement\.classList\.add\("manual-purchase-record-mode"\)/);
  assert.match(page, /isLinkedPurchaseRecord \? '' :\s*'<div class="history-filters manual-purchase-filters-bar">'/);
  assert.match(page, /isLinkedPurchaseRecord \? '' : '<button class="secondary-button" type="button" data-add-purchase-item>Add Item<\/button>'/);
  assert.match(page, /isLinkedPurchaseRecord \? '<th>Qty Remaining<\/th><th>Qty Purchased<\/th><th>Selling Price \(POS\)<\/th><th>Item Cost<\/th><th>Amount<\/th><th>Action<\/th>'/);
  assert.match(page, /manual-purchase-item-name"><strong>/);
  assert.match(page, /manual-purchase-store-display[\s\S]*data-linked-store-name[\s\S]*name="storeId" type="hidden"/);
  assert.match(page, /if \(!purchaseListId\) \{\s*storeSelect\.innerHTML/);
  assert.match(page, /form\.querySelector\("\[data-linked-store-name\]"\)\.textContent =/);
  assert.match(page, /<th>Qty Remaining<\/th><th>Qty Purchased<\/th><th>Selling Price \(POS\)<\/th><th>Item Cost<\/th><th>Amount<\/th><th>Action<\/th>/);
  assert.match(page, /<td class="manual-purchase-item-cost"><span data-unit-cost-display>—<\/span><input name="unitCost" type="hidden" value=""><\/td>/);
  assert.match(page, /activeRow\.querySelector\("\[data-unit-cost-display\]"\)\.textContent = formatPeso\(weightedUnitCost\)/);
  assert.match(page, /'<td data-line-total>₱0\.00<\/td>',\s*\(isLinkedPurchaseRecord\s*\?\s*'<td class="manual-purchase-batch-cell"><button class="manual-purchase-batch-action" type="button" data-edit-batches' \+ \(Number\(listItem\.remainingQuantity/);
  assert.match(page, /else if \(action && !action\.disabled\) action\.textContent = "Receive"/);
  assert.match(page, /<th>Qty Purchased<\/th>/);
  assert.match(page, /aria-label="Qty purchased"/);
  assert.match(page, /name="batchStockCondition" aria-label="Item condition"/);
  assert.match(page, /Choose Salable, Damaged, or Expired for each quantity/);
  assert.match(page, /item\.batches = Array\.isArray\(draft\.batches\) \? draft\.batches : \[\]/);
  assert.match(page, /isLinkedPurchaseRecord \? '<th>Qty Remaining<\/th><th>Qty Purchased<\/th><th>Selling Price \(POS\)<\/th><th>Item Cost<\/th><th>Amount<\/th><th>Action<\/th>'/);
  assert.match(page, /formatSuggestedSellingPrice\(product, form\.elements\.storeId\.value, variant\)/);
  assert.match(page, /function formatSuggestedSellingPrice\(product, storeId, variant\)/);
  assert.match(page, /itemSellingPriceSuggestion\(product, storeId, variant\)/);
  assert.match(page, /<td class="manual-purchase-purchased-quantity"><span data-purchased-quantity>—<\/span><input name="quantity" type="hidden" value=""><\/td>/);
  assert.match(page, /row\.querySelector\("\[data-purchased-quantity\]"\)\.textContent = "—"/);
  assert.match(page, /activeRow\.querySelector\("\[data-purchased-quantity\]"\)\.textContent = formatQuantity\(total\)/);
  assert.match(page, /Actual unit cost \(PHP\)/);
  assert.match(page, /name="productId" type="hidden" value=/);
  assert.match(page, /manual-purchase-item-name span\{color:#687280;font-size:\.82rem;font-weight:500\}/);
  assert.match(page, /if \(isLinkedPurchaseRecord\) return;\s*removeButton\.closest\("tr"\)\.remove\(\)/);
  assert.match(page, /const addPurchaseItemButton = page\.querySelector\("\[data-add-purchase-item\]"\);\s*if \(addPurchaseItemButton\) addPurchaseItemButton\.addEventListener/);
  assert.match(page, /const dateRange = isLinkedPurchaseRecord \? null/);
  assert.match(page, /if \(storeFilter\) \{\s*storeFilter\.innerHTML/);
  assert.match(page, /manual-purchase-record-mode/);
  assert.match(page, /manual-purchase-record-mode>\.manual-purchase-filters-bar\{display:none!important\}/);
  assert.match(page, /\.owner-page \.manual-purchases-page\.manual-purchase-record-mode,\.manager-page \.manual-purchases-page\.manual-purchase-record-mode\{margin-top:24px!important\}/);
  assert.match(page, /manual-purchase-record-mode\{margin-top:16px!important\}/);
  assert.match(page, /html\.manual-purchase-record-mode :is\(\.owner-notification-shell,\.owner-user-card,\.manager-notification-shell,\.manager-user-card\)/);
  assert.match(workspace, /const isManualPurchaseRecordRoute =[\s\S]*purchasing\/manual-purchases\.html[\s\S]*listId/);
  assert.match(workspace, /isManualPurchaseRecordRoute \|\|/);
  assert.match(page, /Recording " \+ list\.listNumber/);
  assert.match(page, /<h2>All Manual Purchases<\/h2><span class="table-count"/);
  assert.match(page, /<th>Purchase No\.<\/th><th>Date<\/th><th>Store<\/th><th>Grocery \/ Merchant<\/th><th>Receipt<\/th><th>Total<\/th><th>Recorded By<\/th><th>Status<\/th><\/tr><\/thead><tbody data-purchase-history/);
  assert.match(page, /<td>" \+ escapeHtml\(purchase\.createdBy \|\| "—"\) \+ "<\/td>" \+\s*'<td>' \+ renderPurchaseStatus\(purchase\)/);
  assert.match(page, /function formatPurchaseStatus\(status\)/);
  assert.match(page, /partially_purchased: "Partially Purchased"/);
  assert.match(page, /purchased: "Complete"/);
  assert.match(page, /function renderPurchaseStatus\(purchase\)/);
  assert.match(page, /function applyCompletedReturns\(history, claims\)/);
  assert.match(page, /claim\.sourceType !== "manual_purchase_batch" \|\| !claim\.responseCompletedAt/);
  assert.match(page, /claim\.status === "refunded"[\s\S]*claim\.status === "replaced"/);
  assert.match(page, /damagedQuantity: Math\.max\(0, Number\(purchase\.damagedQuantity \|\| 0\) - resolvedDamage\)/);
  assert.match(page, /expiredQuantity: Math\.max\(0, Number\(purchase\.expiredQuantity \|\| 0\) - resolvedExpiry\)/);
  assert.match(page, /getSupplierReturnClaims\(\)/);
  assert.match(page, /manual-purchase-status-return-review/);
  assert.match(page, /Damage: " \+ formatQuantity\(damagedQuantity\)/);
  assert.match(page, /Expired: " \+ formatQuantity\(expiredQuantity\)/);
  assert.doesNotMatch(page, /<th>Items<\/th>/);
  assert.match(page, /No matching manual purchases\.<\/td><\/tr>/);
  assert.match(page, /id="manual-purchase-search-field"/);
  assert.match(page, /href="manual-purchase-create-list\.html">Add Stock<\/a>/);
  assert.doesNotMatch(page, /planned-purchase-lists-panel|data-purchase-lists|<h2>Purchase Lists<\/h2>/);
  assert.match(page, /getManualPurchaseLists\(\)/);
  assert.match(page, /function combineHistoryEntries\(manualPurchases, purchaseLists\)/);
  assert.match(page, /manual-purchase-list-details\.html\?id=/);
  assert.match(page, /data-list-href=/);
  assert.match(page, /manual-purchase-list-details\.html\?groupId=/);
  assert.match(page, /historyBody\.querySelectorAll\("tr\[data-list-href\]"\)/);
  assert.match(page, /: purchase\.listId\s*\?\s*"manual-purchase-list-details\.html\?id="/);
  assert.doesNotMatch(page, /manual-purchase-detail-modal|openPurchaseDetails/);
  assert.match(page, /event\.key !== "Enter" && event\.key !== " "/);
  assert.match(page, /manual-purchase-history\.html/);
  assert.match(page, /manual-purchase-add-mode \.form-card[^"]*padding:16px;background:#fff;border:1px solid #d8dde3;border-radius:4px/);
  assert.match(page, /manual-purchase-add-mode \.manual-purchase-fields label[^"]*color:#444;font-size:\.82rem;font-weight:600/);
  assert.match(page, /manual-purchase-add-mode \.manual-purchase-items th[^"]*background:#fff1f2;color:#be123c/);
  assert.match(page, /manual-purchase-add-mode \.manual-purchase-actions \[data-save-purchase\][^"]*background:#20242a/);
  assert.match(page, /name="batchUnitCost" type="number"/);
  assert.match(page, /data-batch-planned-quantity/);
  assert.match(page, /data-batch-purchased-quantity/);
  assert.match(page, /data-batch-remaining-quantity/);
  assert.doesNotMatch(page, /No batches entered|with expiry|actual cost needed/);
  assert.doesNotMatch(page, /class="manual-purchase-total"|data-purchase-total/);
  assert.match(page, /data-batch-cost-difference/);
  assert.match(page, /data-fill-remaining/);
  assert.match(page, /weighted average unit cost/);
  assert.match(page, /<th>Qty Purchased<\/th><th>Item Condition<\/th><th>Expiry Date<\/th><th>POS Selling Price \(PHP\)<\/th><th>Actual Unit Cost \(PHP\)<\/th><th>Difference vs\. Plan<\/th><th>Action<\/th>/);
  assert.match(page, /<th>Selling Price \(POS\)<\/th>/);
  assert.match(page, /function itemCostSuggestion\(product, storeId\)/);
  assert.match(page, /function itemSellingPriceSuggestion\(product, storeId, variant\)/);
  assert.match(page, /product\.defaultPurchaseCost \?\? product\.default_purchase_cost/);
  assert.match(page, /Selling Price updates the POS price for this branch across its existing stock/);
  assert.match(page, /sellingPrice: Number\(row\.querySelector\('\[name="sellingPrice"\]'\)\.value\)/);
  assert.match(page, /name="modalSellingPrice" type="number" min="0"/);
  assert.match(page, /batchDraftRows\.querySelectorAll\('\[name="modalSellingPrice"\]'\)\.forEach/);
  assert.match(page, /await window\.SakamotoApi\.saveManualPurchaseReceiptDraft\(/);
  assert.match(page, /getManualPurchaseReceiptDraft\(purchaseListId\)/);
  assert.match(page, /draftsByProductId\.get\(Number\(item\.productId\)\)/);
  assert.match(page, /input\.value = event\.target\.value/);
  assert.match(page, /batchDraftSummary\.textContent = "Total purchased: "/);
  assert.doesNotMatch(page, /Current branch price is prefilled\. The new price applies across this branch only after the purchase is successfully saved\./);
  assert.doesNotMatch(page, /batchModal\.querySelector\("\[data-batch-weighted-cost\]"\)/);
  assert.doesNotMatch(page, /conditionHeading|sellingPriceHeading|insertBefore\(conditionHeading|appendChild\(sellingPriceHeading/);
  const batchRowBuilder = page.slice(page.indexOf("function addBatchDraftRow"), page.indexOf("function updateBatchDraftTotal"));
  const batchCellMarkers = [
    'name="batchQuantity"',
    'name="batchStockCondition"',
    'name="batchExpirationDate"',
    'name="modalSellingPrice"',
    'name="batchUnitCost"',
    "data-batch-cost-difference",
    "data-remove-batch-row"
  ];
  const batchCellPositions = batchCellMarkers.map(function (marker) { return batchRowBuilder.indexOf(marker); });
  assert.ok(batchCellPositions.every(function (position, index) {
    return position >= 0 && (index === 0 || position > batchCellPositions[index - 1]);
  }));
  assert.match(page, /batchDraftRows\.querySelector\('\[name="modalSellingPrice"\]'\)\?\.value \|\| activeBatchItemRow\.querySelector\('\[name="sellingPrice"\]'\)\.value/);
  assert.doesNotMatch(page, /alignBatchSellingPriceField|batchSellingPriceField/);
  assert.doesNotMatch(page, /createElement\("tfoot"\)/);
  assert.doesNotMatch(page, /manual-purchase-batch-footer-summary"\)\.before\(sellingPriceField\)/);
  assert.match(page, /activeRow\.querySelector\('\[name="sellingPrice"\]'\)\.value = sellingPrice\.toFixed\(2\)/);
  assert.doesNotMatch(page, /The current branch POS price is prefilled and editable/);
  assert.match(page, /Current branch price: " \+ formatPeso\(sellingPriceSuggestion\) \+ " \(editable\)/);
  assert.match(page, /costInput\.value = costSuggestion === null \? "" : costSuggestion\.toFixed\(2\)/);
  assert.match(page, /Suggested: " \+ formatPeso\(costSuggestion\) \+ " \(editable\)/);
  assert.match(page, /unitCost: Number\(row\.querySelector\('\[name="unitCost"\]'\)\.value\)/);
  assert.match(ownerAddPage, /<title>Add Stock \| Sakamoto<\/title>/);
  assert.match(managerAddPage, /<title>Add Stock \| Sakamoto<\/title>/);
  assert.match(page, /Purchase details/);
  assert.match(page, /data-add-batch-row/);
  assert.match(page, /data-save-batch-draft/);
  assert.match(page, /Batch quantities, conditions, and expiry dates are saved with the purchase/);
  assert.match(page, /manual-purchase-batch-dialog\{[^"]*width:min\(820px,calc\(100vw - 32px\)\)/);
  assert.match(page, /manual-purchase-batch-table-wrap\{[^"]*overflow-x:auto/);
  assert.match(page, /manual-purchase-batch-table\{width:100%;min-width:980px/);
  assert.match(page, /activeRow\.querySelector\('\[name="unitCost"\]'\)\.value = weightedUnitCost\.toFixed\(2\)/);
  assert.match(page, /function saveBatchDraft\(\)/);
  assert.match(page, /activeRow\.querySelector\('\[name="quantity"\]'\)\.value = String\(total\)/);
  assert.match(page, /<small class="manual-purchase-batch-summary" data-batch-summary><\/small>/);
  assert.match(page, /total > 0 \? formatQuantity\(total\) \+ " pcs in draft" : ""/);
  assert.match(page, /if \(action && total > 0\) action\.textContent = "Edit receipt"/);
  assert.match(page, /function closeBatchModal\(\)/);
  assert.match(ownerAddPage, /manual-purchases-page\.js\?v=59/);
  assert.match(managerAddPage, /manual-purchases-page\.js\?v=59/);
  assert.match(ownerAddPage, /role-workspace\.js\?v=manual-purchase-record-profile-1/);
  assert.match(managerAddPage, /role-workspace\.js\?v=manual-purchase-record-profile-1/);
  assert.match(ownerPage, /manual-purchases-page\.js\?v=50/);
  assert.match(managerPage, /manual-purchases-page\.js\?v=50/);
  assert.match(ownerPage, /owner-nav\.js\?manual-purchases=4/);
  assert.match(managerPage, /manager-nav\.js\?manual-purchases=4/);
  assert.match(ownerNav, /purchasing\/manual-purchase-history\.html/);
  assert.match(managerNav, /purchasing\/manual-purchase-history\.html/);
  assert.match(ownerNav, /purchasing\/manual-purchase-create-list\.html/);
  assert.match(managerNav, /purchasing\/manual-purchase-create-list\.html/);
  assert.match(ownerPickerPage, /data-owner-layout/);
  assert.match(managerPickerPage, /data-manager-layout/);
  assert.match(ownerPickerPage, /manual-purchase-list-picker\.js\?v=\d+/);
  assert.match(managerPickerPage, /manual-purchase-list-picker\.js\?v=\d+/);
  assert.match(read("views/owner/inventory/manual-purchase-history.html"), /url=\.\.\/purchasing\/manual-purchase-history\.html/);
  assert.match(read("views/manager/inventory-management/manual-purchase-history.html"), /url=\.\.\/purchasing\/manual-purchase-history\.html/);
  assert.match(read("views/owner/inventory/manual-purchases.html"), /url=\.\.\/purchasing\/manual-purchases\.html/);
  assert.match(read("views/manager/inventory-management/manual-purchases.html"), /url=\.\.\/purchasing\/manual-purchases\.html/);
  assert.match(ownerPage, /data-owner-layout data-profile-toolbar-desktop-device="true"/);
  assert.match(ownerPage, /workspace-tablet-toolbar-layout\.js/);
  assert.match(ownerPage, /owner-desktop-layout\.js/);
  assert.match(managerPage, /data-manager-layout data-profile-toolbar-desktop-device="true"/);
  assert.match(managerPage, /workspace-tablet-toolbar-layout\.js/);
  assert.match(page, /manual-purchases-date/);
  assert.match(page, /manual-purchase-store-filter/);
  assert.match(page, /const matchesStore = !selectedStoreId/);
  assert.match(page, /const matchesStart = !startDate/);
  assert.match(page, /<form class="manual-purchase-form"'\s*\+\s*\(isAddPage \? '' : ' hidden'\)/);
  assert.match(page, /searchInput\.addEventListener\("input"/);
  assert.match(page, /width:320px!important/);
  assert.match(page, /class="table-footer"><div class="pager"/);
  assert.match(page, /class="rows-select"/);
  assert.match(page, /width:220px/);
});

test("manual purchase list query avoids reserved GROUPS alias in TiDB", () => {
  const listService = read("backend/services/manualPurchaseListService.js");
  const listQueryStart = listService.indexOf("SELECT plans.*, purchase_groups.group_number");
  const listQueryEnd = listService.indexOf("LIMIT 1`", listQueryStart);
  const listQuery = listService.slice(listQueryStart, listQueryEnd);

  assert.match(listQuery, /manual_purchase_list_groups AS purchase_groups/);
  assert.doesNotMatch(listQuery, /\bAS groups\b|\bgroups\.group_number/);
});

test("manual purchase item suggestions include editable registered unit cost", () => {
  const picker = read("assets/js/manual-purchase-list-picker.js");
  const listService = read("backend/services/manualPurchaseListService.js");
  const manualService = read("backend/services/manualPurchaseService.js");
  const purchaseApi = read("backend/api/shared/inventoryManagementApi.js");
  const schema = read("backend/services/databaseSchemaService.js");
  const browserApi = read("assets/js/api.js");
  const listDetails = read("assets/js/manual-purchase-lists-page.js");
  const ownerListDetailsPage = read("views/owner/purchasing/manual-purchase-list-details.html");
  const managerListDetailsPage = read("views/manager/purchasing/manual-purchase-list-details.html");
  const purchasePage = read("assets/js/manual-purchases-page.js");
  const ownerPickerPage = read("views/owner/purchasing/manual-purchase-create-list.html");
  const managerPickerPage = read("views/manager/purchasing/manual-purchase-create-list.html");
  const ownerItemList = read("views/owner/product/item-list.html");
  const managerItemList = read("views/manager/product/Item-list.html");

  assert.match(picker, /manual-purchase-create-list\\\.html/);
  assert.doesNotMatch(picker, /params\.get\("mode"\)/);
  assert.match(ownerPickerPage, /manual-purchase-list-picker\.js/);
  assert.match(managerPickerPage, /manual-purchase-list-picker\.js/);
  assert.doesNotMatch(ownerItemList, /manual-purchase-list-picker\.js|mode\) === "manual-purchase-list"/);
  assert.doesNotMatch(managerItemList, /manual-purchase-list-picker\.js|mode\) === "manual-purchase-list"/);
  assert.match(listDetails, /manual-purchase-create-list\.html\?editListId=/);
  assert.match(picker, /<th>Qty to Buy<\/th>/);
  assert.match(picker, /const quantity = saved \? saved\.quantity : "";/);
  assert.match(picker, /aria-label="Quantity to buy for /);
  assert.doesNotMatch(picker, /Suggested Quantity|Suggested: " \+ escapeHtml\(suggested\)/);
  assert.match(picker, /function suggestedUnitCost\(product, storeId, variant\)/);
  assert.match(picker, /data-planned-cost type="number"/);
  assert.match(picker, /Suggested: " \+ escapeHtml\(formatPeso\(costSuggestion\)\) \+ " \(editable\)/);
  assert.match(picker, /const unitCost = costInput\.value\.trim\(\) === "" \? null : Number\(costInput\.value\)/);
  assert.match(picker, /product\.defaultPurchaseCost \?\? product\.default_purchase_cost/);
  assert.match(listService, /item\.unitCost/);
  assert.match(listService, /variant_id, item_name, quantity, unit_cost, selling_price,[\s\S]*VALUES \(\?, \?, \?, \?, \?, \?, NULL, \?/);
  assert.match(listService, /unitCost: Number\(item\.unit_cost\)/);
  assert.match(listDetails, /<span>Total Qty to Buy<\/span>/);
  assert.match(listDetails, /aria-label="Purchase list summary"/);
  assert.match(listDetails, /data-summary-items/);
  assert.match(listDetails, /data-summary-quantity/);
  assert.match(listDetails, /data-summary-cost/);
  assert.match(listDetails, /Estimated Planned Cost/);
  assert.match(listDetails, /Number\(item\.plannedQuantity \|\| 0\) \* Number\(item\.unitCost \|\| 0\)/);
  assert.match(listDetails, /<th>Item<\/th><th>Final Qty Purchased<\/th><th>Sellable Purchase Qty<\/th><th>Damaged Qty<\/th><th>Expired Qty<\/th><th>Planned Qty to Buy<\/th><th>Initial Unit Cost<\/th><th>Actual Unit Cost<\/th><th>Amount<\/th><th>Final Amount<\/th>/);
  assert.match(listDetails, /<th>Final Qty Purchased<\/th><th>Sellable Purchase Qty<\/th><th>Damaged Qty<\/th><th>Expired Qty<\/th>/);
  assert.doesNotMatch(listDetails, /Current Stock/);
  assert.match(listDetails, /formatQuantity\(item\.actualQuantity\)/);
  assert.match(listDetails, /status === "partially_purchased" \? "Partially Purchased"/);
  assert.match(listDetails, /status === "purchased" \|\| status === "completed" \? "Complete"/);
  assert.match(listDetails, /branchStatus === "purchased" \|\| branchStatus === "completed"[\s\S]*"Complete"/);
  assert.match(listDetails, /status === "planned" \|\| status === "partially_purchased" \|\| hasRemainingQuantity\(list\)/);
  assert.match(listDetails, /const hasRemainingQuantity = function \(branchList\)/);
  assert.match(listDetails, /Record Remaining Purchase/);
  assert.match(listDetails, /const hasPriorPurchase = function \(branchList\)/);
  assert.doesNotMatch(listDetails, /<th>Suggested<\/th>/);
  assert.match(listDetails, /<th>Initial Unit Cost<\/th>/);
  assert.doesNotMatch(listDetails, /<th>Reorder At<\/th>|<th>Optimal Stock<\/th>/);
  assert.match(listDetails, /<th>Planned Qty to Buy<\/th><th>Initial Unit Cost<\/th><th>Actual Unit Cost<\/th><th>Amount<\/th><th>Final Amount<\/th>/);
  assert.match(listDetails, /const sellableQuantity = Math\.max\(0,[\s\S]*Number\(item\.actualQuantity \|\| 0\) -[\s\S]*Number\(item\.damagedQuantity \|\| 0\) -[\s\S]*Number\(item\.expiredQuantity \|\| 0\)/);
  assert.match(listDetails, /Initial Planned Cost/);
  assert.match(listDetails, /Final Purchase Cost/);
  assert.match(listDetails, /Sellable Items Value/);
  assert.match(listDetails, /Damaged Items Value/);
  assert.match(listDetails, /Expired Items Value/);
  assert.match(listDetails, /Returned to Local Grocery/);
  assert.match(listDetails, /Total Exception Items Value/);
  assert.match(listDetails, /Total Physical Items Purchased/);
  assert.match(listDetails, /Total Purchase Value/);
  assert.match(listDetails, /Damaged Items Value" \+ formatRefundStatus\(summary\.damagedRefundAmount\)/);
  assert.match(listDetails, /Expired Items Value" \+ formatRefundStatus\(summary\.expiredRefundAmount\)/);
  assert.match(listDetails, /function formatRefundStatus\(amount\)/);
  assert.match(listDetails, /\[Refunded: ' \+ escapeHtml\(formatPeso\(refundAmount\)\)/);
  assert.match(listDetails, /manual-list-refund-status/);
  assert.match(listDetails, /Initial Planned Cost[\s\S]*Final Purchase Cost[\s\S]*Sellable Items Value[\s\S]*Damaged Items Value[\s\S]*Expired Items Value[\s\S]*Returned to Local Grocery[\s\S]*Total Exception Items Value[\s\S]*Total Physical Items Purchased[\s\S]*Total Purchase Value/);
  assert.match(listDetails, /formatOptionalPeso\(summary\.initialPlannedCost\)/);
  assert.match(listService, /claims\.status = 'returned'[\s\S]*claims\.status IN \('refunded', 'replaced'\)[\s\S]*claims\.response_completed_at IS NOT NULL/);
  assert.match(listService, /lists\.reduce\(function \(total, list\) \{\s*return total \+ Number\(list\.returnedToLocalGroceryQuantity \|\| 0\);/);
  assert.match(listService, /actualQuantity - damagedQuantity - expiredQuantity/);
  assert.match(listService, /totals\.totalPurchaseValue = Math\.max\(0,[\s\S]*totals\.finalPurchaseCost - totals\.totalRefundAmount/);
  assert.match(listService, /claims\.status = 'refunded'[\s\S]*claims\.response_completed_at IS NOT NULL[\s\S]*claims\.refund_amount IS NOT NULL/);
  assert.match(listDetails, /formatPeso\(Number\(item\.plannedQuantity \|\| 0\) \* Number\(item\.unitCost \|\| 0\)\)/);
  assert.match(listDetails, /item\.actualAmount === null \|\| item\.actualAmount === undefined/);
  assert.doesNotMatch(listDetails, /<th>Actual Price<\/th>|<th>Initial Amount<\/th>|<th>Qty to Buy<\/th>|<th>Damage<\/th>/);
  assert.match(listDetails, /role="menu" aria-label="More purchase list actions"[\s\S]*data-download-pdf role="menuitem">Save as PDF/);
  assert.match(listDetails, /downloadManualPurchaseListPdf\(listId\)/);
  assert.match(ownerListDetailsPage, /manual-purchase-lists-page\.js\?v=31/);
  assert.match(managerListDetailsPage, /manual-purchase-lists-page\.js\?v=31/);
  assert.match(picker, /<option value="all">All Stores<\/option>/);
  assert.match(picker, /function isGroupedPlan\(\)[\s\S]*storeSelect\.value === "all"/);
  assert.match(picker, /data-branch-options/);
  assert.match(picker, /if \(isGroupedPlan\(\)\) \{[\s\S]*selectedIds[\s\S]*return stores\.filter/);
  assert.match(picker, /const groupedProducts = new Map\(\)/);
  assert.match(picker, /branchCells\.map\(function \(cell\) \{ return cell\.name; \}\)/);
  assert.match(picker, /branchCells\.map\(function \(cell\) \{ return cell\.stock; \}\)/);
  assert.match(picker, /data-planned-cost type="number"[\s\S]*shared across all stores/);
  assert.match(picker, /<th>Action<\/th>/);
  assert.match(picker, /data-remove-product=/);
  assert.match(picker, /removedProductIds\.add\(productId\)/);
  assert.doesNotMatch(picker, /Planning scope|data-group-mode/);
  assert.match(picker, /createGroupedManualPurchaseList/);
  assert.match(picker, /manual-purchase-list-details\.html\?groupId=/);
  assert.match(listService, /function normalizeGroupedAllocations/);
  assert.match(listService, /async function createGroupedManualPurchaseList/);
  assert.match(listService, /manual_purchase_list_groups/);
  assert.match(listService, /async function getManualPurchaseListGroup/);
  assert.match(listService, /assertStoreAccess\(user, allocation\.storeId\)/);
  assert.match(purchaseApi, /router\.post\("\/manual-purchase-list-groups"/);
  assert.match(purchaseApi, /router\.get\("\/manual-purchase-list-groups\/:id"/);
  assert.match(browserApi, /getManualPurchaseListGroup\(id\)/);
  assert.match(browserApi, /createGroupedManualPurchaseList\(group\)/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS manual_purchase_list_groups/);
  assert.match(schema, /ADD COLUMN group_id INT UNSIGNED DEFAULT NULL/);
  assert.match(schema, /partially_purchased/);
  assert.match(schema, /ADD COLUMN purchase_list_id INT UNSIGNED DEFAULT NULL/);
  assert.match(listDetails, /Grouped Purchase Plan/);
  assert.match(listDetails, /Branch Plans/);
  assert.match(listDetails, /data-grouped-list/);
  assert.match(listDetails, /item\.actualUnitCost === null \|\| item\.actualUnitCost === undefined/);
  assert.match(picker, /data-picker-add-item disabled>Add Item/);
  assert.match(picker, /function openAddItemModal\(\)/);
  assert.match(picker, /function addSelectedItem\(\)/);
  assert.match(picker, /addedProductIds\.add\(identity\)/);
  assert.match(picker, /Item added\. Enter its quantity to buy and unit cost\./);
  assert.match(listService, /actualUnitCost: actualPurchaseByItem\.has\(key\)/);
  assert.match(listService, /actualAmount: actualPurchaseByItem\.has\(key\)/);
  assert.match(listService, /actualQuantity,[\s\S]*damagedQuantity:[\s\S]*expiredQuantity:[\s\S]*remainingQuantity: Math\.max\(0, plannedQuantity - actualQuantity\)/);
  assert.match(listService, /WHERE actual\.purchase_list_id = \? OR actual\.id = \?/);
  assert.match(manualService, /allPlannedItemsPurchased[\s\S]*"purchased" : "partially_purchased"/);
  assert.match(manualService, /list\.status === "purchased" && hasRemainingPlannedQuantity/);
  assert.match(manualService, /purchase_list_id\)/);
  assert.match(manualService, /COALESCE\([\s\S]*manual_purchases\.purchase_list_id[\s\S]*plans\.actual_purchase_id = manual_purchases\.id[\s\S]*manual_purchases\.id\s*\)\s*AS details_list_id/);
  assert.match(manualService, /listId: Number\(purchase\.details_list_id\)/);
  assert.match(manualService, /batches\.stock_condition = 'damaged'[\s\S]*batches\.stock_condition = 'expired'/);
  assert.match(manualService, /damagedQuantity: batchConditions\.damagedQuantity/);
  assert.match(manualService, /expiredQuantity: batchConditions\.expiredQuantity/);
  assert.match(listService, /plans\.status IN \('planned', 'partially_purchased', 'purchased', 'completed'\)/);
  assert.match(listService, /batches\.stock_condition/);
  assert.match(listService, /batches\.id = actual_items\.inventory_batch_id[\s\S]*batches\.source_reference = actual\.purchase_number/);
  assert.match(listService, /damagedQuantity:\s*Number\(actualConditions && actualConditions\.damagedQuantity \|\| 0\)/);
  assert.match(listService, /expiredQuantity:\s*Number\(actualConditions && actualConditions\.expiredQuantity \|\| 0\)/);
  assert.match(listDetails, /item\.damagedQuantity/);
  assert.match(listDetails, /item\.expiredQuantity/);
  assert.doesNotMatch(listService, /cancelManualPurchaseList|status = 'cancelled'/);
  assert.doesNotMatch(read("backend/api/shared/inventoryManagementApi.js"), /manual-purchase-lists\/:id\/cancel|cancelManualPurchaseList/);
  assert.doesNotMatch(read("assets/js/api.js"), /cancelManualPurchaseList/);
  assert.match(purchasePage, /\.filter\(function \(item\) \{\s*return !isLinkedPurchaseRecord \|\| item\.quantity > 0;/);
  assert.match(purchasePage, /Number\(item\.remainingQuantity \|\| 0\) <= 0/);
  assert.match(purchasePage, /Batch details are saved as drafts; stock and POS prices update only after you save the purchase/);
  assert.match(purchasePage, /const canRecordPurchase = list &&[\s\S]*"purchased"\]\.includes\(list\.status\)[\s\S]*list\.status !== "purchased" \|\| hasRemainingQuantity/);
  assert.match(purchasePage, /if \(isLinkedPurchaseRecord\) \{\s*itemBody\.innerHTML = '<tr><td colspan="7">/);
  assert.match(ownerListDetailsPage, /manual-purchase-lists-page\.js\?v=31/);
  assert.match(managerListDetailsPage, /manual-purchase-lists-page\.js\?v=31/);
  assert.match(purchasePage, /purchaseListId && costInput\.dataset\.userEdited !== "true"\)[\s\S]*costInput\.value = ""/);
  assert.match(purchasePage, /row\.querySelector\('\[name="unitCost"\]'\)\.value = ""/);
  assert.match(purchasePage, /Enter the actual unit cost paid/);
});

test("manual purchase history preserves the calendar date returned by MySQL", async () => {
  const pool = require("../backend/config/database");
  const schema = require("../backend/services/databaseSchemaService");
  const originalEnsure = schema.ensureManualPurchaseTables;
  const originalEnsureLists = schema.ensureManualPurchaseListTables;
  const originalQuery = pool.query;
  schema.ensureManualPurchaseTables = async function () {};
  schema.ensureManualPurchaseListTables = async function () {};
  pool.query = async function (sql) {
    if (sql.includes("batches.stock_condition")) {
      return [[{
        manual_purchase_id: 2,
        damaged_quantity: 2,
        expired_quantity: 1
      }]];
    }
    if (sql.includes("FROM manual_purchases")) {
      return [[{
        id: 2,
        purchase_number: "MP-20261028-000002",
        store_id: 2,
        store_name: "Main branch",
        purchase_date: new Date("2026-10-27T16:00:00.000Z"),
        merchant_name: "Grocery",
        subtotal: 1000,
        item_count: 1,
        total_quantity: 50
      }]];
    }
    return [[]];
  };

  try {
    const { listManualPurchases } = require("../backend/services/manualPurchaseService");
    const purchases = await listManualPurchases(null);
    assert.equal(purchases[0].purchaseDate, "2026-10-28");
    assert.equal(purchases[0].damagedQuantity, 2);
    assert.equal(purchases[0].expiredQuantity, 1);
  } finally {
    schema.ensureManualPurchaseTables = originalEnsure;
    schema.ensureManualPurchaseListTables = originalEnsureLists;
    pool.query = originalQuery;
  }
});

test("manual purchase list shows actual unit cost only after recording", async () => {
  const pool = require("../backend/config/database");
  const schema = require("../backend/services/databaseSchemaService");
  const originalEnsure = schema.ensureManualPurchaseTables;
  const originalEnsureLists = schema.ensureManualPurchaseListTables;
  const originalEnsureClaims = schema.ensureSupplierReturnClaimTables;
  const originalQuery = pool.query;
  const originalExecute = pool.execute;
  const PDFDocument = require("pdfkit");
  const originalPdfText = PDFDocument.prototype.text;
  let actualPurchaseRecorded = false;
  let directCompletedPurchase = false;
  schema.ensureManualPurchaseTables = async function () {};
  schema.ensureManualPurchaseListTables = async function () {};
  schema.ensureSupplierReturnClaimTables = async function () {};
  pool.query = async function () {
    return [[{
      id: 3,
      purchase_number: "MPL-20261031-000003",
      store_id: 2,
      store_name: "Main branch",
      status: directCompletedPurchase ? "completed" : actualPurchaseRecorded ? "purchased" : "planned",
      created_at: new Date("2026-10-31T12:00:00.000Z"),
      actual_purchase_id: actualPurchaseRecorded && !directCompletedPurchase ? 4 : null,
      actual_purchase_number: actualPurchaseRecorded ? "MP-20261031-000004" : null
    }]];
  };
  pool.execute = async function (sql) {
    if (sql.includes("WHERE items.manual_purchase_id = ?") && sql.includes("current_stock")) {
      return [[
        { product_id: 10, variant_id: 41, variant_name: "Large", item_name: "Product A", quantity: 5, unit_cost: 20, current_stock: 2, reorder_point: 3, optimal_stock: 10 },
        { product_id: 11, item_name: "Product B", quantity: 2, unit_cost: 12, current_stock: 1, reorder_point: 2, optimal_stock: 5 }
      ]];
    }
    if (sql.includes("batches.stock_condition")) {
      return actualPurchaseRecorded
        ? [[
            { product_id: 10, variant_id: 41, stock_condition: "damaged", quantity: 1 },
            { product_id: 10, variant_id: 41, stock_condition: "expired", quantity: 2 }
          ]]
        : [[]];
    }
    if (sql.includes("FROM supplier_return_claims AS claims")) {
      return actualPurchaseRecorded
        ? [[
            { issue_type: "damaged", returned_quantity: 1, refunded_amount: 25 },
            { issue_type: "expired", returned_quantity: 1, refunded_amount: 15 }
          ]]
        : [[]];
    }
    return [[
      { product_id: 10, variant_id: 41, quantity: 2, unit_cost: 25 },
      { product_id: 10, variant_id: 41, quantity: 3, unit_cost: 30 }
    ]];
  };

  try {
    const { getManualPurchaseList } = require("../backend/services/manualPurchaseListService");
    const plannedList = await getManualPurchaseList(3, null);
    assert.equal(plannedList.items[0].variantName, "Large");
    assert.equal(plannedList.items[0].actualQuantity, 0);
    assert.equal(plannedList.items[0].remainingQuantity, 5);
    assert.equal(plannedList.items[0].actualUnitCost, null);
    assert.equal(plannedList.items[0].actualAmount, null);
    assert.equal(plannedList.items[1].actualUnitCost, null);
    assert.equal(plannedList.items[1].actualAmount, null);

    actualPurchaseRecorded = true;
    const purchasedList = await getManualPurchaseList(3, null);
    assert.equal(purchasedList.status, "partially_purchased");
    assert.equal(purchasedList.items[0].actualQuantity, 5);
    assert.equal(purchasedList.items[0].remainingQuantity, 0);
    assert.equal(purchasedList.items[1].actualQuantity, 0);
    assert.equal(purchasedList.items[1].remainingQuantity, 2);
    assert.equal(purchasedList.items[0].actualUnitCost, 28);
    assert.equal(purchasedList.items[0].actualAmount, 140);
    assert.equal(purchasedList.returnedToLocalGroceryQuantity, 2);
    assert.equal(purchasedList.receiptSummary.damagedRefundAmount, 25);
    assert.equal(purchasedList.receiptSummary.expiredRefundAmount, 15);
    assert.equal(purchasedList.receiptSummary.totalRefundAmount, 40);
    assert.equal(purchasedList.receiptSummary.totalPurchaseValue, 100);
    assert.equal(purchasedList.items[0].damagedQuantity, 1);
    assert.equal(purchasedList.items[0].expiredQuantity, 2);
    assert.equal(purchasedList.items[1].actualUnitCost, null);
    assert.equal(purchasedList.items[1].actualAmount, null);

    directCompletedPurchase = true;
    const completedPurchase = await getManualPurchaseList(3, null);
    assert.equal(completedPurchase.items[0].actualQuantity, 5);
    assert.equal(completedPurchase.items[0].actualAmount, 140);
    assert.equal(completedPurchase.totalActualQuantity, 5);
    assert.equal(completedPurchase.receiptSummary.initialPlannedCost, null);
    assert.equal(completedPurchase.receiptSummary.totalPurchaseValue, 100);

    const pdfText = [];
    PDFDocument.prototype.text = function (text) {
      if (typeof text === "string") pdfText.push(text);
      return originalPdfText.apply(this, arguments);
    };
    const pdf = await require("../backend/services/manualPurchaseListService")
      .downloadManualPurchaseListPdf(3, null);
    assert.equal(pdf.mimeType, "application/pdf");
    assert.equal(pdf.buffer.subarray(0, 4).toString(), "%PDF");
    assert.ok(pdfText.includes("ACTUAL PRICE"));
    assert.ok(pdfText.includes("INITIAL AMOUNT"));
    assert.ok(pdfText.includes("FINAL AMOUNT"));
    assert.ok(pdfText.includes("PHP 28.00"));
    assert.ok(pdfText.some(function (text) { return text.includes("Variant: Large"); }));
    assert.ok(pdfText.includes(" Oct 31, 2026"));
    assert.ok(pdfText.some(function (text) { return text.startsWith("CREATED BY:"); }));
    assert.ok(pdfText.some(function (text) { return text.startsWith("TOTAL QTY TO BUY:"); }));
    assert.ok(pdfText.some(function (text) { return text.startsWith("RECORDED ACTUAL PURCHASE:"); }));
    assert.ok(pdfText.includes("INITIAL UNIT COST"));
    assert.ok(pdfText.includes("FINAL QTY"));
    assert.ok(pdfText.includes("PURCHASED"));
    assert.ok(!pdfText.includes("CURRENT STOCK"));
    assert.ok(!pdfText.includes("REORDER AT"));
    assert.ok(!pdfText.includes("OPTIMAL STOCK"));
    assert.ok(pdfText.includes("PHP 140.00"));
    assert.ok(!pdfText.includes("PLANNED AMOUNT"));
    assert.ok(pdfText.includes("PHP 24.00"));
    assert.ok(pdfText.includes("PHP 100.00"));
    assert.ok(pdfText.includes("SUMMARY"));
    const finalPurchaseCostIndex = pdfText.indexOf("Final Purchase Cost");
    assert.ok(finalPurchaseCostIndex >= 0);
    assert.equal(pdfText[finalPurchaseCostIndex + 1], "PHP 140.00");
    assert.ok(pdfText.includes("Estimated Planned Cost"));
    assert.ok(!pdfText.includes("—"));

    actualPurchaseRecorded = false;
    directCompletedPurchase = false;
    const plannedPdfText = [];
    PDFDocument.prototype.text = function (text) {
      if (typeof text === "string") plannedPdfText.push(text);
      return originalPdfText.apply(this, arguments);
    };
    const plannedPdf = await require("../backend/services/manualPurchaseListService")
      .downloadManualPurchaseListPdf(3, null);
    assert.equal(plannedPdf.mimeType, "application/pdf");
    assert.ok(plannedPdfText.some(function (text) { return text.includes("Variant: Large"); }));
    assert.ok(plannedPdfText.filter(function (text) { return text === ""; }).length >= 7);
    assert.ok(!plannedPdfText.includes("0"));
    assert.ok(!plannedPdfText.includes("0.00"));
    const plannedFinalQtyIndex = plannedPdfText.indexOf("Final Qty Purchased");
    assert.ok(plannedFinalQtyIndex >= 0);
    assert.equal(plannedPdfText[plannedFinalQtyIndex + 1], "");
    const plannedFinalCostIndex = plannedPdfText.indexOf("Final Purchase Cost");
    assert.ok(plannedFinalCostIndex >= 0);
    assert.equal(plannedPdfText[plannedFinalCostIndex + 1], "");
    assert.ok(plannedPdfText.includes("PHP 124.00"));
  } finally {
    schema.ensureManualPurchaseTables = originalEnsure;
    schema.ensureManualPurchaseListTables = originalEnsureLists;
    schema.ensureSupplierReturnClaimTables = originalEnsureClaims;
    pool.query = originalQuery;
    pool.execute = originalExecute;
    PDFDocument.prototype.text = originalPdfText;
  }
});

test("manual purchase receipt summary separates planned, sellable, exception, and returned quantities", () => {
  const { calculateManualPurchaseReceiptSummary } = require("../backend/services/manualPurchaseListService");
  const summary = calculateManualPurchaseReceiptSummary([
    {
      plannedQuantity: 10,
      unitCost: 10,
      actualQuantity: 5,
      actualAmount: 60,
      damagedQuantity: 1,
      expiredQuantity: 1
    },
    {
      plannedQuantity: 20,
      unitCost: 5,
      actualQuantity: 10,
      actualAmount: 80,
      damagedQuantity: 2,
      expiredQuantity: 0
    }
  ], 3, { damaged: 25, expired: 15 });

  assert.deepEqual(summary, {
    initialPlannedCost: 200,
    finalPurchaseCost: 140,
    sellableItemsValue: 100,
    damagedItemsValue: 28,
    expiredItemsValue: 12,
    damagedRefundAmount: 25,
    expiredRefundAmount: 15,
    totalRefundAmount: 40,
    totalPhysicalQuantity: 15,
    totalExceptionItemsValue: 40,
    returnedToLocalGroceryQuantity: 3,
    totalPurchaseValue: 100
  });
});

test("grouped purchase plans save branch allocations atomically", async () => {
  const pool = require("../backend/config/database");
  const schema = require("../backend/services/databaseSchemaService");
  const originalEnsure = schema.ensureManualPurchaseTables;
  const originalEnsureLists = schema.ensureManualPurchaseListTables;
  const originalGetConnection = pool.getConnection;
  const originalQuery = pool.query;
  const originalExecute = pool.execute;
  const branchLists = new Map();
  let nextListId = 100;
  let committed = false;
  let rolledBack = false;

  schema.ensureManualPurchaseTables = async function () {};
  schema.ensureManualPurchaseListTables = async function () {};
  pool.getConnection = async function () {
    return {
      beginTransaction: async function () {},
      commit: async function () { committed = true; },
      rollback: async function () { rolledBack = true; },
      release: function () {},
      execute: async function (sql, params) {
        if (sql.includes("SELECT id, name, is_active FROM stores")) {
          return [[{ id: params[0], name: "Branch " + params[0], is_active: 1 }]];
        }
        if (sql.includes("SELECT products.id, products.name")) {
          return [[{
            id: params[1],
            name: "Test Product",
            current_stock: 3,
            reorder_point: 1,
            optimal_stock: 10
          }]];
        }
        if (sql.includes("INSERT INTO manual_purchase_list_groups")) return [{ insertId: 50 }];
        if (sql.includes("INSERT INTO manual_purchases")) {
          const id = ++nextListId;
          const storeId = Number(params[1]);
          branchLists.set(id, {
            id,
            storeId,
            storeName: "Branch " + storeId,
            purchaseNumber: "MPL-" + id,
            createdBy: "System",
            status: "planned",
            actualPurchaseId: null
          });
          return [{ insertId: id }];
        }
        return [{}];
      }
    };
  };
  pool.query = async function (sql, params) {
    if (sql.includes("SELECT id FROM manual_purchases WHERE group_id")) {
      return [[{ id: 101 }, { id: 102 }]];
    }
    if (sql.includes("SELECT plans.*")) {
      const branch = branchLists.get(Number(params[0]));
      return [[{
        ...branch,
        purchase_number: branch.purchaseNumber,
        store_id: branch.storeId,
        store_name: branch.storeName,
        created_at: new Date("2026-11-01T00:00:00.000Z"),
        actual_purchase_id: null,
        actual_purchase_number: null,
        group_id: 50,
        group_number: "MPLG-20261101-000050"
      }]];
    }
    return [[]];
  };
  pool.execute = async function (sql, params) {
    if (sql.includes("FROM manual_purchase_list_groups")) {
      return [[{
        id: 50,
        group_number: "MPLG-20261101-000050",
        notes: null,
        created_by_name: "System",
        created_at: new Date("2026-11-01T00:00:00.000Z")
      }]];
    }
    if (sql.includes("SELECT items.product_id, items.variant_id, variants.variant_name")) {
      const branch = branchLists.get(Number(params[0]));
      return [[{
        product_id: 9,
        item_name: "Test Product",
        quantity: branch.storeId === 1 ? 10 : 20,
        unit_cost: 5,
        current_stock: 3,
        reorder_point: 1,
        optimal_stock: 10
      }]];
    }
    return [[]];
  };

  try {
    const { createGroupedManualPurchaseList } = require("../backend/services/manualPurchaseListService");
    const group = await createGroupedManualPurchaseList({
      allocations: [
        { storeId: 1, items: [{ productId: 9, plannedQuantity: 10, unitCost: 5 }] },
        { storeId: 2, items: [{ productId: 9, plannedQuantity: 20, unitCost: 5 }] }
      ]
    }, null);
    assert.equal(committed, true);
    assert.equal(rolledBack, false);
    assert.equal(group.groupNumber, "MPLG-20261101-000050");
    assert.equal(group.branchCount, 2);
    assert.equal(group.totalPlannedQuantity, 30);
    assert.equal(group.estimatedCost, 150);
    assert.deepEqual(group.lists.map(function (list) { return list.storeId; }), [1, 2]);
  } finally {
    schema.ensureManualPurchaseTables = originalEnsure;
    schema.ensureManualPurchaseListTables = originalEnsureLists;
    pool.getConnection = originalGetConnection;
    pool.query = originalQuery;
    pool.execute = originalExecute;
  }
});
