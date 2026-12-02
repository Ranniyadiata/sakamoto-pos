const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createBarcodeService } = require("../backend/services/barcodeService");
const productService = require("../backend/services/productService");
const skipVariantSchemaSetup = async function () {};

const root = path.resolve(__dirname, "..");

test("Branch B barcode search finds the shared product registered in Branch A before Open Food Facts", async () => {
  const localProduct = {
    id: 731,
    name: "Shared Tomato Sauce",
    category: "Grocery",
    description: "Tomato sauce",
    product_code: "TS-731",
    barcode: "0012345678905",
    off_brand: "Sample Brand",
    off_quantity: "250 g",
    off_image_url: "https://example.test/tomato-sauce.png",
    off_raw: { source: "saved catalog" }
  };
  let externalLookupCount = 0;
  let query = "";
  let queryParams = [];
  const service = createBarcodeService({
    ensureProductVariantTables: skipVariantSchemaSetup,
    pool: {
      async execute(sql, params) {
        query = sql;
        queryParams = params;
        return [[localProduct]];
      }
    },
    async fetchOpenFoodFactsProduct() {
      externalLookupCount += 1;
      throw new Error("External lookup should not run for a shared product.");
    }
  });

  const product = await service.lookupBarcodeProduct(" 0012345678905 ");

  assert.equal(externalLookupCount, 0);
  assert.match(query, /FROM products/);
  assert.match(query, /WHERE barcode = \? OR product_code = \? OR TRIM\(barcode\) = \? OR TRIM\(product_code\) = \?/);
  assert.doesNotMatch(query, /JOIN|store_id|branch_id/i);
  assert.deepEqual(queryParams, Array(8).fill("0012345678905"));
  assert.equal(localProduct.barcode, "0012345678905");
  assert.deepEqual(product, {
    id: 731,
    barcode: "0012345678905",
    name: "Shared Tomato Sauce",
    category: "Grocery",
    description: "Tomato sauce",
    brand: "Sample Brand",
    quantity: "250 g",
    imageUrl: "https://example.test/tomato-sauce.png",
    raw: { source: "saved catalog" }
  });
});

test("barcode normalization trims whitespace and preserves leading zeroes", async () => {
  let lookedUpBarcode = "";
  const service = createBarcodeService({
    ensureProductVariantTables: skipVariantSchemaSetup,
    pool: {
      async execute(sql, params) {
        lookedUpBarcode = params[0];
        return [[{
          id: 15,
          name: "Zero-prefixed barcode item",
          barcode: "0000123456789"
        }]];
      }
    },
    async fetchOpenFoodFactsProduct() {
      assert.fail("A shared product must not trigger an external lookup.");
    }
  });

  const product = await service.lookupBarcodeProduct(" 0000123456789 \t");

  assert.equal(lookedUpBarcode, "0000123456789");
  assert.equal(product.barcode, "0000123456789");
  assert.equal(product.id, 15);
});

test("shared variant barcode lookup returns defaults without copying stock or batch data", async () => {
  const queries = [];
  const service = createBarcodeService({
    ensureProductVariantTables: skipVariantSchemaSetup,
    pool: {
      async execute(sql, params) {
        queries.push({ sql, params });
        if (/FROM products/.test(sql)) {
          return [[{
            id: 44,
            name: "Shared Drink",
            barcode: "0088123456789",
            has_variants: 1
          }]];
        }
        return [[
          { id: 91, variant_name: "Small", barcode: null, selling_price: "25.00" },
          { id: 92, variant_name: "Large", barcode: null, selling_price: "40.00" }
        ]];
      }
    },
    async fetchOpenFoodFactsProduct() {
      assert.fail("A shared product must not trigger an external lookup.");
    }
  });

  const product = await service.lookupBarcodeProduct("0088123456789", {
    role: "owner",
    availableAllStores: true
  });

  assert.equal(queries.length, 2);
  assert.match(queries[1].sql, /FROM product_variants/);
  assert.match(queries[1].sql, /product_variant_store_inventory\.selling_price AS branch_selling_price/);
  assert.doesNotMatch(queries[1].sql, /product_variant_store_inventory\.in_stock|batch|expiration/i);
  assert.deepEqual(product.variants, [
    { id: 91, name: "Small", barcode: "", price: 25, storeStocks: [] },
    { id: 92, name: "Large", barcode: "", price: 40, storeStocks: [] }
  ]);
  assert.equal(product.hasVariants, true);
  product.variants.forEach((variant) => {
    assert.equal(Object.prototype.hasOwnProperty.call(variant, "stocks"), false);
    assert.equal(Object.prototype.hasOwnProperty.call(variant, "expirationDate"), false);
  });
});

test("variant barcode lookup returns branch prices only for the manager's assigned branches", async () => {
  const queries = [];
  const service = createBarcodeService({
    ensureProductVariantTables: skipVariantSchemaSetup,
    pool: {
      async execute(sql, params) {
        queries.push({ sql, params });
        if (/FROM products/.test(sql)) {
          return [[{
            id: 44,
            name: "Shared Drink",
            barcode: "0088123456789",
            has_variants: 1
          }]];
        }
        return [[{
          id: 91,
          variant_name: "Small",
          barcode: null,
          selling_price: "25.00",
          store_id: 2,
          is_available: 1,
          branch_selling_price: "27.50",
          store_name: "Main branch"
        }]];
      }
    },
    async fetchOpenFoodFactsProduct() {
      assert.fail("A shared product must not trigger an external lookup.");
    }
  });

  const product = await service.lookupBarcodeProduct("0088123456789", {
    role: "manager",
    storeIds: [2]
  });

  assert.match(queries[1].sql, /product_variant_store_inventory\.store_id IN \(\?\)/);
  assert.deepEqual(queries[1].params, [[2], 44]);
  assert.deepEqual(product.variants[0].storeStocks, [{
    storeId: 2,
    isAvailable: true,
    storeName: "Main branch",
    sellingPrice: 27.5
  }]);
  assert.equal(Object.prototype.hasOwnProperty.call(product.variants[0].storeStocks[0], "inStock"), false);
});

test("barcode lookup uses Open Food Facts only after an internal miss and maps category", async () => {
  let externalLookupCount = 0;
  const service = createBarcodeService({
    ensureProductVariantTables: skipVariantSchemaSetup,
    pool: { async execute() { return [[]]; } },
    async fetchOpenFoodFactsProduct(barcode) {
      externalLookupCount += 1;
      assert.equal(barcode, "1234567890123");
      return {
        status: 1,
        product: {
          product_name: "External Cereal",
          categories_tags: ["en:breakfast-cereals"],
          brands: "Sample Foods",
          image_front_url: "https://example.test/cereal.png"
        }
      };
    }
  });

  const product = await service.lookupBarcodeProduct("1234567890123");

  assert.equal(externalLookupCount, 1);
  assert.equal(product.name, "External Cereal");
  assert.equal(product.category, "breakfast cereals");
  assert.equal(product.brand, "Sample Foods");
  assert.equal(product.imageUrl, "https://example.test/cereal.png");
});

test("a missing external product remains a not-found result for manual entry", async () => {
  const service = createBarcodeService({
    ensureProductVariantTables: skipVariantSchemaSetup,
    pool: { async execute() { return [[]]; } },
    async fetchOpenFoodFactsProduct() {
      return { status: 0 };
    }
  });

  await assert.rejects(service.lookupBarcodeProduct("1234567890123"), function (error) {
    return error.status === 404 && /No product found/.test(error.message);
  });

  const addItemPage = fs.readFileSync(path.join(root, "assets/js/add-item-api.js"), "utf8");
  assert.match(addItemPage, /No product information found for this barcode/);
  assert.match(addItemPage, /function saveItem\(\)/);
});

test("shared-product registration prefers exact barcode matches and never updates existing branch inventory", () => {
  const service = fs.readFileSync(path.join(root, "backend/services/productService.js"), "utf8");
  const addItemPage = fs.readFileSync(path.join(root, "assets/js/add-item-page.js"), "utf8");
  const addItemApi = fs.readFileSync(path.join(root, "assets/js/add-item-api.js"), "utf8");
  const schemaService = fs.readFileSync(path.join(root, "backend/services/databaseSchemaService.js"), "utf8");
  const schema = fs.readFileSync(path.join(root, "database/schema.sql"), "utf8");
  const barcodeMigration = fs.readFileSync(path.join(root, "database/migrations/20260530_unique_product_barcode.sql"), "utf8");
  const ownerPage = fs.readFileSync(path.join(root, "views/owner/product/add-items/add-items.html"), "utf8");
  const managerPage = fs.readFileSync(path.join(root, "views/manager/product/add-items/add-items.html"), "utf8");
  const registerExisting = service.slice(
    service.indexOf("async function registerExistingProductToBranches"),
    service.indexOf("async function syncProductStores")
  );
  const findExisting = service.slice(
    service.indexOf("async function findExistingProductForRegistration"),
    service.indexOf("async function findProductRegisteredInTargetBranches")
  );

  assert.match(findExisting, /WHEN barcode IS NOT NULL AND barcode = \? THEN 0/);
  assert.match(registerExisting, /SELECT store_id FROM product_store_inventory[\s\S]*FOR UPDATE/);
  assert.match(registerExisting, /INSERT INTO product_store_inventory/);
  assert.doesNotMatch(registerExisting, /ON DUPLICATE KEY UPDATE|UPDATE product_store_inventory/);
  assert.match(service, /INSERT IGNORE INTO product_variant_store_inventory \(variant_id, store_id, in_stock, is_available, selling_price\)/);
  assert.match(addItemApi, /page\.dataset\.offProductId = product\.id \? String\(product\.id\) : ""/);
  assert.match(addItemApi, /useExistingProductId: page\.dataset\.offProductId/);
  assert.match(addItemPage, /data-variant-store-price/);
  assert.match(addItemPage, /storeStock\.sellingPrice = rawSellingPrice/);
  assert.match(addItemApi, /data-variant-store-price/);
  assert.match(ownerPage, /add-item-api\.js\?v=branch-availability-edit-23/);
  assert.match(managerPage, /add-item-api\.js\?v=branch-availability-edit-23/);
  assert.match(service, /selling_price = COALESCE\(VALUES\(selling_price\), selling_price\)/);
  assert.match(service, /stock\.sellingPrice = Number\(rawSellingPrice\)/);
  assert.match(schema, /selling_price DECIMAL\(10,2\) DEFAULT NULL/);
  assert.match(schemaService, /addColumnIfMissing\("product_variant_store_inventory", "selling_price"/);
  const branchPriceMigration = fs.readFileSync(path.join(root, "database/migrations/20261128_product_variant_branch_selling_price.sql"), "utf8");
  assert.match(branchPriceMigration, /ADD COLUMN selling_price DECIMAL\(10,2\) DEFAULT NULL/);
  assert.match(service, /const reuseProductId = Number\(body && \(body\.useExistingProductId \|\| body\.use_existing_product_id\)\)/);
  assert.match(service, /registerExistingProductToBranches\(connection, reuseRows\[0\], product, targetStoreIds, user\)/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS product_store_inventory/);
  assert.match(barcodeMigration, /ADD UNIQUE INDEX idx_products_barcode_unique/);
});

test("branch registration uses the selected branch's values rather than another branch's values", () => {
  const branchStock = productService.__test.branchStockForProduct;

  assert.deepEqual(branchStock({
    price: 99,
    cost: 44,
    inStock: 30,
    lowStock: 8,
    optimalStock: 20,
    defaultPurchaseCost: 42,
    storeStocks: [
      { storeId: 2, price: 15, supplierCost: 7, inStock: 5, lowStock: 2, optimalStock: 10, defaultPurchaseCost: 6 },
      { storeId: 3, price: 25, supplierCost: 12, inStock: 9, lowStock: 3, optimalStock: 15, defaultPurchaseCost: 11 }
    ]
  }, 3), {
    storeId: 3,
    price: 25,
    supplierCost: 12,
    inStock: 9,
    lowStock: 3,
    optimalStock: 15,
    defaultPurchaseCost: 11
  });

  assert.deepEqual(branchStock({
    price: 20,
    cost: 10,
    inStock: 6,
    lowStock: 2,
    optimalStock: 12,
    defaultPurchaseCost: 9,
    storeStocks: []
  }, 4), {
    storeId: 4,
    price: 20,
    supplierCost: 10,
    inStock: 0,
    lowStock: 2,
    optimalStock: 12,
    defaultPurchaseCost: 9
  });
});
