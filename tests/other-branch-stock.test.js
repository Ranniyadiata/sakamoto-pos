const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createProductReadApi } = require("../backend/api/shared/productReadApi");

const root = path.resolve(__dirname, "..");

function routeHandler(router, routePath) {
  const layer = router.stack.find(function (entry) {
    return entry.route && entry.route.path === routePath && entry.route.methods.get;
  });
  assert.ok(layer, "expected GET route " + routePath);
  return layer.route.stack[0].handle;
}

async function invoke(handler, request) {
  let body;
  let error;
  const response = {
    headers: {},
    set(name, value) { this.headers[name] = value; return this; },
    json(value) { body = value; return this; }
  };
  await handler(request, response, function (nextError) { error = nextError; });
  return { body, error, response };
}

test("limited branch users receive products grouped by every unassigned branch", async () => {
  let scopedUser;
  const router = createProductReadApi({
    listTransferRequestSourceBranches: async function () {
      return [
        { id: 1, name: "Assigned" },
        { id: 2, name: "Other A" },
        { id: 3, name: "Other B" },
        { id: 4, name: "Other C" }
      ];
    },
    listProducts: async function (user) {
      scopedUser = user;
      return [{
        id: 7,
        name: "Coffee",
        category: "Drinks",
        barcode: "123",
        productCode: "COF-7",
        isAvailable: true,
        trackStock: true,
        stockUnit: "pcs",
        hasVariants: true,
        variants: [{
          id: 70,
          name: "Large",
          barcode: "VAR-70",
          price: 18,
          stocks: { 1: 99, 2: 4, 3: 8, 4: 0 }
        }],
        cost: 5,
        storeStocks: [
          { storeId: 1, sellableStock: 99, lowStock: 5, price: 8, supplierCost: 5 },
          { storeId: 2, sellableStock: 4, lowStock: 5, price: 10, supplierCost: 6 },
          { storeId: 3, sellableStock: 8, lowStock: 3, price: 12, supplierCost: 7 }
        ]
      }, {
        id: 8,
        name: "Assigned-only item",
        storeStocks: [
          { storeId: 1, sellableStock: 3, lowStock: 1, price: 9 }
        ]
      }];
    },
    listInventoryBatchesForValuation: async function (user) {
      assert.equal(user.availableAllStores, true);
      return [
        { productId: 7, variantId: 70, storeId: 1, stock: 10, unitCost: 4, expirationDate: "2027-01-01" },
        { productId: 7, variantId: 70, storeId: 2, stock: 4, unitCost: 5, expirationDate: "2027-02-01" },
        { productId: 7, variantId: 70, storeId: 3, stock: 8, unitCost: 6, expirationDate: "2027-03-01" },
        { productId: 7, variantId: 70, storeId: 4, stock: 2, unitCost: 7, expirationDate: "2027-04-01" }
      ];
    }
  });
  const result = await invoke(routeHandler(router, "/other-branch-stock"), {
    user: { role: "manager", storeIds: [1], availableAllStores: false },
    query: {}
  });

  assert.equal(result.error, undefined);
  assert.equal(scopedUser.availableAllStores, true);
  assert.deepEqual(result.body.branches, [
    { id: 2, name: "Other A" },
    { id: 3, name: "Other B" },
    { id: 4, name: "Other C" }
  ]);
  assert.deepEqual(result.body.products[0].branches, [
    { storeId: 2, storeName: "Other A", sellableStock: 4, lowStock: 5, price: 10 },
    { storeId: 3, storeName: "Other B", sellableStock: 8, lowStock: 3, price: 12 }
  ]);
  assert.equal(result.body.products.length, 1);
  assert.equal(result.body.products[0].hasVariants, true);
  assert.deepEqual(result.body.products[0].variants[0].branches.map(function (branch) {
    return [branch.storeId, branch.sellableStock];
  }), [[2, 4], [3, 8]]);
  assert.deepEqual(result.body.products[0].variantBatches.map(function (batch) {
    return [batch.storeId, batch.unitCost];
  }), [[2, 5], [3, 6]]);
  assert.equal(result.body.products[0].branches.some(function (branch) { return branch.storeId === 4; }), false);
  assert.equal(Object.prototype.hasOwnProperty.call(result.body.products[0], "cost"), false);
  assert.equal(result.body.products[0].branches.some(function (branch) { return branch.storeId === 1; }), false);
  assert.match(result.response.headers["Cache-Control"], /no-store/);
});

test("all-branch users cannot use the other-branch stock endpoint", async () => {
  let stockReadCount = 0;
  const router = createProductReadApi({
    listProducts: async function () {
      stockReadCount += 1;
      return [];
    }
  });
  const handler = routeHandler(router, "/other-branch-stock");

  const allAccessResult = await invoke(handler, {
    user: { role: "owner", availableAllStores: true },
    query: {}
  });

  assert.equal(allAccessResult.error.status, 403);
  assert.equal(stockReadCount, 0);
});

test("owner and manager pages use the item-list layout without item creation controls", () => {
  ["owner", "manager"].forEach(function (role) {
    const page = fs.readFileSync(path.join(root, "views", role, "product", "other-branch-stock.html"), "utf8");
    assert.match(page, /item-list-reference\.css/);
    assert.match(page, /other-branch-stock\.css/);
    assert.match(page, /other-branch-stock\.js/);
    assert.match(page, /variant-expand-2/);
    assert.match(page, /product-list-stock-filter\.js/);
    assert.doesNotMatch(page, /Add Item|add-item-button/i);
  });
  const pageScript = fs.readFileSync(path.join(root, "assets", "js", "other-branch-stock.js"), "utf8");
  const pageStyle = fs.readFileSync(path.join(root, "assets", "css", "other-branch-stock.css"), "utf8");
  assert.match(pageStyle, /\.manager-page \.items-page \.variant-detail-row\[hidden\][\s\S]*?display:\s*none\s*!important/);
  assert.doesNotMatch(pageScript, /Add Item|add-item-button|saveProduct|deleteProduct|importProducts/i);
  assert.match(pageScript, /<th>Item Name<\/th>[\s\S]*?<th>Salable Stock<\/th>[\s\S]*?<th>Branch<\/th>[\s\S]*?<th>Category<\/th>[\s\S]*?<th>Price<\/th>[\s\S]*?<th>Stock Status<\/th>/);
  assert.doesNotMatch(pageScript, /<th>(?:Exp\. Date|Cost|Margin)<\/th>|data-label="(?:Exp\. Date|Cost|Margin)"/);
  assert.doesNotMatch(pageScript, /other-branch-select|Select a branch|All Branches/);
  assert.match(pageScript, /getOtherBranchStock\(\)/);
  assert.doesNotMatch(pageScript, /No other branch stock/);
  assert.match(pageScript, /stock-quantity-branch-list/);
  assert.match(pageScript, /data-variant-toggle/);
  assert.match(pageScript, /data-variant-parent-id/);
  assert.match(pageScript, /indexVariantBatchValues\(variantBatches\)/);
  assert.match(pageScript, /No items match the selected filters\./);
  assert.match(pageScript, /No items are available in other branches\./);
  assert.match(pageScript, /categorySelect\.value = "";\s*statusSelect\.value = "";\s*searchInput\.value = "";/);
  assert.match(pageScript, /id="other-branch-category" data-preserve-branch-options/);
  assert.match(pageScript, /id="other-branch-status" data-preserve-branch-options/);
  assert.match(pageScript, /error\.status === 401/);
  assert.match(pageScript, /clearExpiredSession\(\)/);
  assert.match(pageScript, /new URL\("\.\.\/\.\.\/auth\/login\.html"/);

  ["owner", "manager"].forEach(function (role) {
    const nav = fs.readFileSync(path.join(root, "views", role, "assets", role + "-nav.js"), "utf8");
    assert.match(nav, /\["Item List", "product\/Item-list\.html"\]|\["Item List", "product\/item-list\.html"\]/);
    assert.match(nav, /\["Other Branch Stock", "product\/other-branch-stock\.html"\]/);
    assert.match(nav, /!\s*hasAllBranchAccess/);
  });
});
