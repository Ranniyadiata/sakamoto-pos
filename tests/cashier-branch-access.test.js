const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  cashierBranchStockViewUser,
  cashierBranchScopedUser,
  resolveCashierBranchId
} = require("../backend/utils/cashierBranchAccess");

function cashier(activeBranchId) {
  return {
    id: 17,
    role: "cashier",
    availableAllStores: false,
    assignedBranches: [
      { id: 1, name: "Branch A" },
      { id: 2, name: "Branch B" }
    ],
    storeIds: [1, 2],
    activeBranchId,
    branchId: activeBranchId
  };
}

test("cashier product scope isolates assigned inventory to the active branch", function () {
  const branchA = cashierBranchScopedUser(cashier(1));
  const branchB = cashierBranchScopedUser(cashier(2));

  assert.deepEqual(branchA.storeIds, [1]);
  assert.deepEqual(branchA.assignedStoreIds, [1]);
  assert.equal(branchA.assignedBranches[0].name, "Branch A");
  assert.deepEqual(branchB.storeIds, [2]);
  assert.deepEqual(branchB.assignedStoreIds, [2]);
});

test("all-branch permission still scopes cashier inventory to only the active branch", function () {
  const allBranchCashier = {
    id: 17,
    role: "cashier",
    availableAllStores: true,
    allBranchAccess: true,
    assignedBranches: [
      { id: 1, name: "Branch A" },
      { id: 3, name: "Branch C" }
    ],
    activeBranchId: 1,
    branchId: 1
  };
  const branchA = cashierBranchScopedUser(allBranchCashier);
  const branchC = cashierBranchScopedUser(Object.assign({}, allBranchCashier, {
    activeBranchId: 3,
    branchId: 3
  }));

  assert.deepEqual(branchA.storeIds, [1]);
  assert.deepEqual(branchA.assignedStoreIds, [1]);
  assert.deepEqual(branchC.storeIds, [3]);
  assert.deepEqual(branchC.assignedStoreIds, [3]);
  assert.equal(resolveCashierBranchId(allBranchCashier, 1), 1);
  assert.throws(function () {
    resolveCashierBranchId(allBranchCashier, 3);
  }, { status: 403 });
});

test("cashier cross-branch stock view grants read scope only after validating the active branch", function () {
  const stockViewUser = cashierBranchStockViewUser(cashier(1));

  assert.equal(stockViewUser.role, "cashier");
  assert.equal(stockViewUser.activeBranchId, 1);
  assert.equal(stockViewUser.availableAllStores, true);
  assert.equal(stockViewUser.allBranchAccess, true);
  assert.throws(function () {
    cashierBranchStockViewUser(cashier(null));
  }, { status: 428 });
  assert.throws(function () {
    cashierBranchStockViewUser(cashier(3));
  }, { status: 403 });
});

test("cashier checkout accepts only the authenticated active branch", function () {
  assert.equal(resolveCashierBranchId(cashier(1), 1), 1);
  assert.throws(
    function () { resolveCashierBranchId(cashier(1), 2); },
    { status: 403, message: "This cashier cannot access another branch." }
  );
});

test("cashier checkout accepts an authorized branch added after deployment without changing receipt numbering", function () {
  const knownBranches = [1, 2, 3];
  const newlyCreatedBranchId = Math.max(...knownBranches) + 1;
  const newBranchCashier = {
    role: "cashier",
    activeBranchId: newlyCreatedBranchId,
    assignedBranches: [{ id: newlyCreatedBranchId, name: "New Branch" }]
  };
  const numbering = fs.readFileSync(
    path.resolve(__dirname, "../backend/services/transactionNumberService.js"),
    "utf8"
  );

  assert.equal(resolveCashierBranchId(newBranchCashier, newlyCreatedBranchId), newlyCreatedBranchId);
  assert.throws(
    function () { resolveCashierBranchId(newBranchCashier, knownBranches[0]); },
    { status: 403 }
  );
  assert.match(numbering, /const RECEIPT_SEQUENCE = "POS"/);
  assert.match(numbering, /nextReceiptNumber\(connection, now\)/);
  assert.doesNotMatch(numbering, /branchId|storeId|branchCount|storeCount/);
});

test("cashier branch scope rejects missing or unassigned active branches", function () {
  assert.throws(
    function () { cashierBranchScopedUser(Object.assign(cashier(null), { branchId: null })); },
    { status: 428 }
  );
  assert.throws(
    function () { cashierBranchScopedUser(Object.assign(cashier(3), { branchId: 3 })); },
    { status: 403, message: "You are not assigned to this branch." }
  );
});

test("cashier product reads and checkout require explicit same-branch registration", function () {
  const service = fs.readFileSync(path.resolve(__dirname, "../backend/services/productService.js"), "utf8");
  const schemaService = fs.readFileSync(path.resolve(__dirname, "../backend/services/databaseSchemaService.js"), "utf8");
  const productApi = fs.readFileSync(path.resolve(__dirname, "../backend/api/shared/productReadApi.js"), "utf8");
  const dashboard = fs.readFileSync(path.resolve(__dirname, "../views/cashier/dashboard.html"), "utf8");
  const productLoad = dashboard.slice(
    dashboard.indexOf("async function loadProducts(retryAfterBranchChange)"),
    dashboard.indexOf("async function loadDiscounts()")
  );

  assert.match(service, /EXISTS \(SELECT 1 FROM product_stores ps_filter WHERE ps_filter\.product_id = products\.id AND ps_filter\.store_id IN \(\?\)\)/);
  assert.match(service, /INNER JOIN product_store_inventory\s+ON product_store_inventory\.product_id = product_stores\.product_id\s+AND product_store_inventory\.store_id = product_stores\.store_id/);
  assert.doesNotMatch(schemaService, /INSERT IGNORE INTO product_stores \(product_id, store_id\)\s+SELECT product_id, store_id\s+FROM product_store_inventory/);
  assert.match(productApi, /resolveCashierBranchId\(authenticatedUser, req\.query\.branchId \|\| req\.query\.branch_id\)/);
  assert.match(productLoad, /getCashierBranches\(\)/);
  assert.match(productLoad, /writeCurrentUser\(branchContext\.user\)/);
  assert.ok(productLoad.indexOf("getCashierBranches()") < productLoad.indexOf("getProducts({ branchId: requestedBranchId })"));
  assert.match(productLoad, /getProducts\(\{ branchId: requestedBranchId \}\)/);
  assert.match(productLoad, /Number\(result\.branchId\) !== requestedBranchId/);
  assert.match(productLoad, /if \(canRetryBranchChange\) return loadProducts\(false\)/);
  assert.match(productLoad, /canRetryBranchChange && Number\(error && error\.status\) === 403/);
  assert.match(productLoad, /error\.message \|\| "Unable to load products for the active branch\."/);
  assert.match(dashboard, /if \(!currentProduct\) return;/);
});
