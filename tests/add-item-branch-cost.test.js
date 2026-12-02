const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("product branch records expose current purchase cost and inventory history cost", function () {
  const service = read("backend/services/productService.js");
  const parserStart = service.indexOf("function parseStoreStocks(value)");
  const parserEnd = service.indexOf("\nfunction commonStoreStockNumber", parserStart);
  const parserSource = service.slice(parserStart, parserEnd);
  const parseStoreStocks = new vm.Script(
    "(function () { " + parserSource + "; return parseStoreStocks; })()"
  ).runInNewContext({
    effectiveCostValue: function (supplierCost, branchCost) {
      return branchCost === null || branchCost === undefined || branchCost === ""
        ? Number(supplierCost)
        : Number(branchCost);
    }
  });

  const branches = parseStoreStocks([
    ["2", 10, 2, 4, 16, 15, 15, 14, 10, 0, "", "", 60].join(":"),
    ["3", 20, 3, 6, 16, 15, 20, 20, 20, 0, "", "", ""].join(":")
  ].join("||"));
  assert.equal(branches[0].effectiveCost, 15);
  assert.equal(branches[0].latestInventoryCost, 14);
  assert.equal(branches[0].latestPurchaseCost, 60);
  assert.equal(branches[1].latestPurchaseCost, null);
  assert.equal(branches[1].effectiveCost, 20);
  assert.equal(branches[1].defaultPurchaseCost, 20);
  assert.match(service, /product_store_inventory\.default_purchase_cost/);
  assert.match(service, /inventory_history\.unit_cost/);
  assert.match(service, /latest_batch\.source_type IN \('supplier_purchase_order', 'manual_purchase'\)/);
  assert.match(service, /latest_variant_batch\.variant_id = product_variants\.id/);
  assert.match(service, /latest_variant_batch\.store_id = product_variant_store_inventory\.store_id/);
  assert.match(service, /ORDER BY COALESCE\(latest_variant_batch\.received_at, latest_variant_batch\.created_at\) DESC/);
  assert.match(service, /AS latest_purchase_cost/);
});

test("owner and manager item lists show one latest cost with a registered-cost fallback", function () {
  const pages = [
    read("views/owner/product/item-list.html"),
    read("views/manager/product/Item-list.html")
  ];

  pages.forEach(function (page) {
    const functionStart = page.indexOf("      function branchCost(stock, product, variant) {");
    const functionEnd = page.indexOf("\n      function branchMargin(", functionStart);
    assert.ok(functionStart >= 0 && functionEnd > functionStart);
    const branchCost = new vm.Script(
      "(function (variantBatchValue) { " +
      page.slice(functionStart, functionEnd) +
      "; return branchCost; })(variantBatchValue)"
    ).runInNewContext({
      variantBatchValue: function (product, variant, stock) {
        return stock && stock.batchValue || null;
      }
    });

    assert.equal(branchCost({
      storeId: 2,
      effectiveCost: 30,
      latestPurchaseCost: null,
      batchValue: { unitCost: 48 }
    }, { id: 8 }, {
      id: 12,
      storeStocks: [{ storeId: 2, latestPurchaseCost: 60 }]
    }), 60);
    assert.equal(branchCost({
      storeId: 2,
      effectiveCost: 30,
      latestPurchaseCost: null,
      batchValue: { unitCost: 48 }
    }, { id: 8 }, {
      id: 12,
      storeStocks: [{ storeId: 2, latestPurchaseCost: null }]
    }), 48);
    assert.equal(branchCost({
      storeId: 2,
      effectiveCost: 30,
      latestPurchaseCost: null
    }, { id: 8 }, {
      id: 12,
      storeStocks: [{ storeId: 2, latestPurchaseCost: null }]
    }), 30);
    assert.equal(branchCost({
      storeId: 2,
      effectiveCost: 30,
      latestPurchaseCost: 60
    }, { id: 8 }, null), 60);
    assert.match(page, /"Price", "Cost", "Margin"/);
    assert.match(page, /data-label="Cost".*branchCost/);
    assert.doesNotMatch(page, /Current: |Latest purchase: /);
  });
});

test("edit item form displays read-only branch costs and preserves them on save", function () {
  const script = read("assets/js/add-item-api.js");
  const pages = [
    read("views/owner/product/add-items/add-items.html"),
    read("views/manager/product/add-items/add-items.html")
  ];

  assert.match(script, /Current Item Cost/);
  assert.match(script, /Current Item Cost is read-only/);
  assert.match(script, /supplierCost\.readOnly = true/);
  assert.match(script, /costInput\.readOnly = true/);
  assert.match(script, /collectProduct\(page, \{\s*isEditMode: isEditMode,\s*editProduct: editProduct,\s*conversionBatches: existingConversionBatches\s*\}\)/);
  assert.match(script, /function collectProduct\(page, options\) \{\s*const collectOptions = options \|\| \{\};\s*const isEditMode = Boolean\(collectOptions\.isEditMode\);\s*const editProduct = collectOptions\.editProduct \|\| null;/);
  assert.match(script, /save-item-feedback/);
  assert.match(script, /setSaveFeedback\(status\.textContent, "error"\)/);
  assert.match(script, /setSaveFeedback\("Saving item\.\.\.", "loading"\)/);
  assert.match(script, /if \(!isEditMode &&\s*Number\(value\(page, "#in-stock"\) \|\| 0\) > 0 &&/);
  assert.match(script, /async function saveItem\(\) \{[\s\S]*?try \{[\s\S]*?collectProduct\(page, \{[\s\S]*?isEditMode: isEditMode,[\s\S]*?editProduct: editProduct[\s\S]*?\}\)[\s\S]*?\} catch \(error\) \{[\s\S]*?setSaveFeedback\(message, "error"\)[\s\S]*?setBusy\(saveButton, false, isEditMode \? "Update Item" : "Save Item"\)/);
  assert.doesNotMatch(script, /supplierCost\.closest\("\.field"\)\?\.setAttribute\("hidden"/);
  assert.doesNotMatch(script, /manualCost\.closest\("\.field"\)\?\.setAttribute\("hidden"/);
  assert.match(script, /stock\.defaultPurchaseCost = original[\s\S]*original\.default_purchase_cost \?\? null/);
  assert.match(script, /cost: isEditMode && editProduct \? editProduct\.cost/);
  assert.doesNotMatch(script, /Last Purchase Cost/);
  assert.match(script, /if \(isEditMode && editProduct\)[\s\S]*if \(!hasBranchSellingPrice\) stock\.price = original \? sellingPrice : null;[\s\S]*stock\.supplierCost = original/);
  assert.match(script, /function nullableNumericBranchValue\(row, field\)/);

  pages.forEach(function (page) {
    assert.match(page, /add-item-api\.js\?v=variant-master-availability-1/);
  });
});

test("edit mode keeps selected branch selling prices editable while locking inventory fields", function () {
  const script = read("assets/js/add-item-api.js");
  const lockSource = script.match(/  function lockBranchSelectionControls\(root\) \{[\s\S]*?\n  \}/);
  const disableSource = script.match(/    function disableInventorySection\(\) \{[\s\S]*?\n    \}/);
  assert.ok(lockSource && disableSource);

  function makeInput(kind, row) {
    return {
      kind,
      row,
      value: "",
      disabled: false,
      matches: function (selector) {
        return (kind === "price" && selector === '[data-store-field="price"]') ||
          (kind === "optimalStock" && selector === '[data-store-field="optimalStock"]') ||
          (kind === "checkbox" && selector === "[data-store-option]");
      },
      closest: function (selector) {
        return selector === "[data-store-row]" ? row : null;
      },
      setAttribute: function () {},
      removeAttribute: function () {}
    };
  }
  function makeRow(storeId, checked) {
    const checkbox = {
      value: String(storeId),
      checked: checked,
      disabled: false,
      matches: function (selector) { return selector === "[data-store-option]"; },
      closest: function () { return null; },
      setAttribute: function () {},
      removeAttribute: function () {}
    };
    const row = {
      querySelector: function (selector) {
        return selector === "[data-store-option]" ? checkbox : null;
      }
    };
    return { checkbox: checkbox, row: row };
  }

  const selectedRow = makeRow(1, true);
  const newSelectedRow = makeRow(2, true);
  const unselectedRow = makeRow(3, false);
  const selectedPrice = makeInput("price", selectedRow.row);
  const existingOptimalStock = makeInput("optimalStock", selectedRow.row);
  const newOptimalStock = makeInput("optimalStock", newSelectedRow.row);
  const unselectedOptimalStock = makeInput("optimalStock", unselectedRow.row);
  const unselectedPrice = makeInput("price", unselectedRow.row);
  const stockInput = makeInput("stock", null);
  const controls = [
    selectedPrice,
    existingOptimalStock,
    newOptimalStock,
    unselectedOptimalStock,
    unselectedPrice,
    stockInput,
    selectedRow.checkbox,
    newSelectedRow.checkbox,
    unselectedRow.checkbox
  ];
  let page;
  const card = {
    classList: { add: function () {} },
    matches: function (selector) { return selector === ".store-selection-card"; },
    closest: function () { return page; },
    querySelector: function (selector) {
      return selector === ".owner-page, .manager-page" ? null : {};
    },
    querySelectorAll: function () { return controls; }
  };
  page = {
    dataset: { addItemEditMode: "true", branchAssignmentsReady: "true", originalStoreIds: '["1"]' },
    querySelector: function (selector) {
      return selector === "[data-product-variants]" ? {} : null;
    },
    querySelectorAll: function (selector) {
      if (selector === '.form-card[aria-label="Inventory"], .store-selection-card') return [card];
      if (selector === ".store-selection-card input, .store-selection-card select, .store-selection-card textarea, .store-selection-card button") return controls;
      return [];
    }
  };
  const lockBranchSelectionControls = new vm.Script(
    "(function () { " + lockSource[0] + "; return lockBranchSelectionControls; })()"
  ).runInNewContext({
    resolveAddItemPage: function (root) {
      if (root === page) return page;
      return root && root.querySelector ? root.querySelector(".owner-page, .manager-page") : null;
    },
    parseJson: function (text) { return JSON.parse(text); }
  });
  const disableInventorySection = new vm.Script(
    "(function () { " + disableSource[0] + "; return disableInventorySection; })()"
  ).runInNewContext({ page: page, lockBranchSelectionControls: lockBranchSelectionControls });

  disableInventorySection();

  assert.equal(selectedPrice.disabled, false);
  assert.equal(existingOptimalStock.disabled, true);
  assert.equal(newOptimalStock.disabled, false);
  assert.equal(unselectedOptimalStock.disabled, true);
  assert.equal(unselectedPrice.disabled, true);
  assert.equal(stockInput.disabled, true);
  assert.equal(selectedRow.checkbox.disabled, true);
  assert.equal(newSelectedRow.checkbox.disabled, false);
  assert.equal(unselectedRow.checkbox.disabled, false);
});

test("edit product payload collects the changed selling price without changing branch costs", function () {
  const script = read("assets/js/add-item-api.js");
  const functionStart = script.indexOf("  function collectProduct(page, options) {");
  const functionEnd = script.indexOf("\n  function hasSingleInitialStockStore", functionStart);
  const functionSource = script.slice(functionStart, functionEnd);
  const collectProduct = new vm.Script(
    "(function () { " + functionSource + "; return collectProduct; })()"
  ).runInNewContext({
    collectStoreStocks: function () {
      return [
        { storeId: 2, inStock: 21, defaultPurchaseCost: 15 },
        { storeId: 3, inStock: 200, defaultPurchaseCost: 20 }
      ];
    },
    value: function (_page, selector) {
      return {
        "#price": "25",
        "#cost": "15",
        "#default-purchase-cost": "",
        "#item-name": "kopiko twin (b) black 40g",
        "#category": "caffeine",
        "#expiration-date": "",
        "#description": "Kopiko Black Twin",
        "#in-stock": "221",
        "#low-stock": "",
        "#optimal-stock": "",
        "#product-code": "8998666001702",
        "#barcode": "8998666001702",
        "#primary-supplier": "Coke"
      }[selector] || "";
    },
    sumStoreStock: function (stocks) {
      return stocks.reduce(function (sum, stock) { return sum + stock.inStock; }, 0);
    },
    normalizeLookupBarcode: function (barcode) { return barcode; },
    parseJson: function () { return null; },
    applySingleStoreOpeningInventory: function () {}
  });
  const page = {
    dataset: { systemGeneratedBarcodeEdit: "false" },
    querySelector: function (selector) {
      if (selector === "[data-all-stores]") return { checked: true };
      if (selector === "[data-store-selection-card]") return { hidden: false };
      if (selector === ".check-row input") return { checked: true };
      if (selector === ".stock-unit-select") return { value: "pcs" };
      return null;
    },
    querySelectorAll: function () {
      return [
        { value: "2", checked: true },
        { value: "3", checked: true }
      ];
    }
  };
  const originalProduct = {
    cost: 15,
    defaultPurchaseCost: 15,
    lowStock: 4,
    expirationDate: "2027-06-25",
    storeStocks: [
      { storeId: 2, price: 16, supplierCost: 15, defaultPurchaseCost: 15, lowStock: 2, optimalStock: 25 },
      { storeId: 3, price: 16, supplierCost: 15, defaultPurchaseCost: 20, lowStock: 3, optimalStock: 35 }
    ]
  };

  const updated = collectProduct(page, { isEditMode: true, editProduct: originalProduct });

  assert.equal(updated.price, "25");
  assert.equal(updated.cost, 15);
  assert.equal(updated.lowStock, 4);
  assert.deepEqual(
    updated.storeStocks.map(function (stock) {
      return [stock.storeId, stock.price, stock.supplierCost, stock.defaultPurchaseCost, stock.lowStock, stock.optimalStock];
    }),
    [[2, "25", 15, 15, 2, 25], [3, "25", 15, 20, 3, 35]]
  );
});

test("product edits add missing branch associations without seeding existing inventory", function () {
  const service = read("backend/services/productService.js");
  const updateStart = service.indexOf("async function updateProduct(id, body, user)");
  const updateEnd = service.indexOf("\nasync function deleteProduct(", updateStart);
  const updateSource = service.slice(updateStart, updateEnd);
  const helperStart = service.indexOf("async function ensureProductBranchAssociations(");
  const helperEnd = service.indexOf("\nasync function initializeExistingProductVariantStocks(", helperStart);
  const helperSource = service.slice(helperStart, helperEnd);

  assert.match(updateSource, /UPDATE product_store_inventory SET price = \?, updated_at = CURRENT_TIMESTAMP WHERE product_id = \? AND store_id = \?/);
  assert.match(updateSource, /if \(product\.perStoreSellingPrice\)[\s\S]*else \{[\s\S]*UPDATE product_store_inventory SET price = \?, updated_at = CURRENT_TIMESTAMP WHERE product_id = \?/);
  assert.match(updateSource, /ensureProductBranchAssociations\(\s*connection,\s*productId,\s*product,\s*targetStoreIds\s*\)/);
  assert.doesNotMatch(updateSource, /syncProductStores\(connection, productId, product\)/);
  assert.doesNotMatch(updateSource, /initializeProductStoreStocks\(connection, productId, product\)/);
  assert.match(helperSource, /SELECT store_id FROM product_store_inventory WHERE product_id = \? AND store_id IN \(\?\) FOR UPDATE/);
  assert.match(helperSource, /INSERT IGNORE INTO product_store_inventory[\s\S]*VALUES \(\?, \?, 0, 0, \?, \?, NULL, NULL\)/);
  assert.match(helperSource, /INSERT IGNORE INTO product_stores/);
  assert.doesNotMatch(helperSource, /inventory_batches|stock_adjustments|inventory_history|purchase_order/);
});
