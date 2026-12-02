const test = require("node:test");
const assert = require("node:assert/strict");

const loyaltyService = require("../backend/services/customerLoyaltyService");
const productServicePath = require.resolve("../backend/services/productService");
const loyaltyServicePath = require.resolve("../backend/services/customerLoyaltyService");

function claimRow(overrides) {
  return Object.assign({
    id: 41,
    redemption_code: "RWD-TEST-41",
    customer_account_id: 8,
    user_id: 12,
    points_used: 100,
    reward_name: "Coffee Reward",
    claimed_store_id: null,
    status: "pending_claim",
    transaction_id: null,
    redeem_item_id: null,
    reward_product_id: 31,
    reward_barcode: "480000000031",
    reward_item_code: "COF-31",
    reward_store_id: null,
    expires_at: "2099-01-01 00:00:00",
    created_at: "2026-10-28 10:00:00",
    redeem_product_id: 31,
    barcode: "480000000031",
    item_code: "COF-31",
    redeem_store_id: null
  }, overrides || {});
}

function loadProductService() {
  const cachedLoyaltyService = require.cache[loyaltyServicePath];
  const originalExpireClaims = loyaltyService.expirePendingRewardClaimsInTransaction;
  loyaltyService.expirePendingRewardClaimsInTransaction = async function () {
    return { expiredCount: 0 };
  };
  delete require.cache[productServicePath];
  const productService = require(productServicePath);

  return {
    productService,
    restore() {
      delete require.cache[productServicePath];
      loyaltyService.expirePendingRewardClaimsInTransaction = originalExpireClaims;
      if (cachedLoyaltyService) require.cache[loyaltyServicePath] = cachedLoyaltyService;
    }
  };
}

function checkoutConnection(row) {
  const calls = [];
  return {
    calls,
    async execute(sql) {
      calls.push(sql);
      if (/FROM customer_reward_claims_live/.test(sql)) return [[row]];
      if (/FROM products/.test(sql)) return [[{ id: 31, name: "Coffee", track_stock: 1 }]];
      if (/FROM product_store_inventory/.test(sql)) {
        return [[{ in_stock: 3, is_available: 1 }]];
      }
      throw new Error("Unexpected checkout query: " + sql);
    }
  };
}

test("a claim scanned before reward deletion remains redeemable at checkout", async function () {
  const loyaltySource = require("node:fs").readFileSync(
    require("node:path").join(__dirname, "..", "backend/services/customerLoyaltyService.js"),
    "utf8"
  );
  const migration = require("node:fs").readFileSync(
    require("node:path").join(__dirname, "..", "database/migrations/20261028_reward_claim_inventory_snapshot.sql"),
    "utf8"
  );
  assert.match(loyaltySource, /reward_product_id, reward_barcode, reward_item_code, reward_store_id/);
  assert.match(loyaltySource, /reward_product_id, reward_barcode, reward_item_code, reward_store_id,[\s\S]*'pending_claim'/);
  assert.match(migration, /ADD COLUMN reward_product_id/);
  assert.match(migration, /ADD COLUMN reward_barcode/);
  assert.match(migration, /ADD COLUMN reward_item_code/);
  assert.match(migration, /ADD COLUMN reward_store_id/);

  const previewQueries = [];
  let previewSnapshotUpdate;
  const previewConnection = {
    async execute(sql, params) {
      previewQueries.push(sql);
      if (/FROM redeem_items/.test(sql)) {
        return [[{
          id: 7,
          redeem_product_id: 31,
          redeem_barcode: "480000000031",
          redeem_item_code: "COF-31",
          redeem_store_id: null,
          is_active: 0,
          is_available: 0
        }]];
      }
      if (/UPDATE customer_reward_claims_live/.test(sql)) {
        previewSnapshotUpdate = params;
        return [{ affectedRows: 1 }];
      }
      if (/FROM products/.test(sql)) return [[{ id: 31, name: "Coffee", track_stock: 1 }]];
      if (/FROM product_store_inventory/.test(sql)) return [[{ in_stock: 3 }]];
      throw new Error("Unexpected preview query: " + sql);
    }
  };

  const claim = claimRow({
    redeem_item_id: 7,
    reward_product_id: null,
    reward_barcode: null,
    reward_item_code: null
  });
  await loyaltyService.__test.assertRewardClaimPreviewAvailable(
    previewConnection,
    claim,
    { storeId: 5 }
  );
  assert.deepEqual(previewSnapshotUpdate, [31, "480000000031", "COF-31", null, 41]);
  assert.equal(claim.reward_product_id, 31);
  assert.equal(previewQueries.some((sql) => /redeem_items\.is_active|redeem_items\.is_available/.test(sql)), false);

  claim.redeem_item_id = null;
  const loaded = loadProductService();
  const connection = checkoutConnection(claim);
  try {
    const results = await loaded.productService.__test.rewardClaimTransactionItems(
      connection,
      ["RWD-TEST-41"],
      5
    );

    assert.equal(results.length, 1);
    assert.equal(results[0].redemptionCode, "RWD-TEST-41");
    assert.equal(results[0].productId, 31);
    assert.equal(results[0].redeemItemId, null);
    assert.equal(connection.calls.some((sql) => /product_store_inventory/.test(sql)), true);
    assert.equal(connection.calls.some((sql) => /redeem_items\.is_active|redeem_items\.is_available/.test(sql)), false);

    let completedClaimUpdate;
    await loaded.productService.__test.completeRewardClaimsInTransaction({
      async execute(sql, params) {
        completedClaimUpdate = { sql, params };
        return [{ affectedRows: 1 }];
      }
    }, results, 92, { id: 15, fullName: "Cashier" }, 5, "Main Branch");

    assert.match(completedClaimUpdate.sql, /SET status = 'claimed'/);
    assert.match(completedClaimUpdate.sql, /AND status = 'pending_claim'\s+AND transaction_id IS NULL/);
    assert.deepEqual(completedClaimUpdate.params, [92, 15, "Cashier", 5, "Main Branch", "RWD-TEST-41"]);
  } finally {
    loaded.restore();
  }
});

test("duplicate QR scans resolve once and completed or cancelled claims cannot be reused", async function () {
  const loaded = loadProductService();
  try {
    const duplicateConnection = checkoutConnection(claimRow());
    const duplicateResults = await loaded.productService.__test.rewardClaimTransactionItems(
      duplicateConnection,
      ["RWD-TEST-41", "RWD-TEST-41"],
      5
    );
    assert.equal(duplicateResults.length, 1);
    assert.equal(
      duplicateConnection.calls.filter((sql) => /FROM customer_reward_claims_live/.test(sql)).length,
      1
    );

    await assert.rejects(
      loaded.productService.__test.rewardClaimTransactionItems(
        checkoutConnection(claimRow({ status: "claimed", transaction_id: 92 })),
        ["RWD-TEST-41"],
        5
      ),
      /already been redeemed/
    );

    await assert.rejects(
      loaded.productService.__test.rewardClaimTransactionItems(
        checkoutConnection(claimRow({ status: "cancelled" })),
        ["RWD-TEST-41"],
        5
      ),
      /not pending cashier validation/
    );

    await assert.rejects(
      loaded.productService.__test.completeRewardClaimsInTransaction({
        async execute() {
          return [{ affectedRows: 0 }];
        }
      }, [{
        redemptionCode: "RWD-TEST-41"
      }], 92, { id: 15 }, 5, "Main Branch"),
      /could not be completed/
    );
  } finally {
    loaded.restore();
  }
});

test("a pending claim still requires live branch stock", async function () {
  const connection = {
    async execute(sql) {
      if (/FROM redeem_items/.test(sql)) {
        return [[{
          id: 7,
          redeem_product_id: 31,
          barcode: "480000000031",
          item_code: "COF-31",
          redeem_store_id: null
        }]];
      }
      if (/FROM products/.test(sql)) return [[{ id: 31, name: "Coffee", track_stock: 1 }]];
      if (/FROM product_store_inventory/.test(sql)) return [[{ in_stock: 0 }]];
      throw new Error("Unexpected preview query: " + sql);
    }
  };

  await assert.rejects(
    loyaltyService.__test.assertRewardClaimPreviewAvailable(connection, claimRow(), { storeId: 5 }),
    /out of stock/
  );
});
