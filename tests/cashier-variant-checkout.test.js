const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const { __test } = require("../backend/services/productService");
const { consumeInventoryBatches } = require("../backend/services/inventoryBatchService");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("cashier sale aggregation keeps variants separate while combining the same variant", function () {
  const result = __test.aggregateSaleItems([
    { productId: 7, variantId: 31, quantity: 1, unitPrice: 12 },
    { productId: 7, variantId: 32, quantity: 2, unitPrice: 18 },
    { productId: 7, variantId: 31, quantity: 3, unitPrice: 12 },
    { productId: 7, variantId: null, quantity: 1, unitPrice: 9 }
  ]);

  assert.deepEqual(result, [
    { productId: 7, variantId: 31, quantity: 4, unitPrice: 12 },
    { productId: 7, variantId: 32, quantity: 2, unitPrice: 18 },
    { productId: 7, variantId: null, quantity: 1, unitPrice: 9 }
  ]);
});

test("variant checkout consumes batches belonging only to the selected variant", async function () {
  const statements = [];
  const connection = {
    execute: async function (sql, params) {
      statements.push({ sql, params });
      if (sql.includes("SELECT id, quantity_remaining")) {
        return [[{
          id: 501,
          quantity_remaining: 3,
          unit_cost: 5,
          expiration_date: null,
          stock_condition: "sellable"
        }]];
      }
      return [{ affectedRows: 1 }];
    }
  };

  const allocations = await consumeInventoryBatches(connection, {
    productId: 7,
    variantId: 31,
    strictVariant: true,
    storeId: 4,
    quantity: 2,
    sellableOnly: true
  });

  const batchSelect = statements[0];
  assert.match(batchSelect.sql, /variant_id = \?/);
  assert.doesNotMatch(batchSelect.sql, /variant_id IS NULL/);
  assert.deepEqual(batchSelect.params.slice(0, 3), [7, 4, 31]);
  assert.deepEqual(allocations.map(function (entry) {
    return [entry.batchId, entry.quantity];
  }), [[501, 2]]);
});

test("cashier dashboard selects branch variants into distinct online cart lines", function () {
  const html = read("views/cashier/dashboard.html");

  assert.match(html, /data-variant-selection-modal/);
  assert.match(html, /class="checkout-modal-card variant-selection-card"/);
  assert.match(html, /function variantCartProduct/);
  assert.match(html, /formatQuantity\(entry\.stock, product\)/);
  assert.match(html, /variantId: item\.product\.variantId \|\| null/);
  assert.match(html, /return "variant-" \+ Number\(product\.id\) \+ "-" \+ Number\(product\.variantId\)/);
  assert.match(html, /product\.isAvailable === false/);
  assert.match(html, /function availableVariantsForBranch\(product\)/);
});

test("variant checkout persists snapshot identity and restores its own branch stock", function () {
  const service = read("backend/services/productService.js");
  const schema = read("database/schema.sql");
  const schemaService = read("backend/services/databaseSchemaService.js");
  const receiptReport = read("backend/services/receiptReportService.js");
  const refundService = read("backend/services/receiptWorkflowService.js");

  assert.match(service, /selling_price AS branch_selling_price/);
  assert.match(service, /setVariantStoreStock\([\s\S]*?item\.variantId/);
  assert.match(service, /strictVariant: isVariantSale/);
  assert.match(service, /variant_id, variant_name, item_name/);
  assert.match(schema, /cashier_transaction_items \([\s\S]*?variant_id BIGINT UNSIGNED DEFAULT NULL,[\s\S]*?variant_name VARCHAR\(180\)/);
  assert.match(schemaService, /addColumnIfMissing\("cashier_transaction_items", "variant_id"/);
  assert.match(receiptReport, /SELECT id, product_id, variant_id, variant_name/);
  assert.match(refundService, /lockVariantStock[\s\S]*?setVariantStoreStock/);
});
