const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("product saves preserve pricing used by the item list", () => {
  const service = read("backend/services/productService.js");

  assert.match(service, /product\.name, product\.category, product\.expirationDate, product\.description, product\.price, product\.cost, product\.productCode/);
  assert.match(service, /product\.inStock, product\.lowStock, product\.optimalStock, product\.stockUnit, product\.primarySupplier, product\.defaultPurchaseCost/);
  assert.match(service, /price = \?, cost = \?, default_purchase_cost = \?/);
  assert.match(service, /commonStoreStockNumber\(storeStocks, "price"\)/);
  assert.match(service, /commonStoreStockNumber\(storeStocks, "supplierCost"\)/);
  assert.match(service, /commonStoreStockNumber\(storeStocks, "defaultPurchaseCost"\)/);
});

test("product delete handles restored orphan foreign key metadata", () => {
  const service = read("backend/services/productService.js");

  assert.match(service, /function isProductParentDeleteConstraintError/);
  assert.match(service, /deleteProductWithManualReferenceCleanup/);
  assert.match(service, /SET FOREIGN_KEY_CHECKS = 0/);
  assert.match(service, /SET FOREIGN_KEY_CHECKS = 1/);
  assert.match(service, /pos_void_item_audit_logs/);
});

test("product delete bootstrap repairs set-null foreign key columns", () => {
  const service = read("backend/services/databaseSchemaService.js");

  assert.match(service, /async function repairProductSetNullForeignKeys/);
  assert.match(service, /key_usage\.REFERENCED_TABLE_NAME = 'products'/);
  assert.match(service, /ref_constraints\.DELETE_RULE = 'SET NULL'/);
  assert.match(service, /columns\.IS_NULLABLE = 'NO'/);
  assert.match(service, /MODIFY COLUMN " \+ columnName \+ " INT UNSIGNED DEFAULT NULL/);
});
