const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { normalizeManualPurchaseItem } = require("../backend/services/manualPurchaseService");
const {
  aggregateActualPurchaseItems,
  normalizeListItems
} = require("../backend/services/manualPurchaseListService");

function read(relativePath) {
  return fs.readFileSync(path.join(__dirname, "..", relativePath), "utf8");
}

test("manual purchase suggestions include branch-available variants when the parent is unavailable", () => {
  const picker = read("assets/js/manual-purchase-list-picker.js");
  assert.match(picker, /return product && product\.id && product\.trackStock !== false;/);
  const helperStart = picker.indexOf("function productStockAtBranch(");
  const helperEnd = picker.indexOf("\n    function statusFor(", helperStart);
  const productStockAtBranch = new Function(
    picker.slice(helperStart, helperEnd) + "\nreturn productStockAtBranch;"
  )();
  const statusStart = picker.indexOf("function statusFor(");
  const statusEnd = picker.indexOf("\n    function syncPlanningScope(", statusStart);
  const statusFor = new Function(
    picker.slice(statusStart, statusEnd) + "\nreturn statusFor;"
  )();
  const product = {
    isAvailable: false,
    lowStock: 99,
    optimalStock: 100,
    storeStocks: [
      { storeId: 2, lowStock: 5, optimalStock: 20 },
      { storeId: 3, lowStock: 100, optimalStock: 150 }
    ],
    variants: []
  };
  const availableVariant = {
    stocks: { "2": 50, "3": 120 },
    storeStocks: [
      { storeId: 2, inStock: 50, sellableStock: 3, isAvailable: true },
      { storeId: 3, inStock: 120, sellableStock: 90, isAvailable: true }
    ]
  };

  const secondBranchStock = productStockAtBranch(product, 2, availableVariant);
  assert.deepEqual(secondBranchStock, {
    inStock: 3,
    lowStock: 5,
    optimalStock: 20
  });
  assert.equal(statusFor(secondBranchStock), "low");
  assert.deepEqual(productStockAtBranch(product, 3, availableVariant), {
    inStock: 90,
    lowStock: 100,
    optimalStock: 150
  });
  assert.equal(statusFor({ inStock: 6, lowStock: 5, optimalStock: 20 }), "below");
  assert.equal(statusFor({ inStock: 20, lowStock: 5, optimalStock: 20 }), "optimal");
  assert.equal(productStockAtBranch(product, 2, {
    stocks: { "2": 0 },
    storeStocks: [{ storeId: 2, isAvailable: false }]
  }), null);
  assert.equal(productStockAtBranch({
    isAvailable: false,
    storeStocks: [{ storeId: 2, inStock: 5 }]
  }, 2, null), null);
});

test("manual purchase list eligibility checks variant availability at its branch", () => {
  const service = read("backend/services/manualPurchaseListService.js");
  const productCheckStart = service.indexOf("function productAvailableForListItem(");
  const variantCheckEnd = service.indexOf("\nfunction normalizeGroupedAllocations(", productCheckStart);
  const eligibilityChecks = new Function(
    service.slice(productCheckStart, variantCheckEnd) +
    "\nreturn { productAvailableForListItem, variantAvailableForListItem };"
  )();
  const variantItem = { productId: 7, variantId: 41 };
  const parentItem = { productId: 7, variantId: null };
  const unavailableParent = {
    is_available: 0,
    available_all_stores: 0,
    inventory_store_id: null
  };

  assert.equal(eligibilityChecks.productAvailableForListItem(unavailableParent, variantItem, 2), true);
  assert.equal(eligibilityChecks.variantAvailableForListItem({
    product_id: 7,
    store_id: 2,
    is_available: 1
  }, variantItem, 2), true);
  assert.equal(eligibilityChecks.variantAvailableForListItem({
    product_id: 7,
    store_id: 2,
    is_available: 0
  }, variantItem, 2), false);
  assert.equal(eligibilityChecks.variantAvailableForListItem({
    product_id: 7,
    store_id: 3,
    is_available: 1
  }, variantItem, 2), false);
  assert.equal(eligibilityChecks.productAvailableForListItem(unavailableParent, parentItem, 2), false);
  assert.equal(eligibilityChecks.productAvailableForListItem({
    is_available: 1,
    available_all_stores: 1,
    inventory_store_id: null
  }, parentItem, 2), true);
});

test("manual purchase and planned list normalization preserve sibling variant identity", () => {
  const planned = normalizeListItems([
    { productId: 7, variantId: 41, plannedQuantity: 3, unitCost: 2.5 },
    { productId: 7, variantId: 42, plannedQuantity: 5, unitCost: 2.75 },
    { productId: 7, plannedQuantity: 1, unitCost: 2 }
  ]);
  assert.deepEqual(planned.map(function (item) { return item.variantId; }), [41, 42, null]);
  assert.throws(function () {
    normalizeListItems([
      { productId: 7, variantId: 41, plannedQuantity: 1, unitCost: 2 },
      { productId: 7, variantId: 41, plannedQuantity: 2, unitCost: 2 }
    ]);
  }, /Each product and variant/);
  assert.throws(function () {
    normalizeListItems([{ productId: 7, variantId: "invalid", plannedQuantity: 1, unitCost: 2 }]);
  }, /Select a valid product variant/);

  const receipt = normalizeManualPurchaseItem({
    productId: 7,
    variantId: 42,
    quantity: 2,
    unitCost: 3,
    sellingPrice: 4,
    batches: [{ quantity: 2, unitCost: 3 }]
  });
  assert.equal(receipt.variantId, 42);
  assert.equal(receipt.quantity, 2);
  assert.throws(function () {
    normalizeManualPurchaseItem({
      productId: 7,
      variantId: "invalid",
      quantity: 1,
      unitCost: 2
    });
  }, /Select a valid product variant/);

  const actualByItem = aggregateActualPurchaseItems([
    { product_id: 7, variant_id: 41, quantity: 2, unit_cost: 3 },
    { product_id: 7, variant_id: 42, quantity: 5, unit_cost: 4 },
    { product_id: 7, variant_id: null, quantity: 1, unit_cost: 2 },
    { product_id: 7, variant_id: 41, quantity: 3, unit_cost: 5 }
  ]);
  assert.equal(actualByItem.size, 3);
  assert.deepEqual(Array.from(actualByItem.values()), [
    { quantity: 5, amount: 21 },
    { quantity: 5, amount: 20 },
    { quantity: 1, amount: 2 }
  ]);
});

test("manual purchase receipts persist variant stock, batches, histories, and drafts by product-variant", () => {
  const service = read("backend/services/manualPurchaseService.js");
  const listService = read("backend/services/manualPurchaseListService.js");
  const stock = read("backend/services/productStockService.js");
  assert.match(service, /lockVariantStock\(connection, product, item\.variantId, storeId\)/);
  assert.match(service, /setVariantStoreStock\(connection, product, item\.variantId, storeId, stockAfter/);
  assert.match(service, /Number\(product\.has_variants\) === 1 && !item\.variantId/);
  assert.match(service, /recordInventoryBatch\(connection, \{[\s\S]*?variantId: item\.variantId/);
  assert.match(service, /manual_purchase_items[\s\S]*?product_id, variant_id/);
  assert.match(service, /actual_items\.variant_id <=> items\.variant_id/);
  assert.match(service, /variant_id <=> \?/);
  assert.match(listService, /actualPurchaseByItem/);
  assert.match(listService, /batches\.variant_id <=> actual_items\.variant_id/);
  assert.match(stock, /async function setVariantStoreStock/);
});

test("manual purchase runtime and migration schemas include variant-aware rows and receipt drafts", () => {
  const runtimeSchema = read("backend/services/databaseSchemaService.js");
  const migration = read("database/migrations/20261125_manual_purchase_variant_identity.sql");
  assert.match(runtimeSchema, /CREATE TABLE IF NOT EXISTS manual_purchase_items[\s\S]*?variant_id BIGINT UNSIGNED DEFAULT NULL/);
  assert.match(runtimeSchema, /CREATE TABLE IF NOT EXISTS manual_purchase_receipt_drafts[\s\S]*?variant_id BIGINT UNSIGNED DEFAULT NULL/);
  assert.match(migration, /manual_purchase_items[\s\S]*?ADD COLUMN variant_id BIGINT UNSIGNED DEFAULT NULL/);
  assert.match(migration, /manual_purchase_receipt_drafts[\s\S]*?ADD COLUMN variant_id BIGINT UNSIGNED DEFAULT NULL/);
  assert.match(migration, /purchase_list_id, product_id, variant_id, batch_index/);
});

test("direct add-stock and planned-list forms expose and submit variant identity", () => {
  const purchasePage = read("assets/js/manual-purchases-page.js");
  const picker = read("assets/js/manual-purchase-list-picker.js");
  const api = read("assets/js/api.js");
  assert.match(purchasePage, /name="variantId"/);
  assert.match(purchasePage, /variantId: Number\(row\.querySelector\('\[name="variantId"\]'\)\.value\) \|\| null/);
  assert.match(purchasePage, /itemIdentityKey\(item\.productId, item\.variantId\)/);
  assert.match(picker, /data-variant-id/);
  assert.match(picker, /variantId: Number\(row\.dataset\.variantId\) \|\| null/);
  assert.match(api, /saveManualPurchaseReceiptDraft\(id, productId, variantId, batches, sellingPrice\)/);
});

test("manual purchase list details and PDF show variants in the existing item description", () => {
  const service = read("backend/services/manualPurchaseListService.js");
  const details = read("assets/js/manual-purchase-lists-page.js");
  const ownerPage = read("views/owner/purchasing/manual-purchase-list-details.html");
  const managerPage = read("views/manager/purchasing/manual-purchase-list-details.html");
  const start = service.indexOf("async function downloadManualPurchaseListPdf(");
  const pdfGenerator = service.slice(start);

  assert.match(service, /variants\.variant_name/);
  assert.match(service, /variantName: item\.variant_name \|\| null/);
  assert.match(details, /function renderListItemName\(item\)/);
  assert.match(details, /Variant: ' \+ escapeHtml\(item\.variantName\)/);
  assert.match(details, /return "<tr><td>" \+ renderListItemName\(item\) \+ "<\/td>"/);
  assert.match(details, /"<td>" \+ renderListItemName\(item\) \+ "<\/td>"/);
  assert.match(details, /\.manual-list-table-wrap\{[^}]*overflow-x:auto/);
  assert.match(details, /\.manual-list-items\{min-width:1400px\}/);
  assert.match(details, /\.manual-list-items th:first-child,.manual-list-items td:first-child\{min-width:240px\}/);
  assert.match(pdfGenerator, /item\.productName \+ \(item\.variantName \? "\\nVariant: " \+ item\.variantName : ""\)/);
  assert.match(ownerPage, /manual-purchase-lists-page\.js\?v=33/);
  assert.match(managerPage, /manual-purchase-lists-page\.js\?v=33/);
  assert.doesNotMatch(details, /Purchase recorded as "\s*\+/);
});

test("manual purchase list details explain planned and actual purchase calculations", () => {
  const details = read("assets/js/manual-purchase-lists-page.js");
  assert.match(details, /data-list-calculation aria-label="Purchase list calculation" hidden/);
  assert.match(details, /manual-list-calculation\{[^}]*border:1px solid #f5d6a5[^}]*background:#fff8eb[^}]*color:#694b1c/);
  const helperStart = details.indexOf("function renderPurchaseListCalculation(");
  const helperEnd = details.indexOf("\n    function formatOptionalPeso(", helperStart);
  assert.ok(helperStart >= 0);
  assert.ok(helperEnd > helperStart);
  const renderCalculation = new Function(
    "formatQuantity",
    "formatPeso",
    "escapeHtml",
    details.slice(helperStart, helperEnd) + "; return renderPurchaseListCalculation;"
  )(
    value => String(Number(value || 0)),
    value => "₱" + Number(value || 0).toFixed(2),
    value => String(value || "").replace(/[&<>"']/g, character => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[character])
  );

  const actualMarkup = renderCalculation([
    {
      productName: "Item A",
      plannedQuantity: 4,
      unitCost: 10,
      actualQuantity: 3,
      actualAmount: 36,
      damagedQuantity: 1,
      expiredQuantity: 0,
      branchName: "Branch <A>"
    },
    {
      productName: "Item B",
      plannedQuantity: 2,
      unitCost: 5,
      actualQuantity: 2,
      actualAmount: 8,
      damagedQuantity: 0,
      expiredQuantity: 1
    }
  ], {
    initialPlannedCost: 50,
    finalPurchaseCost: 44,
    sellableItemsValue: 28,
    damagedItemsValue: 12,
    expiredItemsValue: 4,
    totalExceptionItemsValue: 16,
    damagedRefundAmount: 2,
    expiredRefundAmount: 0,
    totalRefundAmount: 2,
    totalPurchaseValue: 42,
    totalPhysicalQuantity: 5,
    returnedToLocalGroceryQuantity: 1
  }, 6, 50, true, 1);
  assert.match(actualMarkup, /Branch &lt;A&gt; · Item A: 4 planned × ₱10\.00 unit cost = ₱40\.00/);
  assert.match(actualMarkup, /Final Purchase Cost:<\/strong> Sum of recorded item amounts = ₱44\.00/);
  assert.match(actualMarkup, /max\(0, 3 purchased − 1 damaged − 0 expired\) = 2 salable/);
  assert.match(actualMarkup, /Total Exception Items Value:<\/strong> ₱12\.00 damaged \+ ₱4\.00 expired = ₱16\.00/);
  assert.match(actualMarkup, /max\(0, ₱44\.00 final purchase cost − ₱2\.00 supplier refunds\) = ₱42\.00/);

  const plannedMarkup = renderCalculation([
    { productName: "Planned item", plannedQuantity: 2, unitCost: 7, actualQuantity: 0 }
  ], { initialPlannedCost: 14 }, 2, 14, false, 0);
  assert.match(plannedMarkup, /2 planned × ₱7\.00 unit cost = ₱14\.00/);
  assert.match(plannedMarkup, /No actual purchase has been recorded yet/);
  assert.match(plannedMarkup, /No actual purchase data to calculate yet/);
});

test("receipt batch actual unit cost defaults from the first row and keeps manual overrides", () => {
  const page = read("assets/js/manual-purchases-page.js");
  const syncStart = page.indexOf("function syncBatchUnitCostDefaults(sourceInput)");
  const syncEnd = page.indexOf("\n    function updateBatchDraftTotal()", syncStart);
  const syncSource = page.slice(syncStart, syncEnd);
  const addRowStart = page.indexOf("function addBatchDraftRow(batch)");
  const addRowEnd = page.indexOf("\n    function syncBatchUnitCostDefaults", addRowStart);
  const addRowSource = page.slice(addRowStart, addRowEnd);

  assert.match(page, /event\.target\.dataset\.userEdited = "true";\s*syncBatchUnitCostDefaults\(event\.target\)/);
  assert.match(addRowSource, /const firstUnitCostInput = batchDraftRows\.querySelector\('\[name="batchUnitCost"\]'\)/);
  assert.match(addRowSource, /const unitCost = hasDraftUnitCost \? draft\.unitCost : firstUnitCost/);
  assert.match(syncSource, /if \(input\.dataset\.userEdited !== "true"\) input\.value = sourceInput\.value/);

  function makeRow(value, userEdited) {
    const row = {};
    const input = {
      value,
      dataset: { userEdited: userEdited ? "true" : "" },
      closest(selector) { return selector === "tr" ? row : null; }
    };
    row.querySelector = function () { return input; };
    return { row, input };
  }

  const first = makeRow("60", false);
  const second = makeRow("", false);
  const manualOverride = makeRow("65", true);
  const batchDraftRows = { rows: [first.row, second.row, manualOverride.row] };
  const syncBatchUnitCostDefaults = new Function(
    "batchDraftRows",
    syncSource + "\nreturn syncBatchUnitCostDefaults;"
  )(batchDraftRows);

  syncBatchUnitCostDefaults(first.input);
  assert.equal(second.input.value, "60");
  assert.equal(manualOverride.input.value, "65");

  second.input.dataset.userEdited = "true";
  second.input.value = "62";
  first.input.value = "70";
  syncBatchUnitCostDefaults(first.input);
  assert.equal(second.input.value, "62");
  assert.equal(manualOverride.input.value, "65");
});
