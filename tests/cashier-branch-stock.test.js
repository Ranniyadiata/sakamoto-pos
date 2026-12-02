const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { buildCashierBranchStockCatalog } = require("../backend/services/cashierBranchStockService");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("cashier branch stock payload exposes branch prices and sellable stock without inventory costs", function () {
  const result = buildCashierBranchStockCatalog([
    {
      id: 8,
      name: "Coffee",
      category: "Drinks",
      barcode: "12345",
      productCode: "COF-8",
      price: 42,
      isAvailable: true,
      trackStock: true,
      stockUnit: "pcs",
      hasVariants: true,
      variants: [{ id: 80, name: "Large", price: 42, stocks: { 2: 5 } }],
      cost: 15,
      storeStocks: [
        {
          storeId: 1,
          sellableStock: 5,
          lowStock: 2,
          price: 42,
          supplierCost: 15
        },
        {
          storeId: 2,
          sellableStock: 0,
          lowStock: 3,
          price: 45,
          supplierCost: 18
        }
      ]
    },
    {
      id: 9,
      name: "Main-only item",
      isAvailable: true,
      trackStock: true,
      storeStocks: [{ storeId: 1, sellableStock: 4, lowStock: 2, price: 20 }]
    }
  ], [
    { id: 1, name: "Main Branch" },
    { id: 2, name: "North Branch" },
    { id: 3, name: "South Branch" }
  ], 1);

  assert.deepEqual(result.branches, [
    { id: 2, name: "North Branch" },
    { id: 3, name: "South Branch" }
  ]);
  assert.equal(result.branches.some(function (branch) { return branch.id === 1; }), false);
  assert.deepEqual(result.products[0].branches, [
    {
      storeId: 2,
      storeName: "North Branch",
      sellableStock: 0,
      lowStock: 3,
      price: 45
    }
  ]);
  assert.equal(result.products.length, 1);
  assert.equal(result.products[0].branches.some(function (branch) { return branch.storeId === 3; }), false);
  assert.equal(result.products[0].branches.some(function (branch) { return branch.storeId === 1; }), false);
  assert.equal(Object.prototype.hasOwnProperty.call(result.products[0], "cost"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(result.products[0], "variants"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(result.products[0].branches[0], "supplierCost"), false);
});

test("variant branch stock follows registered branches while sale availability follows the item master", function () {
  const result = buildCashierBranchStockCatalog([{
    id: 114,
    name: "Final test",
    category: "Caffeine",
    isAvailable: false,
    trackStock: true,
    hasVariants: true,
    storeStocks: [
      { storeId: 14, sellableStock: 90, lowStock: 0 },
      { storeId: 15, sellableStock: 150, lowStock: 0 }
    ],
    variants: [
      {
        id: 1,
        name: "test1",
        price: 18,
        stocks: { "14": 0, "15": 60 },
        storeStocks: [
          { storeId: 14, inStock: 0, isAvailable: false },
          { storeId: 15, inStock: 60, isAvailable: true, sellingPrice: 20.5 }
        ]
      },
      {
        id: 2,
        name: "test2",
        price: 22,
        stocks: { "14": 0, "15": 90 },
        storeStocks: [
          { storeId: 14, inStock: 0, isAvailable: false },
          { storeId: 15, inStock: 90, isAvailable: true }
        ]
      },
      {
        id: 3,
        name: "test3",
        price: 30,
        stocks: { "14": 90, "15": 0 },
        storeStocks: [
          { storeId: 14, inStock: 90, isAvailable: true, sellingPrice: 32 },
          { storeId: 15, inStock: 0, isAvailable: false }
        ]
      }
    ]
  }], [
    { id: 14, name: "Tetsing branch" },
    { id: 15, name: "ranniya diata store" }
  ], 15, { includeVariants: true });

  assert.deepEqual(result.branches, [{ id: 14, name: "Tetsing branch" }]);
  assert.equal(result.products.length, 1);
  assert.equal(result.products[0].isAvailable, false);
  assert.deepEqual(result.products[0].branches.map(function (branch) {
    return branch.storeId;
  }), [14]);
  assert.deepEqual(result.products[0].variants.map(function (variant) {
    return [variant.name, variant.branches.map(function (branch) {
      return [branch.storeName, branch.price];
    })];
  }), [
    ["test1", [["Tetsing branch", 18]]],
    ["test2", [["Tetsing branch", 22]]],
    ["test3", [["Tetsing branch", 32]]]
  ]);
});

test("cashier branch stock omits variant products with no variants available outside the active branch", function () {
  const result = buildCashierBranchStockCatalog([{
    id: 115,
    name: "Branch-only variant",
    isAvailable: false,
    hasVariants: true,
    storeStocks: [{ storeId: 14, sellableStock: 5 }],
    variants: [{
      id: 10,
      name: "Only here",
      stocks: { "14": 5 },
      storeStocks: [{ storeId: 14, inStock: 5, isAvailable: true }]
    }]
  }], [
    { id: 14, name: "Active Branch" },
    { id: 15, name: "Other Branch" }
  ], 14, { includeVariants: true });

  assert.deepEqual(result.products, []);
});

test("cashier branch stock page follows the Owner Item List layout and stays read-only", function () {
  const html = read("views/cashier/branch-stock.html");
  const pageScript = read("views/cashier/assets/cashier-branch-stock.js");
  const cashierMenu = read("views/cashier/assets/cashier.js");
  const stylesheet = read("views/cashier/assets/cashier-branch-stock.css");
  const api = read("backend/api/cashier/cashierProductsApi.js");
  const service = read("backend/services/cashierBranchStockService.js");
  const dashboard = read("views/cashier/dashboard.html");

  assert.match(html, /item-list-reference\.css/);
  assert.match(html, /<h1>Branch Stock<\/h1>/);
  assert.match(html, /id="branch-stock-search"/);
  assert.match(html, /category-filter-control/);
  assert.match(html, /status-filter-control[\s\S]*?<svg/);
  assert.match(pageScript, /data-label="Price"/);
  assert.match(pageScript, /function renderVariantPrices\(product\)/);
  assert.match(pageScript, /const hasAvailableVariant = variants\.some\(function \(variant\) \{\s*return variant\.branches\.length > 0;/);
  assert.match(pageScript, /product\.isAvailable \|\| hasAvailableVariant/);
  assert.match(pageScript, /const uniquePrices = prices\.filter[\s\S]*?uniquePrices\.length === 1 \? formatMoney\(uniquePrices\[0\]\) : "Varies"/);
  assert.match(pageScript, /data-variant-toggle/);
  assert.match(pageScript, /variant-detail-row/);
  assert.match(pageScript, /productVariants\(product\)/);
  assert.match(pageScript, /Array\.isArray\(variant\.branches\) && variant\.branches\.length > 0/);
  assert.match(pageScript, /item-variant-names[\s\S]*?variants\.length === 1 \? "Variant" : "Variants"/);
  assert.match(html, /Back to POS/);
  assert.match(stylesheet, /\.items-table td \.stock-quantity\s*\{[^}]*width: auto !important;[^}]*white-space: nowrap !important;/);
  assert.match(stylesheet, /\.items-table \.item-store-branch-entry,[\s\S]*?white-space: nowrap !important;/);
  assert.match(stylesheet, /\.branch-stock-workspace \.items-table td:nth-child\(3\),\s*\.branch-stock-workspace \.items-table td:nth-child\(4\)\s*\{[^}]*vertical-align: top !important;/);
  assert.match(stylesheet, /td:nth-child\(5\)[\s\S]*td:nth-child\(6\)[\s\S]*text-align: center !important;/);
  assert.match(stylesheet, /th:first-child,[\s\S]*td:first-child[\s\S]*text-align: left !important;/);
  assert.match(stylesheet, /\.items-toolbar \.filter-control svg[\s\S]*color: #be123c !important;/);
  assert.match(stylesheet, /\.branch-stock-price,[\s\S]*?justify-content: center !important;/);
  assert.match(stylesheet, /\.items-page \.items-table tr\.variant-detail-row\[hidden\]\s*\{[^}]*display:\s*none !important;/);
  assert.match(cashierMenu, /href="branch-stock\.html"[\s\S]*?Other Branch Stock/);
  assert.doesNotMatch(dashboard, /Other Branch Stock/);
  assert.match(api, /router\.get\("\/branch-stock"/);
  assert.match(api, /cashierBranchStockViewUser\(user\)/);
  assert.match(api, /listProducts\(stockViewUser\)/);
  assert.match(api, /listStores\(stockViewUser\)/);
  assert.match(api, /buildCashierBranchStockCatalog\(products, stores, stockViewUser\.activeBranchId,[\s\S]*?includeVariants:\s*true/);
  assert.match(api, /Cache-Control.*no-store/);
  assert.doesNotMatch(service, /supplierCost|defaultPurchaseCost|effectiveCost/);
  assert.doesNotMatch(html, /data-add|data-edit|data-delete/);
  assert.doesNotMatch(pageScript, /No other branch stock/);
});
