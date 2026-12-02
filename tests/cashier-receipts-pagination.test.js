const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const page = fs.readFileSync(path.join(root, "views/cashier/receipts.html"), "utf8");
const script = fs.readFileSync(path.join(root, "views/cashier/assets/cashier-receipts.js"), "utf8");
const style = fs.readFileSync(path.join(root, "views/cashier/assets/cashier.css"), "utf8");
const receiptService = fs.readFileSync(path.join(root, "backend/services/receiptReportService.js"), "utf8");
const storeAccess = fs.readFileSync(path.join(root, "backend/utils/storeAccess.js"), "utf8");
const { resolveCashierStoreId } = require("../backend/services/receiptReportService");

test("cashier receipt history exposes the standard table pagination controls", function () {
  assert.match(page, /class="table-footer receipt-pagination" data-receipt-pagination/);
  assert.match(page, /data-receipt-page-previous>Previous<\/button>/);
  assert.match(page, /data-receipt-page-next>Next<\/button>/);
  assert.match(page, /class="small-input"[^>]*data-receipt-page-input/);
  assert.match(page, /class="rows-select"[^>]*data-receipt-page-size/);
  ["10", "25", "50", "100"].forEach(function (size) {
    assert.match(page, new RegExp('<option value="' + size + '"'));
  });
});

test("cashier receipt pagination slices filtered rows and clamps navigation", function () {
  assert.match(script, /page: 1,\s*pageSize: 10/);
  assert.match(script, /state\.receipts\.slice\(start, start \+ state\.pageSize\)/);
  assert.match(script, /Math\.max\(1, Math\.ceil\(state\.receipts\.length \/ state\.pageSize\)\)/);
  assert.match(script, /state\.page = Math\.min\(totalPages, Math\.max\(1,/);
  assert.match(script, /receiptPreviousPage\.disabled = !hasReceipts \|\| state\.page <= 1/);
  assert.match(script, /receiptNextPage\.disabled = !hasReceipts \|\| state\.page >= totalPages/);
  assert.match(script, /state\.page = 1;\s*renderReceiptRows\(\);/);
});

test("cashier receipt pagination follows the existing table footer design", function () {
  assert.match(style, /\.receipt-pagination \{/);
  assert.match(style, /border-top: 1px solid var\(--soft-border\)/);
  assert.match(style, /\.receipt-pagination \.pager,\s*\.receipt-pagination \.table-settings/);
  assert.match(style, /\.receipt-pagination button:disabled/);
});

test("cashier receipt history uses the logged-in user's active branch without a branch filter", function () {
  assert.doesNotMatch(page, /data-receipt-branch-(?:filter|select)/);
  assert.doesNotMatch(script, /receiptBranch(?:Filter|Select)|initializeReceiptBranchSelect/);
  assert.doesNotMatch(script, /storeId:\s*receiptBranchSelect/);
  assert.match(receiptService, /resolveCashierStoreId\(user\)/);
  assert.match(receiptService, /const selectedStoreId = activeStoreId \|\| \(authorizedStoreIds\.length === 1 \? authorizedStoreIds\[0\] : 0\)/);
  assert.match(receiptService, /authorizedStoreIds\.includes\(selectedStoreId\)/);
  assert.match(receiptService, /storeId: cashierStoreId, storeIds: "", store_ids: ""/);
  assert.match(receiptService, /cashier_transactions\.store_id = \?/);
  assert.match(receiptService, /showStoreFilter: String\(user && user\.role[\s\S]*?assignedStoreIds\(user\)\.length > 1/);
  assert.match(receiptService, /SELECT COUNT\(DISTINCT cashier_transactions\.id\) AS total_receipts[\s\S]*?\$\{where\}/);
  assert.match(receiptService, /summary\.totalReceipts = Number\(countRows\[0\]/);
  assert.match(storeAccess, /module\.exports = \{[\s\S]*assignedStoreIds,/);
});

test("cashier receipt scope always follows active branch, regardless of request query", function () {
  const multiBranchUser = {
    role: "cashier",
    activeBranchId: 2,
    assignedBranches: [{ id: 1 }, { id: 2 }]
  };
  assert.equal(resolveCashierStoreId(multiBranchUser), 2);
  assert.throws(function () {
    resolveCashierStoreId({ role: "cashier", assignedBranches: [{ id: 1 }, { id: 2 }] });
  }, function (error) {
    return error.status === 400;
  });

  const singleBranchUser = {
    role: "cashier",
    activeBranchId: 1,
    assignedBranches: [{ id: 1 }]
  };
  assert.equal(resolveCashierStoreId(singleBranchUser), 1);

  const allBranchesUser = {
    role: "cashier",
    availableAllStores: true,
    activeBranchId: 1,
    assignedBranches: [{ id: 1 }, { id: 2 }]
  };
  assert.equal(resolveCashierStoreId(allBranchesUser), 1);
});

test("cashier receipt date label defaults to the loaded receipt date range", function () {
  assert.match(script, /availableDateRange:\s*null/);
  assert.match(script, /availableReceiptDateRange\(state\.allReceipts\)/);
  assert.match(script, /formatShortDate\(state\.availableDateRange\[0\]\)/);
  assert.match(script, /receiptDateInputValue/);
  assert.match(script, /state\.showAvailableDateRange = false/);
});
