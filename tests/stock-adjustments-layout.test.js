const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("stock adjustment pages load the refreshed mobile layout script", () => {
  const owner = read("views/owner/inventory/stock-adjustments.html");
  const manager = read("views/manager/inventory-management/stock-adjustments.html");

  [owner, manager].forEach((html) => {
    assert.match(html, /stock-adjustments-list-page\.js\?v=[a-z0-9-]+/);
  });
});

test("stock adjustment mobile layout keeps the purchase-order style table", () => {
  const script = read("assets/js/stock-adjustments-list-page.js");
  const legacyCardIndex = script.indexOf("content: attr(data-label)");
  const mobileOverrideIndex = script.lastIndexOf("/* Mobile stock adjustment list should match");
  const finalMobileIndex = script.indexOf("@media (max-width: 760px)", mobileOverrideIndex);
  const tabletOverrideIndex = script.indexOf("@media (min-width: 761px)", finalMobileIndex);
  const finalMobileBlock = script.slice(finalMobileIndex, tabletOverrideIndex);

  assert.ok(legacyCardIndex >= 0, "legacy stacked mobile table block should still be present");
  assert.ok(mobileOverrideIndex >= 0, "purchase-order-style mobile override should be present");
  assert.ok(finalMobileIndex > legacyCardIndex, "purchase-order-style mobile override should win");
  assert.match(script, /Mobile stock adjustment list should match/);
  assert.match(finalMobileBlock, /panel-header h2/);
  assert.match(finalMobileBlock, /align-self:\s*flex-start !important/);
  assert.match(finalMobileBlock, /text-align:\s*left !important/);
  assert.match(finalMobileBlock, /table-footer/);
  assert.match(finalMobileBlock, /grid-template-columns:\s*minmax\(0, 1fr\) !important/);
  assert.match(finalMobileBlock, /pager button/);
  assert.match(finalMobileBlock, /flex:\s*1 1 calc\(50% - 6px\) !important/);
  assert.match(finalMobileBlock, /small-input/);
  assert.match(finalMobileBlock, /flex:\s*0 0 50px !important/);
  assert.match(finalMobileBlock, /rows-select/);
  assert.match(finalMobileBlock, /flex:\s*0 0 56px !important/);
  assert.match(finalMobileBlock, /overflow-x:\s*auto !important/);
  assert.match(finalMobileBlock, /display:\s*table !important/);
  assert.match(finalMobileBlock, /display:\s*table-header-group !important/);
  assert.match(finalMobileBlock, /display:\s*table-row !important/);
  assert.match(finalMobileBlock, /display:\s*table-cell !important/);
  assert.match(finalMobileBlock, /min-width:\s*920px !important/);
  assert.match(finalMobileBlock, /content:\s*none !important/);
});

test("stock adjustment column headings match the inventory count table", () => {
  const script = read("assets/js/stock-adjustments-list-page.js");

  [
    "Stock Adjustment Number",
    "Date Created",
    "Date Completed",
    "Branch",
    "Notes",
  ].forEach((heading) => assert.match(script, new RegExp(`<th>${heading}</th>`)));
  assert.doesNotMatch(script, /<th>Status<\/th>|data-label="Status"/);
  assert.match(script, /isInventoryCountReference\(row\.reference\)/);
  assert.match(script, /function groupStockAdjustmentRows\(sourceRows\)/);
  assert.match(script, /const key = reference \? "reference:" \+ reference : String\(row\.source \|\| "stock-adjustment"\) \+ ":" \+ row\.id/);
  assert.match(script, /const filteredRows = groupStockAdjustmentRows\(filteredItems\)/);
  assert.match(script, /renderAnalytics\(filteredItems\)/);
  assert.match(script, /\.adjust-table th \{[^}]*background: #FFF1F3;[^}]*font-weight: 800;/);
  assert.match(script, /\.owner-page\.owner-page\.owner-page\.owner-page \.adjust-page table\.adjust-table thead th:nth-child\(n\+2\)[\s\S]*text-align: center !important;/);
  assert.doesNotMatch(script, /querySelectorAll\("\.adjust-table thead th"\)[\s\S]*style\.setProperty\("text-align", "left", "important"\)/);
  assert.match(script, /\.owner-page \.adjust-table td:nth-child\(n\+2\),[\s\S]*\.manager-page \.adjust-table td:nth-child\(n\+2\) \{\s*text-align: center !important;/);
  assert.doesNotMatch(script, /\.adjust-table th:nth-child\(n\+2\),\s*\.adjust-table td:nth-child\(n\+2\)/);
});

test("stock adjustment history groups item rows by reference", () => {
  const script = read("assets/js/stock-adjustments-list-page.js");
  const notesFunctionSource = script.match(/function adjustmentNoteOnly\(notes\) \{[\s\S]*?\n    \}/);
  const manualNoteFunctionSource = script.match(/function manualAdjustmentNote\(row\) \{[\s\S]*?\n    \}/);
  const countReferenceFunctionSource = script.match(/function isInventoryCountReference\(reference\) \{[\s\S]*?\n    \}/);
  const functionSource = script.match(/function groupStockAdjustmentRows\(sourceRows\) \{[\s\S]*?\n    \}\n(?=\n    function adjustmentNoteOnly)/);
  assert.ok(notesFunctionSource, "adjustment note cleanup should exist");
  assert.ok(manualNoteFunctionSource, "only stock adjustment form notes should be displayed");
  assert.ok(countReferenceFunctionSource, "inventory count references should be identifiable");
  assert.ok(functionSource, "adjustment history grouping function should exist");
  const groupStockAdjustmentRows = vm.runInNewContext(
    "(function () { " + notesFunctionSource[0] + "\n" + manualNoteFunctionSource[0] + "\n" +
      countReferenceFunctionSource[0] + "\n" + functionSource[0] + "\nreturn groupStockAdjustmentRows; })()"
  );
  const adjustmentNoteOnly = vm.runInNewContext("(" + notesFunctionSource[0].trim() + ")");
  assert.equal(adjustmentNoteOnly("My note | Return condition: Damaged; batch ID: B-1"), "My note");
  assert.equal(
    adjustmentNoteOnly("My note | Automatically reclassified salable batches by earliest expiration date: source to expired batch B-2"),
    "My note"
  );
  assert.equal(adjustmentNoteOnly("Inventory batch ID: this is my note"), "Inventory batch ID: this is my note");
  const groups = groupStockAdjustmentRows([
    {
      id: 8,
      reference: "SA-20261202-0001",
      dateTime: "2026-12-02T09:00:00.000Z",
      completedAt: "2026-12-02T09:01:00.000Z",
      store: "Main branch",
      source: "stock_adjustments",
      status: "Completed",
      notes: "Adjustment note | preserve separator"
    },
    {
      id: 9,
      reference: "SA-20261202-0001",
      dateTime: "2026-12-02T09:00:30.000Z",
      completedAt: "2026-12-02T09:02:00.000Z",
      store: "Main branch",
      source: "stock_adjustments",
      status: "Completed",
      notes: "Adjustment note | preserve separator | Inventory batch ID: batch-2; expiration date: none"
    },
    {
      id: 10,
      reference: "",
      source: "inventory_history",
      dateTime: "2026-12-02T08:00:00.000Z",
      status: "In Progress",
      notes: "Inventory batch ID: batch-3; expiration date: none"
    },
    {
      id: 11,
      reference: "IC1048",
      dateTime: "2026-12-02T08:30:00.000Z",
      store: "Main branch",
      status: "Completed",
      notes: "Count discrepancy"
    },
    {
      id: 12,
      reference: "PO-20261202-0001",
      source: "inventory_history",
      dateTime: "2026-12-02T07:30:00.000Z",
      store: "Main branch",
      status: "Completed",
      notes: "Received from purchase order PO-20261202-0001"
    }
  ]);

  assert.equal(groups.length, 3);
  assert.deepEqual(
    {
      number: groups[0].stockAdjustmentNumber,
      dateCreated: groups[0].dateCreated,
      dateCompleted: groups[0].dateCompleted,
      store: groups[0].store,
      status: groups[0].status,
      notes: groups[0].notes
    },
    {
      number: "SA-20261202-0001",
      dateCreated: "2026-12-02T09:00:00.000Z",
      dateCompleted: "2026-12-02T09:02:00.000Z",
      store: "Main branch",
      status: "Completed",
      notes: "Adjustment note | preserve separator"
    }
  );
  assert.equal(groups[1].stockAdjustmentNumber, "10");
  assert.equal(groups[1].status, "In Progress");
  assert.equal(groups[1].dateCompleted, "");
  assert.equal(groups[1].notes, "");
  assert.equal(groups[2].stockAdjustmentNumber, "PO-20261202-0001");
  assert.equal(groups[2].notes, "");
});

test("manager inventory lists ignore hidden single-branch store filters", () => {
  const stockScript = read("assets/js/stock-adjustments-list-page.js");
  const countsPage = read("views/manager/inventory-management/Inventory-counts.html");
  const historyPage = read("views/manager/inventory-management/Inventory-History.html");

  [stockScript, countsPage, historyPage].forEach((source) => {
    assert.match(source, /function isHiddenStoreFilter\(select\)/);
    assert.match(source, /singleBranchHidden/);
  });

  assert.match(stockScript, /isHiddenStoreFilter\(storeFilter\) \? "All Store" : storeFilter\.value/);
  assert.match(countsPage, /isHiddenStoreFilter\(historyStoreFilter\) \? "All" : historyStoreFilter\.value/);
  assert.match(historyPage, /isHiddenStoreFilter\(storeFilter\) \? normalizeLabel\("All stores"\) : normalizeLabel\(storeFilter\.value\)/);
});

test("stock adjustment item suggestions merge inventory batches for transferred items", () => {
  const script = read("assets/js/stock-adjustment-page.js");

  assert.match(script, /window\.SakamotoApi\.getInventoryBatches\(\)/);
  assert.match(script, /mergeInventoryBatchesIntoProducts\(\)/);
  assert.match(script, /function mergeInventoryBatchesIntoProducts/);
  assert.match(script, /const batchName = batch\.productName \|\| batch\.itemName \|\| "Unnamed item"/);
  assert.match(script, /product\.hasVariants = true/);
  assert.match(script, /variantStoreStock\.isAvailable = true/);
  assert.match(script, /const apiStoreStockKeys = new Set\(\)/);
  assert.match(script, /if \(!apiStoreStockKeys\.has\(storeStockKey\)\)/);
  assert.match(script, /if \(!apiVariantStockKeys\.has\(variantStoreStockKey\)\)/);
  assert.match(script, /\.items-table th \{[\s\S]*white-space: nowrap;[\s\S]*overflow-wrap: normal;[\s\S]*word-break: normal;/);
  assert.match(script, /\.owner-page \.items-table th,[\s\S]*\.manager-page \.items-table th \{[\s\S]*white-space: nowrap !important/);
  assert.match(script, /\.items-table \.adjustment-expiry-header,[\s\S]*\.items-table \.adjustment-expiry-cell \{[\s\S]*min-width: 165px/);
  assert.match(script, /classList\.toggle\("expiration-adjustment-mode", expiryMode\)/);
  assert.match(script, /\.items-table\.expiration-adjustment-mode \{[\s\S]*width: max-content;[\s\S]*table-layout: fixed/);
  assert.match(script, /\.items-table th:nth-child\(3\),[\s\S]*width: 185px;[\s\S]*max-width: 185px/);
  assert.match(script, /\.items-table th:nth-child\(2\),[\s\S]*\.items-table td\.item-reason-cell \{\s*text-align: center/);
});
