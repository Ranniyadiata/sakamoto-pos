const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const inventoryCountService = require("../backend/services/inventoryCountService");
const inventoryBatchService = require("../backend/services/inventoryBatchService");
const {
  getCountableStock,
  setCountableStock,
  setVariantStoreStock
} = require("../backend/services/productStockService");

const root = path.resolve(__dirname, "..");

test("inventory counts allow sibling variants but reject duplicate variant rows", () => {
  const items = [
    inventoryCountService.normalizeCountItem({ productId: 5, variantId: 41, name: "Tea - Small" }),
    inventoryCountService.normalizeCountItem({ productId: 5, variantId: 42, name: "Tea - Large" })
  ];

  assert.doesNotThrow(function () {
    inventoryCountService.validateUniqueInventoryCountItems(items);
  });
  assert.throws(function () {
    inventoryCountService.validateUniqueInventoryCountItems([items[0], items[0]]);
  }, /A product variant can only be included once/);
});

test("saved inventory-count snapshots remain isolated by product and variant", () => {
  const items = [
    { productId: 5, variantId: null, expectedStock: 0 },
    { productId: 5, variantId: 41, expectedStock: 0 },
    { productId: 5, variantId: 42, expectedStock: 0 }
  ];
  inventoryCountService.applyCountStockSnapshots(items, [
    { product_id: 5, variant_id: null, expected_stock: 12 },
    { product_id: 5, variant_id: 41, expected_stock: 4 },
    { product_id: 5, variant_id: 42, expected_stock: 8 }
  ]);

  assert.deepEqual(items.map(function (item) { return item.expectedStock; }), [12, 4, 8]);
});

test("inventory counts recover missing variant ids dynamically from displayed product and variant names", async () => {
  const items = [
    { productId: 114, variantId: null, name: "Beverage - 500 ml" },
    { productId: 209, variantId: null, name: "Snack - Family" }
  ];
  const connection = {
    execute: async function (sql, params) {
      assert.match(sql, /product_variants\.variant_name/);
      assert.match(sql, /LEFT JOIN product_variants/);
      assert.match(sql, /WHERE products\.id IN \(\?, \?\)/);
      assert.deepEqual(params, [114, 209]);
      return [[
        {
          product_id: 114,
          product_name: "Beverage",
          has_variants: 1,
          variant_id: 5,
          variant_name: "500 ml"
        },
        {
          product_id: 209,
          product_name: "Snack",
          has_variants: 1,
          variant_id: 16,
          variant_name: "Family"
        }
      ]];
    }
  };

  await inventoryCountService.resolveMissingCountVariantIds(connection, items);

  assert.equal(items[0].variantId, 5);
  assert.equal(items[1].variantId, 16);
});

test("inventory counts reject variant products without one unambiguous selected variant", async () => {
  const items = [{ productId: 114, variantId: null, name: "Beverage" }];
  const connection = {
    execute: async function () {
      return [[{
        product_id: 114,
        product_name: "Beverage",
        has_variants: 1,
        variant_id: 5,
        variant_name: "500 ml"
      }]];
    }
  };

  await assert.rejects(
    inventoryCountService.resolveMissingCountVariantIds(connection, items),
    /Select a specific variant/
  );
});

test("updating variant inventory keeps the branch and product totals in sync", async () => {
  let variantStock = 4;
  let branchStock = 10;
  let totalProductStock = 10;
  const connection = {
    execute: async function (sql, params) {
      if (sql.includes("SELECT id, variant_name FROM product_variants")) {
        return [[{ id: 41, variant_name: "Small" }]];
      }
      if (sql.includes("SELECT variant_id FROM product_variant_store_inventory")) {
        return [[{ variant_id: 41 }]];
      }
      if (sql.includes("SELECT in_stock FROM product_variant_store_inventory")) {
        return [[{ in_stock: variantStock }]];
      }
      if (sql.includes("SELECT store_id, in_stock, default_purchase_cost, supplier_cost FROM product_store_inventory")) {
        return [[{ store_id: 2, in_stock: branchStock, default_purchase_cost: 3 }]];
      }
      if (sql.includes("INSERT IGNORE INTO product_stores")) return [{ affectedRows: 0 }];
      if (sql.includes("UPDATE product_variant_store_inventory")) {
        variantStock = Number(params[0]);
        return [{ affectedRows: 1 }];
      }
      if (sql.includes("FROM product_variant_store_inventory") && sql.includes("SUM(in_stock)")) {
        return [[{ in_stock: variantStock + 2 }]];
      }
      if (sql.includes("UPDATE product_store_inventory SET in_stock")) {
        branchStock = Number(params[0]);
        return [{ affectedRows: 1 }];
      }
      if (sql.includes("FROM product_store_inventory") && sql.includes("SUM(in_stock)")) {
        return [[{ in_stock: branchStock }]];
      }
      if (sql.includes("UPDATE products SET in_stock")) {
        totalProductStock = Number(params[0]);
        return [{ affectedRows: 1 }];
      }
      throw new Error("Unexpected inventory query: " + sql);
    }
  };

  const result = await setVariantStoreStock(
    connection,
    { id: 5, in_stock: 10, default_purchase_cost: 3 },
    41,
    2,
    6,
    { skipBatchSync: true }
  );

  assert.equal(result, 6);
  assert.equal(variantStock, 6);
  assert.equal(branchStock, 8);
  assert.equal(totalProductStock, 8);
});

test("variant stock adjustments allocate parent batches only when the branch has one variant", async () => {
  const originalBatchServices = {
    ensureInventoryBatches: inventoryBatchService.ensureInventoryBatches,
    recordInventoryBatch: inventoryBatchService.recordInventoryBatch,
    consumeInventoryBatches: inventoryBatchService.consumeInventoryBatches
  };
  const recordedBatches = [];
  const allocatedBatches = [];
  let variantStock = 9;
  let branchStock = 20;
  let totalProductStock = 20;
  inventoryBatchService.ensureInventoryBatches = async function () {};
  inventoryBatchService.recordInventoryBatch = async function (connection, batch) {
    recordedBatches.push(batch);
  };
  inventoryBatchService.consumeInventoryBatches = async function () {
    throw new Error("Unexpected batch consumption");
  };

  const connection = {
    execute: async function (sql, params) {
      if (sql.includes("SELECT id, variant_name FROM product_variants")) {
        return [[{ id: 41, variant_name: "Large" }]];
      }
      if (sql.includes("SELECT variant_id FROM product_variant_store_inventory")) {
        return [[{ variant_id: 41 }]];
      }
      if (sql.includes("SELECT in_stock FROM product_variant_store_inventory")) {
        return [[{ in_stock: variantStock }]];
      }
      if (sql.includes("SELECT store_id, in_stock, default_purchase_cost, supplier_cost FROM product_store_inventory")) {
        return [[{ store_id: 2, in_stock: branchStock, default_purchase_cost: 3 }]];
      }
      if (sql.includes("SELECT COUNT(*) AS variant_count")) {
        return [[{ variant_count: 1, selected_variant_count: 1 }]];
      }
      if (sql.includes("UPDATE inventory_batches")) {
        allocatedBatches.push(params);
        return [{ affectedRows: 2 }];
      }
      if (sql.includes("INSERT IGNORE INTO product_stores")) return [{ affectedRows: 0 }];
      if (sql.includes("UPDATE product_variant_store_inventory")) {
        variantStock = Number(params[0]);
        return [{ affectedRows: 1 }];
      }
      if (sql.includes("FROM product_variant_store_inventory") && sql.includes("SUM(in_stock)")) {
        return [[{ in_stock: variantStock }]];
      }
      if (sql.includes("UPDATE product_store_inventory SET in_stock")) {
        branchStock = Number(params[0]);
        return [{ affectedRows: 1 }];
      }
      if (sql.includes("FROM product_store_inventory") && sql.includes("SUM(in_stock)")) {
        return [[{ in_stock: branchStock }]];
      }
      if (sql.includes("UPDATE products SET in_stock")) {
        totalProductStock = Number(params[0]);
        return [{ affectedRows: 1 }];
      }
      throw new Error("Unexpected inventory query: " + sql);
    }
  };

  try {
    const result = await setVariantStoreStock(
      connection,
      { id: 5, in_stock: 20, default_purchase_cost: 3 },
      41,
      2,
      24
    );

    assert.equal(result, 24);
    assert.deepEqual(allocatedBatches, [[41, 5, 2]]);
    assert.equal(recordedBatches.length, 1);
    assert.equal(recordedBatches[0].variantId, 41);
    assert.equal(recordedBatches[0].quantity, 4);
    assert.equal(variantStock, 24);
    assert.equal(branchStock, 24);
    assert.equal(totalProductStock, 24);
  } finally {
    inventoryBatchService.ensureInventoryBatches = originalBatchServices.ensureInventoryBatches;
    inventoryBatchService.recordInventoryBatch = originalBatchServices.recordInventoryBatch;
    inventoryBatchService.consumeInventoryBatches = originalBatchServices.consumeInventoryBatches;
  }
});

test("inventory counts use only sellable, unexpired batches as current stock", async () => {
  let queriedSql = "";
  const connection = {
    execute: async function (sql, params) {
      queriedSql = sql;
      assert.deepEqual(params, [5, 2]);
      return [[{
        batch_count: 3,
        total_stock: 12,
        sellable_stock: 5
      }]];
    }
  };

  const result = await getCountableStock(connection, 5, 2, null, 12);

  assert.match(queriedSql, /stock_condition = 'sellable'/);
  assert.match(queriedSql, /expiration_date IS NULL OR expiration_date >= CURRENT_DATE/);
  assert.equal(result.sellableStock, 5);
  assert.equal(result.excludedStock, 7);
});

test("count adjustments preserve expired and damaged batches while changing sellable stock", async () => {
  const originalBatchServices = {
    ensureInventoryBatches: inventoryBatchService.ensureInventoryBatches,
    recordInventoryBatch: inventoryBatchService.recordInventoryBatch,
    consumeInventoryBatches: inventoryBatchService.consumeInventoryBatches
  };
  const batches = [
    { remaining: 5, condition: "sellable", expiry: "2099-12-31" },
    { remaining: 3, condition: "expired", expiry: null },
    { remaining: 4, condition: "damaged", expiry: null }
  ];
  let branchStock = 12;
  let productStock = 12;
  let consumedOptions;
  inventoryBatchService.ensureInventoryBatches = async function () {};
  inventoryBatchService.recordInventoryBatch = async function (connection, batch) {
    batches.push({
      remaining: batch.quantity,
      condition: batch.stockCondition,
      expiry: batch.expirationDate
    });
  };
  inventoryBatchService.consumeInventoryBatches = async function (connection, options) {
    consumedOptions = options;
    let remaining = options.quantity;
    const allocations = [];
    for (const batch of batches) {
      if (batch.condition !== "sellable" || remaining <= 0) continue;
      const taken = Math.min(batch.remaining, remaining);
      batch.remaining -= taken;
      allocations.push({ quantity: taken, unitCost: 3, expirationDate: batch.expiry });
      remaining -= taken;
    }
    assert.equal(remaining, 0);
    return allocations;
  };

  const connection = {
    execute: async function (sql, params) {
      if (sql.includes("SELECT store_id, in_stock, default_purchase_cost, supplier_cost")) {
        return [[{ store_id: 2, in_stock: branchStock, default_purchase_cost: 3 }]];
      }
      if (sql.includes("SELECT COUNT(*) AS batch_count")) {
        const total = batches.reduce(function (sum, batch) { return sum + batch.remaining; }, 0);
        const sellable = batches.reduce(function (sum, batch) {
          const unexpired = !batch.expiry || batch.expiry >= new Date().toISOString().slice(0, 10);
          return sum + (batch.condition === "sellable" && unexpired ? batch.remaining : 0);
        }, 0);
        return [[{ batch_count: batches.length, total_stock: total, sellable_stock: sellable }]];
      }
      if (sql.includes("INSERT IGNORE INTO product_stores")) return [{ affectedRows: 0 }];
      if (sql.includes("UPDATE product_store_inventory SET in_stock")) {
        branchStock = Number(params[0]);
        return [{ affectedRows: 1 }];
      }
      if (sql.includes("FROM product_store_inventory") && sql.includes("SUM(in_stock)")) {
        return [[{ in_stock: branchStock }]];
      }
      if (sql.includes("UPDATE products SET in_stock")) {
        productStock = Number(params[0]);
        return [{ affectedRows: 1 }];
      }
      throw new Error("Unexpected inventory query: " + sql);
    }
  };

  try {
    const result = await setCountableStock(
      connection,
      { id: 5, default_purchase_cost: 3 },
      2,
      3
    );

    assert.equal(result, 10);
    assert.equal(branchStock, 10);
    assert.equal(productStock, 10);
    assert.deepEqual(consumedOptions && {
      quantity: consumedOptions.quantity,
      sellableOnly: consumedOptions.sellableOnly
    }, { quantity: 2, sellableOnly: true });
    assert.deepEqual(batches.map(function (batch) { return batch.remaining; }), [3, 3, 4]);

    const increasedResult = await setCountableStock(
      connection,
      { id: 5, default_purchase_cost: 3 },
      2,
      6
    );
    assert.equal(increasedResult, 13);
    assert.equal(branchStock, 13);
    assert.equal(productStock, 13);
    assert.deepEqual(batches.map(function (batch) { return batch.remaining; }), [3, 3, 4, 3]);
    assert.equal(batches[3].condition, "sellable");

    const foundStockResult = await setCountableStock(
      connection,
      { id: 5, default_purchase_cost: 3 },
      2,
      8,
      {
        reasons: [{ reason: "Found Stock", quantity: 2 }],
        expirationDate: "2099-12-31",
        sourceReference: "IC1000"
      }
    );
    assert.equal(foundStockResult, 15);
    assert.equal(batches[batches.length - 1].expiry, "2099-12-31");

    await setCountableStock(
      connection,
      { id: 5, default_purchase_cost: 3 },
      2,
      6,
      { reasons: [{ reason: "Damage", quantity: 2 }], sourceReference: "IC1001" }
    );
    assert.equal(branchStock, 15);
    assert.equal(batches.filter(function (batch) { return batch.condition === "damaged"; })
      .reduce(function (sum, batch) { return sum + batch.remaining; }, 0), 6);
    assert.equal(batches.filter(function (batch) { return batch.condition === "sellable"; })
      .reduce(function (sum, batch) { return sum + batch.remaining; }, 0), 6);

    await setCountableStock(
      connection,
      { id: 5, default_purchase_cost: 3 },
      2,
      5,
      { reasons: [{ reason: "Expired", quantity: 1 }], sourceReference: "IC1002" }
    );
    assert.equal(branchStock, 15);
    assert.equal(batches.filter(function (batch) { return batch.condition === "expired"; })
      .reduce(function (sum, batch) { return sum + batch.remaining; }, 0), 4);
    assert.equal(batches.filter(function (batch) { return batch.condition === "sellable"; })
      .reduce(function (sum, batch) { return sum + batch.remaining; }, 0), 5);

    const splitFoundStockResult = await setCountableStock(
      connection,
      { id: 5, default_purchase_cost: 3 },
      2,
      8,
      {
        reasons: [{
          reason: "Found Stock",
          quantity: 3,
          stockBatches: [
            { quantity: 1, expirationDate: "2099-12-30", noExpiryDate: false },
            { quantity: 2, expirationDate: "2099-12-31", noExpiryDate: false }
          ]
        }],
        sourceReference: "IC1003"
      }
    );
    assert.equal(splitFoundStockResult, 18);
    assert.deepEqual(batches.slice(-2).map(function (batch) {
      return { quantity: batch.remaining, expiry: batch.expiry };
    }), [
      { quantity: 1, expiry: "2099-12-30" },
      { quantity: 2, expiry: "2099-12-31" }
    ]);

    const countingErrorResult = await setCountableStock(
      connection,
      { id: 5, default_purchase_cost: 3 },
      2,
      10,
      {
        reasons: [{
          reason: "Counting Error",
          quantity: 10,
          stockBatches: [
            { quantity: 1, expirationDate: "2099-12-28", noExpiryDate: false },
            { quantity: 1, expirationDate: "2099-12-29", noExpiryDate: false }
          ]
        }],
        sourceReference: "IC1004"
      }
    );
    assert.equal(countingErrorResult, 20);
    assert.deepEqual(batches.slice(-2).map(function (batch) {
      return { quantity: batch.remaining, expiry: batch.expiry };
    }), [
      { quantity: 1, expiry: "2099-12-28" },
      { quantity: 1, expiry: "2099-12-29" }
    ]);
  } finally {
    inventoryBatchService.ensureInventoryBatches = originalBatchServices.ensureInventoryBatches;
    inventoryBatchService.recordInventoryBatch = originalBatchServices.recordInventoryBatch;
    inventoryBatchService.consumeInventoryBatches = originalBatchServices.consumeInventoryBatches;
  }
});

test("inventory tables and UI persist and select variant identities", () => {
  const schema = fs.readFileSync(path.join(root, "database/schema.sql"), "utf8");
  const schemaService = fs.readFileSync(path.join(root, "backend/services/databaseSchemaService.js"), "utf8");
  const stockAdjustmentPage = fs.readFileSync(path.join(root, "assets/js/stock-adjustment-page.js"), "utf8");
  const countFormPage = fs.readFileSync(path.join(root, "assets/js/inventory-count-form-page.js"), "utf8");

  assert.match(schema, /CREATE TABLE IF NOT EXISTS inventory_history \([\s\S]*?variant_id BIGINT UNSIGNED DEFAULT NULL/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS stock_adjustments \([\s\S]*?variant_id BIGINT UNSIGNED DEFAULT NULL/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS inventory_count_items \([\s\S]*?variant_id BIGINT UNSIGNED DEFAULT NULL/);
  assert.match(schema, /expected_stock DECIMAL\(12,3\) NOT NULL DEFAULT 0,\s*validated_stock DECIMAL\(12,3\) NOT NULL DEFAULT 0/);
  assert.match(schemaService, /addColumnIfMissing\("inventory_count_items", "variant_id"/);
  assert.match(schemaService, /ADD COLUMN validated_stock DECIMAL\(12,3\)/);
  assert.match(stockAdjustmentPage, /variantStocks: variant\.stocks/);
  assert.match(stockAdjustmentPage, /variantId: product\.variantId \|\| null/);
  assert.match(countFormPage, /variantId: variant\.id/);
  assert.match(countFormPage, /inventoryItemKey\(product\.productId \|\| product\.id, product\.variantId\)/);
});
