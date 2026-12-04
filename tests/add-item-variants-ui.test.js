const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const addItemPage = fs.readFileSync(path.join(root, "assets/js/add-item-page.js"), "utf8");
const addItemApi = fs.readFileSync(path.join(root, "assets/js/add-item-api.js"), "utf8");
const ownerAddItems = fs.readFileSync(path.join(root, "views/owner/product/add-items/add-items.html"), "utf8");
const managerAddItems = fs.readFileSync(path.join(root, "views/manager/product/add-items/add-items.html"), "utf8");
const ownerItemList = fs.readFileSync(path.join(root, "views/owner/product/item-list.html"), "utf8");
const managerItemList = fs.readFileSync(path.join(root, "views/manager/product/Item-list.html"), "utf8");

test("Owner and Manager edit pages load the current variant conversion scripts", () => {
  [ownerAddItems, managerAddItems].forEach((html) => {
    assert.match(html, /assets\/js\/add-item-page\.js\?v=variant-master-availability-1/);
    assert.match(html, /assets\/js\/add-item-api\.js\?v=variant-master-availability-1/);
  });
});

test("item-level availability controls every variant in each registered branch", () => {
  assert.match(addItemPage, /data-item-availability/);
  assert.match(addItemPage, /checkbox\.checked = itemAvailabilityInput\.checked/);
  assert.match(addItemPage, /checkbox\.disabled = true/);
  assert.match(addItemPage, /isAvailable: itemAvailable/);
  assert.doesNotMatch(addItemPage, /variantAvailableInStore|variant\.availability/);
});

test("Product Variants UI appears after Basic Item Details on product and barcode creation pages", () => {
  assert.match(addItemPage, /endsWith\("\/add-items\/add-items\.html"\)/);
  assert.match(addItemPage, /const showProductExpirationDate = !isProductEntryPage \|\|[\s\S]*get\("mode"\) === "edit"/);
  assert.match(addItemPage, /\.\.\.\(showProductExpirationDate \? \[[\s\S]*id="expiration-date" type="date" required/);
  assert.match(
    addItemPage,
    /aria-label="Basic Item Details"[\s\S]*isProductEntryPage \|\| isBarcodeCreationPage \? \[[\s\S]*aria-label="Product Variants"[\s\S]*aria-label="Inventory"/
  );
  assert.match(addItemPage, /This product has variants/);
  assert.match(addItemPage, /item availability checkbox above controls all variants in registered branches/);
  assert.doesNotMatch(addItemPage, /variant-barcode|data-variant-barcode|Shared barcodes are supported/);
  assert.match(addItemPage, /form-grid three-column" id="pricing-grid"/);
  assert.match(addItemPage, /\.\.\.\(!isProductEntryPage \? \[[\s\S]*id="price"/);
  assert.match(addItemPage, /isProductEntryPage \? "two-column" : "four-column"/);
  assert.match(addItemPage, /\.\.\.\(!isProductEntryPage \? \[[\s\S]*<label for="low-stock">Low stock<\/label>/);
  assert.match(addItemApi, /data-store-field="price"/);
  assert.match(addItemApi, /data-branch-selling-price-heading/);
  assert.match(addItemApi, /perBranchSellingPrice: hasBranchSellingPrice/);
  assert.match(addItemApi, /class="store-selection-help">Optimal stock is the target quantity for each branch\. Stock below this level will be flagged as below target\./);
  assert.match(addItemApi, /if \(!isEditMode\) optionalSelectors\.push\("#expiration-date"\)/);
  assert.match(addItemPage, /\.variant-entry-grid[\s\S]*align-items: start !important/);
  assert.match(addItemPage, /\.variant-entry-actions[\s\S]*padding-top: 21px !important/);
  assert.match(addItemPage, /pricingGrid\.classList\.toggle\("variants-enabled", toggle\.checked\)/);
  assert.match(addItemPage, /#pricing-grid\.variants-enabled[\s\S]*repeat\(3, minmax\(0, 1fr\)\)/);
  assert.doesNotMatch(addItemPage, /Choose only ONE purchase cost source for this item/);
  assert.match(addItemPage, /\.\.\.\(!isProductEntryPage \? \[[\s\S]*aria-label="Pricing"[\s\S]*<label for="primary-supplier">Primary supplier<\/label>[\s\S]*\] : \[\]\)/);
});

test("Barcode Creation branch table is inserted after Product Variants", () => {
  assert.match(addItemApi, /const barcodeVariantsAnchor = page\.dataset\.barcodeCreationMode === "true"\s*\? page\.querySelector\("\[data-product-variants\]"\)\s*:\s*null;[\s\S]*const tableAnchor = barcodeVariantsAnchor \|\| tableInventoryCard/);
});

test("variant controls support validation, editing, deletion, and batch-managed stock", () => {
  assert.match(addItemPage, /if \(!name\) \{[\s\S]*Enter a variant name\./);
  assert.match(addItemPage, /priceInput\.value\.trim\(\) === "" \|\| !Number\.isFinite\(price\) \|\| price < 0/);
  assert.match(addItemPage, /editingVariant\.name = name;[\s\S]*editingVariant\.price = price;/);
  assert.match(addItemPage, /variants\.push\(\{[\s\S]*name: name,[\s\S]*barcode: "",[\s\S]*stocks: \{\}/);
  assert.doesNotMatch(addItemPage, /\["Variant name", "Barcode", "Selling price"\]/);
  assert.match(addItemPage, /variants\.splice\(variantIndex, 1\)/);
  assert.match(addItemPage, /if \(!checkbox \|\| \(!checkbox\.checked && !recordedStoreIds\.has\(String\(checkbox\.value\)\)\)\) return null/);
  assert.match(addItemPage, /page\.getProductVariants = function \(\)/);
  assert.match(addItemPage, /page\.setProductVariants = function \(productVariants, enabled, storeStocks, conversionMode, options\)/);
  assert.match(addItemPage, /if \(definitionsReadOnly\) columns\.push\("Selling price · " \+ store\.name\);\s*columns\.push\("Available · " \+ store\.name\)/);
  assert.match(addItemPage, /branchPriceInput\.dataset\.variantStorePrice = ""/);
  assert.match(addItemPage, /storeStock\.sellingPrice = rawSellingPrice/);
  assert.match(addItemPage, /storePrices\[storeId\] = String\(sellingPrice\)/);
  assert.match(addItemApi, /Enter a valid selling price for /);
  assert.match(addItemPage, /const editStockEntry = page\.dataset\.addItemEditMode === "true" &&\s*page\.dataset\.variantConversionMode === "true" &&\s*toggle\.checked/);
  assert.doesNotMatch(addItemPage, /data-variant-stock\s*=|variant-stock-input/);
  assert.match(addItemPage, /const columns = \["Variant name", definitionsReadOnly \? "Default price" : "Selling price"\]/);
  assert.match(addItemPage, /if \(definitionsReadOnly\) columns\.push\("Selling price · " \+ store\.name\);\s*columns\.push\("Available · " \+ store\.name\)/);
  assert.match(addItemPage, /if \(definitionsReadOnly\) \{\s*const priceCell = document\.createElement\("td"\)[\s\S]*?row\.appendChild\(priceCell\);\s*\}\s*const cell = document\.createElement\("td"\);\s*cell\.className = "variant-availability-cell"/);
  assert.match(addItemPage, /data-variant-store-availability/);
  assert.match(addItemPage, /checkbox\.disabled = true/);
  assert.match(addItemPage, /The item availability setting controls all variants in every registered branch/);
  assert.match(addItemPage, /storeAvailability\.push/);
  assert.match(addItemApi, /product\.id && product\.hasVariants[\s\S]*readOnly: true/);
  assert.match(addItemApi, /window\.SakamotoApi\.getStores\(\),\s*window\.SakamotoApi\.getCashierBranches\(\)/);
  assert.match(addItemApi, /filterStoresByAuthorizedBranches\(result\.stores \|\| \[\], branchContext\.branches \|\| \[\]\)/);
  assert.match(addItemApi, /syncInventoryCardVisibility\(page, parseJson\(page\.dataset\.availableStores\) \|\| \[\]\)/);
  assert.match(addItemApi, /accessibleStores\.length > 0 \|\|[\s\S]*\[data-product-variants\][\s\S]*\[data-variants-enabled\]/);
  assert.match(addItemApi, /group\.hidden = !isAvailable/);
  assert.match(addItemApi, /canAddVariantBranchInventory\([\s\S]*isAvailable,[\s\S]*existingQuantity,[\s\S]*hasSavedBatch,[\s\S]*historyLoaded/);
  assert.match(addItemPage, /getVariantBatchQuantity\(variant\.id, store\.id\)/);
  assert.match(addItemPage, /Enter each variant's actual stock as batches in Branch Inventory/);
  assert.match(addItemPage, /clientKey: variant\.id/);
  assert.match(addItemPage, /@media \(max-width: 720px\)[\s\S]*variant-entry-grid/);
  assert.match(addItemPage, /baseSellingPriceField\.hidden = toggle\.checked/);
  assert.match(addItemPage, /baseSellingPriceInput\.value = variants\.length \? String\(variants\[0\]\.price\) : ""/);
  assert.match(addItemApi, /Add at least one variant before saving\./);
  assert.match(addItemApi, /hasVariants: hasVariants/);
  assert.match(addItemApi, /variants: variants/);
});

test("branch picker filters the branch table to the current user's authorized branches", () => {
  const helperNames = ["uniqueStoresById", "filterStoresByAuthorizedBranches"];
  const helpers = helperNames.map((name) => {
    const helper = addItemApi.match(new RegExp(`function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}`));
    assert.ok(helper, `${name} helper should exist`);
    return helper[0];
  });
  const filterBranches = new vm.Script(
    "(function () { " + helpers.join("\n") + "; return filterStoresByAuthorizedBranches; })()"
  ).runInNewContext();

  assert.deepEqual(JSON.parse(JSON.stringify(filterBranches([
    { id: 1, name: "Main branch" },
    { id: 2, name: "Second Branch" },
    { id: 3, name: "Testing branch" }
  ], [
    { id: "2", name: "Second Branch" }
  ]))), [
    { id: 2, name: "Second Branch" }
  ]);
});

test("enabling Product Variants keeps the Branches table visible for a single-branch user", () => {
  const helper = addItemApi.match(/function syncInventoryCardVisibility\(page, branches\) \{[\s\S]*?\n  \}/);
  assert.ok(helper, "branch visibility helper should exist");
  const syncInventoryCardVisibility = new vm.Script(
    "(function () { " + helper[0] + "; return syncInventoryCardVisibility; })()"
  ).runInNewContext();
  const storeCard = {
    hidden: true,
    querySelectorAll: function () { return []; }
  };
  const variantsToggle = { checked: true };
  const page = {
    querySelector: function (selector) {
      if (selector === "[data-store-selection-card]") return storeCard;
      if (selector === "[data-variants-enabled]") return variantsToggle;
      return null;
    }
  };

  syncInventoryCardVisibility(page, [{ id: 1, name: "Main branch" }]);

  assert.equal(storeCard.hidden, false);
});

test("single-branch users can enter branch details for a standard item", () => {
  const helper = addItemApi.match(/function syncInventoryCardVisibility\(page, branches\) \{[\s\S]*?\n  \}/);
  assert.ok(helper, "branch visibility helper should exist");
  const syncInventoryCardVisibility = new vm.Script(
    "(function () { " + helper[0] + "; return syncInventoryCardVisibility; })()"
  ).runInNewContext();
  const storeCard = {
    hidden: true,
    querySelectorAll: function () { return []; }
  };
  const page = {
    querySelector: function (selector) {
      if (selector === "[data-store-selection-card]") return storeCard;
      if (selector === "[data-variants-enabled]") return { checked: false };
      return null;
    }
  };

  syncInventoryCardVisibility(page, [{ id: 1, name: "Ranniya Diata Store" }]);

  assert.equal(storeCard.hidden, false);
});

test("availability checkbox column is hidden for one branch and shown for multiple branches", () => {
  const helper = addItemApi.match(/function syncStoreAvailabilityColumn\(page, branches\) \{[\s\S]*?\n  \}/);
  assert.ok(helper, "availability column helper should exist");
  const syncStoreAvailabilityColumn = new vm.Script(
    "(function () { " + helper[0] + "; return syncStoreAvailabilityColumn; })()"
  ).runInNewContext();
  const elements = [{ hidden: false }, { hidden: false }];
  const page = { querySelectorAll: function () { return elements; } };

  syncStoreAvailabilityColumn(page, [{ id: 1 }]);
  assert.deepEqual(elements.map((element) => element.hidden), [true, true]);

  syncStoreAvailabilityColumn(page, [{ id: 1 }, { id: 2 }]);
  assert.deepEqual(elements.map((element) => element.hidden), [false, false]);
});

test("regular-item opening batches do not trigger variant batch refresh", () => {
  const helper = addItemApi.match(/function shouldRefreshVariantBatchHistory\(product\) \{[\s\S]*?\n    \}/);
  assert.ok(helper, "batch refresh guard should exist");
  const shouldRefreshVariantBatchHistory = new vm.Script(
    "(function () { " + helper[0] + "; return shouldRefreshVariantBatchHistory; })()"
  ).runInNewContext();

  assert.equal(shouldRefreshVariantBatchHistory({
    hasVariants: false,
    variantConversionConfirmed: false,
    initialBatches: [{ quantity: 3 }]
  }), false);
  assert.equal(shouldRefreshVariantBatchHistory({
    hasVariants: true,
    variantConversionConfirmed: false,
    initialBatches: [{ quantity: 3 }]
  }), true);
  assert.equal(shouldRefreshVariantBatchHistory({
    hasVariants: true,
    variantConversionConfirmed: true,
    initialBatches: []
  }), true);
});

test("edit form only shows the default selling price for selected branches", () => {
  assert.match(addItemApi, /checkbox\.onchange = function \(\) \{[\s\S]*?if \(checkbox\.checked\) \{\s*setDefaultBranchSellingPrice/);
  const helperNames = ["fillBranchStockFields", "setBranchFieldValue", "setDefaultBranchSellingPrice"];
  const helpers = helperNames.map((name) => {
    const helper = addItemApi.match(new RegExp(`function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}`));
    assert.ok(helper, `${name} helper should exist`);
    return helper[0];
  });
  const createFieldRow = (storeId, price) => {
    const fields = {
      price: { value: price || "" },
      inStock: { value: "" },
      lowStock: { value: "" },
      optimalStock: { value: "" },
      defaultPurchaseCost: { value: "" }
    };
    return {
      fields,
      querySelector: (selector) => {
        if (selector === "[data-store-option]") return { value: String(storeId) };
        const field = selector.match(/data-store-field="([^"]+)"/);
        return field ? fields[field[1]] : null;
      }
    };
  };
  const registeredRow = createFieldRow(1);
  const unregisteredRow = createFieldRow(2);
  const helpersContext = new vm.Script(
    "(function () { " + helpers.join("\n") + "; return { fillBranchStockFields, setDefaultBranchSellingPrice }; })()"
  ).runInNewContext({
    document: { querySelectorAll: () => [registeredRow, unregisteredRow] }
  });

  helpersContext.fillBranchStockFields({
    price: 25,
    storeStocks: [{ storeId: 1, price: null }]
  });

  assert.equal(registeredRow.fields.price.value, "25");
  assert.equal(unregisteredRow.fields.price.value, "");

  helpersContext.setDefaultBranchSellingPrice(unregisteredRow, "25");
  assert.equal(unregisteredRow.fields.price.value, "25");
  registeredRow.fields.price.value = "30";
  helpersContext.setDefaultBranchSellingPrice(registeredRow, "25");
  assert.equal(registeredRow.fields.price.value, "30");
});

test("existing-item variant conversion previews branch stock reconciliation before saving", () => {
  assert.match(addItemPage, /page\.getVariantConversionSummary = function \(\)/);
  assert.match(addItemPage, /existingStock,\s*variants: variantsStock,\s*actualStock,\s*difference:/);
  assert.match(addItemApi, /function confirmVariantConversion\(\)/);
  assert.match(addItemApi, /<h2 id="variant-stock-reconciliation-title">Review stock changes<\/h2>/);
  assert.match(addItemApi, /function loadExistingConversionBatches\(productId\)/);
  assert.match(addItemApi, /product\.variantConversionConfirmed = true/);
  assert.match(addItemApi, /Please review the new stock quantities before converting this product into a variant product\./);
  assert.match(addItemApi, /<h3>Stock Summary<\/h3>/);
  assert.match(addItemApi, /<h3>What happens when you confirm\?<\/h3>/);
  assert.match(addItemApi, /Cancel to keep the product and its existing inventory unchanged\./);
  assert.match(addItemApi, /className = "save-confirmation-modal variant-stock-reconciliation-modal"/);
  assert.match(addItemApi, /data-confirm-variant-stock>Confirm conversion/);
  assert.match(addItemApi, /function renderVariantStockSummary\(summaryRoot, stores\)/);
  assert.match(addItemApi, /data-reconciliation-stores/);
  assert.match(addItemApi, /"is-positive"/);
  assert.match(addItemApi, /"is-negative"/);
  assert.match(addItemApi, /variant-stock-reconciliation-outcomes/);
  assert.match(addItemApi, /\.variant-stock-reconciliation-modal \.save-confirmation-dialog\s*\{[^}]*width: min\(620px, 100%\)/);
  assert.doesNotMatch(addItemApi, /\.variant-stock-reconciliation-modal \.save-confirmation-dialog\s*\{[^}]*border-radius:\s*12px/);
  assert.doesNotMatch(addItemApi, /\.variant-stock-reconciliation-modal \.save-confirmation-header\s*\{/);
  assert.match(addItemApi, /product\.variantConversionSummary = confirmation\.map/);
  assert.match(addItemApi, /row\.dataset\.conversionHistoryBatchRow/);
  assert.match(addItemApi, /Existing batch history/);
  assert.match(addItemApi, /Enter current physical stock as separate batches under each variant below/);
  assert.doesNotMatch(addItemApi, /data-existing-batch-variant|Assign variant/);
  assert.doesNotMatch(addItemApi, /temporarily unavailable for sale|variant-aware checkout is not yet supported|variant checkout pending/i);
  assert.match(addItemApi, /loadExistingConversionBatches\(\)\.catch/);
  assert.match(addItemApi, /page\.dataset\.hasSavedVariants === "true"\) \{\s*syncBranchInventoryVariantGroups\(page\)/);
  assert.match(addItemApi, /Number\(entry\.id\) === Number\(batch\.variantId\)/);
  assert.match(addItemApi, /section\.hidden = true;[\s\S]*if \(list\) list\.replaceChildren\(\)/);
  assert.match(addItemApi, /function createSavedVariantBatchRow\(batch\)/);
  assert.match(addItemApi, /savedVariantBatchRow = ""/);
  assert.match(addItemApi, /if \(page\.dataset\.hasSavedVariants === "true"\)/);
  assert.match(addItemApi, /Existing stock and batch history are read-only here/);
  assert.match(addItemApi, /if \(hasExistingInventory\) \{\s*addBatchButton\.remove\(\)/);
  assert.match(addItemApi, /variantBatchGroup\.dataset\.canAddInventory === "true"/);
  assert.doesNotMatch(addItemApi, /if \(page\.dataset\.variantSalesBlocked === "true"\) return;\s*const panel = addButton/);
  assert.doesNotMatch(addItemApi, /Save regular edits only|regularEditPayloadForDeferredVariantConversion|variantConversionDeferred/);
  assert.match(addItemApi, /savedVariantEdit = isEditMode && page\.dataset\.hasSavedVariants === "true" && hasVariants/);
  assert.match(addItemApi, /!isEditMode \|\| conversionMode \|\| savedVariantEdit\s*\?\s*collectInitialBatches\(page\)/);
  assert.match(addItemApi, /function validateRequiredFields\(options\)/);
  assert.match(addItemApi, /if \(hasBranchSellingPrice && !variantsEnabled\)/);
  assert.match(addItemApi, /Existing batch history, expiration dates, and purchase details will be preserved\./);
  assert.match(addItemApi, /data-branch-inventory-help/);
});

test("adding branch availability requires a confirmation showing branch-specific variants and zero stock", () => {
  assert.match(addItemApi, /Review branch availability/);
  assert.match(addItemApi, /Branches being added/);
  assert.match(addItemApi, /The existing Product ID is used; no duplicate product is created\./);
  assert.match(addItemApi, /The item availability setting controls all variants in every registered branch, including newly added branches\./);
  assert.match(addItemApi, /No stock, batches, purchases, or stock movements are created automatically/);
  assert.match(addItemApi, /Confirm branch addition/);
  assert.match(addItemApi, /branchPurchaseOrderUrl\(branch\.id\)/);

  const saveItemSource = addItemApi.match(/async function saveItem\(\) \{[\s\S]*?\n    \}\n\n    function shouldRefreshVariantBatchHistory/);
  assert.ok(saveItemSource);
  assert.ok(saveItemSource[0].indexOf("confirmBranchAvailabilityAddition") <
    saveItemSource[0].indexOf("await performSaveItem(product"));

  const helperSource = addItemApi.match(/function getNewBranchAssignments\(product\) \{[\s\S]*?\n    \}/);
  assert.ok(helperSource, "new branch assignments should be compared to the product's recorded branches");
  const getNewBranchAssignments = new vm.Script(
    "(function () { " + helperSource[0] + "; return getNewBranchAssignments; })()"
  ).runInNewContext({
    page: {
      dataset: { originalStoreIds: '["2"]' },
      querySelectorAll: function () {
        return [
          { value: "2", dataset: { storeName: "Main" } },
          { value: "7", dataset: { storeName: "Second" } }
        ];
      }
    },
    parseJson: JSON.parse
  });
  const assignments = JSON.parse(JSON.stringify(getNewBranchAssignments({
    availableAllStores: false,
    isAvailable: true,
    storeIds: [2, 7],
    hasVariants: true,
    variants: [{
      name: "Small",
      storeStocks: [{ storeId: 7, isAvailable: true }]
    }, {
      name: "Large",
      storeStocks: [{ storeId: 7, isAvailable: false }]
    }]
  })));
  assert.deepEqual(assignments, [{
    id: 7,
    name: "Second",
    openingStock: 0,
    variants: [
      { name: "Small", isAvailable: true },
      { name: "Large", isAvailable: true }
    ]
  }]);
});

test("reconciliation preview displays each store's supplied stock data and adjustment direction", () => {
  const helperSource = addItemApi.match(/function renderVariantStockSummary\(summaryRoot, stores\) \{[\s\S]*?(?=\n    function closeVariantStockReconciliationModal)/);
  assert.ok(helperSource, "the preview should render structured stock data per store");

  function createElement(tagName) {
    const node = {
      tagName: tagName,
      className: "",
      children: [],
      text: "",
      appendChild: function (child) {
        this.children.push(child);
        return child;
      },
      replaceChildren: function () {
        this.children = Array.from(arguments);
      }
    };
    Object.defineProperty(node, "textContent", {
      get: function () {
        return this.text + this.children.map(function (child) {
          return child.textContent;
        }).join("");
      },
      set: function (value) {
        this.text = String(value);
        this.children = [];
      }
    });
    return node;
  }

  const storeList = createElement("div");
  const summaryRoot = {
    querySelector: function (selector) {
      return selector === "[data-reconciliation-stores]" ? storeList : null;
    }
  };
  const render = new vm.Script("(" + helperSource[0] + ")").runInNewContext({
    document: { createElement: createElement },
    roundBatchQuantity: function (value) { return Math.round(Number(value || 0) * 1000) / 1000; }
  });
  render(summaryRoot, [
    {
      storeName: "North Store",
      existingStock: 50,
      variants: [{ name: "Small", stock: 40 }, { name: "Large", stock: 20 }],
      actualStock: 60,
      difference: 10
    },
    {
      storeName: "South Store",
      existingStock: 25,
      variants: [{ name: "Small", stock: 20 }],
      actualStock: 20,
      difference: -5
    },
    {
      storeName: "Central Store",
      existingStock: 10,
      variants: [{ name: "Medium", stock: 10 }],
      actualStock: 10,
      difference: 0
    }
  ]);

  assert.equal(storeList.children.length, 3);
  const renderedText = storeList.textContent;
  [
    "North Store", "Previous stock", "50", "Small", "40", "Large", "20",
    "New total stock", "60", "Stock difference", "+10", "Inventory increase",
    "South Store", "25", "-5", "Inventory decrease",
    "Central Store", "10", "0", "No inventory adjustment"
  ].forEach(function (value) {
    assert.ok(renderedText.includes(value), "preview should include " + value);
  });
  assert.match(storeList.children[0].children[4].className, /is-positive/);
  assert.match(storeList.children[1].children[4].className, /is-negative/);
  assert.match(storeList.children[2].children[4].className, /is-zero/);
  assert.match(addItemApi, /syncBranchInventoryBranchOptions\(page\);/);
});

test("saved conversion batches render with their original identity and metadata without becoming new batches", () => {
  const source = addItemApi.match(/function createSavedVariantBatchRow\(batch\) \{[\s\S]*?\n  \}/);
  assert.ok(source);
  const createSavedVariantBatchRow = new vm.Script(
    "(function () { " + source[0] + "; return createSavedVariantBatchRow; })()"
  ).runInNewContext({
    document: {
      createElement: function (tagName) {
        return {
          tagName: tagName,
          dataset: {},
          children: [],
          appendChild: function (child) { this.children.push(child); }
        };
      }
    }
  });
  const row = createSavedVariantBatchRow({
    batchId: 187,
    quantityRemaining: 12,
    expirationDate: "2028-05-25",
    sourceType: "supplier_purchase_order",
    stockCondition: "sellable",
    supplierId: 4,
    supplierName: "Growsari",
    sourceReference: "PO-0025",
    unitCost: 15
  });

  assert.equal(row.dataset.savedVariantBatchRow, "");
  assert.equal(row.dataset.batchId, "187");
  assert.deepEqual(row.children.map((cell) => cell.textContent), [
    "#187",
    "12",
    "2028-05-25",
    "supplier_purchase_order · sellable",
    "Growsari · PO-0025",
    "₱15.00",
    ""
  ]);
  assert.equal(row.dataset.initialBatchRow, undefined);
});

test("saved conversion batches move from assignment list under their persisted variant", () => {
  const source = addItemApi.match(/function renderExistingConversionBatches\(page, batches\) \{[\s\S]*?\n  \}/);
  assert.ok(source);
  const renderExistingConversionBatches = new vm.Script(
    "(function () { " + source[0] + "; return renderExistingConversionBatches; })()"
  ).runInNewContext({
    syncBranchInventoryVariantGroups: function () {},
    createSavedVariantBatchRow: function (batch) {
      return { dataset: { batchId: String(batch.batchId) } };
    },
    updateStoreInventoryPanel: function () {}
  });
  const makeList = function (children) {
    return {
      children: children || [],
      replaceChildren: function () { this.children = []; },
      appendChild: function (child) { this.children.push(child); }
    };
  };
  const assignmentSection = { hidden: false };
  const assignmentList = makeList([{ dataset: { batchId: "187" } }]);
  const variantList = makeList();
  const group = {
    dataset: { variantKey: "7" },
    querySelector: function (selector) {
      return selector === "[data-initial-batch-list]" ? variantList : null;
    }
  };
  const panel = {
    dataset: { storeId: "2" },
    querySelector: function (selector) {
      return selector === "[data-existing-batch-assignment]" ? assignmentSection :
        selector === "[data-existing-batch-list]" ? assignmentList : null;
    },
    querySelectorAll: function (selector) {
      return selector === "[data-variant-batch-group]" ? [group] : [];
    }
  };
  const page = {
    dataset: { hasSavedVariants: "true" },
    getProductVariants: function () { return [{ id: 7, clientKey: 7, name: "Small" }]; },
    querySelectorAll: function (selector) {
      return selector === "[data-branch-inventory-panel]" ? [panel] : [];
    }
  };

  renderExistingConversionBatches(page, [{ batchId: 187, storeId: 2, variantId: 7 }]);

  assert.equal(assignmentSection.hidden, true);
  assert.equal(assignmentList.children.length, 0);
  assert.deepEqual(variantList.children[0].dataset, { batchId: "187" });
});

test("Owner and Manager item lists show variant counts without stale checkout warnings", () => {
  [ownerItemList, managerItemList].forEach((html) => {
    assert.match(html, /function itemVariantCountMarkup\(product\)/);
    assert.doesNotMatch(html, /Temporarily unavailable for sale|variant checkout pending/i);
    assert.doesNotMatch(html, /product\.variantSalesBlocked \|\| product\.variant_sales_blocked/);
  });
});

test("saved variant products keep an editable availability control without obsolete checkout blocking", () => {
  assert.match(addItemApi, /availableInput\.checked = product\.isAvailable !== false;/);
  assert.doesNotMatch(addItemApi, /variantSalesBlocked|variant_sales_blocked|showVariantSaleBlockedNotice/);
});

test("existing batches stay read-only and are sent as concurrency snapshots", () => {
  const helperSource = addItemApi.match(/function collectExistingBatchSnapshots\(batches\) \{[\s\S]*?\n  \}/);
  assert.ok(helperSource, "existing batches should be snapshotted without a variant assignment selector");
  assert.match(addItemApi, /existingBatchSnapshots: conversionMode\s*\?\s*collectExistingBatchSnapshots\(collectOptions\.conversionBatches\)/);
  const collectSnapshots = new vm.Script("(" + helperSource[0] + ")").runInNewContext();
  const snapshots = collectSnapshots([
    { batchId: 85, storeId: 15, quantityRemaining: 60, variantId: null },
    { batchId: 86, storeId: 3, quantityRemaining: 10, variantId: null }
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(snapshots)), [
    { batchId: 85, storeId: 15, recordedQuantity: 60 },
    { batchId: 86, storeId: 3, recordedQuantity: 10 }
  ]);
  assert.doesNotMatch(addItemApi, /data-existing-batch-variant|data-existing-batch-quantity/);
});

test("conversion batch branch options include existing stock stores even when availability uses All Branches", () => {
  const source = addItemApi.match(/function branchInventorySelectedStores\(page\) \{[\s\S]*?\n  \}/);
  assert.ok(source, "batch branches should be derived from recorded store inventory during conversion");
  const branchInventorySelectedStores = new vm.Script(
    "(" + source[0] + ")"
  ).runInNewContext();
  const rows = [
    { value: "15", name: "ranniya diata store", checked: false },
    { value: "14", name: "Tetsing branch", checked: false },
    { value: "2", name: "Main branch", checked: true }
  ].map(function (store) {
    return {
      querySelector: function (selector) {
        return selector === "[data-store-option]"
          ? { value: store.value, checked: store.checked, dataset: { storeName: store.name } }
          : null;
      }
    };
  });
  const page = {
    dataset: { addItemEditMode: "true", variantConversionMode: "true" },
    getVariantConversionStores: function () { return [{ id: 15, name: "ranniya diata store" }]; },
    querySelectorAll: function (selector) {
      return selector === "[data-store-row]" ? rows : [];
    }
  };

  assert.deepEqual(
    JSON.parse(JSON.stringify(branchInventorySelectedStores(page).map(function (store) { return store.id; }))),
    [15, 2]
  );
});

test("variant stock totals for the conversion preview come from each branch's batch entries", () => {
  const source = addItemPage.match(/function getVariantBatchQuantity\(variantId, storeId\) \{[\s\S]*?\n    \}/);
  assert.ok(source, "variant quantities should be derived from Branch Inventory batches");
  function makeBatchRow(quantity) {
    return {
      querySelector: function (selector) {
        return selector === '[data-initial-batch-field="quantity"]'
          ? { value: String(quantity) }
          : null;
      }
    };
  }
  function makeGroup(variantKey, quantities) {
    return {
      dataset: { variantKey: String(variantKey) },
      querySelectorAll: function (selector) {
        return selector === "[data-initial-batch-row]" ? quantities.map(makeBatchRow) : [];
      }
    };
  }
  function makePanel(storeId, groups) {
    return {
      dataset: { storeId: String(storeId) },
      querySelectorAll: function (selector) {
        return selector === "[data-variant-batch-group]" ? groups : [];
      }
    };
  }
  const panels = [
    makePanel(2, [makeGroup(11, [12, 8]), makeGroup(12, [3])]),
    makePanel(3, [makeGroup(11, [4]), makeGroup(12, [9])])
  ];
  const page = {
    querySelectorAll: function (selector) {
      return selector === "[data-branch-inventory-panel]" ? panels : [];
    }
  };
  const getVariantBatchQuantity = new vm.Script(
    "(function (page) { " + source[0] + "; return getVariantBatchQuantity; })"
  ).runInNewContext()(page);

  assert.equal(getVariantBatchQuantity(11, 2), 20);
  assert.equal(getVariantBatchQuantity(12, 2), 3);
  assert.equal(getVariantBatchQuantity(11, 3), 4);
  assert.equal(getVariantBatchQuantity(99, 2), null);
});

test("variant controls preserve batch-managed store stock as read-only", () => {
  assert.match(addItemPage, /input\.readOnly = readOnly/);
  assert.match(addItemApi, /const lockBranchStockToBatches = Boolean\(page\.querySelector\("\[data-branch-inventory\]"\)\)/);
  assert.match(addItemApi, /stockInput\.title = "Automatically calculated from Branch Inventory batches"/);
});

test("valid opening batch costs satisfy purchase-cost validation for variant products", () => {
  assert.match(addItemApi, /if \(\(!isEditMode \|\| variantConversion \|\| savedVariantInventoryEdit\) && !barcodeCreationMode\) \{\s*const batchError = initialBatchValidationError\(page\)/);
  assert.match(addItemApi, /const branchInventoryProvidesPurchaseCosts = Boolean\(page\.querySelector\("\[data-branch-inventory\]"\)\)/);
  assert.match(addItemApi, /const openingBatchesProvidePurchaseCosts = \(!isEditMode \|\| variantConversion \|\| savedVariantInventoryEdit\) &&\s*\(branchInventoryProvidesPurchaseCosts \|\| hasSelectedOpeningBatches\(page\)\)/);
  assert.match(addItemApi, /function hasSelectedOpeningBatches\(page\) \{\s*return collectInitialBatches\(page\)\.length > 0;/);
  assert.match(addItemApi, /if \(hasSupplierSelected\(\) && !openingBatchesProvidePurchaseCosts\)/);
  assert.match(addItemApi, /else if \(!openingBatchesProvidePurchaseCosts\)/);
  assert.match(addItemApi, /setDynamicRequired\(manualCost, !hasSupplierSelected\(\) && !branchInventoryProvidesPurchaseCosts, "Manual Purchase Cost"\)/);
});

test("item save handling targets the Save Item button, not the Add variant button", () => {
  assert.match(addItemPage, /<button class="primary-button" type="button" data-save-item>Save Item<\/button>/);
  assert.match(addItemApi, /const saveButton = page\.querySelector\("\[data-save-item\]"\);/);
  assert.doesNotMatch(addItemApi, /const saveButton = page\.querySelector\("\.primary-button"\);/);
});

test("scanned barcode immediately populates the saved Barcode field", () => {
  assert.match(
    addItemApi,
    /barcodeInput\.addEventListener\("input", function \(\) \{[\s\S]*const scannedBarcode = barcodeInput\.value\.trim\(\);[\s\S]*productCodeInput\.value = scannedBarcode;[\s\S]*scheduleBarcodeLookup\(\);/
  );
});

test("successful item edits keep the confirmation open until the user chooses an action", () => {
  const successStart = addItemApi.indexOf("    function showSuccess(");
  const successEnd = addItemApi.indexOf("\n    function printGeneratedBarcode", successStart);
  const successHandler = addItemApi.slice(successStart, successEnd);

  assert.ok(successStart >= 0 && successEnd > successStart);
  assert.match(addItemApi, /if \(isEditMode && editProduct && window\.SakamotoApi\.updateProduct\)\s*\{\s*saveResult = await window\.SakamotoApi\.updateProduct/);
  assert.match(successHandler, /successModal\.classList\.add\("open"\)/);
  assert.match(successHandler, /successModal\.hidden = false/);
  assert.doesNotMatch(successHandler, /setTimeout|goToItemList/);
  assert.doesNotMatch(successHandler, /Redirecting to item list/);
  assert.match(addItemApi, /\.save-confirmation-branch-label\[hidden\]\s*\{\s*display:\s*none;/);
});

test("Add Item Store table keeps only availability, store, selling price, and optimal stock", () => {
  const rowMarkupSource = addItemApi.match(/function storeRowMarkup\(branch, checked, includeManualPurchaseCost, includeSellingPrice, includeLowStock, includeInStock, lockInStockToBatches\) \{[\s\S]*?\n  \}/);
  assert.ok(rowMarkupSource, "store rows should support an optional branch cost column");
  const storeRowMarkup = new vm.Script("(" + rowMarkupSource[0] + ")").runInNewContext({
    escapeHtml: function (value) { return String(value); }
  });
  const branch = { id: 1, name: "Main Branch" };
  const addItemRow = storeRowMarkup(branch, true, false, true, false, false, true);
  const barcodeCreationRow = storeRowMarkup(branch, true, true, false, true, true, false);
  const readOnlyInventoryRow = storeRowMarkup(branch, true, false, false, false, true, true);

  assert.equal((addItemRow.match(/<td\b/g) || []).length, 4);
  assert.doesNotMatch(addItemRow, /Low stock|data-store-field="lowStock"/);
  assert.doesNotMatch(addItemRow, /Manual Purchase Cost|defaultPurchaseCost/);
  assert.match(addItemRow, /data-store-field="price"/);
  assert.doesNotMatch(addItemRow, /data-store-field="inStock"/);
  assert.doesNotMatch(barcodeCreationRow, /data-store-field="inStock"[^>]*readonly/);
  assert.match(readOnlyInventoryRow, /data-store-field="inStock"[^>]*readonly aria-readonly="true"/);
  assert.equal((barcodeCreationRow.match(/<td\b/g) || []).length, 6);
  assert.match(barcodeCreationRow, /Low stock/);
  assert.match(barcodeCreationRow, /Manual Purchase Cost/);
  assert.doesNotMatch(barcodeCreationRow, /data-store-field="price"/);
  assert.match(addItemApi, /const storeColumnCount = 3 \+ Number\(includeBranchSellingPrice\) \+ Number\(includeBranchInStock\) \+/);
  assert.match(addItemApi, /const includeBranchInStock = !includeBranchSellingPrice/);
  assert.match(addItemApi, /\(includeBranchInStock \? '<th>In stock<\/th>' : ""\)/);
  assert.match(addItemApi, /if \(!isEditMode\) optionalSelectors\.push\("#expiration-date"\)/);
  assert.match(addItemApi, /\(includeBranchManualCost \? '<th data-branch-cost-heading>Manual Purchase Cost<\/th>' : ""\)/);
  assert.match(addItemApi, /\(includeBranchLowStock \? '<th>Low stock<\/th>' : ""\)/);
  assert.match(addItemApi, /stock\.lowStock = original[\s\S]*original\.low_stock \?\? 0/);
  assert.match(addItemApi, /Choose only one purchase cost source for this item\./);
  assert.match(addItemApi, /max="999999999\.999"/);
});

test("branch selling prices are collected independently for each selected store", () => {
  const source = addItemApi.match(/function collectStoreStocks\(page\) \{[\s\S]*?\n  \}/);
  const nullableSource = addItemApi.match(/function nullableNumericBranchValue\(row, field\) \{[\s\S]*?\n  \}/);
  const numericSource = addItemApi.match(/function numericBranchValue\(row, field\) \{[\s\S]*?\n  \}/);
  assert.ok(source && nullableSource && numericSource);
  const collectStoreStocks = new vm.Script(
    "(function () { " + nullableSource[0] + numericSource[0] + source[0] + "; return collectStoreStocks; })()"
  ).runInNewContext();
  const rows = [
    { storeId: "2", price: "15.50" },
    { storeId: "3", price: "19.25" }
  ].map(function (store) {
    return {
      querySelector: function (selector) {
        if (selector === "[data-store-option]") return { value: store.storeId, checked: true };
        const field = selector.match(/data-store-field="([^"]+)"/)?.[1];
        const values = {
          price: store.price,
          inStock: "0",
          lowStock: "",
          optimalStock: "",
          defaultPurchaseCost: ""
        };
        return field && values[field] !== undefined ? { value: values[field] } : null;
      }
    };
  });
  const collected = collectStoreStocks({ querySelectorAll: function () { return rows; } });
  assert.deepEqual(
    JSON.parse(JSON.stringify(collected.map(function (stock) { return [stock.storeId, stock.price]; }))),
    [[2, 15.5], [3, 19.25]]
  );
});

test("product payload preserves branch prices and assigns opening batch quantities to each branch", () => {
  const start = addItemApi.indexOf("  function collectProduct(page, options) {");
  const end = addItemApi.indexOf("\n  function hasSingleInitialStockStore", start);
  const source = addItemApi.slice(start, end);
  const collectProduct = new vm.Script(
    "(function () { " + source + "; return collectProduct; })()"
  ).runInNewContext({
    collectStoreStocks: function () {
      return [
        { storeId: 2, price: 15.5, inStock: 0, lowStock: 0, optimalStock: 0, defaultPurchaseCost: 10 },
        { storeId: 3, price: 19.25, inStock: 0, lowStock: 0, optimalStock: 0, defaultPurchaseCost: 10 }
      ];
    },
    value: function (_page, selector) {
      return {
        "#item-name": "Coffee",
        "#category": "Drinks",
        "#cost": "",
        "#default-purchase-cost": "10",
        "#barcode": "123",
        "#product-code": "123"
      }[selector] || "";
    },
    sumStoreStock: function (stocks) {
      return stocks.reduce(function (sum, stock) { return sum + stock.inStock; }, 0);
    },
    roundBatchQuantity: function (quantity) {
      return Math.round(Number(quantity || 0) * 1000) / 1000;
    },
    normalizeLookupBarcode: function (barcode) { return barcode; },
    parseJson: function () { return null; },
    applySingleStoreOpeningInventory: function () {},
    collectInitialBatches: function () {
      return [
        { storeId: 2, quantity: 12, expirationDate: "2027-03-10", unitCost: 18.25, sourceType: "supplier", sourceReference: "Supplier: Northwind Foods" },
        { storeId: 3, quantity: 8, expirationDate: "2026-11-01", unitCost: 20, sourceType: "local_grocery", sourceReference: "Local Grocery / Other Store" }
      ];
    }
  });
  const page = {
    dataset: { systemGeneratedBarcodeEdit: "false" },
    querySelector: function (selector) {
      if (selector === "input[name='sold-by']:checked") return { parentElement: { textContent: "Each" } };
      if (selector === "[data-all-stores]") return { checked: true };
      if (selector === "[data-store-selection-card]") return { hidden: false };
      if (selector === "[data-product-variants]") return {};
      if (selector === "[data-variants-enabled]") return { checked: false };
      if (selector === ".check-row input") return { checked: true };
      if (selector === ".stock-unit-select") return { value: "pcs" };
      return null;
    },
    querySelectorAll: function () {
      return [{ value: "2", checked: true }, { value: "3", checked: true }];
    },
    getProductVariants: function () { return []; }
  };

  const payload = collectProduct(page);
  assert.equal(payload.price, 15.5);
  assert.equal(payload.perBranchSellingPrice, true);
  assert.equal(payload.expirationDate, "2026-11-01");
  assert.deepEqual(JSON.parse(JSON.stringify(payload.initialBatches.map(function (batch) {
    return [batch.storeId, batch.variantName, batch.quantity, batch.expirationDate, batch.unitCost];
  }))), [
    [2, null, 12, "2027-03-10", 18.25],
    [3, null, 8, "2026-11-01", 20]
  ]);
  assert.deepEqual(
    JSON.parse(JSON.stringify(payload.storeStocks.map(function (stock) { return [stock.storeId, stock.price, stock.inStock]; }))),
    [[2, 15.5, 12], [3, 19.25, 8]]
  );
});

test("opening batch UI uses branch terminology and retains supplier details", () => {
  assert.match(addItemApi, /<h2>Branch Inventory<\/h2>/);
  assert.match(addItemApi, /<label for="branch-inventory-store">Branch<\/label>/);
  assert.match(addItemApi, /Select a branch in Branches above/);
  assert.match(addItemApi, /Select one or more branches in Branches above/);
  assert.match(addItemApi, /Enter opening stock separately for each batch with a different expiration date\. Each batch has its own quantity, expiration date, and purchase cost\./);
  assert.match(addItemApi, /data-initial-batch-field="supplierId"/);
  assert.match(addItemApi, /placeholder="Where was it purchased\?"/);
  assert.match(addItemApi, /<th class="batch-source-column">Supplier\/Where purchased<\/th>/);
  assert.match(addItemApi, /<th class="batch-cost-column">Cost \/ unit<\/th>/);
  assert.match(addItemApi, /\.branch-inventory-table \.batch-source-column\s*\{[^}]*min-width: 280px/);
  assert.match(addItemApi, /\.branch-inventory-table \.batch-cost-column\s*\{[^}]*min-width: 180px[^}]*padding-left: 24px/);
  assert.match(addItemApi, /<td class="batch-source-column" data-label="Supplier\/Where purchased">[\s\S]*data-initial-batch-field="supplierId"[\s\S]*data-initial-batch-field="sourceReference"/);
  const createBatchRow = addItemApi.match(/function createInitialBatchRow\(page, storeId, batch\) \{[\s\S]*?\n  \}/);
  assert.ok(createBatchRow);
  assert.match(createBatchRow[0], /populateInitialBatchSupplierSelects\(page, row\);/);
  assert.doesNotMatch(addItemApi, /<th>Supplier<\/th><th>Where purchased<\/th>/);
  assert.match(addItemApi, /<td colspan="7" class="store-selection-empty">No opening batches added\.<\/td>/);
  assert.doesNotMatch(addItemApi, /<th>Received<\/th>|data-label="Received"/);
  assert.match(addItemApi, /data-variant-batch-groups/);
  assert.match(addItemApi, /function variantBatchGroupMarkup\(storeId, variant\)/);
});

test("Branch Inventory is available for registration, conversion, and existing variant edits", () => {
  const renderSource = addItemApi.match(/function renderBranchInventory\(page, storeCard\) \{[\s\S]*?\n  \}/);
  const availabilitySource = addItemApi.match(/function syncBranchInventoryAvailability\(page\) \{[\s\S]*?\n  \}/);
  const visibilitySource = addItemApi.match(/function syncBranchInventoryVisibility\(page\) \{[\s\S]*?\n  \}/);
  assert.ok(renderSource);
  assert.ok(availabilitySource);
  assert.ok(visibilitySource);
  assert.match(renderSource[0], /card\.hidden = page\.dataset\.addItemEditMode === "true"/);

  const syncVisibility = new vm.Script("(" + visibilitySource[0] + ")").runInNewContext();
  const syncAvailability = new vm.Script("(" + availabilitySource[0] + ")").runInNewContext({
    syncBranchInventoryVisibility: syncVisibility,
    branchInventorySelectedStores: function () { return selectedStores; }
  });
  const makeControl = function (isStoreSelect) {
    return {
      disabled: false,
      isStoreSelect: isStoreSelect,
      isBatchEntry: !isStoreSelect,
      group: { dataset: { canAddInventory: "true" } },
      attributes: {},
      matches: function (selector) {
        if (selector === "[data-branch-inventory-store]") return this.isStoreSelect;
        return selector.indexOf("[data-add-initial-batch]") >= 0 && this.isBatchEntry;
      },
      closest: function (selector) {
        return selector === "[data-variant-batch-group]" ? this.group : null;
      },
      setAttribute: function (name, value) { this.attributes[name] = value; },
      removeAttribute: function (name) { delete this.attributes[name]; }
    };
  };
  const branchSelect = makeControl(true);
  const batchInput = makeControl(false);
  const addBatchButton = makeControl(false);
  const card = {
    hidden: false,
    querySelector: function () { return null; },
    querySelectorAll: function () { return [branchSelect, batchInput, addBatchButton]; }
  };
  const variantsToggle = { checked: true };
  let selectedStores = [{}];
  const page = {
    dataset: { addItemEditMode: "false" },
    querySelector: function (selector) {
      if (selector === "[data-branch-inventory]") return card;
      if (selector === "[data-variants-enabled]") return variantsToggle;
      return null;
    },
    querySelectorAll: function (selector) {
      return selector === "[data-store-option]:checked" ? selectedStores : [];
    }
  };

  syncAvailability(page);
  assert.equal(card.hidden, false);
  assert.equal(branchSelect.disabled, false);
  assert.equal(batchInput.disabled, false);
  assert.equal(addBatchButton.disabled, false);

  variantsToggle.checked = false;
  syncAvailability(page);
  assert.equal(branchSelect.disabled, false);
  assert.equal(batchInput.disabled, false);
  assert.equal(addBatchButton.disabled, false);

  selectedStores = [];
  syncAvailability(page);
  assert.equal(branchSelect.disabled, true);

  selectedStores = [{}];
  page.dataset.hasSavedVariants = "true";
  syncAvailability(page);
  assert.equal(branchSelect.disabled, false);
  assert.equal(batchInput.disabled, false);
  assert.equal(addBatchButton.disabled, false);
  batchInput.group.dataset.canAddInventory = "false";
  addBatchButton.group.dataset.canAddInventory = "false";
  syncAvailability(page);
  assert.equal(batchInput.disabled, true);
  assert.equal(addBatchButton.disabled, true);

  page.dataset.hasSavedVariants = "false";
  syncAvailability(page);
  assert.equal(branchSelect.disabled, false);

  function makeVisibilityPage(editMode, conversionMode, enabled, variantCount, hasSavedVariants) {
    const hint = { textContent: "" };
    const inventoryCard = {
      hidden: true,
      querySelector: function (selector) {
        return selector === "[data-branch-inventory-help]" ? hint : null;
      }
    };
    return {
      card: inventoryCard,
      hint: hint,
      page: {
        dataset: {
          addItemEditMode: editMode ? "true" : "false",
          variantConversionMode: conversionMode ? "true" : "false",
          hasSavedVariants: hasSavedVariants ? "true" : "false"
        },
        querySelector: function (selector) {
          if (selector === "[data-branch-inventory]") return inventoryCard;
          if (selector === "[data-variants-enabled]") return { checked: enabled };
          return null;
        },
        getProductVariants: function () { return new Array(variantCount).fill({ name: "Small" }); }
      }
    };
  }

  const regularEdit = makeVisibilityPage(true, true, false, 0);
  syncVisibility(regularEdit.page);
  assert.equal(regularEdit.card.hidden, true);

  const enabledWithoutDefinitions = makeVisibilityPage(true, true, true, 0);
  syncVisibility(enabledWithoutDefinitions.page);
  assert.equal(enabledWithoutDefinitions.card.hidden, true);

  const conversionReadyForEntry = makeVisibilityPage(true, true, true, 1);
  syncVisibility(conversionReadyForEntry.page);
  assert.equal(conversionReadyForEntry.card.hidden, false);
  assert.equal(
    conversionReadyForEntry.hint.textContent,
    "Enter the actual stock for each variant. Add batches separately and provide the quantity, expiration date, purchase source, supplier, and cost per unit. Existing stock will be used to calculate the stock difference."
  );

  const existingVariantEdit = makeVisibilityPage(true, false, true, 1, true);
  syncVisibility(existingVariantEdit.page);
  assert.equal(existingVariantEdit.card.hidden, false);
  assert.match(existingVariantEdit.hint.textContent, /Existing stock and batch history are read-only here/);

  const normalItemEdit = makeVisibilityPage(true, false, true, 1, false);
  syncVisibility(normalItemEdit.page);
  assert.equal(normalItemEdit.card.hidden, true);

  const registration = makeVisibilityPage(false, false, false, 0);
  syncVisibility(registration.page);
  assert.equal(registration.card.hidden, false);
  assert.equal(registration.hint.textContent, "");
});

test("Branch Inventory hides unavailable variants and only allows opening batches for empty branches", () => {
  const availabilitySource = addItemApi.match(/function isVariantAvailableInBranch\(variant, storeId\) \{[\s\S]*?\n  \}/);
  const addInventorySource = addItemApi.match(/function canAddVariantBranchInventory\(isAvailable, existingQuantity, hasSavedBatch, historyLoaded\) \{[\s\S]*?\n  \}/);
  assert.ok(availabilitySource, "variant availability should be evaluated per branch");
  assert.ok(addInventorySource, "opening batches should depend on branch-specific inventory");
  const isVariantAvailableInBranch = new vm.Script(
    "(function () { " + availabilitySource[0] + "; return isVariantAvailableInBranch; })()"
  ).runInNewContext();
  const canAddVariantBranchInventory = new vm.Script(
    "(function () { " + addInventorySource[0] + "; return canAddVariantBranchInventory; })()"
  ).runInNewContext();
  const test3 = { storeStocks: [{ storeId: 1, isAvailable: false }, { storeId: 2, isAvailable: true }] };

  assert.equal(isVariantAvailableInBranch(test3, 1), false);
  assert.equal(isVariantAvailableInBranch(test3, 2), true);
  assert.equal(canAddVariantBranchInventory(true, 0, false), true);
  assert.equal(canAddVariantBranchInventory(true, 3, false), false);
  assert.equal(canAddVariantBranchInventory(true, 0, true), false);
  assert.equal(canAddVariantBranchInventory(false, 0, false), false);
  assert.equal(canAddVariantBranchInventory(true, 0, false, false), false);
});

test("opening batches are collected only for selected stores with their own expiry and cost", () => {
  const source = addItemApi.match(/function collectInitialBatches\(page\) \{[\s\S]*?\n  \}/);
  assert.ok(source, "opening batches should be collected for product registration");
  const collectInitialBatches = new vm.Script(
    "(function () { " + source[0] + "; return collectInitialBatches; })()"
  ).runInNewContext();
  const fields = function (values) {
    return {
      querySelector: function (selector) {
        const field = selector.match(/data-initial-batch-field="([^"]+)"/)?.[1];
        if (!field) return null;
        return {
          value: values[field],
          selectedOptions: field === "supplierId" && values.supplierName
            ? [{ textContent: values.supplierName }]
            : []
        };
      }
    };
  };
  const panel = function (storeId, batchRows) {
    return {
      dataset: { storeId: String(storeId) },
      querySelectorAll: function (selector) {
        return selector === "[data-initial-batch-row]" ? batchRows : [];
      }
    };
  };
  const page = {
    querySelectorAll: function (selector) {
      if (selector === "[data-store-option]:checked") return [{ value: "2" }];
      if (selector === "[data-branch-inventory-panel]") {
        return [
          panel(2, [fields({
            quantity: "12",
            expirationDate: "2027-03-10",
            unitCost: "18.25",
            source: "supplier",
            supplierId: "9",
            supplierName: "Northwind Foods"
          }), fields({
            quantity: "8",
            expirationDate: "2026-11-01",
            unitCost: "20",
            source: "local_grocery",
            sourceReference: "Sunrise Grocery"
          })]),
          panel(3, [fields({
            quantity: "8",
            expirationDate: "2026-11-01",
            unitCost: "20",
            source: "local_grocery"
          })])
        ];
      }
      return [];
    }
  };

  const batches = collectInitialBatches(page);
  assert.deepEqual(JSON.parse(JSON.stringify(batches)), [
    {
      storeId: 2,
      variantName: null,
      quantity: 12,
      expirationDate: "2027-03-10",
      unitCost: 18.25,
      sourceType: "supplier",
      supplierId: 9,
      sourceReference: "Northwind Foods"
    },
    {
      storeId: 2,
      variantName: null,
      quantity: 8,
      expirationDate: "2026-11-01",
      unitCost: 20,
      sourceType: "local_grocery",
      supplierId: null,
      sourceReference: "Sunrise Grocery"
    }
  ]);
});

test("opening-batch validation rejects incomplete or invalid quantities and costs", () => {
  const source = addItemApi.match(/function initialBatchValidationError\(page\) \{[\s\S]*?\n  \}/);
  assert.ok(source, "opening batches should be validated before saving");
  const initialBatchValidationError = new vm.Script(
    "(function () { " + source[0] + "; return initialBatchValidationError; })()"
  ).runInNewContext({ isWeightVolumeProduct: function () { return false; } });
  const row = function (quantity, cost, sourceValue, sourceDetails) {
    const values = {
      quantity: { value: quantity },
      unitCost: { value: cost },
      source: { value: sourceValue },
      supplierId: {
        value: sourceDetails && sourceDetails.supplierId !== undefined
          ? sourceDetails.supplierId
          : sourceValue === "supplier" ? "9" : ""
      },
      sourceReference: {
        value: sourceDetails && sourceDetails.sourceReference !== undefined
          ? sourceDetails.sourceReference
          : sourceValue === "local_grocery" ? "Local Grocery" : ""
      }
    };
    return {
      querySelector: function (selector) {
        const field = selector.match(/data-initial-batch-field="([^"]+)"/)?.[1];
        return field ? values[field] : null;
      }
    };
  };
  const pageFor = function (batchRow) {
    const panel = {
      dataset: { storeId: "2" },
      querySelectorAll: function () { return [batchRow]; }
    };
    return {
      querySelectorAll: function (selector) {
        if (selector === "[data-store-option]:checked") return [{ value: "2" }];
        if (selector === "[data-branch-inventory-panel]") return [panel];
        return [];
      },
      querySelector: function () {
        return { dataset: { storeName: "Main Branch" } };
      }
    };
  };

  assert.match(initialBatchValidationError(pageFor(row("1.5", "10", "supplier"))).message, /valid batch quantity/);
  assert.match(initialBatchValidationError(pageFor(row("1000000000", "10", "supplier"))).message, /cannot exceed 999,999,999\.999/);
  assert.match(initialBatchValidationError(pageFor(row("2", "", "supplier"))).message, /valid batch cost/);
  assert.equal(initialBatchValidationError(pageFor(row("2", "10", "local_grocery"))), null);
  assert.match(initialBatchValidationError(pageFor(row("2", "10", "supplier", { supplierId: "" }))).message, /registered supplier/);
  assert.match(initialBatchValidationError(pageFor(row("2", "10", "local_grocery", { sourceReference: "" }))).message, /where this batch was purchased/);
});

test("Branch Inventory totals are calculated from opening batches", () => {
  const source = addItemApi.match(/function updateStoreInventoryPanel\(page, panel\) \{[\s\S]*?\n  \}/);
  assert.ok(source, "batch totals should populate the Branch Inventory summary");
  const updateStoreInventoryPanel = new vm.Script(
    "(function () { " + source[0] + "; return updateStoreInventoryPanel; })()"
  ).runInNewContext({
    roundBatchQuantity: function (quantity) { return Math.round(Number(quantity) * 1000) / 1000; },
    localDateString: function () { return "2026-11-25"; },
    syncItemExpirationFromInitialBatches: function () {}
  });

  const storeRow = {
    querySelector: function (selector) {
      if (selector === "[data-store-option]") return { value: "2" };
      return null;
    }
  };
  const batchRow = {
    querySelector: function (selector) {
      if (selector === '[data-initial-batch-field="quantity"]') return { value: "30" };
      if (selector === '[data-initial-batch-field="expirationDate"]') return { value: "2030-06-25" };
      return null;
    }
  };
  const rows = [batchRow];
  const metrics = {
    "[data-batch-total]": { textContent: "" },
    "[data-batch-active-count]": { textContent: "" },
    "[data-batch-expired-stock]": { textContent: "" },
    "[data-batch-near-expiry]": { textContent: "" }
  };
  const emptyRow = { hidden: false };
  const panel = {
    dataset: { storeId: "2" },
    querySelectorAll: function (selector) {
      return selector === "[data-initial-batch-row]" ? rows : [];
    },
    querySelector: function (selector) {
      return selector === "[data-initial-batch-empty]" ? emptyRow : metrics[selector] || null;
    }
  };
  const page = {
    querySelector: function () { return null; },
    querySelectorAll: function (selector) {
      return selector === "[data-store-row]" ? [storeRow] : [];
    }
  };

  updateStoreInventoryPanel(page, panel);
  assert.equal(metrics["[data-batch-total]"].textContent, "30");

  rows.length = 0;
  updateStoreInventoryPanel(page, panel);
  assert.equal(metrics["[data-batch-total]"].textContent, "0");
});

test("saved variant batches are counted once in their variant and branch totals", () => {
  const source = addItemApi.match(/function updateStoreInventoryPanel\(page, panel\) \{[\s\S]*?\n  \}/);
  assert.ok(source);
  const updateStoreInventoryPanel = new vm.Script(
    "(function () { " + source[0] + "; return updateStoreInventoryPanel; })()"
  ).runInNewContext({
    roundBatchQuantity: function (quantity) { return Math.round(Number(quantity) * 1000) / 1000; },
    localDateString: function () { return "2026-11-25"; },
    syncItemExpirationFromInitialBatches: function () {}
  });
  const savedBatch = {
    dataset: { quantityRemaining: "12", expirationDate: "2028-05-25" },
    querySelectorAll: function () { return []; }
  };
  const variantTotal = { textContent: "" };
  const emptyRow = { hidden: false };
  const group = {
    dataset: { variantName: "Small" },
    querySelectorAll: function (selector) {
      return selector === "[data-initial-batch-row]" ? [] :
        selector === "[data-saved-variant-batch-row]" ? [savedBatch] : [];
    },
    querySelector: function (selector) {
      return selector === "[data-variant-batch-total]" ? variantTotal :
        selector === "[data-initial-batch-empty]" ? emptyRow : null;
    }
  };
  const metrics = {
    "[data-batch-total]": { textContent: "" },
    "[data-batch-active-count]": { textContent: "" },
    "[data-batch-expired-stock]": { textContent: "" },
    "[data-batch-near-expiry]": { textContent: "" }
  };
  const panel = {
    dataset: { storeId: "2" },
    querySelectorAll: function (selector) {
      if (selector === "[data-initial-batch-row]" || selector === "[data-existing-batch-row]") return [];
      if (selector === "[data-saved-variant-batch-row]") return [savedBatch];
      if (selector === "[data-variant-batch-group]") return [group];
      return [];
    },
    querySelector: function (selector) { return metrics[selector] || null; }
  };
  const page = {
    querySelector: function () { return null; },
    querySelectorAll: function () { return []; }
  };

  updateStoreInventoryPanel(page, panel);

  assert.equal(metrics["[data-batch-total]"].textContent, "12");
  assert.equal(variantTotal.textContent, "12");
  assert.equal(emptyRow.hidden, true);
});
