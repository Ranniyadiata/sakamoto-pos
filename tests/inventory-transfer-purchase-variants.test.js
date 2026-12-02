const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const transferService = require(path.join(root, "backend/services/transferOrderService"));
const purchaseService = require(path.join(root, "backend/services/purchaseOrderService"));
const transferSource = fs.readFileSync(path.join(root, "backend/services/transferOrderService.js"), "utf8");
const purchaseSource = fs.readFileSync(path.join(root, "backend/services/purchaseOrderService.js"), "utf8");
const transferPage = fs.readFileSync(path.join(root, "assets/js/add-transfer-order-page.js"), "utf8");
const receivingPage = fs.readFileSync(path.join(root, "assets/js/purchase-order-receiving-page.js"), "utf8");
const ownerPurchasePage = fs.readFileSync(path.join(root, "views/owner/inventory/add-purchase-order.html"), "utf8");
const managerPurchasePage = fs.readFileSync(path.join(root, "views/manager/inventory-management/add-purchase-order.html"), "utf8");

test("transfer and purchase-order item normalization preserves optional variant identity", () => {
  assert.deepEqual(transferService.normalizeTransferItem({
    productId: 7,
    variant_id: "23",
    quantity: 3
  }), { productId: 7, variantId: 23, quantity: 3 });
  assert.deepEqual(transferService.normalizeTransferItem({
    productId: 7,
    variantId: -1,
    quantity: 3
  }), { productId: 7, variantId: null, quantity: 3 });

  const purchaseItem = purchaseService.normalizePurchaseOrderItem({
    productId: 7,
    variantId: 23,
    itemName: "Coffee",
    quantity: 4,
    purchaseCost: 2.5
  });
  assert.equal(purchaseItem.variantId, 23);
  assert.equal(purchaseService.normalizePurchaseOrderItem({
    productId: 7,
    itemName: "Legacy row",
    quantity: 1
  }).variantId, null);
});

test("purchase-order variants are validated against the selected product", async () => {
  let query;
  let parameters;
  await purchaseService.validatePurchaseOrderVariants({
    execute: async function (sql, values) {
      query = sql;
      parameters = values;
      return [[{ id: 23 }]];
    }
  }, [{ productId: 7, variantId: 23 }]);
  assert.match(query, /product_variants/);
  assert.deepEqual(parameters, [23, 7]);

  await assert.rejects(
    purchaseService.validatePurchaseOrderVariants({
      execute: async function () { return [[]]; }
    }, [{ productId: 7, variantId: 99 }]),
    /Selected variant does not belong to this item/
  );
});

test("transfer and purchase receiving use variant stock and variant-aware batches", () => {
  assert.match(transferSource, /transfer_order_items\s*\n\s*\(transfer_order_id, product_id, variant_id/);
  assert.match(transferSource, /lockVariantStock\(connection, product, variantId, storeId\)/);
  assert.match(transferSource, /setVariantStoreStock\(connection, context\.product, context\.variantId/);
  assert.match(transferSource, /variantId: context\.variantId/);
  assert.match(purchaseSource, /purchase_order_items\s*\n\s*\(purchase_order_id, product_id, variant_id/);
  assert.match(purchaseSource, /setVariantStoreStock\(/);
  assert.match(purchaseSource, /variantId: Number\(row\.variant_id\)/);
  assert.match(transferPage, /class="table-control variant-select"/);
  assert.match(transferPage, /variantId: Number\(row\.dataset\.variantId/);
  [ownerPurchasePage, managerPurchasePage].forEach(function (page) {
    assert.match(page, /class="table-input variant-select"/);
    assert.match(page, /variantId: row\.dataset\.variantId/);
    assert.match(page, /stockForBranch\(product, storeSelect && storeSelect\.value, variantId\)/);
    assert.match(page, /const selectedBranch = stores\.find\(function \(store\)/);
    assert.doesNotMatch(page, /const selectedBranch = branches\.find/);
  });
  assert.match(receivingPage, /item\.variantName/);
});

