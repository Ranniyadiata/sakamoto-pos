const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const stockFilter = require("../assets/js/product-list-stock-filter");
const productService = require("../backend/services/productService");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

function product(id, storeStocks) {
  return {
    id,
    name: "Product " + id,
    trackStock: true,
    storeStocks
  };
}

const lowInOneBranch = product(1, [
  { storeId: 1, inStock: 3, lowStock: 5 },
  { storeId: 2, inStock: 40, lowStock: 5 }
]);
const lowInMultipleBranches = product(2, [
  { storeId: 1, inStock: 3, lowStock: 5 },
  { storeId: 2, inStock: 7, lowStock: 10 }
]);
const normalInAllBranches = product(3, [
  { storeId: 1, inStock: 20, lowStock: 5 },
  { storeId: 2, inStock: 40, lowStock: 10 }
]);
const outInOneBranch = product(4, [
  { storeId: 1, storeName: "Main Branch", inStock: 0, lowStock: 5 },
  { storeId: 2, storeName: "Second Branch", inStock: 40, lowStock: 10 }
]);

test("All Stores Low Stock includes a product that is low in only one branch", () => {
  assert.equal(stockFilter.matches(lowInOneBranch, "All Stores", "Low Stock"), true);
  assert.equal(stockFilter.status(lowInOneBranch, "All Stores").label, "Low Stock");
});

test("All Stores Low Stock includes a product that is low in multiple branches", () => {
  assert.equal(stockFilter.matches(lowInMultipleBranches, "All Stores", "Low Stock"), true);
  assert.deepEqual(
    productService.__test.summarizeStoreStockAttention(lowInMultipleBranches.storeStocks, true),
    {
      hasLowStockBranch: true,
      lowStockBranchCount: 2,
      hasOutOfStockBranch: false,
      outOfStockBranchCount: 0,
      outOfStockBranches: []
    }
  );
});

test("All Stores Low Stock excludes products with normal stock in every branch", () => {
  assert.equal(stockFilter.matches(normalInAllBranches, "All Stores", "Low Stock"), false);
  assert.equal(stockFilter.status(normalInAllBranches, "All Stores").label, "In Stock");
});

test("All Stores Low Stock ignores aggregate stock when no active branch is flagged", () => {
  const inactiveOnlyProduct = {
    id: 5,
    trackStock: true,
    inStock: 0,
    lowStock: 5,
    storeStocks: [],
    hasLowStockBranch: false,
    hasOutOfStockBranch: false
  };

  assert.equal(stockFilter.matches(inactiveOnlyProduct, "All Stores", "Low Stock"), false);
  assert.equal(stockFilter.matches(inactiveOnlyProduct, "All Stores", "Out of Stock"), false);
});

test("All Stores identifies out-of-stock inventory even when another branch has normal stock", () => {
  assert.equal(stockFilter.matches(outInOneBranch, "All Stores", "Low Stock"), true);
  assert.equal(stockFilter.matches(outInOneBranch, "All Stores", "Out of Stock"), true);
  assert.equal(stockFilter.status(outInOneBranch, "All Stores").label, "Out of Stock");
  assert.deepEqual(stockFilter.availableStatuses([outInOneBranch], "All Stores"), ["Low Stock", "Out of Stock"]);
});

test("branch quantity status uses each branch's stock and low-stock threshold", () => {
  assert.equal(stockFilter.quantityStatus({ inStock: 0, lowStock: 5 }), "out-stock");
  assert.equal(stockFilter.quantityStatus({ inStock: 3, lowStock: 5 }), "low-stock");
  assert.equal(stockFilter.quantityStatus({ in_stock: 6, low_stock: 5 }), "in-stock");
  assert.equal(stockFilter.quantityStatus({ inStock: 1, lowStock: 0 }), "in-stock");
  assert.equal(stockFilter.quantityStatus({ inStock: 2, lowStock: 5 }), "low-stock");
});

test("branch status badges retain one independent status per displayed branch", () => {
  const threeBranches = product(11, [
    { storeId: 1, storeName: "Main", inStock: 347, lowStock: 5 },
    { storeId: 2, storeName: "Second", inStock: 3, lowStock: 10 },
    { storeId: 3, storeName: "Third", inStock: 0, lowStock: 5 }
  ]);
  const branchStatuses = stockFilter.branchStatuses(threeBranches, "All Stores");

  assert.deepEqual(branchStatuses.map(function (entry) {
    return [entry.stock.storeId, entry.status];
  }), [
    [1, "in-stock"],
    [2, "low-stock"],
    [3, "out-stock"]
  ]);
  assert.equal(stockFilter.branchStatuses(threeBranches, "2").length, 1);
  assert.deepEqual(
    stockFilter.branchStatuses(product(13, [
      { storeId: 5, inStock: 14, lowStock: 5 },
      { storeId: 6, inStock: 0, lowStock: 5 }
    ]), "All Stores").map(function (entry) { return entry.status; }),
    ["in-stock", "out-stock"]
  );
  assert.deepEqual(
    stockFilter.branchStatuses(product(12, [{ storeId: 4, inStock: 2, lowStock: 3 }]), "All Stores")
      .map(function (entry) { return entry.status; }),
    ["low-stock"]
  );
});

test("inventory history schema indexes the product and branch latest-cost lookup", function () {
  const schema = read("database/schema.sql");
  const migration = read("database/migrations/20261123_inventory_history_product_store_lookup.sql");

  assert.match(schema, /INDEX idx_inventory_history_product_store_created_id \(product_id, store_id, created_at, id\)/);
  assert.match(migration, /ADD INDEX idx_inventory_history_product_store_created_id \(product_id, store_id, created_at, id\)/);
});

test("All Stores exposes one compact badge per affected branch", () => {
  const threeBranchesOut = product(6, [
    { storeId: 1, storeName: "Main Branch", inStock: 0, lowStock: 5 },
    { storeId: 2, storeName: "Second Branch", inStock: 0, lowStock: 5 },
    { storeId: 3, storeName: "Branch 3", inStock: 0, lowStock: 5 },
    { storeId: 4, storeName: "Normal Branch", inStock: 20, lowStock: 5 }
  ]);

  assert.equal(stockFilter.status(outInOneBranch, "All Stores", 4).displayLabel, "Out of Stock");
  assert.equal(stockFilter.status(outInOneBranch, "All Stores", 4).className, "out-stock");
  assert.equal(stockFilter.status(outInOneBranch, "All Stores", 4).branchAware, true);
  assert.deepEqual(stockFilter.status(outInOneBranch, "All Stores", 4).branchBadges, ["Main Branch"]);
  assert.deepEqual(
    stockFilter.status(threeBranchesOut, "All Stores", 4).branchBadges,
    ["Main Branch", "Second Branch", "Branch 3"]
  );
});

test("All Stores uses only the All Branches badge when every active branch is affected", () => {
  const allBranchesOut = product(10, [
    { storeId: 1, storeName: "Main Branch", inStock: 0, lowStock: 5 },
    { storeId: 2, storeName: "Second Branch", inStock: 0, lowStock: 5 },
    { storeId: 3, storeName: "Branch 3", inStock: 0, lowStock: 5 }
  ]);
  const status = stockFilter.status(allBranchesOut, "All Stores", 3);

  assert.equal(status.displayLabel, "Out of Stock");
  assert.equal(status.allBranchesAffected, true);
  assert.deepEqual(status.branchBadges, ["All Branches"]);
  assert.deepEqual(status.affectedBranchNames, ["Main Branch", "Second Branch", "Branch 3"]);
});

test("All Stores resolves branch names from the legacy storeIds and storeNames payload", () => {
  const legacyPayload = {
    id: 9,
    trackStock: true,
    storeIds: [1, 3],
    storeNames: ["Main Branch", "Branch 3"],
    storeStocks: [
      { storeId: 1, inStock: 0, lowStock: 5 },
      { storeId: 3, inStock: 0, lowStock: 5 }
    ]
  };

  assert.equal(
    stockFilter.status(legacyPayload, "All Stores", 3).displayLabel,
    "Out of Stock"
  );
  assert.deepEqual(stockFilter.status(legacyPayload, "All Stores", 3).branchBadges, ["Main Branch", "Branch 3"]);
});

test("All Stores keeps one badge per affected branch when some of many branches are affected", () => {
  const manyBranchesOut = product(7, [
    { storeId: 1, storeName: "Main Branch", inStock: 0, lowStock: 5 },
    { storeId: 2, storeName: "Second Branch", inStock: 0, lowStock: 5 },
    { storeId: 3, storeName: "Branch 3", inStock: 0, lowStock: 5 },
    { storeId: 4, storeName: "Branch 4", inStock: 0, lowStock: 5 },
    { storeId: 5, storeName: "Branch 5", inStock: 0, lowStock: 5 }
  ]);
  const status = stockFilter.status(manyBranchesOut, "All Stores", 6);

  assert.equal(status.displayLabel, "Out of Stock");
  assert.deepEqual(status.branchBadges, ["Main Branch", "Second Branch", "Branch 3", "Branch 4", "Branch 5"]);
  assert.equal(status.tooltip, "");
});

test("a specific branch continues to display only Out of Stock", () => {
  const status = stockFilter.status(outInOneBranch, "1");

  assert.equal(status.label, "Out of Stock");
  assert.equal(status.displayLabel, "Out of Stock");
  assert.equal(status.tooltip, "");
  assert.deepEqual(status.branchBadges, []);
  assert.equal(status.branchAware, false);
});

test("expired stock always shows a red not-for-sale status instead of a sellable quantity status", () => {
  const expiredProduct = {
    expirationDate: "2000-01-01",
    trackStock: true,
    storeStocks: [
      { storeId: 1, storeName: "Main Branch", inStock: 26, lowStock: 5 },
      { storeId: 2, storeName: "Second Branch", inStock: 30, lowStock: 5 }
    ]
  };

  assert.equal(stockFilter.isExpired(expiredProduct, new Date(2026, 9, 28)), true);
  assert.equal(stockFilter.sellableQuantity(expiredProduct, expiredProduct, new Date(2026, 9, 28)), 0);
  assert.equal(stockFilter.sellableQuantity(expiredProduct, expiredProduct.storeStocks[0], new Date(2026, 9, 28)), 0);
  assert.equal(stockFilter.sellableQuantity(
    { expirationDate: "2026-10-29" },
    { inStock: 26 },
    new Date(2026, 9, 28)
  ), 26);
  assert.equal(stockFilter.status(expiredProduct, "All Stores").label, "Expired - Not for Sale");
  assert.equal(stockFilter.status(expiredProduct, "All Stores").className, "out-stock");
  assert.equal(stockFilter.matches(expiredProduct, "All Stores", "In Stock"), false);
  assert.equal(stockFilter.matches(expiredProduct, "All Stores", "Expired - Not for Sale"), true);
  assert.deepEqual(stockFilter.availableStatuses([expiredProduct]), ["Expired - Not for Sale"]);
  assert.deepEqual(stockFilter.branchStatuses(expiredProduct, "All Stores").map(function (entry) {
    return entry.status;
  }), ["expired", "expired"]);
});

test("backend product mapping attaches current branch names without extra queries", () => {
  const mapped = productService.__test.mapProductRow({
    id: 8,
    name: "Mapped Product",
    track_stock: 1,
    store_ids: "1,3",
    store_names: "Main Branch||Branch 3",
    store_stocks: "1:0:5:10::::||3:12:5:20::::",
    price: null,
    cost: null,
    default_purchase_cost: null,
    primary_supplier: null,
    sold_by: "quantity",
    available_all_stores: 1
  });

  assert.equal(mapped.storeStocks[0].storeName, "Main Branch");
  assert.equal(mapped.storeStocks[1].storeName, "Branch 3");
  assert.deepEqual(mapped.outOfStockBranches, [{ storeId: 1, storeName: "Main Branch" }]);
});

test("All Stores filtering returns one row per matching product without duplicates", () => {
  const results = [lowInOneBranch, lowInMultipleBranches, normalInAllBranches, outInOneBranch]
    .filter(function (entry) {
      return stockFilter.matches(entry, "All Stores", "Low Stock");
    });

  assert.deepEqual(results.map(function (entry) { return entry.id; }), [1, 2, 4]);
  assert.equal(new Set(results.map(function (entry) { return entry.id; })).size, results.length);
});

test("Product List backend returns active-branch stock rows and frontend uses branch-aware filtering", () => {
  const service = read("backend/services/productService.js");
  const helper = read("assets/js/product-list-stock-filter.js");
  const owner = read("views/owner/product/item-list.html");
  const manager = read("views/manager/product/Item-list.html");

  assert.match(service, /psi_filter_store\.is_active = 1/);
  assert.match(service, /stores\.is_active = 1/);
  assert.match(service, /stock_stores\.is_active = 1/);
  assert.match(service, /summarizeStoreStockAttention\(storeStocks, Boolean\(row\.track_stock\)\)/);
  assert.match(service, /storeNameById/);
  assert.match(helper, /lowStock > 0 && inStock <= lowStock/);

  [owner, manager].forEach(function (html) {
    assert.match(html, /product-list-stock-filter\.js\?v=sellable-stock-4/);
    assert.match(html, /typeof window\.SakamotoProductListStock\.availableStatuses === "function"/);
    assert.match(html, /typeof window\.SakamotoProductListStock\.matches === "function"/);
    assert.match(html, /typeof window\.SakamotoProductListStock\.status === "function"/);
    assert.match(html, /SakamotoProductListStock\.matches\(product, selectedStoreId, selectedStock\)/);
    assert.match(html, /SakamotoProductListStock\.status\(product, storeFilter\.value, totalActiveBranchCount\(\)\)/);
    assert.match(html, /SakamotoProductListStock\.availableStatuses\(products, "All Stores"\)/);
    assert.match(html, /stockStatusMarkup\(status\)/);
    assert.match(html, /status\.displayLabel \|\| status\.label/);
    assert.match(html, /class="stock-branch-badge"/);
    assert.match(html, /class="stock-status-detail branch-aware"/);
    assert.match(html, /Expired - Not for Sale/);
    assert.match(html, /Sellable Stock/);
    assert.match(html, /function branchExpiryMarkup\(stock, product\)/);
    assert.match(html, /SakamotoProductListStock\.batchExpiryDate\(/);
    assert.doesNotMatch(html, /expired-label/);
    assert.match(html, /expired: "Expired - Not for Sale"/);
    assert.match(html, /SakamotoProductListStock\.sellableQuantity\(product, stock\)/);
    assert.match(html, /function totalActiveBranchCount\(\)/);
  });
});

test("owner and manager item lists default to All Stores on first load and retain later selections", () => {
  const owner = read("views/owner/product/item-list.html");
  const manager = read("views/manager/product/Item-list.html");

  [owner, manager].forEach(function (html) {
    const selectorSource = html.match(/function selectStoreFilterValue\(selectedStore, isInitialPopulation, stores\) \{[\s\S]*?\n      \}/);
    assert.ok(selectorSource, "item list should define its store-filter selection policy");
    const selectStoreFilterValue = new vm.Script("(" + selectorSource[0] + ")").runInNewContext({
      storeFilter: {
        options: [{ value: "All Stores" }, { value: "1" }, { value: "2" }]
      }
    });

    assert.equal(selectStoreFilterValue("2", true, [{ id: 1 }, { id: 2 }]), "All Stores");
    assert.equal(selectStoreFilterValue("2", false, [{ id: 1 }, { id: 2 }]), "2");
    assert.equal(selectStoreFilterValue("missing", false, [{ id: 1 }, { id: 2 }]), "All Stores");

    const singleStoreSelector = new vm.Script("(" + selectorSource[0] + ")").runInNewContext({
      storeFilter: { options: [{ value: "1" }] }
    });
    assert.equal(singleStoreSelector("", true, [{ id: 1 }]), "1");
  });
});
