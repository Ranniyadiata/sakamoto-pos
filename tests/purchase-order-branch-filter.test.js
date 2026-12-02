const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");

const pageScript = fs.readFileSync(
  path.join(__dirname, "..", "assets", "js", "purchase-orders-page.js"),
  "utf8"
);

test("purchase order branch filters recognize assigned branch objects", () => {
  assert.match(pageScript, /\.concat\(currentUser\.assignedBranches \|\| \[\]\)/);
  assert.match(pageScript, /\.concat\(currentUser\.assigned_branches \|\| \[\]\)/);
  assert.match(pageScript, /entry\.id \|\| entry\.storeId \|\| entry\.store_id \|\| entry\.branchId \|\| entry\.branch_id/);
});

test("purchase order branch-name fallback uses each branch name as its label", () => {
  assert.match(pageScript, /fallbackBranchNames\.map\(function \(store\) \{ return \{ value: normalizeLabel\(store\), label: store, name: store \}; \}\)/);
});

test("purchase order branch filter follows the date filter", () => {
  const dateFilterIndex = pageScript.indexOf('<div class="date-range">');
  const branchFilterIndex = pageScript.indexOf('for="po-store-filter"');
  const statusFilterIndex = pageScript.indexOf('for="po-status-filter"');
  const supplierFilterIndex = pageScript.indexOf('for="po-supplier-filter"');

  assert.ok(dateFilterIndex >= 0);
  assert.ok(dateFilterIndex < branchFilterIndex);
  assert.ok(branchFilterIndex < statusFilterIndex);
  assert.ok(statusFilterIndex < supplierFilterIndex);
});
