const test = require("node:test");
const assert = require("node:assert/strict");
const stockFilter = require("../assets/js/product-list-stock-filter");

test("variant batch values stay isolated by product, variant, and branch", () => {
  const index = stockFilter.indexVariantBatchValues([
    { productId: 7, variantId: 10, storeId: 2, stock: 10, unitCost: 2, expirationDate: "2026-12-10" },
    { productId: 7, variantId: 10, storeId: 2, stock: 5, unitCost: 4, expirationDate: "2026-12-15" },
    { productId: 7, variantId: 11, storeId: 2, stock: 4, unitCost: 8, expirationDate: "2027-01-02" },
    { productId: 7, variantId: 10, storeId: 3, stock: 3, unitCost: 9, expirationDate: "2026-10-12" },
    { productId: 8, variantId: 10, storeId: 2, stock: 2, unitCost: 7, expirationDate: "2026-12-01" },
    { productId: 7, variantId: null, storeId: 2, stock: 100, unitCost: 1, expirationDate: "2026-12-01" }
  ], new Date(2026, 10, 26));

  assert.deepEqual(stockFilter.variantBatchValue(index, 7, 10, 2), {
    quantity: 15,
    sellableQuantity: 15,
    expiredQuantity: 0,
    damagedQuantity: 0,
    unitCost: 2.67,
    expirationDate: "2026-12-10"
  });
  assert.deepEqual(stockFilter.variantBatchValue(index, 7, 11, 2), {
    quantity: 4,
    sellableQuantity: 4,
    expiredQuantity: 0,
    damagedQuantity: 0,
    unitCost: 8,
    expirationDate: "2027-01-02"
  });
  assert.deepEqual(stockFilter.variantBatchValue(index, 7, 10, 3), {
    quantity: 3,
    sellableQuantity: 0,
    expiredQuantity: 3,
    damagedQuantity: 0,
    unitCost: 9,
    expirationDate: "2026-10-12"
  });
  assert.equal(stockFilter.variantBatchValue(index, 8, 10, 2).unitCost, 7);
  assert.equal(stockFilter.variantBatchValue(index, 7, 10, 4), null);
});

test("variant batch stock excludes expired and damaged quantities from sellable stock", () => {
  const index = stockFilter.indexVariantBatchValues([
    { productId: 7, variantId: 10, storeId: 2, stock: 8, stockCondition: "sellable", expirationDate: "2026-12-10" },
    { productId: 7, variantId: 10, storeId: 2, stock: 3, stockCondition: "sellable", expirationDate: "2026-11-25" },
    { productId: 7, variantId: 10, storeId: 2, stock: 2, stockCondition: "expired", expirationDate: "2026-12-15" },
    { productId: 7, variantId: 10, storeId: 2, stock: 4, stockCondition: "damaged", expirationDate: "2027-01-01" }
  ], new Date(2026, 10, 26));

  assert.deepEqual(stockFilter.variantBatchValue(index, 7, 10, 2), {
    quantity: 17,
    sellableQuantity: 8,
    expiredQuantity: 5,
    damagedQuantity: 4,
    unitCost: null,
    expirationDate: "2026-12-10"
  });
});

test("unassigned legacy batches are included only when the caller identifies the sole branch variant", () => {
  const index = stockFilter.indexVariantBatchValues([
    { productId: 7, variantId: 10, storeId: 2, stock: 13, stockCondition: "sellable", unitCost: 30 },
    { productId: 7, variantId: null, storeId: 2, stock: 11, stockCondition: "sellable", unitCost: 15 },
    { productId: 7, variantId: null, storeId: 3, stock: 5, stockCondition: "sellable", unitCost: 15 }
  ], new Date(2026, 11, 2));

  assert.equal(stockFilter.variantBatchValue(index, 7, 10, 2).quantity, 13);
  assert.deepEqual(stockFilter.variantBatchValue(index, 7, 10, 2, true), {
    quantity: 24,
    sellableQuantity: 24,
    expiredQuantity: 0,
    damagedQuantity: 0,
    unitCost: 23.13,
    expirationDate: null
  });
  assert.equal(stockFilter.variantBatchValue(index, 7, 10, 3, true).quantity, 5);
  assert.equal(stockFilter.variantBatchValue(index, 8, 10, 2, true), null);
});
