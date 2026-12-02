const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function read(relativePath) {
  return fs.readFileSync(path.join(__dirname, "..", relativePath), "utf8");
}

test("cashier product listing excludes expired products without hiding them from inventory", function () {
  const service = read("backend/services/productService.js");
  const productReadApi = read("backend/api/shared/productReadApi.js");

  assert.match(productReadApi, /availableOnly: true/);
  assert.match(service, /if \(queryOptions\.availableOnly\)[\s\S]*?available_batch\.expiration_date IS NULL OR available_batch\.expiration_date >= CURRENT_DATE/);
  assert.match(service, /available_batch\.stock_condition = 'sellable'/);
  assert.match(service, /available_batch\.store_id IN \(\?\)/);
});

test("cashier branch registration allows products explicitly available in all stores", function () {
  const service = read("backend/services/productService.js");
  assert.match(
    service,
    /if \(queryOptions\.requireRegisteredStore\)[\s\S]*conditions\.push\("\(products\.available_all_stores = 1 OR EXISTS \(SELECT 1 FROM product_stores ps_filter WHERE ps_filter\.product_id = products\.id AND ps_filter\.store_id IN \(\?\)\)\)"\)/
  );
  assert.match(service, /product_store_inventory\.store_id IN \(\?\)/);
});

test("branch-scoped product catalogs include products marked available in all stores", function () {
  const service = read("backend/services/productService.js");
  assert.match(
    service,
    /if \(storeIds\.length\) \{\s*conditions\.push\("\(products\.available_all_stores = 1 OR EXISTS \(SELECT 1 FROM product_store_inventory psi_filter/
  );
});

test("online sales reject expired regular and reward-linked products server-side", function () {
  const service = read("backend/services/productService.js");

  assert.equal((service.match(/sellableOnly: true/g) || []).length, 2);
  assert.match(read("backend/services/inventoryBatchService.js"), /Not enough unexpired stock is available for sale/);
});

test("cashier filters expired products from online and cached catalogs and refuses cart additions", function () {
  const dashboard = read("views/cashier/dashboard.html");

  assert.equal((dashboard.match(/productAvailableForSale\(product, (?:requestedBranchId|branchId)\) && !isExpiredProduct\(product, (?:requestedBranchId|branchId)\)/g) || []).length, 2);
  assert.match(dashboard, /if \(isExpiredProduct\(product, loadedProductsBranchId \|\| currentBranchId\(readCurrentUser\(\)\)\)\) \{\s*showSearchWarning/);
});

test("offline catalog and checkout reject products that have expired", function () {
  const offlineSales = read("assets/js/offline-sales.js");

  assert.match(offlineSales, /Array\.isArray\(source\.products\)[\s\S]*?\.filter\(function \(product\) \{\s*return !isExpiredProduct\(product, null, branchId\);/);
  assert.match(offlineSales, /if \(isExpiredProduct\(cachedProduct, null, selectedBranchId\)\) \{\s*failure = new Error/);
});

test("cashier treats an item expiring today as saleable and an earlier date as expired", function () {
  const dashboard = read("views/cashier/dashboard.html");
  const match = dashboard.match(/    function isExpiredProduct\(product, branchId\) \{[\s\S]*?\n    \}/);
  assert.ok(match, "cashier should define date-only expiry checking");

  class FixedDate extends Date {
    constructor(...args) {
      super(...(args.length ? args : ["2026-04-15T12:00:00"]));
    }
  }
  const isExpiredProduct = vm.runInNewContext("(" + match[0].trim().replace(/^function /, "function ") + ")", {
    Date: FixedDate,
    String,
    productHasVariants: function () { return false; }
  });

  assert.equal(isExpiredProduct({ expirationDate: "2026-04-14" }), true);
  assert.equal(isExpiredProduct({ expirationDate: "2026-04-15" }), false);
  assert.equal(isExpiredProduct({ expirationDate: "2026-04-16" }), false);
});

test("cashier and offline expiry checks trust the active branch's valid sellable batch", function () {
  const dashboard = read("views/cashier/dashboard.html");
  const offlineSales = read("assets/js/offline-sales.js");
  const dashboardSource = dashboard.match(/    function isExpiredProduct\(product, branchId\) \{[\s\S]*?\n    \}/);
  const offlineSource = offlineSales.match(/  function isExpiredProduct\(product, today, branchId\) \{[\s\S]*?\n  \}/);
  assert.ok(dashboardSource && offlineSource);

  class FixedDate extends Date {
    constructor(...args) {
      super(...(args.length ? args : ["2026-11-25T12:00:00"]));
    }
  }
  const cashierExpired = vm.runInNewContext("(" + dashboardSource[0].trim().replace(/^function /, "function ") + ")", {
    Date: FixedDate,
    String,
    Number,
    Array,
    productHasVariants: function () { return false; }
  });
  const offlineExpired = vm.runInNewContext("(" + offlineSource[0].trim().replace(/^function /, "function ") + ")", {
    Date: FixedDate,
    String,
    Number,
    Array
  });
  const product = {
    trackStock: true,
    expirationDate: "2026-05-09",
    storeStocks: [{ storeId: 2, sellableStock: 50, sellableExpirationDate: "2026-12-29" }]
  };
  const expiredBatchProduct = {
    ...product,
    storeStocks: [{ storeId: 2, sellableStock: 50, sellableExpirationDate: "2026-11-24" }]
  };

  assert.equal(cashierExpired(product, 2), false);
  assert.equal(offlineExpired(product, undefined, 2), false);
  assert.equal(cashierExpired(expiredBatchProduct, 2), true);
  assert.equal(offlineExpired(expiredBatchProduct, undefined, 2), true);
});

test("product branch stock payload includes the expiry of currently sellable batches", function () {
  const service = read("backend/services/productService.js");
  assert.match(service, /sellableExpirationDate: parts\[11\]/);
  assert.match(service, /MAX\(COALESCE\(batch\.expiration_date, '9999-12-31'\)\)/);
});

test("cashier displays and limits tracked stock using the selected branch's sellable quantity", function () {
  const dashboard = read("views/cashier/dashboard.html");
  const stockSource = dashboard.match(/    function productStock\(product\) \{[\s\S]*?\n    \}/);
  const addLimitSource = dashboard.match(/    function canAddProduct\(product, quantityToAdd, currentQuantity\) \{[\s\S]*?\n    \}/);
  assert.ok(stockSource && addLimitSource);

  const context = {
    loadedProductsBranchId: 2,
    currentBranchId: function () { return 2; },
    readCurrentUser: function () { return {}; },
    productHasVariants: function () { return false; }
  };
  const productStock = vm.runInNewContext("(" + stockSource[0].trim() + ")", context);
  context.productStock = productStock;
  const canAddProduct = vm.runInNewContext("(" + addLimitSource[0].trim() + ")", context);
  const wilkins = {
    trackStock: true,
    inStock: 70,
    storeStocks: [{ storeId: 2, inStock: 70, sellableStock: 50 }]
  };

  assert.equal(productStock(wilkins), 50);
  assert.equal(canAddProduct(wilkins, 1, 49), true);
  assert.equal(canAddProduct(wilkins, 1, 50), false);
  assert.match(dashboard, /const stock = productStock\(product\);[\s\S]*?Stock: ' \+ escapeHtml\(stock\)/);
});
