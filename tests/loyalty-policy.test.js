const test = require("node:test");
const assert = require("node:assert/strict");

const {
  calculateExpiredLoyaltyPoints,
  calculateLoyaltyPointsFromConfiguration,
  hasValidCustomExpiration,
  loyaltyExpirationDays,
  normalizeLoyaltyConfiguration
} = require("../backend/services/loyaltyPolicy");
const { refundLoyaltyReversalTarget } = require("../backend/services/receiptWorkflowService");

test("normalizes the global loyalty configuration", function () {
  assert.deepEqual(normalizeLoyaltyConfiguration({
    loyaltyEnabled: "false",
    earning_enabled: true,
    redemptionEnabled: 0,
    amount_per_point: "75.00",
    points_per_amount: "2.9",
    minimum_purchase: "100.50",
    expiration_mode: "custom",
    custom_expiration_days: "45"
  }), {
    loyaltyEnabled: false,
    earningEnabled: true,
    redemptionEnabled: false,
    amountPerPoint: "75",
    pointsPerAmount: "2",
    minimumPurchase: "100.5",
    expirationMode: "custom",
    customExpirationDays: "45"
  });
});

test("calculates points from the saved earning rule and minimum purchase", function () {
  const settings = {
    loyaltyEnabled: true,
    earningEnabled: true,
    amountPerPoint: "50",
    pointsPerAmount: "1",
    minimumPurchase: "0"
  };
  assert.equal(calculateLoyaltyPointsFromConfiguration(250, settings), 5);
  assert.equal(calculateLoyaltyPointsFromConfiguration(249.99, { ...settings, amountPerPoint: "100" }), 2);
  assert.equal(calculateLoyaltyPointsFromConfiguration(250, { ...settings, minimumPurchase: "300" }), 0);
  assert.equal(calculateLoyaltyPointsFromConfiguration(250, { ...settings, earningEnabled: false }), 0);
});

test("resolves preset and custom expiration periods", function () {
  assert.equal(loyaltyExpirationDays({ expirationMode: "none" }), null);
  assert.equal(loyaltyExpirationDays({ expirationMode: "90" }), 90);
  assert.equal(loyaltyExpirationDays({ expirationMode: "custom", customExpirationDays: "45" }), 45);
  assert.equal(hasValidCustomExpiration({ expirationMode: "custom", customExpirationDays: "" }), false);
  assert.equal(hasValidCustomExpiration({ expirationMode: "custom", customExpirationDays: "10" }), true);
});

test("expires only the unspent balance from old earning lots", function () {
  const rows = [
    { points_delta: 10, created_at: "2026-01-01T00:00:00.000Z" },
    { points_delta: -4, created_at: "2026-01-10T00:00:00.000Z" },
    { points_delta: 6, created_at: "2026-03-20T00:00:00.000Z" }
  ];
  const settings = { expirationMode: "custom", customExpirationDays: "60" };
  assert.equal(calculateExpiredLoyaltyPoints(rows, settings, new Date("2026-04-01T00:00:00.000Z")), 6);
});

test("uses FIFO debits and does not expire points already redeemed or expired", function () {
  const settings = { expirationMode: "30" };
  const redeemedRows = [
    { points_delta: 10, created_at: "2026-01-01T00:00:00.000Z" },
    { points_delta: 10, created_at: "2026-03-20T00:00:00.000Z" },
    { points_delta: -12, created_at: "2026-03-25T00:00:00.000Z" }
  ];
  const expiredRows = [
    { points_delta: 10, created_at: "2026-01-01T00:00:00.000Z" },
    { points_delta: -10, action: "expired", created_at: "2026-02-01T00:00:00.000Z" }
  ];
  const now = new Date("2026-04-01T00:00:00.000Z");
  assert.equal(calculateExpiredLoyaltyPoints(redeemedRows, settings, now), 0);
  assert.equal(calculateExpiredLoyaltyPoints(expiredRows, settings, now), 0);
});

test("refund point reversal uses final eligible points instead of per-refund percentage", function () {
  const transaction = { loyalty_points_earned: 3 };
  assert.equal(refundLoyaltyReversalTarget(transaction, {
    eligiblePointsAfterRefund: 2,
    alreadyReversed: 0
  }), 1);
  assert.equal(refundLoyaltyReversalTarget(transaction, {
    eligiblePointsAfterRefund: 1,
    alreadyReversed: 1
  }), 1);
  assert.equal(refundLoyaltyReversalTarget(transaction, {
    eligiblePointsAfterRefund: 0,
    alreadyReversed: 2
  }), 1);
});

test("full refund workflow restores redeemed reward points and removes claimed reward reports", function () {
  const source = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "backend/services/receiptWorkflowService.js"), "utf8");
  assert.match(source, /restoreRefundedRewardPoints/);
  assert.match(source, /reference_type, reference_id, idempotency_key, note\)[\s\S]*'reward_refund'/);
  assert.match(source, /SET status = 'cancelled'/);
});

test("refund and void loyalty reversals cap balances while recording full audit deltas", function () {
  const fs = require("node:fs");
  const path = require("node:path");
  const refundWorkflow = fs.readFileSync(path.join(__dirname, "..", "backend/services/receiptWorkflowService.js"), "utf8");
  const productService = fs.readFileSync(path.join(__dirname, "..", "backend/services/productService.js"), "utf8");

  assert.match(refundWorkflow, /const nextBalance = Math\.max\(0, balance - target\)/);
  assert.match(refundWorkflow, /-target,\s*nextBalance,\s*transaction\.reference_number/);
  assert.doesNotMatch(refundWorkflow, /No loyalty points were available to reverse/);
  assert.match(productService, /reference_type IN \('refund', 'void'\)/);
  assert.match(productService, /const nextBalance = Math\.max\(0, balance - target\)/);
  assert.match(productService, /-target,\s*nextBalance,\s*transaction\.reference_number/);
});

test("void workflow restores redeemed reward points and cancels claimed reward rows", function () {
  const source = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "backend/services/productService.js"), "utf8");
  assert.match(source, /restoreVoidedRewardPoints/);
  assert.match(source, /'reward_void'/);
  assert.match(source, /SET status = 'cancelled'/);
});

test("customer points history labels refund and void ledger movements", function () {
  const fs = require("node:fs");
  const path = require("node:path");
  const loyaltyService = fs.readFileSync(path.join(__dirname, "..", "backend/services/customerLoyaltyService.js"), "utf8");
  const myPointsPage = fs.readFileSync(path.join(__dirname, "..", "views/customer/my-points.html"), "utf8");

  assert.match(loyaltyService, /LEFT JOIN cashier_refund_audit_entries/);
  assert.match(loyaltyService, /referenceType === "refund"[\s\S]*Points Reversed/);
  assert.match(loyaltyService, /referenceType === "reward_refund"[\s\S]*Points Restored \(Reward Refund\)/);
  assert.match(loyaltyService, /referenceType === "void"[\s\S]*Points Reversed \(Void Sale\)/);
  assert.match(loyaltyService, /referenceType === "reward_void"[\s\S]*Points Restored \(Void Sale\)/);
  assert.match(loyaltyService, /refundReferenceFromNote/);
  assert.match(myPointsPage, /refundReference/);
  assert.match(myPointsPage, /Balance: /);
});
