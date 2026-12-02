const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");

const root = path.resolve(__dirname, "..");
const readManagerPage = (file) => fs.readFileSync(
  path.join(root, "views/manager/inventory-management", file),
  "utf8"
);
const pageScript = (html) => {
  const start = html.lastIndexOf("<script>") + "<script>".length;
  const end = html.lastIndexOf("</script>");
  return html.slice(start, end);
};

test("owner and manager counting use reasons to project stock without physical-count fields", () => {
  const page = readManagerPage("inventory-counting.html");
  const ownerPage = fs.readFileSync(
    path.join(root, "views/owner/inventory/inventory-counting.html"),
    "utf8"
  );

  for (const rolePage of [page, ownerPage]) {
    assert.match(rolePage, /<th>Item<\/th>\s*<th data-stock-baseline-label>Current Stock<\/th>\s*<th data-stock-result-label>Adjustment Stock<\/th>\s*<th>Stock Change<\/th>\s*<th>Stock Value Change<\/th>\s*<th>Reason Details<\/th>\s*<th>Actions<\/th>/);
    assert.doesNotMatch(rolePage, /Expected Stock/);
    assert.match(rolePage, /function formatStockChange\(value\)/);
    assert.match(rolePage, /formatStockChange\(difference\)/);
    assert.doesNotMatch(rolePage, /class="counted-input"|id="count-quantity"/);
    assert.match(rolePage, /data-projected-stock="\$\{index\}">\$\{isCalculated \? formatNumber\(item\.counted\) : "—"\}<\/td>/);
    assert.doesNotMatch(rolePage, /Physical Count|reason-physical-count|data-physical-count/);
    assert.match(rolePage, /data-modal-difference/);
    assert.match(rolePage, /<h2 id="manage-reasons-title">Stock Adjustment Details<\/h2>/);
    assert.match(rolePage, /data-modal-adjustment-value/);
    assert.match(rolePage, /data-modal-adjustment-status/);
    assert.match(rolePage, /counted: projected,[\s\S]*isCounted: true/);
    assert.match(rolePage, /function calculateProjectedStock/);
    assert.match(rolePage, /data-reason-field="quantity"/);
    assert.match(rolePage, /data-stock-batch-field="expirationDate"/);
    assert.match(rolePage, /data-reason-no-expiry/);
    assert.match(rolePage, /data-add-stock-batch/);
    assert.match(rolePage, /requiresExpirationForReasons/);
    assert.match(rolePage, /Qty[\s\S]{0,300}type="number"/);
    assert.match(rolePage, /Remarks \(Optional\)/);
    assert.match(rolePage, /reason-remove-button/);
    assert.doesNotMatch(rolePage, /class="field direction-field"|data-reason-field="adjustmentDirection"/);
    assert.match(rolePage, /Corrected Stock/);
    assert.match(rolePage, /const costDifference = difference \* Number\(item\.unitCost \|\| 0\)/);
    assert.doesNotMatch(rolePage, /class="totals-row"|data-total-difference|data-total-cost/);
    assert.match(rolePage, /reasons\.length \+ \(reasons\.length === 1 \? " reason" : " reasons"\)/);
    assert.match(rolePage, /manage-reasons-button[^>]*>Edit<\/button>/);
    assert.match(rolePage, /Save Reasons/);
  }

  assert.match(page, /INVENTORY_COUNT_REASONS = \["Loss", "Damage", "Expired", "Counting Error", "Found Stock", "Manual Correction"\]/);
  assert.match(page, /reasonDraft\.map\(function \(entry, index\)/);
  assert.doesNotMatch(page, /Each reason can only be added once for this item/);
  assert.match(page, /items:\s*updatedItems/);
  assert.match(page, /SakamotoApi\.updateInventoryCount\(count\.number/);
  assert.match(page, /SakamotoApi\.completeInventoryCount\(count\.number/);
  assert.match(page, /function availableProductsForStore\(\)[\s\S]*hasStoreInventory\(product, storeId\)/);
  assert.match(page, /const countNumber = new URLSearchParams\(window\.location\.search\)\.get\("count"\)/);
  assert.match(page, /data-reasons-modal[\s\S]*Stock Adjustment Details[\s\S]*Save Reasons/);
  for (const rolePage of [page, ownerPage]) {
    assert.match(rolePage, /width: min\(980px, calc\(100vw - 32px\)\)/);
    assert.match(rolePage, /\.reason-entry:not\(\.has-expiration\)\s*\{[^}]*grid-template-columns:\s*minmax\(150px, 1\.5fr\) minmax\(80px, 0\.7fr\) minmax\(160px, 2\.2fr\) max-content;/s);
    assert.match(rolePage, /\.reason-entry\s*\{[^}]*grid-template-rows:\s*auto auto auto;[^}]*column-gap:\s*8px;[^}]*row-gap:\s*2px;/s);
    assert.match(rolePage, /\.reason-entry \.reason-expiration-fields\s*\{[^}]*grid-column:\s*1 \/ -1;[^}]*grid-row:\s*2;/s);
    assert.match(rolePage, /\.reason-entry \.quantity-field\s*\{[^}]*grid-row:\s*1;/s);
    assert.match(rolePage, /\.reason-quantity-error\s*\{[^}]*grid-column:\s*1 \/ -1;[^}]*grid-row:\s*3;[^}]*width:\s*max-content;[^}]*max-width:\s*100%;[^}]*white-space:\s*nowrap;/s);
    assert.match(rolePage, /\.reason-entry \.remarks-field\s*\{[^}]*grid-column:\s*3;/s);
    assert.match(rolePage, /\.reason-entry \.reason-remove-button\s*\{[^}]*grid-column:\s*4;[^}]*grid-row:\s*1;/s);
    assert.match(rolePage, /@media \(max-width: 760px\)[\s\S]*?\.reason-entry-list\s*\{\s*overflow-x: auto;\s*\}[\s\S]*?\.reason-entry\s*\{\s*min-width: 640px;/);
    assert.match(rolePage, /\.reason-entry\s*\{[^}]*min-width:\s*860px;/s);
    assert.match(rolePage, /@media \(max-width: 480px\)[\s\S]*?\.manager-page \.counting-page \.reason-entry-list\s*\{\s*overflow-x: auto;\s*overflow-y: auto;\s*\}[\s\S]*?\.manager-page \.counting-page \.reason-entry\s*\{\s*min-width: 640px;/);
  }
  assert.match(page, /\.manage-reasons-modal-backdrop\s*\{[^}]*position:\s*fixed[^}]*inset:\s*0/s);
  assert.match(page, /class="manage-reasons-modal modal-card"/);
  assert.match(page, /<header class="modal-header">[\s\S]*Stock Adjustment Details/);
  assert.doesNotMatch(page, /counted:\s*countedValue/);
  assert.doesNotThrow(() => new Function(pageScript(page)));
  assert.doesNotThrow(() => new Function(pageScript(ownerPage)));
});

test("owner and manager inventory counting item tables scroll horizontally on mobile with headings visible", () => {
  const pages = [
    fs.readFileSync(path.join(root, "views/owner/inventory/inventory-counting.html"), "utf8"),
    readManagerPage("inventory-counting.html")
  ];

  for (const page of pages) {
    assert.match(page, /class="table-wrap keep-table-wrap"[\s\S]*?<table class="count-table keep-table">/);
    assert.match(page, /<th>Item<\/th>[\s\S]*?<th data-stock-baseline-label>Current Stock<\/th>[\s\S]*?<th data-stock-result-label>Adjustment Stock<\/th>[\s\S]*?<th>Actions<\/th>/);
    assert.match(page, /\.table-wrap\s*\{[^}]*overflow-x:\s*auto;/s);
    assert.match(page, /\.count-table\s*\{[^}]*min-width:\s*880px;/s);
  }
});

test("owner and manager counting pages refresh current stock per variant from salable batches", () => {
  const pages = [
    fs.readFileSync(path.join(root, "views/owner/inventory/inventory-counting.html"), "utf8"),
    readManagerPage("inventory-counting.html")
  ];

  for (const page of pages) {
    assert.match(page, /function countableStockForBranch\(stock\)[\s\S]*sellableStock \?\? stock\.sellable_stock[\s\S]*stock\.inStock/);
    assert.match(page, /function liveStockForCountItem\(item[\s\S]*product\.variants[\s\S]*item\.variantId/);
    assert.match(page, /function updateCountItemsFromInventory\(\)[\s\S]*item\.liveStock = currentStock/);
    assert.doesNotMatch(page, /const liveItems = new Map\(\(refreshed\.items/);
    assert.doesNotThrow(() => new Function(pageScript(page)));
  }
  assert.match(readManagerPage("inventory-counting.html"), /variantId: item\.variantId \|\| item\.variant_id \|\| null/);
});

test("inventory count setup preserves the item table header and allows mobile horizontal scrolling", () => {
  const script = fs.readFileSync(
    path.join(root, "assets/js/inventory-count-form-page.js"),
    "utf8"
  );
  const pages = [
    fs.readFileSync(path.join(root, "views/owner/inventory/add-inventory-count.html"), "utf8"),
    readManagerPage("add-inventory-count.html")
  ];

  assert.match(script, /class="table-wrap keep-table-wrap"[\s\S]*?<table class="items-table keep-table">/);
  assert.match(script, /<th>Item Name<\/th>[\s\S]*?<th>Barcode<\/th>[\s\S]*?<th>Current Stock<\/th>/);
  assert.match(script, /\.items-table \{ min-width: 780px; \}/);
  assert.match(script, /const variantBarcode = variant\.barcode \|\| variant\.variantBarcode \|\| variant\.variant_barcode \|\|[\s\S]*product\.barcode \|\| product\.productCode \|\| product\.product_code/);
  assert.match(script, /sku: item\.sku \|\| item\.barcode \|\| item\.variantBarcode \|\| item\.variant_barcode/);
  assert.match(script, /Array\.isArray\(variant\.storeStocks\)[\s\S]*entry\.storeId \|\| entry\.store_id/);
  assert.match(script, /if \(!branchStock \|\| !isVariantAvailableInBranch\(branchStock\)\) return;/);
  assert.match(script, /function isVariantAvailableInBranch\(stock\)[\s\S]*countableStockForBranch\(stock\) > 0/);
  assert.match(script, /function countableStockForBranch\(stock\)[\s\S]*sellableStock \?\? stock\.sellable_stock[\s\S]*stock\.inStock/);
  assert.match(script, /hasBranchInventory\(product, storeId\) && stockForBranch\(product, storeId\) > 0/);
  assert.doesNotMatch(script, /variantStocks\[String\(storeId\)\]/);
  assert.match(script, /function applyBranchAccessContext\(\)[\s\S]*branches\.length === 1[\s\S]*storeSelect\.hidden = true[\s\S]*storeSelect\.disabled = true/);
  assert.match(script, /window\.SakamotoApi\.getStores\(\)/);
  assert.match(script, /function productBarcode\(product\)[\s\S]*product\.variantBarcode \|\| product\.variant_barcode/);
  assert.match(script, /const candidates = availableProductsForBranch\(\)\.filter\([\s\S]*?\)\.sort\(/);
  assert.match(script, /selectedIds\.has\(inventoryItemKey\(productId\(product\), product\.variantId\)\)/);
  assert.match(script, /availableProducts\.some\(function \(product\) \{\s*return matchesSuggestionSearch\(product, query\);/);
  assert.match(script, /Select a matching item from the suggestions\./);
  assert.match(script, /products = \(results\[1\]\.products \|\| \[\]\)\.filter\(Boolean\)/);
  assert.match(script, /products = \(result\.products \|\| products\)\.filter\(Boolean\)/);
  assert.doesNotMatch(script, /product\.isAvailable !== false/);
  assert.doesNotMatch(script, /\.slice\(0,\s*12\)/);

  for (const page of pages) {
    assert.match(page, /inventory-count-form-page\.js\?v=count-form-current-stock-9/);
    assert.match(page, /\.table-wrap\s*\{[^}]*overflow-x:\s*auto;/s);
  }
});

test("owner and manager save to details and confirm the final stock changes", () => {
  const pages = [
    fs.readFileSync(path.join(root, "views/owner/inventory/inventory-counting.html"), "utf8"),
    readManagerPage("inventory-counting.html")
  ];

  for (const page of pages) {
    assert.match(page, /inventory-count-details\.html\?count=/);
    assert.match(page, /data-completion-summary/);
    assert.match(page, /stock-change-list/);
    assert.match(page, /difference !== 0 && !reasons\.length/);
    assert.match(page, /function completionSummaryHtml\(\)/);
  }
});

test("owner and manager review current stock before completing the count", () => {
  const pages = [
    fs.readFileSync(path.join(root, "views/owner/inventory/inventory-counting.html"), "utf8"),
    readManagerPage("inventory-counting.html")
  ];

  for (const page of pages) {
    const start = page.indexOf("async function completeCount()");
    const end = page.indexOf("\n      function ", start + 1);
    const completeSource = page.slice(start, end);

    assert.notEqual(start, -1);
    assert.ok(end > start);
    assert.match(page, /item\.liveStock = currentStock/);
    assert.match(page, /<th data-stock-baseline-label>Current Stock<\/th>/);
    assert.match(page, /stockBaselineLabel\.textContent = hasReasonData \? "Preview Stock" : "Current Stock"/);
    if (completeSource.includes("SakamotoApi.completeInventoryCount")) {
      assert.ok(completeSource.indexOf("updateInventoryCount") < completeSource.indexOf("completeInventoryCount"));
    } else {
      const update = completeSource.indexOf('method: "PUT"');
      assert.ok(update >= 0 && completeSource.indexOf("/complete", update) > update);
    }
  }
});

test("owner and manager counting pages preserve document scrolling without a vertical table scroller", () => {
  const pages = [
    fs.readFileSync(path.join(root, "views/owner/inventory/inventory-counting.html"), "utf8"),
    readManagerPage("inventory-counting.html")
  ];

  for (const page of pages) {
    const normalizedPage = page.replace(/\r\n/g, "\n");
    assert.match(normalizedPage, /body:has\(\.counting-page\)\s*\{[^}]*height:\s*auto\s*!important;[^}]*overflow-y:\s*auto\s*!important;/s);
    assert.match(normalizedPage, /\.(?:owner|manager)-layout:has\(\.counting-page\),\s*\.(?:owner|manager)-main:has\(\.counting-page\),\s*\.(?:owner|manager)-page:has\(\.counting-page\)\s*\{[^}]*height:\s*auto\s*!important;[^}]*max-height:\s*none\s*!important;[^}]*overflow:\s*visible\s*!important;/s);
    assert.match(normalizedPage, /\.table-wrap\s*\{[^}]*height:\s*auto;[^}]*max-height:\s*none;[^}]*overflow-x:\s*auto;[^}]*overflow-y:\s*clip;/s);
  }

});

test("manager inventory counting follows the owner page presentation", () => {
  const owner = fs.readFileSync(
    path.join(root, "views/owner/inventory/inventory-counting.html"),
    "utf8"
  );
  const manager = readManagerPage("inventory-counting.html");

  for (const page of [owner, manager]) {
    assert.match(page, /placeholder="Search item"/);
    assert.match(page, /@media \(max-width: 480px\)[\s\S]*?\.count-controls \.field\.item-field\s*\{[^}]*width:\s*320px;[^}]*max-width:\s*100%;[^}]*flex:\s*0 1 auto;/s);
    assert.match(page, /@media \(max-width: 480px\)[\s\S]*?#count-item\s*\{[^}]*height:\s*36px(?:\s*!important)?;[^}]*min-height:\s*36px(?:\s*!important)?;/s);
    assert.match(page, /@media \(max-width: 480px\)[\s\S]*?\.count-controls \.add-item-button\s*\{[^}]*width:\s*320px;[^}]*max-width:\s*100%;[^}]*height:\s*36px;[^}]*background:\s*#20242a;[^}]*color:\s*#ffffff\s*!important;/s);
    assert.match(page, /@media \(max-width: 480px\)[\s\S]*?\.manage-reasons-modal\s*\{[^}]*max-height:\s*calc\(100dvh - 24px\);/s);
    assert.match(page, /@media \(max-width: 480px\)[\s\S]*?\.reason-entry\s*\{[^}]*min-width:\s*0;[^}]*grid-template-columns:\s*minmax\(0, 1fr\) minmax\(84px, 0\.45fr\);/s);
    assert.match(page, /@media \(max-width: 480px\)[\s\S]*?\.manage-reasons-actions\s*\{[^}]*flex-direction:\s*column-reverse;/s);
    assert.match(page, /<th>Item<\/th>\s*<th data-stock-baseline-label>Current Stock<\/th>\s*<th data-stock-result-label>Adjustment Stock<\/th>\s*<th>Stock Change<\/th>\s*<th>Stock Value Change<\/th>\s*<th>Reason Details<\/th>\s*<th>Actions<\/th>/);
    assert.match(page, /\.count-table\s*\{[^}]*width:\s*100%;[^}]*min-width:\s*880px;[^}]*border-collapse:\s*collapse;/s);
    assert.match(page, /\.count-table th:nth-child\(n\+2\),\s*\.count-table td:nth-child\(n\+2\)\s*\{[^}]*text-align:\s*right;/s);
    assert.match(page, /\.count-table th:nth-child\(2\),\s*\.count-table td:nth-child\(2\)\s*\{[^}]*text-align:\s*center;/s);
    assert.match(page, /\.reasons-cell\s*\{[^}]*display:\s*inline-flex;[^}]*align-items:\s*center;[^}]*gap:\s*8px;/s);
    assert.match(page, /\.form-actions\s*\{[^}]*justify-content:\s*flex-end;/s);
  }

  assert.match(manager, /<div class="message-line" data-message><\/div>\s*<button class="secondary-button save-button"/);
  assert.match(manager, /\.message-line:empty\s*\{\s*display:\s*none;/);
  assert.doesNotMatch(manager, /\.count-table th:last-child,\s*\.count-table td:last-child\s*\{[^}]*text-align:\s*left;/s);
  assert.match(manager, /matchingCountProducts\(query\)[\s\S]*matchesSearch\(item, normalizedQuery\)/);
});

test("inventory count history heading has mobile top and side spacing", () => {
  const page = fs.readFileSync(
    path.join(root, "views/owner/inventory/inventory-counts.html"),
    "utf8"
  );

  assert.match(
    page,
    /@media \(max-width:\s*760px\)[\s\S]*?\.owner-page \.counts-page \.panel-header,\s*\.manager-page \.counts-page \.panel-header\s*\{\s*padding:\s*12px !important;/
  );
});

test("owner and manager inventory counting tables do not render a Total row", () => {
  const pages = [
    fs.readFileSync(path.join(root, "views/owner/inventory/inventory-counting.html"), "utf8"),
    readManagerPage("inventory-counting.html")
  ];

  for (const page of pages) {
    assert.doesNotMatch(page, /class="totals-row"|<td>Total<\/td>|data-total-difference|data-total-cost/);
    assert.doesNotMatch(page, /\.count-table tbody tr\.totals-row|\.totals-row td/);
    assert.match(page, /countBody\.innerHTML = countItems\.map\(function \(item, index\)/);
    assert.match(page, /itemsPagination\.setRows|renderTable\(\)/);
  }
});

test("owner and manager can remove in-progress count items with the shared confirmation pattern", () => {
  const owner = fs.readFileSync(
    path.join(root, "views/owner/inventory/inventory-counting.html"),
    "utf8"
  );
  const manager = readManagerPage("inventory-counting.html");

  for (const page of [owner, manager]) {
    assert.match(page, /class="confirm-modal-backdrop" data-remove-modal[^>]*hidden/);
    assert.match(page, /class="confirm-modal" role="dialog" aria-modal="true"[^>]*aria-labelledby="remove-item-title" aria-describedby="remove-item-description"/);
    assert.match(page, /removed from the current inventory count only[\s\S]*not delete the product from the catalog or change its actual inventory stock/);
    assert.match(page, /class="secondary-button cancel-remove-button" type="button">Cancel/);
    assert.match(page, /class="primary-button confirm-remove-button" type="button">Remove Item/);
    if (page === manager) {
      assert.match(page, /<td>\$\{removeItemButtonHtml\(item, index\)\}<\/td>/);
      assert.match(page, /function removeItemButtonHtml\(item, index\)[\s\S]*const disabled = !count \|\| count\.status !== "In Progress" \|\| isSaving;[\s\S]*return '<button class="secondary-button remove-count-item-button"/);
    } else {
      assert.match(page, /class="secondary-button remove-count-item-button"[^>]*data-index="\$\{index\}"[^>]*disabled/);
    }
    assert.match(page, /function removeSelectedItem\(\)[\s\S]*status !== "In Progress"[\s\S]*countItems\.splice\(removedIndex, 1\)[\s\S]*renderTable\(\)/);
    assert.match(page, /cancelRemoveButton\.addEventListener\("click", closeRemoveItemModal\)/);
    assert.match(page, /confirmRemoveButton\.addEventListener\("click", removeSelectedItem\)/);
    assert.match(page, /countBody\.innerHTML = '<tr class="empty-row"><td colspan="7">No items added to this count yet\.<\/td><\/tr>'/);
    assert.match(page, /display: none !important/);
    assert.match(page, /countItemId/);
    if (!page.includes("window.SakamotoApi.removeInventoryCountItem")) {
      assert.match(page, /method: "DELETE"/);
    }
    assert.match(page, /notifyInventoryUpdated\(\)/);
    assert.doesNotMatch(page, /\.count-table thead th:last-child,\s*\.count-table tbody td:last-child\s*\{[^}]*position:\s*sticky;/s);
  }

  assert.match(owner, /\.owner-page\.owner-page \.counting-page \.owner-notification-shell\.owner-notification-shell,[\s\S]*?\.owner-page\.owner-page \.counting-page \.owner-user-card\.owner-user-card/);
  assert.match(manager, /\.manager-page\.manager-page \.counting-page \.manager-notification-shell\.manager-notification-shell,[\s\S]*?\.manager-page\.manager-page \.counting-page \.manager-user-card\.manager-user-card/);
  assert.match(manager, /if \(requireReasons && !countItems\.length\)[\s\S]*return \{[\s\S]*items: countItems/);
});

test("manager renders a Remove Item action for reasoned, uncounted and incomplete items", () => {
  const page = readManagerPage("inventory-counting.html");
  const helper = page.match(/function removeItemButtonHtml\(item, index\) \{[\s\S]*?\n      \}/);
  assert.ok(helper, "Remove Item renderer is present");
  const render = new Function(
    "count",
    "isSaving",
    "escapeHtml",
    helper[0] + "; return removeItemButtonHtml;"
  )(
    { status: "In Progress" },
    false,
    value => String(value).replace(/[&<>"']/g, character => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[character]))
  );
  const items = [
    { name: "Item with reasons", reasons: [{ reason: "Damage", quantity: 1 }], isCounted: true },
    { name: "Item without reasons", reasons: [], isCounted: false },
    { name: "Item with incomplete adjustment", reasons: [], isCounted: false, counted: null }
  ];

  items.forEach((item, index) => {
    const button = render(item, index);
    assert.match(button, /class="secondary-button remove-count-item-button"/);
    assert.match(button, new RegExp('data-index="' + index + '"'));
    assert.match(button, />Remove Item<\/button>$/);
    assert.doesNotMatch(button, /\sdisabled/);
  });

  const completedRender = new Function(
    "count",
    "isSaving",
    "escapeHtml",
    helper[0] + "; return removeItemButtonHtml;"
  )({ status: "Completed" }, false, value => String(value));
  assert.match(completedRender(items[1], 1), /\sdisabled>Remove Item/);

  const renderTable = page.match(/function renderTable\(\) \{[\s\S]*?\n      \}/);
  assert.ok(renderTable);
  assert.match(renderTable[0], /countItems\.map\(function \(item, index\)[\s\S]*removeItemButtonHtml\(item, index\)/);
});

test("owner and manager save and complete inventory counts with separate shared confirmations", () => {
  const owner = fs.readFileSync(
    path.join(root, "views/owner/inventory/inventory-counting.html"),
    "utf8"
  );
  const manager = readManagerPage("inventory-counting.html");
  const saveMessage = "Are you sure you want to save this inventory count? Your progress will be saved, but inventory stock levels will not be changed. You can continue editing the count later.";
  const completeMessage = "Completing this count will apply the following stock changes to your inventory. Once completed, this count can no longer be edited.";
  const completionSupportingText = "Please verify that all quantities and reason details are correct before proceeding.";

  for (const page of [owner, manager]) {
    assert.match(page, /class="confirm-modal-backdrop" data-save-modal[^>]*hidden/);
    assert.match(page, /class="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="save-count-title"/);
    assert.ok(page.includes(saveMessage));
    assert.match(page, /class="secondary-button cancel-save-button" type="button">Cancel/);
    assert.match(page, /class="primary-button confirm-save-button" type="button">Save Progress/);
    assert.ok(page.includes(completeMessage));
    assert.match(page, /<h2 id="complete-count-title">Complete Inventory Count\?<\/h2>/);
    assert.ok(page.includes(completionSupportingText));
    assert.match(page, /<h3>Stock Changes Summary<\/h3>/);
    assert.match(page, /role="columnheader">Item<\/span>[\s\S]*role="columnheader">' \+ \(hasReasonData \? "Preview Stock" : "Current Stock"\) \+ '<\/span>[\s\S]*role="columnheader">' \+ \(hasReasonData \? "Current Stock" : "Adjustment Stock"\) \+ '<\/span>[\s\S]*role="columnheader">Stock Change<\/span>/);
    assert.match(page, /stock-change-value ' \+ changeClass/);
    assert.match(page, /\.stock-change-value\.positive\s*\{[\s\S]*color:\s*#067647/);
    assert.match(page, /\.stock-change-value\.negative\s*\{[\s\S]*color:\s*#b42318/);
    assert.doesNotMatch(page, /<strong>Warning:<\/strong>/);
    assert.match(page, /class="secondary-button cancel-complete-button" type="button">Cancel/);
    assert.match(page, /class="primary-button confirm-complete-button" type="button">Complete Count/);
    assert.match(page, /cancelSaveButton\.addEventListener\("click", closeSaveModal\)/);
    assert.match(page, /if \(event\.target === saveModal\) closeSaveModal\(\)/);
    assert.match(page, /if \(event\.key === "Escape" && saveModal\.classList\.contains\("open"\)\) closeSaveModal\(\)/);
    assert.match(page, /function openSaveModal\(\)[\s\S]*saveModal\.classList\.add\("open"\)/);
    assert.match(page, /function closeSaveModal\(\)[\s\S]*saveModal\.hidden = true/);
    assert.match(page, /save-button"\)\.addEventListener\("click", openSaveModal\)/);
    assert.match(page, /requestCompletion\(\)[\s\S]*completionValidationIssues\(\)[\s\S]*openCompletionValidationModal\(validationIssues\)[\s\S]*return;[\s\S]*completeModal\.classList\.add\("open"\)/);
    assert.match(page, /confirm-complete-button[\s\S]*completeCount\(\)/);
  }

  assert.match(owner, /confirmSaveButton\.addEventListener\("click"[\s\S]*persistActiveCount\(\)/);
  assert.match(manager, /confirmSaveButton\.addEventListener\("click"[\s\S]*saveProgress\(\)/);
  assert.doesNotMatch(owner.slice(owner.indexOf('save-button").addEventListener("click"'), owner.indexOf('complete-button").addEventListener("click"')), /persistActiveCount/);
  assert.doesNotMatch(manager.slice(manager.indexOf('save-button").addEventListener("click"'), manager.indexOf('complete-button").addEventListener("click"')), /saveProgress/);
});

test("owner and manager block incomplete counts with the shared validation modal", () => {
  const pages = [
    fs.readFileSync(path.join(root, "views/owner/inventory/inventory-counting.html"), "utf8"),
    readManagerPage("inventory-counting.html")
  ];

  for (const page of pages) {
    assert.match(page, /class="confirm-modal-backdrop" data-completion-validation-modal[^>]*hidden/);
    assert.match(page, /<h2 id="completion-validation-title">Cannot Complete Inventory Count<\/h2>/);
    assert.match(page, /Please complete all required inventory count details before proceeding\. Ensure that all required Adjustment Stock quantities and Reason Details have been filled in\./);
    assert.match(page, /<ul class="completion-validation-list" data-completion-validation-list><\/ul>/);
    assert.match(page, /class="confirm-modal completion-validation-modal" role="dialog"/);
    assert.match(page, /\.completion-validation-modal\s*\{[^}]*max-height:\s*calc\(100vh - 40px\);[^}]*display:\s*flex;[^}]*flex-direction:\s*column;[^}]*overflow:\s*hidden;/s);
    assert.match(page, /\.completion-validation-list\s*\{[^}]*max-height:\s*min\(260px,\s*max\(0px,\s*calc\(100vh - 300px\)\)\);[^}]*overflow-y:\s*auto;[^}]*overflow-wrap:\s*anywhere;/s);
    assert.match(page, /\.completion-validation-modal > \.confirm-actions\s*\{\s*flex:\s*0 0 auto;/);
    assert.doesNotMatch(page, /\.completion-validation-modal\s*\{[^}]*overflow-y:\s*auto/);
    assert.match(page, /class="primary-button back-to-count-button" type="button">Back to Count/);
    assert.match(page, /if \(!item\.isCounted\) fields\.push\("Adjustment Stock quantity"\)/);
    assert.match(page, /if \(discrepancyReasonError\(\[item\]\)\) fields\.push\("Reason Details"\)/);
    assert.match(page, /const validationIssues = completionValidationIssues\(\);[\s\S]*if \(validationIssues\.length\) \{[\s\S]*openCompletionValidationModal\(validationIssues\);[\s\S]*return;[\s\S]*completeModal\.classList\.add\("open"\)/);
    assert.match(page, /backToCountButton\.addEventListener\("click", closeCompletionValidationModal\)/);

    const validationFunction = page.match(/function completionValidationIssues\(\) \{[\s\S]*?\n      \}/);
    assert.ok(validationFunction, "completion validation helper is present");
    const createValidation = new Function(
      "countItems",
      "discrepancyReasonError",
      validationFunction[0] + "; return completionValidationIssues;"
    );
    const getIssues = createValidation(
      [
        { name: "Uncounted", isCounted: false },
        { name: "Missing reason", isCounted: true, requiresReason: true },
        { name: "Valid zero variance", isCounted: true, requiresReason: false }
      ],
      items => items[0].requiresReason
    );
    assert.deepEqual(getIssues(), [
      { itemName: "Uncounted", fields: ["Adjustment Stock quantity"] },
      { itemName: "Missing reason", fields: ["Reason Details"] }
    ]);
  }

  const service = fs.readFileSync(path.join(root, "backend/services/inventoryCountService.js"), "utf8");
  const completeStart = service.indexOf("async function completeInventoryCount(");
  const completeEnd = service.indexOf("\nasync function replaceItems(", completeStart);
  const completeSource = service.slice(completeStart, completeEnd);
  assert.match(completeSource, /validateInventoryCountCompletion\(items\)/);
  assert.match(service, /function validateInventoryCountCompletion\(items\)[\s\S]*if \(!item\.isCounted\)[\s\S]*validateInventoryCountReasons\(items\)/);
});

test("owner and manager completion summaries render every item's current, adjustment and signed stock changes", () => {
  const pages = [
    fs.readFileSync(path.join(root, "views/owner/inventory/inventory-counting.html"), "utf8"),
    readManagerPage("inventory-counting.html")
  ];
  const items = [
    { name: "Rice 5kg Bag", expectedStock: 36, counted: 34 },
    { name: "Cooking Oil", expectedStock: 5, counted: 7 },
    { name: "Canned Corn", expectedStock: 4, counted: 4 }
  ];

  for (const page of pages) {
    const summaryFunction = page.match(/function completionSummaryHtml\(\) \{[\s\S]*?\n      \}/);
    assert.ok(summaryFunction, "completion summary renderer is present");
    const differenceFunction = page.includes("getDifference(item)") ? "getDifference" : "differenceFor";
    const renderSummary = new Function(
      "countItems",
      "getDifferenceForTest",
      "escapeHtml",
      "formatNumber",
      "formatStockChange",
      summaryFunction[0].replace(new RegExp(differenceFunction, "g"), "getDifferenceForTest") +
        "; return completionSummaryHtml;"
    )(
      items,
      item => item.counted - item.expectedStock,
      value => String(value).replace(/[&<>"']/g, character => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
      }[character])),
      value => Number(value).toLocaleString("en-US"),
      value => (value > 0 ? "+" : "") + Number(value).toLocaleString("en-US")
    );
    const summary = renderSummary();

    assert.match(summary, /Stock Changes Summary/);
    assert.match(summary, /Current Stock/);
    assert.match(summary, /Adjustment Stock/);
    assert.match(summary, /Stock Change/);
    assert.match(summary, /Rice 5kg Bag[\s\S]*36[\s\S]*34[\s\S]*negative[\s\S]*-2/);
    assert.match(summary, /Cooking Oil[\s\S]*5[\s\S]*7[\s\S]*positive[\s\S]*\+2/);
    assert.match(summary, /Canned Corn[\s\S]*4[\s\S]*4[\s\S]*unchanged[\s\S]*0/);
    assert.match(page, /\.stock-change-header > :not\(:first-child\),\s*\.stock-change-row > :not\(:first-child\)\s*\{\s*text-align:\s*center;/);
    assert.match(page, /\.stock-change-list\s*\{[^}]*max-height:\s*min\(260px,\s*max\(0px,\s*calc\(100vh - 320px\)\)\);[^}]*overflow-y:\s*auto;/s);
    assert.match(summary, /stock-change-header[\s\S]*stock-change-list[\s\S]*role="rowgroup"/);
    items[0].reasons = [{ reason: "Loss", quantity: 2 }];
    const updatedSummary = renderSummary();
    assert.match(updatedSummary, /Preview Stock/);
    assert.match(updatedSummary, /Current Stock/);
    delete items[0].reasons;
    assert.match(page, /\.complete-confirm-modal\s*\{[^}]*max-height:\s*calc\(100vh - 40px\);[^}]*overflow:\s*hidden;/s);
    assert.doesNotMatch(page, /\.completion-summary\s*\{[^}]*overflow-y:/s);
  }
});

test("owner and manager count details reload current server items and accept countid links", () => {
  const pages = [
    fs.readFileSync(path.join(root, "views/owner/inventory/inventory-count-details.html"), "utf8"),
    readManagerPage("inventory-count-details.html")
  ];
  const api = fs.readFileSync(path.join(root, "assets/js/api.js"), "utf8");

  for (const page of pages) {
    assert.match(page, /get\("count"\) \|\| countParams\.get\("countid"\)/);
    assert.match(page, /async function refreshInProgressDetails\(\)[\s\S]*?applyCountDetails\(/);
    assert.match(page, /function applyCountDetails\(value\)[\s\S]*?count = normalizeCount\(value\)[\s\S]*?renderItems\(\)/);
  }
  assert.match(api, /getInventoryCount\(number\) \{\s*return request\(roleBase \+ "\/inventory\/counts\/" \+ encodeURIComponent\(number\), \{ cache: "no-store" \}\)/);
  assert.match(api, /removeInventoryCountItem\(number, countItemId\)[\s\S]*method: "DELETE"/);
});

test("saved item removal updates each role from the DELETE response and blocks completed counts", async () => {
  const pages = [
    {
      html: fs.readFileSync(path.join(root, "views/owner/inventory/inventory-counting.html"), "utf8"),
      manager: false
    },
    { html: readManagerPage("inventory-counting.html"), manager: true }
  ];

  for (const entry of pages) {
    const page = entry.html.replace(/\r\n/g, "\n");
    const start = page.indexOf("      async function removeSelectedItem() {");
    const end = entry.manager
      ? page.indexOf("async function saveProgress()", start)
      : page.indexOf("function reasonHtml(", start);
    assert.ok(start >= 0 && end > start);
    const source = page.slice(start, end);
    const item = { countItemId: 71, productId: 41, name: "Coca-Cola", reasons: [{ reason: "Damage", quantity: 1 }] };
    const remaining = { countItemId: 72, productId: 42, name: "Water", reasons: [] };
    const state = { status: "In Progress", number: "IC1001", items: [item, remaining] };
    const calls = [];
    const context = {
      activeCount: state,
      count: state,
      countItems: [item, remaining],
      countItemsRevision: 0,
      isSaving: false,
      removeItemIndex: 0,
      closeRemoveItemModal() {},
      renderTable() {},
      countBody: { querySelector() { return null; } },
      page: { querySelector() { return { focus() {} }; } },
      confirmRemoveButton: { disabled: false },
      cancelRemoveButton: { disabled: false },
      fetchJson: async function (url, options) {
        calls.push([url, options]);
        return { inventoryCount: Object.assign({}, state, { items: [remaining] }) };
      },
      notifyInventoryUpdated() {},
      setCompletedState() {},
      setSaving() {},
      markUnplanned: value => value,
      normalizeCountItem: value => value,
      window: { SakamotoApi: { removeInventoryCountItem: async function (number, id) {
        calls.push([number, id]);
        return { inventoryCount: Object.assign({}, state, { items: [remaining] }) };
      } } }
    };
    const controller = new Function(
      ...Object.keys(context),
      source + "\nreturn { removeSelectedItem: removeSelectedItem, getItems: function () { return countItems; }, getCount: function () { return count; }, getActiveCount: function () { return activeCount; } };"
    )(...Object.values(context));
    await controller.removeSelectedItem();

    assert.equal(calls.length, 1);
    if (entry.manager) {
      assert.deepEqual(calls[0], ["IC1001", 71]);
      assert.deepEqual(controller.getItems(), [remaining]);
    } else {
      assert.equal(calls[0][0], "/api/owner/inventory/counts/IC1001/items/71");
      assert.equal(calls[0][1].method, "DELETE");
      assert.deepEqual(controller.getItems(), [remaining]);
    }

    if (entry.manager) controller.getCount().status = "Completed";
    else controller.getActiveCount().status = "Completed";
    calls.length = 0;
    await controller.removeSelectedItem();
    assert.equal(calls.length, 0);
    assert.deepEqual(controller.getItems(), [remaining]);
  }
});

test("manager reason rows omit Direction and label corrected stock targets", () => {
  const page = readManagerPage("inventory-counting.html");
  const functionStart = page.indexOf("      function renderReasonEntries() {");
  const functionEnd = page.indexOf("\n      function updateReasonDraftField(event)", functionStart);
  assert.notEqual(functionStart, -1);
  assert.notEqual(functionEnd, -1);

  const renderReasonEntries = new Function(
    "reasonDraft",
    "reasonEntryList",
    "INVENTORY_COUNT_REASONS",
    "escapeHtml",
    "countItems",
    "reasonItemIndex",
    "incomingStockQuantity",
    "ensureReasonStockBatches",
    "localDateToday",
    page.slice(functionStart, functionEnd) + "\nreturn renderReasonEntries;"
  );
  const reasons = ["Loss", "Damage", "Expired", "Counting Error", "Found Stock", "Manual Correction"];
  const incomingStockQuantity = function (item, entry) {
    const quantity = Number(entry.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0) return 0;
    if (entry.reason === "Found Stock") return quantity;
    return ["Counting Error", "Manual Correction"].includes(entry.reason)
      ? Math.max(0, quantity - Number(item.liveStock || 0))
      : 0;
  };
  const ensureReasonStockBatches = function (item, entry) {
    if (!Array.isArray(entry.stockBatches)) {
      const quantity = incomingStockQuantity(item, entry);
      entry.stockBatches = [{ quantity: quantity ? String(quantity) : "", expirationDate: "", noExpiryDate: false }];
    }
  };
  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);

  for (const reason of reasons) {
    const reasonEntryList = { innerHTML: "", querySelectorAll: () => [], querySelector: () => null };
    renderReasonEntries(
      [{ reason, quantity: reason === "Counting Error" ? "11" : "1", adjustmentDirection: "increase", remarks: "" }],
      reasonEntryList,
      reasons,
      escapeHtml,
      [{ liveStock: 10 }],
      0,
      incomingStockQuantity,
      ensureReasonStockBatches,
      () => ""
    )();

    assert.doesNotMatch(reasonEntryList.innerHTML, /direction-field|Increase Stock|Decrease Stock/);
    assert.match(reasonEntryList.innerHTML, reason === "Counting Error"
      ? /Corrected Stock/
      : reason === "Manual Correction"
        ? /Target Stock/
        : />Qty</);
  }
});

test("owner and manager render the projected stock and reason variances in their tables", () => {
  const ownerPage = fs.readFileSync(
    path.join(root, "views/owner/inventory/inventory-counting.html"),
    "utf8"
  );
  const managerPage = readManagerPage("inventory-counting.html");
  const item = {
    name: "Rice",
    sku: "R-1",
    expectedStock: 5,
    counted: 0,
    isCounted: true,
    unitCost: 2.5,
    reasons: [{ reason: "Manual Correction", quantity: 0, remarks: "Shelf count" }]
  };
  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
  const render = (page, differenceName, differenceFunctionName, hasManagerCount, itemToRender = item) => {
    const start = page.indexOf("      function renderTable() {");
    const end = page.indexOf("\n      function reasonHtml(", start);
    assert.notEqual(start, -1);
    assert.notEqual(end, -1);
    const body = page.slice(start, end) + "\nreturn renderTable;";
    const countBody = {
      innerHTML: "",
      querySelectorAll() { return []; }
    };
    const headerLabels = { baseline: "", result: "" };
    const pageElement = {
      querySelector(selector) {
        if (selector === "[data-stock-baseline-label]") return { set textContent(value) { headerLabels.baseline = value; } };
        if (selector === "[data-stock-result-label]") return { set textContent(value) { headerLabels.result = value; } };
        return null;
      }
    };
    const values = [
      ["page", pageElement],
      [differenceName, differenceFunctionName],
      ["countItems", [itemToRender]],
      ["countBody", countBody],
      ["formatNumber", value => Number(value).toLocaleString("en-US")],
      ["formatStockChange", value => (value > 0 ? "+" : "") + Number(value).toLocaleString("en-US")],
      ["formatMoney", value => (value < 0 ? "-PHP " : "PHP ") + Math.abs(value).toFixed(2)],
      ["escapeHtml", escapeHtml],
      ["reasonHtml", () => "1 reason Edit"],
      ["isSaving", false]
    ];
    if (hasManagerCount) values.push(["count", { status: "In Progress" }]);
    else values.push(["activeCount", { status: "In Progress" }]);
    const fn = new Function(...values.map(entry => entry[0]), body)(...values.map(entry => entry[1]));
    fn();
    return { html: countBody.innerHTML, headerLabels: headerLabels };
  };

  const ownerHtml = render(ownerPage, "getDifference", item => item.counted - item.expectedStock, false);
  const managerHtml = render(managerPage, "differenceFor", item => item.counted - item.expectedStock, true);
  for (const result of [ownerHtml, managerHtml]) {
    const html = result.html;
    assert.deepEqual(result.headerLabels, { baseline: "Preview Stock", result: "Current Stock" });
    assert.match(html, /<td>5<\/td>\s*<td data-projected-stock="0">0<\/td>\s*<td class="difference-negative"[^>]*>-5<\/td>\s*<td class="difference-negative"[^>]*>-PHP 12\.50<\/td>/);
    assert.match(html, /1 reason Edit/);
    assert.equal((html.match(/<tr(?:\s|>)/g) || []).length, 1);
    assert.doesNotMatch(html, /totals-row|data-total-difference|data-total-cost/);
  }
  const pendingItem = Object.assign({}, item, { counted: 5, isCounted: false, reasons: [] });
  const renderPending = (page, diffName, diff, hasManagerCount) => {
    const start = page.indexOf("      function renderTable() {");
    const end = page.indexOf("\n      function reasonHtml(", start);
    const countBody = { innerHTML: "", querySelectorAll() { return []; } };
    const headerLabels = { baseline: "", result: "" };
    const pageElement = {
      querySelector(selector) {
        if (selector === "[data-stock-baseline-label]") return { set textContent(value) { headerLabels.baseline = value; } };
        if (selector === "[data-stock-result-label]") return { set textContent(value) { headerLabels.result = value; } };
        return null;
      }
    };
    const args = [
      ["page", pageElement],
      [diffName, diff],
      ["countItems", [pendingItem]],
      ["countBody", countBody],
      ["formatNumber", value => Number(value).toLocaleString("en-US")],
      ["formatMoney", value => (value < 0 ? "-PHP " : "PHP ") + Math.abs(value).toFixed(2)],
      ["escapeHtml", escapeHtml],
      ["reasonHtml", () => "Not calculated"],
      ["isSaving", false]
    ];
    if (hasManagerCount) args.push(["count", { status: "In Progress" }]);
    else args.push(["activeCount", { status: "In Progress" }]);
    new Function(...args.map(entry => entry[0]), page.slice(start, end) + "\nreturn renderTable;")(...args.map(entry => entry[1]))();
    return { html: countBody.innerHTML, headerLabels: headerLabels };
  };
  for (const result of [
    renderPending(ownerPage, "getDifference", row => row.counted - row.expectedStock, false),
    renderPending(managerPage, "differenceFor", row => row.counted - row.expectedStock, true)
  ]) {
    const html = result.html;
    assert.deepEqual(result.headerLabels, { baseline: "Current Stock", result: "Adjustment Stock" });
    assert.match(html, /<td>5<\/td>\s*<td data-projected-stock="0">—<\/td>\s*<td class="" data-difference="0">—<\/td>\s*<td class="" data-cost-difference="0">—<\/td>/);
    assert.equal((html.match(/<tr(?:\s|>)/g) || []).length, 1);
    assert.doesNotMatch(html, /totals-row|data-total-difference|data-total-cost/);
  }
});

test("Owner and Manager project Count Error quantities as stock targets", () => {
  const pages = [
    fs.readFileSync(path.join(root, "views/owner/inventory/inventory-counting.html"), "utf8"),
    readManagerPage("inventory-counting.html")
  ];

  for (const page of pages) {
    assert.match(page, /reasonValidation\.textContent = error\.message \|\| "These reasons produce an invalid projected stock level\."/);
    const quantityErrorStart = page.indexOf("      function getReasonQuantityError(item, entry) {");
    const quantityErrorEnd = page.indexOf("\n      function updateReasonQuantityErrors", quantityErrorStart);
    assert.notEqual(quantityErrorStart, -1);
    assert.notEqual(quantityErrorEnd, -1);
    const getReasonQuantityError = new Function(
      page.slice(quantityErrorStart, quantityErrorEnd) + "\nreturn getReasonQuantityError;"
    )();
    assert.equal(getReasonQuantityError({ expectedStock: 24 }, { reason: "Loss", quantity: 28 }), "Quantity cannot exceed the available stock.");
    assert.equal(getReasonQuantityError({ expectedStock: 24 }, { reason: "Damage", quantity: 28 }), "Damaged quantity cannot exceed the available stock.");
    assert.equal(getReasonQuantityError({ expectedStock: 24 }, { reason: "Expired", quantity: 28 }), "Expired quantity cannot exceed the available stock.");
    assert.equal(getReasonQuantityError({ expectedStock: 24 }, { reason: "Loss", quantity: 24 }), "");
    assert.match(page, /class="reason-quantity-error"[^>]*role="alert"[^>]*hidden/);
    assert.match(page, /if \(updateReasonQuantityErrors\(item\)\) \{[\s\S]*?return;/);
    const quantityValidationStart = page.indexOf("      function updateReasonQuantityErrors(item) {");
    const quantityValidationEnd = page.indexOf("\n      function ", quantityValidationStart + 1);
    const validationMessage = { dataset: { reasonQuantityError: "0" }, textContent: "", hidden: true };
    const updateReasonQuantityErrors = new Function(
      "getReasonQuantityError",
      "countItems",
      "reasonItemIndex",
      "reasonDraft",
      "reasonEntryList",
      page.slice(quantityValidationStart, quantityValidationEnd) + "\nreturn updateReasonQuantityErrors;"
    )(
      getReasonQuantityError,
      [{ expectedStock: 24 }],
      0,
      [{ reason: "Damage", quantity: "28" }],
      { querySelectorAll: () => [validationMessage] }
    );
    assert.equal(updateReasonQuantityErrors(), "Damaged quantity cannot exceed the available stock.");
    assert.equal(validationMessage.textContent, "Damaged quantity cannot exceed the available stock.");
    assert.equal(validationMessage.hidden, false);
    const start = page.indexOf("      function calculateProjectedStock(currentStock, reasons) {");
    const end = page.indexOf("\n      function updateReasonProjection()", start);
    assert.notEqual(start, -1);
    assert.notEqual(end, -1);
    const calculateProjectedStock = new Function(
      "getReasonQuantityError",
      page.slice(start, end) + "\nreturn calculateProjectedStock;"
    )(getReasonQuantityError);

    assert.equal(calculateProjectedStock(24, [{ reason: "Counting Error", quantity: 25 }]), 25);
    assert.equal(calculateProjectedStock(24, [{ reason: "Counting Error", quantity: 20 }]), 20);
    assert.equal(calculateProjectedStock(24, [{ reason: "Counting Error", quantity: 0 }]), 0);
    assert.equal(calculateProjectedStock(24, [{ reason: "Loss", quantity: 2 }]), 22);
    assert.equal(calculateProjectedStock(24, [{ reason: "Found Stock", quantity: 2 }]), 26);
    assert.throws(
      () => calculateProjectedStock(24, [{ reason: "Loss", quantity: 25 }]),
      /Quantity cannot exceed the available stock/
    );
    assert.throws(
      () => calculateProjectedStock(24, [{ reason: "Damage", quantity: 25 }]),
      /Damaged quantity cannot exceed the available stock/
    );
    assert.throws(
      () => calculateProjectedStock(24, [{ reason: "Expired", quantity: 25 }]),
      /Expired quantity cannot exceed the available stock/
    );
    assert.throws(
      () => calculateProjectedStock(24, [
        { reason: "Damage", quantity: 15 },
        { reason: "Expired", quantity: 10 }
      ]),
      /Combined Loss\/Missing, Damage, and Expired quantities exceed available stock/
    );
    assert.equal(calculateProjectedStock(24, [
      { reason: "Counting Error", quantity: 25 },
      { reason: "Loss", quantity: 2 }
    ]), 23);
  }
});

test("owner and manager reason details show only saved reason counts and actions", () => {
  const pages = [
    fs.readFileSync(path.join(root, "views/owner/inventory/inventory-counting.html"), "utf8"),
    readManagerPage("inventory-counting.html")
  ];

  for (const page of pages) {
    const normalizedPage = page.replace(/\r\n/g, "\n");
    assert.match(normalizedPage, /\.reasons-cell\s*\{[^}]*display:\s*grid;[^}]*grid-template-columns:\s*76px 10px 40px;[^}]*align-items:\s*center;[^}]*white-space:\s*nowrap;[^}]*line-height:\s*1\.2;/s);
    assert.match(normalizedPage, /\.reason-count,\s*\.reasons-cell > span\[aria-hidden="true"\]\s*\{[^}]*white-space:\s*nowrap;/s);
    assert.match(normalizedPage, /\.reasons-cell \.reason-count-button\s*\{[^}]*justify-self:\s*start;[^}]*line-height:\s*1\.2;/s);
    const start = normalizedPage.indexOf("      function reasonHtml(item, index) {");
    const end = normalizedPage.indexOf("\n      }\n", start) + "\n      }".length;
    assert.notEqual(start, -1);
    assert.ok(end > start);

    const reasonHtml = new Function("escapeHtml", "formatNumber", "return " + normalizedPage.slice(start, end))(
      value => String(value ?? ""),
      value => Number(value).toLocaleString("en-US")
    );
    const saved = reasonHtml({ reasons: [{}, {}] }, 3);
    assert.match(saved, /2 reasons/);
    assert.match(saved, />Edit<\/button>/);
    assert.doesNotMatch(saved, /Pending|Applied|Not calculated|Loss|Damage/);
    const unsaved = reasonHtml({ reasons: [] }, 3);
    assert.match(unsaved, />Add Reasons<\/button>/);
    assert.doesNotMatch(unsaved, /Pending|Applied|Not calculated/);
  }
});

test("owner and manager count reports label stock columns according to count status", () => {
  const detailPages = [
    fs.readFileSync(path.join(root, "views/owner/inventory/inventory-count-details.html"), "utf8"),
    readManagerPage("inventory-count-details.html")
  ];

  for (const page of detailPages) {
    assert.match(page, /<th>Item<\/th>\s*<th data-stock-baseline-label>Current Stock<\/th>\s*<th data-stock-result-label>Adjustment Stock<\/th>\s*<th>Stock Change<\/th>\s*<th>Stock Value Change<\/th>\s*<th>Reason Details<\/th>/);
    assert.match(page, /\.reason-breakdown-entry\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s+max-content;[^}]*padding:\s*6px\s+8px\s+6px\s+0;/);
    assert.match(page, /\.reason-breakdown-entry strong\s*\{[^}]*text-align:\s*left;/);
    assert.match(page, /\.reason-breakdown-entry span\s*\{[^}]*text-align:\s*right;[^}]*white-space:\s*nowrap;/);
    assert.doesNotMatch(page, /Expected Stock/);
    assert.match(page, /const headers = \["Item", count\.status === "Completed" \? "Previous Stock" : "Current Stock",\s*count\.status === "Completed" \? "Current Stock" : "Adjustment Stock",\s*"Stock Change", "Stock Value Change", "Reason Details"\]/);
    assert.match(page, /number > 0 \? "\+" : ""/);
    assert.match(page, /const difference = Number\(item\.counted \|\| 0\) - Number\(item\.liveStock \?\? item\.expectedStock \?\? 0\)/);
    assert.match(page, /formatNumber\(item\.liveStock \?\? item\.expectedStock \?\? 0\)/);
    assert.match(page, /isCompleted \? "Previous Stock" : "Current Stock"/);
    assert.match(page, /isCompleted \? "Current Stock" : "Adjustment Stock"/);
    assert.match(page, /formatNumber\(item\.counted \|\| 0\)/);
    assert.match(page, /Reason Details/);
    assert.match(page, /entry\.remarks/);
    assert.match(page, /pdfCell\(commands, reasonSummary, columns\[3\]/);
    assert.doesNotMatch(page, /<th>System Stock<\/th>|<th>Physical Count<\/th>/);
  }
});

test("manager count details are read-only and show saved reason breakdowns without removing actions", () => {
  const page = readManagerPage("inventory-count-details.html");

  assert.match(page, /class="action-button count-stock-button"[^>]*>Count Stock/);
  assert.match(page, /class="action-button edit-button"[^>]*>Edit/);
  assert.match(page, /class="more-button"[^>]*>[\s\S]*?More/);
  assert.match(page, /<th>Reason Details<\/th>/);
  assert.match(page, /function reasonBreakdownHtml\(item\)/);
  assert.match(page, /entry\.reason[\s\S]*entry\.quantity[\s\S]*entry\.remarks/);
  assert.doesNotMatch(page, /<input\b[^>]*type=["']number["']/i);
  assert.match(page, /count-stock-button"\)\.hidden = isCompleted/);
  assert.match(page, /edit-button"\)\.hidden = isCompleted/);
  assert.doesNotThrow(() => new Function(pageScript(page)));
});

test("manager inventory counting hides the notification bell and profile card", () => {
  const page = readManagerPage("inventory-counting.html");

  assert.match(page, /body:has\(\.manager-page \.counting-page\) \.manager-layout\.manager-layout \.manager-notification-shell\.manager-notification-shell\s*\{[^}]*display:\s*none\s*!important;/s);
  assert.match(page, /body:has\(\.manager-page \.counting-page\) \.manager-layout\.manager-layout \.manager-user-card\.manager-user-card\s*\{[^}]*display:\s*none\s*!important;/s);
  const nav = fs.readFileSync(
    path.join(root, "views/manager/assets/manager-nav.js"),
    "utf8"
  );
  const hideUserProfilePaths = nav.slice(nav.indexOf("hideUserProfilePaths:"), nav.indexOf("navItems:", nav.indexOf("hideUserProfilePaths:")));
  assert.doesNotMatch(hideUserProfilePaths, /inventory-management\/inventory-counting\.html/);
});

test("owner inventory counting hides the notification bell", () => {
  const page = fs.readFileSync(
    path.join(root, "views/owner/inventory/inventory-counting.html"),
    "utf8"
  );

  assert.match(page, /body:has\(\.owner-page \.counting-page\) \.owner-layout\.owner-layout \.owner-notification-shell\.owner-notification-shell\s*\{[^}]*display:\s*none\s*!important;/s);
});

test("manager count history keeps its six requested columns and existing navigation", () => {
  const page = readManagerPage("Inventory-counts.html");

  assert.match(page, /<th>Inventory Count Number<\/th>\s*<th>Date Created<\/th>\s*<th>Date Completed<\/th>\s*<th>Store<\/th>\s*<th>Status<\/th>\s*<th>Notes<\/th>/);
  assert.doesNotMatch(page, /<th>\s*Reason\s*<\/th>/i);
  assert.match(page, /count-search/);
  assert.match(page, /status-filter/);
  assert.match(page, /history-store-filter/);
  assert.match(page, /add-count-button/);
  assert.match(page, /inventory-count-details\.html\?count=/);
});

test("manager completion retains the backend duplicate-adjustment guard", () => {
  const service = fs.readFileSync(
    path.join(root, "backend/services/inventoryCountService.js"),
    "utf8"
  );

  assert.match(service, /SELECT id FROM stock_adjustments WHERE reference = \? LIMIT 1/);
  assert.match(service, /if \(existingAdjustmentRows\.length\) throw httpError\(409/);
});
