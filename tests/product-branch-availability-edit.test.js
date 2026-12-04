const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("edit branch association inserts missing zero-stock rows with target stock and preserves existing rows", async function () {
  const service = read("backend/services/productService.js");
  const helperStart = service.indexOf("async function ensureProductBranchAssociations(");
  const helperEnd = service.indexOf("\nasync function initializeExistingProductVariantStocks(", helperStart);
  const helperSource = service.slice(helperStart, helperEnd);
  const ensureAssociations = new vm.Script(
    "(function () { " + helperSource + "; return ensureProductBranchAssociations; })()"
  ).runInNewContext();
  const inventory = new Map([
    ["71:4", {
      product_id: 71,
      store_id: 4,
      in_stock: 13,
      low_stock: 2,
      optimal_stock: 5,
      price: 18,
      supplier_cost: 7,
      default_purchase_cost: 8
    }]
  ]);
  const associations = new Set(["71:4"]);
  const statements = [];
  const connection = {
    query: async function (_sql, params) {
      const requestedIds = new Set(params[1].map(Number));
      return [[...inventory.values()].filter(function (row) {
        return row.product_id === Number(params[0]) && requestedIds.has(row.store_id);
      })];
    },
    execute: async function (sql, params) {
      statements.push(sql);
      const key = String(params[0]) + ":" + String(params[1]);
      if (sql.includes("INSERT IGNORE INTO product_store_inventory")) {
        if (inventory.has(key)) return [{ affectedRows: 0 }];
        inventory.set(key, {
          product_id: Number(params[0]),
          store_id: Number(params[1]),
          in_stock: 0,
          low_stock: 0,
          optimal_stock: params[2],
          price: params[3],
          supplier_cost: null,
          default_purchase_cost: null
        });
        return [{ affectedRows: 1 }];
      }
      if (sql.includes("INSERT IGNORE INTO product_stores")) {
        if (associations.has(key)) return [{ affectedRows: 0 }];
        associations.add(key);
        return [{ affectedRows: 1 }];
      }
      throw new Error("Unexpected SQL in branch-association helper.");
    }
  };
  const originalBranch = Object.assign({}, inventory.get("71:4"));
  const added = await ensureAssociations(connection, 71, {
    price: 20,
    storeStocks: [{ storeId: 8, optimalStock: 12, price: 22 }]
  }, [4, 8, 8]);

  assert.deepEqual(Array.from(added), [8]);
  assert.deepEqual(inventory.get("71:4"), originalBranch);
  assert.deepEqual(inventory.get("71:8"), {
    product_id: 71,
    store_id: 8,
    in_stock: 0,
    low_stock: 0,
    optimal_stock: 12,
    price: 22,
    supplier_cost: null,
    default_purchase_cost: null
  });
  assert.deepEqual(Array.from(associations).sort(), ["71:4", "71:8"]);
  assert.deepEqual(Array.from(await ensureAssociations(connection, 71, {
    price: 20,
    storeStocks: [{ storeId: 8, optimalStock: 30, price: 22 }]
  }, [4, 8])), []);
  assert.equal(inventory.get("71:8").optimal_stock, 12);
  assert.equal(inventory.size, 2);
  assert.equal(statements.some(function (sql) {
    return /inventory_batches|stock_adjustments|inventory_history|purchase_order/i.test(sql);
  }), false);
});

test("product edits retain branch access validation and never remove existing assignments", function () {
  const service = read("backend/services/productService.js");
  const updateStart = service.indexOf("async function updateProduct(id, body, user)");
  const updateEnd = service.indexOf("\nasync function deleteProduct(", updateStart);
  const updateSource = service.slice(updateStart, updateEnd);
  const helperStart = service.indexOf("async function ensureProductBranchAssociations(");
  const helperEnd = service.indexOf("\nasync function initializeExistingProductVariantStocks(", helperStart);
  const helperSource = service.slice(helperStart, helperEnd);

  assert.ok(updateSource.indexOf("applyUserStoreAccess(normalizeProduct(body || {}), user)") <
    updateSource.indexOf("resolveProductTargetStoreIds(connection, product, user)"));
  assert.ok(updateSource.indexOf("resolveProductTargetStoreIds(connection, product, user)") <
    updateSource.indexOf("ensureProductBranchAssociations("));
  assert.match(updateSource, /assertProductStoreAccess\(connection, productId, user\)/);
  assert.match(updateSource, /const savedVariants = await syncProductVariants\(connection, productId, product, targetStoreIds, user\)/);
  assert.doesNotMatch(helperSource, /DELETE FROM product_stores|UPDATE product_store_inventory/);
});

test("edit branch selection keeps recorded branches selected and leaves new branches selectable", function () {
  const script = read("assets/js/add-item-api.js");
  const functionStart = script.indexOf("  function setBranchAvailability(product) {");
  const functionEnd = script.indexOf("\n  function lockBranchSelectionControls(", functionStart);
  const functionSource = script.slice(functionStart, functionEnd);
  const existingBranch = { value: "4", checked: false };
  const newBranch = { value: "8", checked: false };
  const allStores = { checked: false };
  let branchBindingRoot = null;
  let summaryRoot = null;
  const page = {
    dataset: { addItemEditMode: "true" },
    querySelector: function (selector) {
      return selector === "[data-all-stores]" ? allStores : null;
    },
    querySelectorAll: function (selector) {
      return selector === "[data-store-option]" ? [existingBranch, newBranch] : [];
    }
  };
  const document = {
    querySelector: function () { return page; },
    querySelectorAll: function () { return [existingBranch, newBranch]; }
  };
  const setBranchAvailability = new vm.Script(
    "(function () { " + functionSource + "; return setBranchAvailability; })()"
  ).runInNewContext({
    document,
    resolveAddItemPage: function () { return page; },
    isAddItemEditMode: function () { return true; },
    fillBranchStockFields: function () {},
    bindBranchSelection: function (root) { branchBindingRoot = root; },
    updateStoreSummary: function (root) { summaryRoot = root; },
    lockBranchSelectionControls: function () {}
  });

  setBranchAvailability({
    storeIds: [],
    storeStocks: [{ storeId: 4, inStock: 13 }],
    availableAllStores: false
  });

  assert.equal(existingBranch.checked, true);
  assert.equal(newBranch.checked, false);
  assert.deepEqual(JSON.parse(page.dataset.originalStoreIds), ["4"]);
  assert.equal(page.dataset.branchAssignmentsReady, "true");
  assert.equal(branchBindingRoot, page);
  assert.equal(summaryRoot, page);
});

test("Owner and Manager purchase-order pages prefill the same product and newly enabled branch", function () {
  const pages = [
    read("views/owner/inventory/add-purchase-order.html"),
    read("views/manager/inventory-management/add-purchase-order.html")
  ];

  pages.forEach(function (page) {
    assert.match(page, /params\.get\("productId"\)/);
    assert.match(page, /params\.get\("storeId"\)/);
    assert.match(page, /function prefillBranchProduct\(\)/);
    assert.match(page, /productId: product\.id \|\| product\.productId \|\| product\.product_id/);
    assert.match(page, /variantId: variant && variant\.id/);
    assert.match(page, /storeSelect\.value = String\(prefilledStoreId\)/);

    const inlineScripts = Array.from(page.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi))
      .filter(function (match) { return !/\bsrc\s*=/.test(match[1]); });
    inlineScripts.forEach(function (match) {
      assert.doesNotThrow(function () {
        new vm.Script(match[2]);
      });
    });
  });
});
