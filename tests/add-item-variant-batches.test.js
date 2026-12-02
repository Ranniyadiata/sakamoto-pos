const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const productService = require("../backend/services/productService");

const root = path.resolve(__dirname, "..");
const addItemPage = fs.readFileSync(path.join(root, "assets/js/add-item-page.js"), "utf8");
const addItemApi = fs.readFileSync(path.join(root, "assets/js/add-item-api.js"), "utf8");

function extractFunction(source, functionName) {
  const match = source.match(new RegExp("function " + functionName + "\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}"));
  assert.ok(match, functionName + " should exist");
  return match[0];
}

test("Product Variants has no stock quantity column or inputs", () => {
  assert.doesNotMatch(addItemPage, /data-variant-stock\s*=|variant-stock-input/);
  assert.match(addItemPage, /const columns = \["Variant name", definitionsReadOnly \? "Default price" : "Selling price"\]/);
  assert.match(addItemPage, /columns\.push\("Available · " \+ store\.name\)/);
});

test("variant opening batch groups identify both the store and variant", () => {
  const markup = new vm.Script(
    "(function () { " + extractFunction(addItemApi, "variantBatchGroupMarkup") + "; return variantBatchGroupMarkup; })()"
  ).runInNewContext({
    escapeHtml: function (value) { return String(value); }
  })("3", { clientKey: 8, name: "Large" });

  assert.match(markup, /data-store-id="3"/);
  assert.match(markup, /data-variant-key="8"/);
  assert.match(markup, /data-variant-name="Large"/);
  assert.match(markup, /<th>Quantity<\/th>[\s\S]*<th>Expiration date<\/th>[\s\S]*<th>Purchase source<\/th>[\s\S]*<th class="batch-source-column">Supplier\/Where purchased<\/th>[\s\S]*<th class="batch-cost-column">Cost \/ unit<\/th>/);
  const batchRow = extractFunction(addItemApi, "createInitialBatchRow");
  assert.match(batchRow, /data-initial-batch-field="quantity"/);
  assert.match(batchRow, /data-initial-batch-field="expirationDate"/);
  assert.match(batchRow, /data-initial-batch-field="source"/);
  assert.match(batchRow, /data-initial-batch-field="supplierId"/);
  assert.match(batchRow, /data-initial-batch-field="unitCost"/);
});

test("opening batches retain variant and selected-store identity in the product payload", () => {
  const collectBatches = new vm.Script(
    "(function () { " + extractFunction(addItemApi, "collectInitialBatches") + "; return collectInitialBatches; })()"
  ).runInNewContext();
  function makeRow(variantName, quantity) {
    const values = {
      quantity: String(quantity),
      expirationDate: "2027-03-10",
      unitCost: "12.5",
      source: "local_grocery",
      sourceReference: "Main Market"
    };
    return {
      dataset: { variantName: variantName },
      querySelector: function (selector) {
        const field = selector.match(/data-initial-batch-field="([^"]+)"/)?.[1];
        return field ? { value: values[field] || "" } : null;
      }
    };
  }
  function makePanel(storeId, rows) {
    return {
      dataset: { storeId: String(storeId) },
      querySelectorAll: function (selector) {
        return selector === "[data-initial-batch-row]" ? rows : [];
      }
    };
  }
  const batches = collectBatches({
    querySelectorAll: function (selector) {
      if (selector === "[data-store-option]:checked") return [{ value: "2" }];
      if (selector === "[data-branch-inventory-panel]") {
        return [
          makePanel(2, [makeRow("Small", 3), makeRow("Large", 5)]),
          makePanel(3, [makeRow("Small", 9)])
        ];
      }
      return [];
    }
  });
  assert.deepEqual(JSON.parse(JSON.stringify(batches.map(function (batch) {
    return [batch.storeId, batch.variantName, batch.quantity, batch.unitCost];
  }))), [
    [2, "Small", 3, 12.5],
    [2, "Large", 5, 12.5]
  ]);
});

test("variant stock and parent branch totals are calculated from each variant's batches", () => {
  const product = {
    hasVariants: true,
    soldBy: "weight_volume",
    inStock: 0,
    price: 10,
    lowStock: 0,
    optimalStock: 0,
    defaultPurchaseCost: 0,
    cost: 0,
    initialBatches: [
      { variantName: "Small", storeId: 2, quantity: 3.25, unitCost: 2, sourceType: "local_grocery", sourceReference: "Shop A" },
      { variantName: "Small", storeId: 2, quantity: 2.75, unitCost: 3, sourceType: "local_grocery", sourceReference: "Shop B" },
      { variantName: "Large", storeId: 2, quantity: 4, unitCost: 5, sourceType: "local_grocery", sourceReference: "Shop A" },
      { variantName: "Small", storeId: 3, quantity: 2, unitCost: 2, sourceType: "local_grocery", sourceReference: "Shop C" }
    ],
    variants: [
      { name: "Small", price: 10, storeStocks: [{ storeId: 2 }, { storeId: 3 }] },
      { name: "Large", price: 15, storeStocks: [{ storeId: 2 }, { storeId: 3 }] }
    ],
    storeStocks: [
      { storeId: 2, inStock: 0, lowStock: 0, optimalStock: 0, price: 10 },
      { storeId: 3, inStock: 0, lowStock: 0, optimalStock: 0, price: 10 }
    ]
  };

  productService.__test.validateProductInitialBatches(product, [2, 3]);
  productService.__test.applyVariantBatchTotals(product, [2, 3]);
  productService.__test.applyVariantStockTotals(product, [2, 3]);

  assert.deepEqual(product.variants.map(function (variant) {
    return variant.storeStocks.map(function (stock) { return [stock.storeId, stock.inStock]; });
  }), [
    [[2, 6], [3, 2]],
    [[2, 4], [3, 0]]
  ]);
  assert.deepEqual(product.storeStocks.map(function (stock) { return [stock.storeId, stock.inStock]; }), [
    [2, 10],
    [3, 2]
  ]);
  assert.equal(product.inStock, 12);
});

test("non-variant opening batches continue to use the existing branch total workflow", () => {
  const product = {
    hasVariants: false,
    soldBy: "each",
    inStock: 0,
    initialBatches: [
      { storeId: 2, quantity: 4, unitCost: 2, sourceType: "local_grocery", sourceReference: "Shop A" },
      { storeId: 2, quantity: 6, unitCost: 3, sourceType: "local_grocery", sourceReference: "Shop B" }
    ],
    variants: [],
    storeStocks: [{ storeId: 2, inStock: 0 }]
  };

  productService.__test.validateProductInitialBatches(product, [2]);
  assert.equal(product.storeStocks[0].inStock, 10);
  assert.equal(product.inStock, 10);
});
