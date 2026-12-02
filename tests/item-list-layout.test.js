const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const stockFilter = require("../assets/js/product-list-stock-filter");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("owner and manager item lists use the shared sales summary layout", () => {
  const owner = read("views/owner/product/item-list.html");
  const manager = read("views/manager/product/item-list.html");

  assert.match(owner, /item-list-reference\.css\?v=items-scroll-layout-41/);
  assert.match(manager, /item-list-reference\.css\?v=items-scroll-layout-41/);

  [owner, manager].forEach((html) => {
    assert.match(html, /data-keep-single-store-filter="true"/);

    const headerActions = html.match(/<div class="table-header-actions">([\s\S]*?)<\/div>/);
    assert.ok(headerActions, "table header actions should exist");
    assert.match(headerActions[1], /class="search-field"/);
    assert.match(headerActions[1], /class="primary-button add-item-button"/);
  });
});

test("owner and manager item lists retain standalone items with stock in the selected branch", () => {
  const product = {
    id: 99,
    name: "Standalone stocked item",
    hasVariants: false,
    isAvailable: false,
    storeIds: [14],
    storeStocks: [{ storeId: 14, inStock: 20, sellableStock: 20 }]
  };
  const productReadApi = read("backend/api/shared/productReadApi.js");
  const productService = read("backend/services/productService.js");

  assert.match(productReadApi, /res\.json\(\{ products: await listProducts\(user\) \}\)/);
  assert.match(productService, /products\.available_all_stores = 1 OR EXISTS \(SELECT 1 FROM product_store_inventory psi_filter/);

  [
    read("views/owner/product/item-list.html"),
    read("views/manager/product/Item-list.html")
  ].forEach((html) => {
    const filterSource = html.match(/function applyFilters\(\) \{[\s\S]*?\n      \}/);
    const renderSource = html.match(/function renderProducts\(products\) \{[\s\S]*?\n      \}/);
    assert.ok(filterSource, "item filters should exist");
    assert.ok(renderSource, "item rows should be rendered");
    let renderedProducts = [];
    const applyFilters = new vm.Script(
      "(function () { " + filterSource[0] + "; return applyFilters; })()"
    ).runInNewContext({
      allProducts: [product],
      searchInput: { value: "" },
      storeFilter: { value: "14" },
      categoryFilter: { value: "All categories" },
      stockFilter: { value: "All Statuses" },
      stockStatus: () => ({ label: "In Stock" }),
      renderProducts: (products) => { renderedProducts = products; },
      window: { SakamotoProductListStock: stockFilter }
    });

    applyFilters();
    assert.equal(renderedProducts.length, 1);
    assert.equal(renderedProducts[0].id, product.id);
    assert.match(renderSource[0], /rowsBody\.innerHTML = pageProducts\.map\(function \(product\)/);
    assert.doesNotMatch(renderSource[0], /product\.isAvailable|product\.is_available/);
  });
});

test("owner parent item name shows a variant count instead of repeated variant names", () => {
  const owner = read("views/owner/product/item-list.html");
  const variantsHelper = owner.match(/function productVariants\(product\) \{[\s\S]*?\n      \}/);
  const nameHelper = owner.match(/function productVariantName\(variant\) \{[\s\S]*?\n      \}/);
  const displayedBranchStocks = owner.match(/function displayedBranchStocks\(product\) \{[\s\S]*?\n      \}/);
  const displayedVariantBranchStocks = owner.match(/function displayedVariantBranchStocks\(product, variant\) \{[\s\S]*?\n      \}/);
  const displayedProductVariants = owner.match(/function displayedProductVariants\(product\) \{[\s\S]*?\n      \}/);
  const countHelper = owner.match(/function itemVariantCountMarkup\(product\) \{[\s\S]*?\n      \}/);

  assert.ok(variantsHelper, "variant data should be normalized before rendering");
  assert.ok(nameHelper, "variant names should be normalized");
  assert.ok(displayedBranchStocks, "parent branch filter should be available");
  assert.ok(displayedVariantBranchStocks, "variant availability should be branch-aware");
  assert.ok(displayedProductVariants, "only branch-available variants should be counted");
  assert.ok(countHelper, "variant count should be rendered by a dedicated helper");
  const renderVariantCount = new vm.Script(
    "(function () { " + nameHelper[0] + variantsHelper[0] + displayedBranchStocks[0] +
      displayedVariantBranchStocks[0] + displayedProductVariants[0] + countHelper[0] +
      "; return itemVariantCountMarkup; })()"
  ).runInNewContext({ storeFilter: { value: "All Stores" } });

  assert.equal(renderVariantCount({
    hasVariants: true,
    storeStocks: [{ storeId: 2 }],
    variants: [
      { name: "Blue", storeStocks: [{ storeId: 2, isAvailable: true }] },
      { name: "Green", storeStocks: [{ storeId: 2, isAvailable: true }] }
    ]
  }), '<div class="item-variant-names"><div class="item-variant-name">2 Variants</div></div>');
  assert.equal(renderVariantCount({
    hasVariants: true,
    storeStocks: [{ storeId: 2 }],
    variants: [{ name: "Blue", storeStocks: [{ storeId: 2, isAvailable: true }] }]
  }), '<div class="item-variant-names"><div class="item-variant-name">1 Variant</div></div>');
  assert.equal(renderVariantCount({
    hasVariants: true,
    storeStocks: [{ storeId: 2 }],
    variants: [{ name: "Unavailable", storeStocks: [{ storeId: 2, isAvailable: false }] }]
  }), "");
  assert.match(owner, /const variants = displayedProductVariants\(product\);\s*const variantCountMarkup = itemVariantCountMarkup\(product\)/);
  assert.match(owner, /const variantCountMarkup = itemVariantCountMarkup\(product\)/);
  assert.match(owner, /<strong>\$\{escapeHtml\(product\.name\)\}<\/strong>[\s\S]*\$\{variantCountMarkup\}[\s\S]*\$\{escapeHtml\(product\.barcode \|\| product\.productCode \|\| ""\)\}/);
  assert.doesNotMatch(owner, /function itemVariantMarkup\(product\)/);

  const css = read("assets/css/item-list-reference.css");
  assert.match(css, /\.owner-page \.items-page \.item-name strong,[\s\S]*?font-weight: 700 !important/);
  assert.match(css, /\.owner-page \.items-page \.item-variant-name,[\s\S]*?font-weight: 400 !important/);
});

test("manager parent item name shows a variant count and keeps variants expandable", () => {
  const manager = read("views/manager/product/Item-list.html");

  const variantsHelper = manager.match(/function productVariants\(product\) \{[\s\S]*?\n      \}/);
  const nameHelper = manager.match(/function productVariantName\(variant\) \{[\s\S]*?\n      \}/);
  const displayedBranchStocks = manager.match(/function displayedBranchStocks\(product\) \{[\s\S]*?\n      \}/);
  const displayedVariantBranchStocks = manager.match(/function displayedVariantBranchStocks\(product, variant\) \{[\s\S]*?\n      \}/);
  const displayedProductVariants = manager.match(/function displayedProductVariants\(product\) \{[\s\S]*?\n      \}/);
  const countHelper = manager.match(/function itemVariantCountMarkup\(product\) \{[\s\S]*?\n      \}/);
  assert.ok(variantsHelper, "variant data should be normalized before rendering");
  assert.ok(nameHelper, "variant names should be normalized");
  assert.ok(countHelper, "variant count should be rendered by a dedicated helper");
  const renderVariantCount = new vm.Script(
    "(function () { " + nameHelper[0] + variantsHelper[0] + displayedBranchStocks[0] +
      displayedVariantBranchStocks[0] + displayedProductVariants[0] + countHelper[0] +
      "; return itemVariantCountMarkup; })()"
  ).runInNewContext({ storeFilter: { value: "All Stores" } });

  assert.equal(renderVariantCount({
    hasVariants: true,
    storeStocks: [{ storeId: 2 }],
    variants: [
      { name: "Blue", storeStocks: [{ storeId: 2, isAvailable: true }] },
      { name: "Green", storeStocks: [{ storeId: 2, isAvailable: true }] }
    ]
  }), '<div class="item-variant-names"><div class="item-variant-name">2 Variants</div></div>');
  assert.equal(renderVariantCount({
    hasVariants: true,
    storeStocks: [{ storeId: 2 }],
    variants: [{ name: "Unavailable", storeStocks: [{ storeId: 2, isAvailable: false }] }]
  }), "");
  assert.match(manager, /const variants = displayedProductVariants\(product\);\s*const variantCountMarkup = itemVariantCountMarkup\(product\)/);
  assert.match(manager, /const variantCountMarkup = itemVariantCountMarkup\(product\)/);
  assert.match(manager, /<strong>\$\{escapeHtml\(product\.name\)\}<\/strong>[\s\S]*\$\{variantCountMarkup\}[\s\S]*\$\{escapeHtml\(product\.barcode \|\| product\.productCode \|\| ""\)\}/);
  assert.doesNotMatch(manager, /function itemVariantMarkup\(product\)/);
  assert.match(manager, /\$\{variantDetailRowsMarkup\(product\)\}/);
  assert.match(manager, /toggle\.addEventListener\("click", toggleVariantRows\)/);
  assert.match(manager, /\.variant-detail-row\[hidden\]\s*\{\s*display: none !important;/);
});

test("Owner and Manager parent variant cells summarize rather than stack variant values", () => {
  const pages = [
    read("views/owner/product/item-list.html"),
    read("views/manager/product/Item-list.html")
  ];

  pages.forEach((html) => {
    const helperNames = [
      "productVariantName",
      "productVariants",
      "productBranchValueMarkup",
      "displayedBranchStocks",
      "variantParentStockMarkup"
    ];
    const helpers = helperNames.map((name) => {
      const helper = html.match(new RegExp(`function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n      \\}`));
      assert.ok(helper, `${name} helper should exist`);
      return helper[0];
    });
    const helpersContext = {
      branchValueMarkup: () => "existing value",
      displayStockMarkup: () => "existing stock",
      storeFilter: { value: "All Stores" },
      escapeHtml: (value) => String(value),
      window: { SakamotoProductListStock: stockFilter }
    };
    const renderHelpers = new vm.Script(
      "(function () { " + helpers.join("\n") +
        "; return { parentValues: productBranchValueMarkup, parentStock: variantParentStockMarkup }; })()"
    ).runInNewContext(helpersContext);
    const product = {
      id: 1,
      trackStock: true,
      hasVariants: true,
      variants: [{ name: "Blue" }, { name: "Green" }],
      storeStocks: [{ storeId: 2, inStock: 50 }, { storeId: 3, inStock: 60 }]
    };
    const markup = renderHelpers.parentValues(product, () => "variant value");

    assert.equal((markup.match(/>Varies<\/span>/g) || []).length, 2);
    assert.doesNotMatch(markup, /Blue|Green|variant value/);
    assert.equal(renderHelpers.parentValues({ hasVariants: false, variants: [] }, () => "value"), "existing value");
    assert.match(renderHelpers.parentStock(product), />110<\/span>/);
    helpersContext.storeFilter.value = "3";
    assert.match(renderHelpers.parentStock(product), />60<\/span>/);
    assert.equal(
      renderHelpers.parentStock({ hasVariants: false, variants: [] }),
      "existing stock"
    );
    assert.match(html, /data-label="Salable Stock">\$\{variantParentStockMarkup\(product\)\}<\/td>/);
    assert.match(html, /data-label="Exp\. Date">\$\{productBranchValueMarkup\(product, branchExpiryMarkup\)\}<\/td>/);
    assert.match(html, /data-label="Price">\$\{productBranchValueMarkup\(product, function \(stock, entry, variant\)/);
    assert.match(html, /data-label="Cost">\$\{productBranchValueMarkup\(product, function \(stock, entry, variant\)/);
    assert.match(html, /data-label="Margin">\$\{productBranchValueMarkup\(product, branchMarginMarkup\)\}<\/td>/);
  });
});

test("Owner and Manager expanded rows use per-variant batch-aware values and status", () => {
  const owner = read("views/owner/product/item-list.html");
  const manager = read("views/manager/product/Item-list.html");
  const sharedHelpers = [
    "productVariantName",
    "productVariants",
    "displayedProductVariants",
    "variantDetailRowsMarkup",
    "itemVariantCountMarkup",
    "displayedVariantBranchStocks",
    "variantEnabledAtBranch",
    "variantBranchValueMarkup",
    "variantStockMarkup",
    "variantStockStatusMarkup",
    "variantQuantityMarkup",
    "variantStockForStore",
    "variantStockRows",
    "variantInventoryStock",
    "variantSellableQuantity",
    "variantStockTotal",
    "variantStatusMarkup",
    "variantBatchValue"
  ];
  const supportHelpers = [
    "branchExpiryMarkup",
    "branchPrice",
    "branchCost",
    "branchLatestPurchaseCost",
    "branchMargin",
    "branchMarginMarkup",
    "formatMoneyMarkup",
    "formatMoney",
    "formatDate"
  ];
  const getFunction = (html, name) => {
    const helper = html.match(new RegExp(`function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n      \\}`));
    assert.ok(helper, `${name} helper should exist`);
    return helper[0];
  };
  const helpers = sharedHelpers.concat(supportHelpers).map((name) => getFunction(owner, name));
  sharedHelpers.forEach((name) => {
    assert.equal(getFunction(manager, name), getFunction(owner, name), `${name} should match between roles`);
  });
  for (const html of [owner, manager]) {
    assert.match(html, /registeredVariants\.length === 1 && Number\(registeredVariants\[0\]\.id\) === Number\(variant\.id\)/);
    assert.match(html, /product-list-stock-filter\.js\?v=sellable-stock-4/);
  }
  const batches = stockFilter.indexVariantBatchValues([
    { productId: 7, variantId: 10, storeId: 2, stock: 50, stockCondition: "sellable", unitCost: 30, expirationDate: "2027-05-25" },
    { productId: 7, variantId: 10, storeId: 2, stock: 3, stockCondition: "sellable", unitCost: 30, expirationDate: "2025-05-25" },
    { productId: 7, variantId: 10, storeId: 2, stock: 2, stockCondition: "expired", unitCost: 30, expirationDate: "2025-05-25" },
    { productId: 7, variantId: 10, storeId: 2, stock: 1, stockCondition: "damaged", unitCost: 30, expirationDate: "2025-05-25" },
    { productId: 7, variantId: 11, storeId: 2, stock: 60, stockCondition: "sellable", unitCost: 30, expirationDate: "2026-12-26" },
    { productId: 7, variantId: null, storeId: 2, stock: 11, stockCondition: "sellable", unitCost: 15 }
  ], new Date(2026, 0, 1));
  const storeFilter = { value: "All Stores" };
  const renderVariantRows = new vm.Script(
    "(function () { " + helpers.join("\n") +
      "; return { variantDetailRowsMarkup, itemVariantCountMarkup, variantBatchValue }; })()"
  ).runInNewContext({
    batchExpiryLoadError: null,
    variantBatchValues: batches,
    displayedBranchStocks: (product) => {
      const stocks = Array.isArray(product.storeStocks) ? product.storeStocks : [];
      if (!storeFilter.value || storeFilter.value === "All Stores") return stocks;
      return stocks.filter((stock) =>
        String(stock.storeId ?? stock.store_id ?? "") === String(storeFilter.value)
      );
    },
    storeFilter,
    branchBranchMarkup: (product) => '<span class="item-store-branch-list">' +
      product.storeStocks.map((stock) => '<span class="item-store-branch-entry">' + stock.storeName + "</span>").join("") +
      "</span>",
    formatMoney: (value) => value === null || value === undefined ? "-" : "PHP " + Number(value).toFixed(2),
    escapeHtml: (value) => String(value).replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[character]),
    window: { SakamotoProductListStock: stockFilter }
  });

  const markup = renderVariantRows.variantDetailRowsMarkup({
    id: 7,
    hasVariants: true,
    trackStock: true,
    lowStock: 5,
    category: "Caffeine",
    storeStocks: [{ storeId: 2, storeName: "Main Store", lowStock: 5 }],
    variants: [
      {
        id: 10,
        name: "Blue",
        price: 150,
        stocks: { "2": 56 },
        storeStocks: [{ storeId: 2, sellingPrice: 165, isAvailable: true }]
      },
      {
        id: 11,
        name: "Green",
        price: 120,
        stocks: { "2": 60 },
        storeStocks: [{ storeId: 2, isAvailable: true }]
      }
    ]
  });
  const variantRows = Array.from(markup.matchAll(/<tr class="variant-detail-row"[\s\S]*?<\/tr>/g), (match) => match[0]);

  assert.equal(variantRows.length, 2);
  assert.match(variantRows[0], /Blue/);
  assert.match(variantRows[0], /stock-quantity-in-stock">50<\/span>/);
  assert.match(variantRows[0], /Main Store/);
  assert.match(variantRows[0], /Caffeine/);
  assert.match(variantRows[0], /05\/25\/2027/);
  assert.match(variantRows[0], /PHP 165\.00/);
  assert.match(variantRows[0], /PHP 30\.00/);
  assert.match(variantRows[0], /PHP 135\.00/);
  assert.match(variantRows[0], /In Stock/);
  assert.match(variantRows[1], /Green/);
  assert.match(variantRows[1], /stock-quantity-in-stock">60<\/span>/);
  assert.match(variantRows[1], /12\/26\/2026/);
  assert.match(variantRows[1], /PHP 120\.00/);
  assert.match(variantRows[1], /PHP 90\.00/);
  assert.equal(
    renderVariantRows.variantBatchValue({
      id: 7,
      hasVariants: true,
      variants: [{ id: 10, name: "Blue", storeStocks: [{ storeId: 2, isAvailable: true }] }]
    }, { id: 10, name: "Blue" }, { storeId: 2 }).quantity,
    67
  );

  const availabilityProduct = {
    id: 8,
    hasVariants: true,
    trackStock: true,
    lowStock: 5,
    category: "Caffeine",
    storeStocks: [
      { storeId: 14, storeName: "Tetsing branch", lowStock: 5 },
      { storeId: 15, storeName: "ranniya diata store", lowStock: 5 }
    ],
    variants: [
      {
        id: 80,
        name: "test1",
        stocks: { "14": 0, "15": 60 },
        storeStocks: [
          { storeId: 14, inStock: 0, isAvailable: false },
          { storeId: 15, inStock: 60, isAvailable: true }
        ]
      },
      {
        id: 81,
        name: "test2",
        stocks: { "14": 0, "15": 90 },
        storeStocks: [
          { storeId: 14, inStock: 0, isAvailable: false },
          { storeId: 15, inStock: 90, isAvailable: true }
        ]
      },
      {
        id: 82,
        name: "test3",
        stocks: { "14": 90, "15": 0 },
        storeStocks: [
          { storeId: 14, inStock: 90, isAvailable: true },
          { storeId: 15, inStock: 0, isAvailable: false }
        ]
      },
      {
        id: 83,
        name: "Received variant",
        stocks: { "14": 20, "15": 0 },
        storeStocks: [
          { storeId: 14, inStock: 20, sellableStock: 20, isAvailable: false },
          { storeId: 15, inStock: 0, sellableStock: 0, isAvailable: false }
        ]
      }
    ]
  };
  const availabilityMarkup = renderVariantRows.variantDetailRowsMarkup(availabilityProduct);
  const availabilityRows = Array.from(
    availabilityMarkup.matchAll(/<tr class="variant-detail-row"[\s\S]*?<\/tr>/g),
    (match) => match[0]
  );
  assert.equal(availabilityRows.length, 4);
  assert.match(availabilityRows[0], /ranniya diata store/);
  assert.doesNotMatch(availabilityRows[0], /Tetsing branch/);
  assert.equal((availabilityRows[0].match(/stock-quantity-branch-entry/g) || []).length, 1);
  assert.match(availabilityRows[1], /ranniya diata store/);
  assert.doesNotMatch(availabilityRows[1], /Tetsing branch/);
  assert.match(availabilityRows[2], /Tetsing branch/);
  assert.doesNotMatch(availabilityRows[2], /ranniya diata store/);
  assert.match(availabilityRows[3], /Received variant/);
  assert.match(availabilityRows[3], /Tetsing branch/);

  storeFilter.value = "14";
  const selectedBranchMarkup = renderVariantRows.variantDetailRowsMarkup(availabilityProduct);
  const selectedBranchRows = Array.from(
    selectedBranchMarkup.matchAll(/<tr class="variant-detail-row"[\s\S]*?<\/tr>/g),
    (match) => match[0]
  );
  assert.equal(selectedBranchRows.length, 2);
  assert.match(selectedBranchRows[0], /test3/);
  assert.match(selectedBranchRows[1], /Received variant/);
  assert.doesNotMatch(selectedBranchMarkup, /test1|test2/);
  assert.equal(
    renderVariantRows.itemVariantCountMarkup(availabilityProduct),
    '<div class="item-variant-names"><div class="item-variant-name">2 Variants</div></div>'
  );
  storeFilter.value = "All Stores";

  [owner, manager].forEach((html) => {
    assert.match(html, /\$\{variantDetailRowsMarkup\(product\)\}/);
    assert.match(html, /data-label="Category">\$\{escapeHtml\(product\.category \|\| "No category"\)\}<\/td>/);
    assert.match(html, /data-label="Exp\. Date">\$\{variantBranchValueMarkup\(product, variant, branchExpiryMarkup\)\}<\/td>/);
    assert.match(html, /data-label="Stock Status">\$\{variantStockStatusMarkup\(product, variant\)\}<\/td>/);
  });

  const toggleSource = getFunction(owner, "toggleVariantRows");
  assert.equal(getFunction(manager, "toggleVariantRows"), toggleSource);
  const detailRows = [
    { dataset: { variantParentId: "8" }, hidden: true },
    { dataset: { variantParentId: "9" }, hidden: true }
  ];
  const parentRow = {
    dataset: { productId: "8" },
    querySelector: () => ({ textContent: "Juice" })
  };
  const attributes = { "aria-expanded": "false" };
  const toggle = {
    closest: () => parentRow,
    getAttribute: (name) => attributes[name],
    setAttribute: (name, value) => { attributes[name] = value; }
  };
  const toggleHandler = new vm.Script(
    "(function () { " + toggleSource + "; return toggleVariantRows; })()"
  ).runInNewContext({ rowsBody: { querySelectorAll: () => detailRows }, Array });
  let propagationStopped = 0;
  const event = { currentTarget: toggle, stopPropagation: () => { propagationStopped += 1; } };

  toggleHandler(event);
  assert.equal(attributes["aria-expanded"], "true");
  assert.equal(detailRows[0].hidden, false);
  assert.equal(detailRows[1].hidden, true);
  toggleHandler(event);
  assert.equal(attributes["aria-expanded"], "false");
  assert.equal(detailRows[0].hidden, true);
  assert.equal(propagationStopped, 2);
});

test("expanded variant cells render one variant value per branch", () => {
  const owner = read("views/owner/product/item-list.html");
  const manager = read("views/manager/product/Item-list.html");

  [owner, manager].forEach((html) => {
    const source = html.match(/function variantBranchValueMarkup\(product, variant, renderValue\) \{[\s\S]*?\n      \}/);
    const availabilityHelper = html.match(/function displayedVariantBranchStocks\(product, variant\) \{[\s\S]*?\n      \}/);
    assert.ok(source, "expanded variant value cells should use a single-variant renderer");
    assert.ok(availabilityHelper, "expanded variant values should respect per-branch availability");
    const branchValueMarkup = new vm.Script(
      "(function () { " + availabilityHelper[0] + source[0] + "; return variantBranchValueMarkup; })()"
    ).runInNewContext({
      displayedBranchStocks: function () { return [{ storeId: 2 }, { storeId: 3 }]; }
    });
    const markup = branchValueMarkup({}, {
      name: "Blue",
      storeStocks: [
        { storeId: 2, isAvailable: true },
        { storeId: 3, isAvailable: true }
      ]
    }, function (stock, product, variant) {
      return variant.name + " " + stock.storeId;
    });

    assert.equal((markup.match(/Blue/g) || []).length, 2);
    assert.match(markup, /Blue 2/);
    assert.match(markup, /Blue 3/);
    assert.doesNotMatch(markup, /item-variant-value-list|Green/);
    assert.match(html, /function branchPrice\(stock, product, variant\)[\s\S]*?variant\.price/);
    assert.match(html, /function branchCost\(stock, product, variant\)[\s\S]*?variantBatchValue\(product, variant, stock\)/);
    assert.match(html, /function branchMargin\(stock, product, variant\)[\s\S]*?branchPrice\(stock, product, variant\)[\s\S]*?branchCost\(stock, product, variant\)/);
    assert.match(html, /function branchExpiryMarkup\(stock, product, variant\)[\s\S]*?variantBatchValue\(product, variant, stock\)/);
    assert.match(html, /data-label="Price">\$\{variantBranchValueMarkup\(product, variant, function/);
    assert.match(html, /data-label="Cost">\$\{variantBranchValueMarkup\(product, variant, function/);
  });
});

test("owner and manager item lists omit POS availability badges for all variant branches", () => {
  [
    read("views/owner/product/item-list.html"),
    read("views/manager/product/Item-list.html")
  ].forEach((html) => {
    const branchMarkupSource = html.match(/function branchBranchMarkup\(product\) \{[\s\S]*?\n      \}/);
    assert.ok(branchMarkupSource);
    assert.doesNotMatch(branchMarkupSource[0], /isAvailable|is_available|Available in POS|Disabled in POS|Availability unknown/);

    const branchMarkup = new vm.Script(
      "(function () { " + branchMarkupSource[0] + "; return branchBranchMarkup; })()"
    ).runInNewContext({
      displayedBranchStocks: (product) => product.storeStocks,
      uniqueStoresById: () => [],
      allStores: [],
      escapeHtml: (value) => String(value)
    })({
      storeStocks: [
        { storeId: 14, storeName: "Testing branch", isAvailable: true },
        { storeId: 15, storeName: "Second branch", isAvailable: false }
      ]
    });
    assert.equal(
      branchMarkup,
      '<span class="item-store-branch-list"><span class="item-store-branch-entry">Testing branch</span><span class="item-store-branch-entry">Second branch</span></span>'
    );
    assert.doesNotMatch(branchMarkup, /Available in POS|Disabled in POS|Availability unknown/);

    const countSource = html.match(/function itemVariantCountMarkup\(product\) \{[\s\S]*?\n      \}/);
    assert.ok(branchMarkupSource);
    assert.ok(countSource);
    assert.doesNotMatch(countSource[0], /available in POS at this branch/);

    const countMarkup = new vm.Script(
      "(function () { " + countSource[0] + "; return itemVariantCountMarkup; })()"
    ).runInNewContext({
      displayedProductVariants: () => [{ name: "test1" }, { name: "test2" }],
      Array
    });
    assert.match(countMarkup({}), /2 Variants/);
    assert.doesNotMatch(countMarkup({}), /available in POS at this branch/);
  });
});

test("mobile Add Item button matches the compact regular Arial typography", () => {
  const css = read("assets/css/item-list-reference.css");
  const mobileTypography = css.match(/@media \(max-width: 760px\)\s*\{[\s\S]*?font-family: Arial, Helvetica, sans-serif !important;[\s\S]*?\n\}/);

  assert.ok(mobileTypography, "mobile button typography override should exist");
  assert.match(mobileTypography[0], /\.owner-page \.items-page\.items-page \.table-header-actions \.add-item-button\.primary-button/);
  assert.match(mobileTypography[0], /\.manager-page \.items-page\.items-page \.table-header-actions \.add-item-button\.primary-button/);
  assert.match(mobileTypography[0], /font-size: 12\.48px !important/);
  assert.match(mobileTypography[0], /font-weight: 400 !important/);
  assert.match(mobileTypography[0], /line-height: 12\.48px !important/);
});

test("manager item list mirrors Owner columns and branch-specific stock rendering", () => {
  const manager = read("views/manager/product/Item-list.html");
  const css = read("assets/css/item-list-reference.css");
  const tableMarkup = manager.match(/<table class="items-table">([\s\S]*?)<\/table>/);

  assert.ok(tableMarkup, "Manager table should exist");
  assert.match(tableMarkup[1], /class="item-expiration-column"/);
  assert.match(tableMarkup[1], /class="item-store-column"/);
  assert.match(tableMarkup[1], /<th>Item Name<\/th>\s*<th><span class="stock-quantity-heading"><span>Salable Stock<\/span><\/span><\/th>\s*<th>Branch<\/th>\s*<th>Category<\/th>\s*<th>Exp\. Date<\/th>/);
  assert.match(tableMarkup[1], /class="stock-quantity-heading"/);
  assert.match(manager, /<td class="item-branch-value-cell" data-label="Exp\. Date">\$\{productBranchValueMarkup\(product, branchExpiryMarkup\)\}<\/td>/);
  assert.match(manager, /<td data-label="Salable Stock">\$\{variantParentStockMarkup\(product\)\}<\/td>/);
  assert.match(manager, /<td data-label="Salable Stock">\$\{variantParentStockMarkup\(product\)\}<\/td>\s*<td data-label="Branch">\$\{branchBranchMarkup\(product\)\}<\/td>/);
  assert.match(manager, /headers: \[[^\]]*"Item Name", "Salable Stock", "Branch", "Category"/);
  assert.match(manager, /<td data-label="Stock Status">\$\{branchStockStatusMarkup\(product, status\)\}<\/td>/);
  assert.match(manager, /SakamotoProductListStock\.branchStatuses\(product, selectedBranchId\)/);
  assert.match(manager, /SakamotoProductListStock\.quantityStatus\(\{/);
  assert.match(manager, /alignBranchStatusBadges\(\)/);
  assert.match(css, /\.manager-page \.items-page \.stock-quantity-branch-entry\s*\{[\s\S]*?grid-template-columns:\s*minmax\(0,\s*1fr\) !important/);
  assert.match(css, /\.manager-page \.items-page \.stock-status-branch-entry > \.status-pill\.in-stock/);
  assert.match(css, /\.manager-page \.items-page \.stock-status-branch-entry > \.status-pill\.low-stock/);
  assert.match(css, /\.manager-page \.items-page \.stock-status-branch-entry > \.status-pill\.out-stock/);
  assert.match(css, /\.manager-page \.items-page \.item-store-branch-list/);
  assert.doesNotMatch(manager.match(/function displayStockMarkup\(product\) \{[\s\S]*?function displayedBranchStocks/)[0], /stock-branch-name|storeName/);
  assert.match(manager, /window\.SakamotoApi\.getProducts\(\)/);
  assert.match(manager, /window\.SakamotoApi\.getStores\(\)/);
  assert.match(manager, /function canShowAllStoresOption\(\)/);
  assert.match(manager, /function accessibleBranchCountForCurrentUser\(\)/);
  assert.match(manager, /const page = document\.querySelector\("\.manager-page"\)/);
  assert.doesNotMatch(manager, /ensureOwnerWorkspace/);
});

test("manager expiration date formatting matches Owner and handles missing or invalid dates", () => {
  const owner = read("views/owner/product/item-list.html");
  const manager = read("views/manager/product/Item-list.html");
  const formatDateFunction = /function formatDate\(value\) \{[\s\S]*?\n\s{6}\}/;
  const ownerFunction = owner.match(formatDateFunction);
  const managerFunction = manager.match(formatDateFunction);

  assert.ok(ownerFunction, "Owner date formatter should exist");
  assert.ok(managerFunction, "Manager date formatter should be defined");

  const ownerFormatDate = new vm.Script("(" + ownerFunction[0] + ")").runInNewContext();
  const managerFormatDate = new vm.Script("(" + managerFunction[0] + ")").runInNewContext();

  [undefined, null, "", "not-a-date", "2026-10-21", "2026-10-21T12:30:00Z"].forEach((value) => {
    assert.equal(managerFormatDate(value), ownerFormatDate(value));
  });
  assert.equal(managerFormatDate(undefined), "-");
  assert.equal(managerFormatDate("not-a-date"), "not-a-date");
  assert.equal(managerFormatDate("2026-10-21"), "10/21/2026");
  assert.match(manager, /data-label="Exp\. Date">\$\{productBranchValueMarkup\(product, branchExpiryMarkup\)\}/);
  assert.match(manager, /data-label="Exp\. Date">\$\{variantBranchValueMarkup\(product, variant, branchExpiryMarkup\)\}/);
});

test("owner and manager item details align branch values with sellable stock branches", () => {
  const owner = read("views/owner/product/item-list.html");
  const manager = read("views/manager/product/Item-list.html");
  const css = read("assets/css/item-list-reference.css");

  [owner, manager].forEach((html) => {
    assert.match(html, /data-label="Category">\$\{escapeHtml\(product\.category \|\| "No category"\)\}<\/td>/);
    assert.match(html, /data-label="Exp\. Date">\$\{productBranchValueMarkup\(product, branchExpiryMarkup\)\}<\/td>/);
    assert.match(html, /data-label="Price">\$\{productBranchValueMarkup\(product, function \(stock, entry, variant\)/);
    assert.match(html, /data-label="Cost">\$\{productBranchValueMarkup\(product, function \(stock, entry, variant\)/);
    assert.match(html, /data-label="Margin">\$\{productBranchValueMarkup\(product, branchMarginMarkup\)\}<\/td>/);
    assert.match(html, /data-label="Exp\. Date">\$\{variantBranchValueMarkup\(product, variant, branchExpiryMarkup\)\}<\/td>/);
    assert.match(html, /data-label="Price">\$\{variantBranchValueMarkup\(product, variant, function/);
    assert.match(html, /data-label="Cost">\$\{variantBranchValueMarkup\(product, variant, function/);
    assert.match(html, /data-label="Margin">\$\{variantBranchValueMarkup\(product, variant, branchMarginMarkup\)\}<\/td>/);
    assert.match(html, /function branchValueMarkup\(product, renderValue\)[\s\S]*?displayedBranchStocks\(product\)/);
    assert.match(html, /function variantBranchValueMarkup\(product, variant, renderValue\)[\s\S]*?renderValue\(stock, product, variant\)/);
    assert.match(html, /SakamotoProductListStock\.batchExpiryDate\(batchExpiryByBranch, product\.id, storeId\)/);
    assert.match(html, /batchExpiryLoadError = error/);
    assert.match(html, /function displayedBranchStocks\(product\)/);
    assert.match(html, /if \(matchingStock\) return \[matchingStock\];\s*return \[\];/);
    assert.doesNotMatch(html.match(/function displayedBranchStocks\(product\) \{[\s\S]*?\n      \}/)[0], /_notRegistered|inStock:\s*0/);
    assert.doesNotMatch(html.match(/function branchValueMarkup\(product, renderValue\) \{[\s\S]*?\n      \}/)[0], /storeName|store_name/);
  });

  assert.match(css, /\.owner-page \.items-page \.item-branch-value-list,\s*\.manager-page \.items-page \.item-branch-value-list\s*\{[\s\S]*?display:\s*grid !important;[\s\S]*?gap:\s*6px !important/);
  assert.match(css, /\.owner-page \.items-page \.item-branch-value-entry,\s*\.manager-page \.items-page \.item-branch-value-entry\s*\{[\s\S]*?min-height:\s*20px !important/);
});

test("owner and manager item lists highlight negative branch margins in red", () => {
  const owner = read("views/owner/product/item-list.html");
  const manager = read("views/manager/product/Item-list.html");
  const css = read("assets/css/item-list-reference.css");

  [owner, manager].forEach((html) => {
    assert.match(html, /data-label="Margin">\$\{productBranchValueMarkup\(product, branchMarginMarkup\)\}<\/td>/);
    assert.match(html, /data-label="Margin">\$\{variantBranchValueMarkup\(product, variant, branchMarginMarkup\)\}<\/td>/);
    const markupFunction = html.match(/function branchMarginMarkup\(stock, product, variant\) \{[\s\S]*?\n      \}/);
    assert.ok(markupFunction, "Branch margin markup helper should exist");
    assert.match(html, /Selling price is below cost; review the selling price\./);

    const renderMargin = new vm.Script("(" + markupFunction[0] + ")").runInNewContext({
      branchMargin: function (stock) { return stock.margin; },
      formatMoneyMarkup: function (value) { return "PHP " + Number(value || 0).toFixed(2); }
    });
    assert.match(renderMargin({ margin: -4 }), /item-margin-negative/);
    assert.doesNotMatch(renderMargin({ margin: 1 }), /item-margin-negative/);
    assert.doesNotMatch(renderMargin({ margin: null }), /item-margin-negative/);
  });
  assert.match(css, /\.owner-page \.items-page \.items-table \.item-margin-negative,\s*\.manager-page \.items-page \.items-table \.item-margin-negative\s*\{[\s\S]*?color:\s*#b91c1c !important;[\s\S]*?font-weight:\s*700 !important/);
});

test("Sellable Stock is moved left after Item Name and Store follows it", () => {
  const owner = read("views/owner/product/item-list.html");
  const manager = read("views/manager/product/Item-list.html");

  [owner, manager].forEach((html) => {
    assert.match(html, /<th>Item Name<\/th>\s*<th><span class="stock-quantity-heading"><span>Salable Stock<\/span><\/span><\/th>\s*<th>Branch<\/th>/);
    assert.match(html, /<td data-label="Salable Stock">\$\{variantParentStockMarkup\(product\)\}<\/td>\s*<td data-label="Branch">\$\{branchBranchMarkup\(product\)\}<\/td>/);
    assert.match(html, /headers: \[[^\]]*"Item Name", "Salable Stock", "Branch"/);
    const branchMarkup = html.match(/function branchBranchMarkup\(product\) \{[\s\S]*?\n      \}/);
    assert.ok(branchMarkup, "Branch values should have a dedicated renderer");
    assert.match(branchMarkup[0], /branchBranchNames\(product\)/);
    assert.doesNotMatch(branchMarkup[0], /displayStock|quantityMarkup|inStock/);
    assert.match(html, /function branchBranchNames\(product\)[\s\S]*?displayedBranchStocks\(product\)/);
  });
});

test("item list reference stylesheet preserves the sales summary spacing tokens", () => {
  const css = read("assets/css/item-list-reference.css");

  assert.match(css, /gap:\s*14px !important/);
  assert.match(css, /height:\s*38px !important/);
  assert.match(css, /border-radius:\s*4px !important/);
  assert.match(css, /padding:\s*11px 12px !important/);
  assert.match(css, /min-height:\s*55px !important/);
  assert.match(css, /padding:\s*8px 16px !important/);
  assert.match(css, /@media \(min-width:\s*761px\)/);
  assert.match(css, /width:\s*100% !important/);
  assert.match(css, /table-layout:\s*fixed !important/);
  assert.match(css, /filter-control\.system-select-control > \.system-select-button/);
  assert.match(css, /padding:\s*0 28px 0 0 !important/);
  assert.match(css, /right:\s*7px !important/);
});

test("mobile Item Name content wraps inside its column instead of colliding with Category", () => {
  const css = read("assets/css/item-list-reference.css");
  const mobileLayout = css.slice(css.indexOf("@media (max-width: 760px)"));

  assert.match(mobileLayout, /\.items-table td:nth-child\(2\)\s*\{\s*white-space:\s*normal !important/);
  assert.match(mobileLayout, /\.item-name-row\s*\{\s*display:\s*block !important/);
  assert.match(mobileLayout, /\.item-name strong\s*\{[^}]*overflow-wrap:\s*anywhere !important;[^}]*white-space:\s*normal !important/s);
  assert.match(mobileLayout, /\.item-name span\s*\{[^}]*overflow-wrap:\s*anywhere !important;[^}]*white-space:\s*normal !important/s);
});

test("owner item list uses one responsive profile-placement controller", () => {
  const owner = read("views/owner/product/item-list.html");
  const css = read("assets/css/item-list-reference.css");
  const workspaceCss = read("assets/css/role-workspace.css");
  const workspaceJs = read("assets/js/role-workspace.js");

  assert.match(workspaceCss, /@media \(max-width:\s*1024px\)[\s\S]*?\.owner-layout > \.owner-main > \.owner-top-header,[\s\S]*?height:\s*60px !important/);
  assert.doesNotMatch(css, /@media \(min-width:\s*761px\) and \(max-width:\s*1024px\)[\s\S]*?\.owner-top-header[\s\S]*?height:\s*0 !important/);
  assert.match(workspaceJs, /function useMobileHeaderProfile\(\)/);
  assert.match(workspaceJs, /function bindProfileToolbarPlacement\(\)/);
  assert.match(workspaceJs, /clearTimeout\(window\["__sakamoto_" \+ prefix \+ "_profile_resize_timer"\]\)/);
  assert.doesNotMatch(owner, /function isDesktopLaptopLayout\(\)/);
  assert.doesNotMatch(owner, /function placeOwnerHeaderControlsInToolbar\(\)/);
  assert.doesNotMatch(owner, /ownerHeaderPlacementRetry/);
});

test("owner item-list filters wrap instead of overflowing at laptop widths", () => {
  const owner = read("views/owner/product/item-list.html");
  const laptopToolbar = owner.match(/@media \(min-width: 1025px\) and \(max-width: 1536px\) \{([\s\S]*?)\n    \}/);

  assert.ok(laptopToolbar, "owner item list should define its laptop toolbar layout");
  assert.match(laptopToolbar[1], /\.owner-page \.items-toolbar\.owner-profile-toolbar-host > \.toolbar-group/);
  assert.match(laptopToolbar[1], /flex-wrap:\s*wrap !important/);
});

test("All Stores branch details remain outside the standard stock status label", () => {
  const css = read("assets/css/item-list-reference.css");
  const branchAwareRule = css.match(/\.owner-page \.items-page \.stock-status-detail\.branch-aware,[\s\S]*?\n\}/);

  assert.ok(branchAwareRule, "branch detail wrapper rule should exist");
  assert.match(branchAwareRule[0], /max-width:\s*min\(100%, 320px\) !important/);
  assert.match(branchAwareRule[0], /align-items:\s*center !important/);
  assert.match(branchAwareRule[0], /text-align:\s*center !important/);
  assert.match(branchAwareRule[0], /white-space:\s*normal !important/);
  assert.doesNotMatch(branchAwareRule[0], /(?:^|[;{]\s*)(?:border|background|padding|min-height)\s*:/m);
  assert.doesNotMatch(branchAwareRule[0], /(?:^|[;{]\s*)color\s*:/m);
  assert.match(css, /td:nth-child\(9\):has\(\.stock-status-detail\.branch-aware\)/);
  assert.match(css, /td:nth-child\(9\):has\(\.stock-status-detail\.branch-aware\),[\s\S]*?text-align:\s*center !important/);
});

test("all item-list stock statuses use compact corners instead of fully rounded pills", () => {
  const css = read("assets/css/item-list-reference.css");
  const statusRule = css.match(/\.owner-page \.items-page \.status-pill,[\s\S]*?\n\}/);

  assert.ok(statusRule, "shared stock status rule should exist");
  assert.match(statusRule[0], /border-radius:\s*4px !important/);
  assert.doesNotMatch(statusRule[0], /border-radius:\s*999px/);
});

test("All Stores renders affected branches as unboxed text without overriding typography or color", () => {
  const css = read("assets/css/item-list-reference.css");
  const badgeRule = css.match(/\.owner-page \.items-page \.stock-branch-badge,[\s\S]*?\n\}/);

  assert.ok(badgeRule, "branch badge rule should exist");
  assert.match(badgeRule[0], /border:\s*0 !important/);
  assert.match(badgeRule[0], /border-radius:\s*0 !important/);
  assert.match(badgeRule[0], /padding:\s*0 !important/);
  assert.match(badgeRule[0], /font:\s*inherit !important/);
  assert.doesNotMatch(badgeRule[0], /(?:^|[;{]\s*)color\s*:/m);
  assert.match(css, /\.stock-branch-badge:not\(:last-child\)::after/);
  assert.match(css, /content:\s*","/);
});

test("item list scrolling keeps content readable and pagination outside the scroll viewport", () => {
  const owner = read("views/owner/product/item-list.html");
  const css = read("assets/css/item-list-reference.css");
  const fixedTableRule = css.match(/\.owner-page \.items-page \.items-table,\s*\.manager-page \.items-page \.items-table\s*\{[\s\S]*?\n\}/);
  const ownerAutoTableRule = css.match(/\.owner-page \.items-page \.items-table,\s*\.manager-page \.items-page \.items-table\s*\{\s*table-layout:\s*auto !important;\s*\}/);
  const headerRule = css.match(/\.owner-page \.items-page \.items-table th:nth-child\(3\),\s*\.manager-page \.items-page \.items-table th:nth-child\(3\)\s*\{[\s\S]*?\n\}/);
  const stockColumnRule = css.match(/\.owner-page \.items-page \.items-table \.item-stock-column,\s*\.manager-page \.items-page \.items-table \.item-stock-column\s*\{[\s\S]*?\n\s*\}/);
  const storeColumnRule = css.match(/\.owner-page \.items-page \.items-table \.item-store-column,\s*\.manager-page \.items-page \.items-table \.item-store-column\s*\{[\s\S]*?\n\s*\}/);
  const nameColumnRule = css.match(/\.owner-page \.items-page \.items-table \.item-name-column,\s*\.manager-page \.items-page \.items-table \.item-name-column\s*\{[\s\S]*?\n\s*\}/);
  const statusColumnRule = css.match(/\.owner-page \.items-page \.items-table \.item-status-column,\s*\.manager-page \.items-page \.items-table \.item-status-column\s*\{[\s\S]*?\n\s*\}/);
  const readableCellsRule = css.match(/\.owner-page \.items-page \.items-table th,\s*\.owner-page \.items-page \.items-table td,\s*\.manager-page \.items-page \.items-table th,\s*\.manager-page \.items-page \.items-table td\s*\{\s*overflow:\s*visible !important;[\s\S]*?\n\s*\}/);
  const itemNameContentRule = css.match(/\.owner-page \.items-page \.item-name,\s*\.owner-page \.items-page \.item-name-row,\s*\.owner-page \.items-page \.item-name strong,\s*\.owner-page \.items-page \.item-name span,\s*\.manager-page \.items-page \.item-name,\s*\.manager-page \.items-page \.item-name-row,\s*\.manager-page \.items-page \.item-name strong,\s*\.manager-page \.items-page \.item-name span\s*\{[\s\S]*?\n\s*\}/);
  const stockCellSpaceRule = css.match(/\.owner-page \.items-page \.items-table th:nth-child\(3\),\s*\.owner-page \.items-page \.items-table td:nth-child\(3\),\s*\.manager-page \.items-page \.items-table th:nth-child\(3\),\s*\.manager-page \.items-page \.items-table td:nth-child\(3\)\s*\{[\s\S]*?\n\s*\}/);
  const narrowStockAlignmentRule = css.match(/\.owner-page \.items-page \.items-table th:nth-child\(3\),\s*\.owner-page \.items-page \.items-table td:nth-child\(3\),\s*\.owner-page \.items-page \.items-table th:nth-child\(4\),\s*\.owner-page \.items-page \.items-table td:nth-child\(4\),\s*\.owner-page \.items-page \.items-table th:nth-child\(10\),\s*\.owner-page \.items-page \.items-table td:nth-child\(10\),[\s\S]*?padding-left:\s*18px !important/);
  const marginAlignmentRule = css.match(/\.owner-page \.items-page \.items-table th:nth-child\(9\),[\s\S]*?\.manager-page \.items-page \.items-table td:nth-child\(9\)\s*\{[\s\S]*?\n\}/);
  const stockStatusAlignmentRule = css.match(/\.owner-page \.items-page \.items-table th:nth-child\(4\),\s*\.owner-page \.items-page \.items-table td:nth-child\(4\),\s*\.manager-page \.items-page \.items-table th:nth-child\(4\),\s*\.manager-page \.items-page \.items-table td:nth-child\(4\),\s*\.owner-page \.items-page \.items-table th:nth-child\(10\),\s*\.owner-page \.items-page \.items-table td:nth-child\(10\),\s*\.manager-page \.items-page \.items-table th:nth-child\(10\),\s*\.manager-page \.items-page \.items-table td:nth-child\(10\)\s*\{[\s\S]*?\n\s*\}/);
  const stockEntryRule = css.match(/\.owner-page \.items-page \.stock-quantity-branch-entry,\s*\.manager-page \.items-page \.stock-quantity-branch-entry\s*\{[\s\S]*?\n\}/);
  const quantityRule = css.match(/\.owner-page \.items-page \.items-table td \.stock-quantity,\s*\.manager-page \.items-page \.items-table td \.stock-quantity\s*\{[\s\S]*?\n\}/);
  const branchRule = css.match(/\.owner-page \.items-page \.item-store-branch-entry,\s*\.manager-page \.items-page \.item-store-branch-entry\s*\{[\s\S]*?\n\}/);
  const tableWrap = owner.match(/<div class="table-wrap">([\s\S]*?)<\/div>\s*<div class="table-footer">/);

  assert.ok(fixedTableRule, "the shared item table should retain its fixed-layout baseline");
  assert.match(fixedTableRule[0], /table-layout:\s*fixed !important/);
  assert.ok(ownerAutoTableRule, "the Owner table should size to full content and scroll when needed");
  assert.match(owner, /<colgroup>[\s\S]*?class="item-name-column"[\s\S]*?class="item-stock-column"[\s\S]*?class="item-store-column"[\s\S]*?class="item-category-column"[\s\S]*?<\/colgroup>/);
  assert.match(owner, /<th><span class="stock-quantity-heading"><span>Sellable Stock<\/span><\/span><\/th>/);
  assert.ok(headerRule, "the stock heading should retain its dedicated column");
  assert.ok(marginAlignmentRule, "Margin values should sit toward the left of their column");
  assert.match(marginAlignmentRule[0], /text-align:\s*left !important/);
  assert.ok(stockStatusAlignmentRule, "Sellable Stock, Store, and Stock Status should have a consistent, clear inset");
  assert.match(stockStatusAlignmentRule[0], /text-align:\s*left !important/);
  assert.ok(narrowStockAlignmentRule, "Sellable Stock, Store, and Stock Status retain their narrow-screen inset");
  assert.ok(stockColumnRule, "the stock column should have an explicit shared track");
  assert.match(stockColumnRule[0], /width:\s*14% !important/);
  assert.ok(storeColumnRule, "the Store column should have an explicit shared track");
  assert.match(storeColumnRule[0], /width:\s*8% !important/);
  assert.ok(nameColumnRule, "the item-name column should retain enough room for product names");
  assert.match(nameColumnRule[0], /width:\s*26% !important/);
  assert.ok(statusColumnRule, "the status column should have an explicit shared track");
  assert.match(statusColumnRule[0], /width:\s*12% !important/);
  assert.ok(readableCellsRule, "Owner table cells should not clip overflowing content");
  assert.match(readableCellsRule[0], /overflow:\s*visible !important/);
  assert.ok(itemNameContentRule, "item names and barcodes should size to their full content");
  assert.match(itemNameContentRule[0], /width:\s*max-content !important/);
  assert.ok(stockCellSpaceRule, "the stock cell should have enough space for quantities and branches");
  assert.match(stockCellSpaceRule[0], /min-width:\s*190px !important/);
  assert.match(css, /\.owner-page \.items-page \.stock-status-detail\.branch-aware,\s*\.manager-page \.items-page \.stock-status-detail\.branch-aware\s*\{[\s\S]*?align-items:\s*flex-start !important/);
  assert.match(css, /\.owner-page \.items-page \.stock-branch-badges,\s*\.manager-page \.items-page \.stock-branch-badges\s*\{[\s\S]*?justify-content:\s*flex-start !important/);
  assert.ok(stockEntryRule, "stock quantities should use an aligned branch entry");
  assert.match(stockEntryRule[0], /grid-template-columns:\s*minmax\(0,\s*1fr\) !important/);
  assert.match(stockEntryRule[0], /width:\s*100% !important/);
  assert.match(stockEntryRule[0], /text-align:\s*center !important/);
  assert.match(css, /\.owner-page \.items-page \.stock-quantity-branch-list,\s*\.manager-page \.items-page \.stock-quantity-branch-list\s*\{[\s\S]*?width:\s*100% !important;[\s\S]*?justify-items:\s*center !important/);
  assert.ok(quantityRule, "stock quantities should center within the header's fixed-width track");
  assert.match(quantityRule[0], /width:\s*5ch !important/);
  assert.match(quantityRule[0], /margin-inline:\s*auto !important/);
  assert.match(quantityRule[0], /text-align:\s*center !important/);
  assert.match(quantityRule[0], /font-weight:\s*700 !important/);
  assert.match(css, /\.owner-page \.items-page \.stock-quantity-heading,\s*\.manager-page \.items-page \.stock-quantity-heading\s*\{[\s\S]*?display:\s*flex !important;[\s\S]*?width:\s*100% !important;[\s\S]*?justify-content:\s*flex-end !important/);
  assert.match(css, /\.owner-page \.items-page \.stock-quantity-heading > span,\s*\.manager-page \.items-page \.stock-quantity-heading > span\s*\{[\s\S]*?text-align:\s*right !important/);
  assert.match(owner, /SakamotoProductListStock\.quantityStatus\(\{/);
  assert.match(owner, /branchStockStatusMarkup\(product, status\)/);
  assert.match(owner, /data-stock-quantity-entry/);
  assert.match(owner, /data-stock-status-entry/);
  assert.match(owner, /alignBranchStatusBadges\(\)/);
  assert.match(owner, /const slotHeight = Math\.max\(quantityHeight, badgeHeight\)/);
  assert.match(owner, /quantityEntry\.style\.height = slotHeight \+ "px"/);
  assert.match(owner, /statusEntries\[index\]\.style\.height = slotHeight \+ "px"/);
  assert.match(css, /\.owner-page \.items-page \.stock-status-branch-list,\s*\.manager-page \.items-page \.stock-status-branch-list\s*\{[\s\S]*?display:\s*grid !important;[\s\S]*?gap:\s*6px !important/);
  assert.match(css, /\.owner-page \.items-page \.stock-quantity-branch-list,\s*\.manager-page \.items-page \.stock-quantity-branch-list\s*\{[\s\S]*?gap:\s*6px !important/);
  assert.match(css, /\.owner-page \.items-page \.stock-status-branch-entry,\s*\.manager-page \.items-page \.stock-status-branch-entry\s*\{[\s\S]*?align-items:\s*flex-start !important/);
  assert.match(css, /\.stock-status-branch-entry > \.status-pill\.in-stock\s*\{[\s\S]*?background:\s*#DCFCE7 !important;[\s\S]*?border:\s*1px solid #86EFAC !important;[\s\S]*?color:\s*#15803D !important/);
  assert.match(css, /\.stock-status-branch-entry > \.status-pill\.low-stock\s*\{[\s\S]*?background:\s*#FFEDD5 !important;[\s\S]*?border:\s*1px solid #FDBA74 !important;[\s\S]*?color:\s*#C2410C !important/);
  assert.match(css, /\.stock-status-branch-entry > \.status-pill\.out-stock\s*\{[\s\S]*?background:\s*#FEE2E2 !important;[\s\S]*?border:\s*1px solid #FCA5A5 !important;[\s\S]*?color:\s*#B91C1C !important/);
  assert.match(css, /\.stock-quantity-low-stock\s*\{[\s\S]*?color:\s*#b42318 !important/);
  assert.match(css, /\.stock-quantity-in-stock\s*\{[\s\S]*?color:\s*#267348 !important/);
  assert.match(css, /\.stock-quantity-out-stock\s*\{[\s\S]*?color:\s*#717680 !important/);
  assert.ok(branchRule, "Store branch names should remain left-aligned and wrap");
  assert.match(branchRule[0], /text-align:\s*left !important/);
  assert.match(branchRule[0], /overflow-wrap:\s*anywhere !important/);
  assert.ok(tableWrap, "pagination should follow, not overlap, the independently scrollable table");
});

test("single-store item filters are hidden and profile cards align with toolbars", () => {
  const workspaceJs = read("assets/js/role-workspace.js");
  const workspaceCss = read("assets/css/role-workspace.css");

  assert.match(workspaceJs, /ensureSingleStoreOption\(select, onlyStore\)/);
  assert.match(workspaceJs, /hideStoreSelectionContainer\(select\)/);
  assert.doesNotMatch(workspaceJs, /keepSingleStoreFilter/);
  assert.match(workspaceJs, /function ensureUserCard\(\)/);
  assert.match(workspaceJs, /header\.insertAdjacentHTML\("beforeend", renderUserSummary\(\)\)/);
  assert.match(workspaceCss, /\.owner-profile-toolbar-host > \.owner-user-card/);
  assert.match(workspaceCss, /padding-top:\s*8px !important/);
  assert.match(workspaceCss, /align-self:\s*center !important/);
  assert.match(workspaceCss, /transform:\s*none !important/);
});

test("shared profile toolbar dropdowns stay above page content on desktop and tablet", () => {
  const workspaceJs = read("assets/js/role-workspace.js");
  const workspaceCss = read("assets/css/role-workspace.css");

  [workspaceCss, workspaceJs].forEach((source) => {
    assert.match(source, /@media \(min-width:\s*761px\)/);
    assert.ok(source.includes(".owner-page .owner-profile-toolbar-host:has(.owner-notification-dropdown:not([hidden]))"));
    assert.ok(source.includes(".owner-page .owner-profile-toolbar-host:has(.owner-profile-dropdown:not([hidden]))"));
    assert.ok(source.includes(".manager-page .manager-profile-toolbar-host:has(.manager-notification-dropdown:not([hidden]))"));
    assert.ok(source.includes(".manager-page .manager-profile-toolbar-host:has(.manager-profile-dropdown:not([hidden]))"));
    assert.match(source, /overflow:\s*visible !important/);
    assert.match(source, /z-index:\s*18000 !important/);
    assert.match(source, /z-index:\s*18001 !important/);
    assert.match(source, /z-index:\s*18002 !important/);
  });
});

test("manager tablet toolbars keep profile controls on a dedicated row", () => {
  const workspaceJs = read("assets/js/role-workspace.js");
  const workspaceCss = read("assets/css/role-workspace.css");
  const tabletHelper = read("assets/js/workspace-tablet-toolbar-layout.js");

  assert.match(workspaceCss, /@media \(min-width:\s*761px\) and \(max-width:\s*1280px\)/);
  assert.match(workspaceCss, /\.manager-page \.manager-profile-toolbar-host > \.manager-profile-toolbar-break/);
  assert.match(workspaceCss, /\.manager-page \.manager-profile-toolbar-host:not\(:has\(> \.manager-profile-toolbar-break\)\):not\(:has\(> \.tablet-profile-row-break\)\)::after/);
  assert.match(workspaceCss, /\.manager-page\.manager-page \.manager-profile-toolbar-host\.manager-profile-toolbar-host > \.manager-notification-shell\.manager-notification-shell/);
  assert.match(workspaceCss, /\.manager-page \.manager-profile-toolbar-host > :is\([\s\S]*?\.filter-row[\s\S]*?\.notification-history-filters[\s\S]*?\)\s*\{[\s\S]*?flex:\s*1 0 100% !important/);
  assert.match(workspaceCss, /\.manager-page \.manager-profile-toolbar-host > :is\([\s\S]*?\.filter-row[\s\S]*?\.notification-history-filters[\s\S]*?\) > \*\s*\{[\s\S]*?order:\s*2 !important/);

  assert.match(workspaceJs, /function enforceManagerTabletFilterRow\(host\)/);
  assert.match(workspaceJs, /max-width:\s*1280px/);
  assert.match(workspaceJs, /setToolbarImportant\(host,\s*"column-gap",\s*"12px"\)/);
  assert.match(workspaceJs, /setToolbarImportant\(group,\s*"flex",\s*"1 0 100%"\)/);
  assert.match(workspaceJs, /setToolbarImportant\(group,\s*"order",\s*"2"\)/);

  assert.match(tabletHelper, /const toolbarGroupSelector =/);
  assert.match(tabletHelper, /max-width:\s*1280px/);
  assert.match(tabletHelper, /\.transfer-filters/);
  assert.match(tabletHelper, /\.notification-history-filters/);
  assert.match(tabletHelper, /host\.matches\("\.manager-profile-toolbar-host"\)/);
});

test("owner and manager add item pages opt out of the profile avatar", () => {
  const workspaceJs = read("assets/js/role-workspace.js");
  const addItemPageJs = read("assets/js/add-item-page.js");
  const ownerNav = read("views/owner/assets/owner-nav.js");
  const managerNav = read("views/manager/assets/manager-nav.js");
  const ownerAddItem = read("views/owner/product/add-items/add-items.html");
  const managerAddItem = read("views/manager/product/add-items/add-items.html");
  const ownerBarcodeCreation = read("views/owner/product/barcode-creation.html");
  const managerBarcodeCreation = read("views/manager/product/barcode-creation.html");

  assert.match(workspaceJs, /function userProfileHidden\(\)/);
  assert.match(workspaceJs, /routeMatches\(config\.hideUserProfilePaths\)/);
  assert.match(addItemPageJs, /margin-top:\s*24px !important/);
  assert.match(ownerNav, /"product\/add-items\/add-items\.html"/);
  assert.match(ownerNav, /"product\/barcode-creation\.html"/);
  assert.match(managerNav, /"product\/add-items\/add-items\.html"/);
  assert.match(managerNav, /"product\/barcode-creation\.html"/);
  assert.match(ownerAddItem, /role-workspace\.js\?v=period-filter-state-1/);
  assert.match(ownerAddItem, /add-item-page\.js\?v=add-item-batch-fields-1/);
  assert.match(managerAddItem, /role-workspace\.js\?v=period-filter-state-1/);
  assert.match(managerAddItem, /add-item-page\.js\?v=add-item-batch-fields-1/);
  assert.match(ownerBarcodeCreation, /role-workspace\.js\?v=period-filter-state-1/);
  assert.match(ownerBarcodeCreation, /owner-nav\.js\?v=barcode-creation-no-avatar-1/);
  assert.match(ownerBarcodeCreation, /add-item-page\.js\?v=add-item-top-offset-1/);
  assert.match(managerBarcodeCreation, /role-workspace\.js\?v=period-filter-state-1/);
  assert.match(managerBarcodeCreation, /manager-nav\.js\?v=barcode-creation-no-avatar-1/);
  assert.match(managerBarcodeCreation, /add-item-page\.js\?v=add-item-top-offset-1/);
});

test("expiration date is locked in edit mode and the existing date is preserved on save", () => {
  const addItemApi = read("assets/js/add-item-api.js");
  const ownerPage = read("views/owner/product/add-items/add-items.html");
  const managerPage = read("views/manager/product/add-items/add-items.html");

  assert.match(addItemApi, /fillEditableProduct\(editProduct\);\s*lockExpirationDateForEdit\(\);/);
  assert.match(addItemApi, /function lockExpirationDateForEdit\(\)\s*\{[\s\S]*?#expiration-date[\s\S]*?input\.disabled = true/);
  assert.match(addItemApi, /Expiration date cannot be changed while editing an item\./);
  assert.match(addItemApi, /expirationDate: isEditMode && editProduct\s*\? editProduct\.expirationDate\s*:\s*\(initialBatches\.map\(function \(batch\) \{ return batch\.expirationDate; \}\)\.filter\(Boolean\)\.sort\(\)\[0\] \|\|\s*value\(page, "#expiration-date"\)\)/);
  [ownerPage, managerPage].forEach((html) => {
    assert.match(html, /add-item-api\.js\?v=store-batch-source-8/);
  });
});

test("owner and manager purchase order form pages opt out of the profile avatar", () => {
  const ownerNav = read("views/owner/assets/owner-nav.js");
  const managerNav = read("views/manager/assets/manager-nav.js");
  const ownerPurchaseOrder = read("views/owner/inventory/add-purchase-order.html");
  const managerPurchaseOrder = read("views/manager/inventory-management/add-purchase-order.html");

  assert.match(ownerNav, /"inventory\/add-purchase-order\.html"/);
  assert.match(managerNav, /"inventory-management\/add-purchase-order\.html"/);
  assert.match(ownerPurchaseOrder, /role-workspace\.js\?v=period-filter-state-1/);
  assert.match(ownerPurchaseOrder, /owner-nav\.js\?v=po-form-no-avatar-1/);
  assert.match(ownerPurchaseOrder, /margin-top:\s*24px !important/);
  assert.match(managerPurchaseOrder, /role-workspace\.js\?v=period-filter-state-1/);
  assert.match(managerPurchaseOrder, /manager-nav\.js\?v=po-form-no-avatar-1/);
  assert.match(managerPurchaseOrder, /margin-top:\s*24px !important/);
});

test("owner and manager transfer order form pages opt out of the profile avatar", () => {
  const ownerNav = read("views/owner/assets/owner-nav.js");
  const managerNav = read("views/manager/assets/manager-nav.js");
  const transferCss = read("assets/css/add-transfer-order.css");
  const ownerTransferOrder = read("views/owner/inventory/add-transfer-order.html");
  const managerTransferOrder = read("views/manager/inventory-management/add-transfer-order.html");

  assert.match(ownerNav, /"inventory\/add-transfer-order\.html"/);
  assert.match(managerNav, /"inventory-management\/add-transfer-order\.html"/);
  assert.match(transferCss, /margin-top:\s*24px !important/);
  assert.match(ownerTransferOrder, /role-workspace\.js\?v=period-filter-state-1/);
  assert.match(ownerTransferOrder, /owner-nav\.js\?v=transfer-form-no-avatar-1/);
  assert.match(ownerTransferOrder, /add-transfer-order\.css\?v=transfer-form-no-avatar-1/);
  assert.match(managerTransferOrder, /role-workspace\.js\?v=period-filter-state-1/);
  assert.match(managerTransferOrder, /manager-nav\.js\?v=transfer-form-no-avatar-1/);
  assert.match(managerTransferOrder, /add-transfer-order\.css\?v=transfer-form-no-avatar-1/);
});

test("owner and manager stock adjustment form pages opt out of the profile avatar", () => {
  const ownerNav = read("views/owner/assets/owner-nav.js");
  const managerNav = read("views/manager/assets/manager-nav.js");
  const stockAdjustmentJs = read("assets/js/stock-adjustment-page.js");
  const ownerStockAdjustment = read("views/owner/inventory/add-stock-adjustment.html");
  const managerStockAdjustment = read("views/manager/inventory-management/add-stock-adjustment.html");

  assert.match(ownerNav, /"inventory\/add-stock-adjustment\.html"/);
  assert.match(managerNav, /"inventory-management\/add-stock-adjustment\.html"/);
  assert.match(stockAdjustmentJs, /margin-top:\s*24px !important/);
  assert.match(ownerStockAdjustment, /role-workspace\.js\?v=period-filter-state-1/);
  assert.match(ownerStockAdjustment, /owner-nav\.js\?v=stock-form-no-avatar-1/);
  assert.match(ownerStockAdjustment, /stock-adjustment-page\.js\?v=supplier-return-horizontal-table-20/);
  assert.match(managerStockAdjustment, /role-workspace\.js\?v=period-filter-state-1/);
  assert.match(managerStockAdjustment, /manager-nav\.js\?v=stock-form-no-avatar-1/);
  assert.match(managerStockAdjustment, /stock-adjustment-page\.js\?v=supplier-return-horizontal-table-20/);
});

test("owner and manager inventory count form pages opt out of the profile avatar", () => {
  const ownerNav = read("views/owner/assets/owner-nav.js");
  const managerNav = read("views/manager/assets/manager-nav.js");
  const ownerInventoryCount = read("views/owner/inventory/add-inventory-count.html");
  const managerInventoryCount = read("views/manager/inventory-management/add-inventory-count.html");

  assert.match(ownerNav, /"inventory\/add-inventory-count\.html"/);
  assert.match(managerNav, /"inventory-management\/add-inventory-count\.html"/);
  assert.match(ownerInventoryCount, /role-workspace\.js\?v=period-filter-state-1/);
  assert.match(ownerInventoryCount, /owner-nav\.js\?v=count-form-no-avatar-1/);
  assert.match(ownerInventoryCount, /inventory-count-form-page\.js\?v=count-form-no-avatar-1/);
  assert.match(ownerInventoryCount, /margin-top:\s*24px/);
  assert.match(managerInventoryCount, /role-workspace\.js\?v=period-filter-state-1/);
  assert.match(managerInventoryCount, /manager-nav\.js\?v=count-form-no-avatar-1/);
  assert.match(managerInventoryCount, /inventory-count-form-page\.js\?v=count-form-no-avatar-1/);
  assert.match(managerInventoryCount, /margin-top:\s*24px/);
});

test("owner and manager purchase order details pages opt out of the profile avatar", () => {
  const ownerNav = read("views/owner/assets/owner-nav.js");
  const managerNav = read("views/manager/assets/manager-nav.js");
  const ownerPurchaseOrderDetails = read("views/owner/inventory/purchase-order-details.html");
  const managerPurchaseOrderDetails = read("views/manager/inventory-management/purchase-order-details.html");

  assert.match(ownerNav, /"inventory\/purchase-order-details\.html"/);
  assert.match(managerNav, /"inventory-management\/purchase-order-details\.html"/);
  assert.match(ownerPurchaseOrderDetails, /role-workspace\.js\?v=period-filter-state-1/);
  assert.match(ownerPurchaseOrderDetails, /owner-nav\.js\?v=po-details-no-avatar-1/);
  assert.match(ownerPurchaseOrderDetails, /margin-top:\s*24px !important/);
  assert.match(ownerPurchaseOrderDetails, /margin-top:\s*14px !important/);
  assert.match(managerPurchaseOrderDetails, /role-workspace\.js\?v=period-filter-state-1/);
  assert.match(managerPurchaseOrderDetails, /manager-nav\.js\?v=po-details-no-avatar-1/);
  assert.match(managerPurchaseOrderDetails, /margin-top:\s*24px !important/);
  assert.match(managerPurchaseOrderDetails, /margin-top:\s*14px !important/);
});
