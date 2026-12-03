const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("reward redemption QR codes include a loyalty reward type identifier", () => {
  const service = read("backend/services/customerLoyaltyService.js");

  assert.match(service, /const LOYALTY_REWARD_PREFIX = "LOYALTY_REWARD:"/);
  assert.match(service, /const redemptionPayload = LOYALTY_REWARD_PREFIX \+ redemptionCode/);
  assert.match(service, /qr_token VARCHAR\(128\) DEFAULT NULL,/);
  assert.match(service, /ADD COLUMN qr_token VARCHAR\(128\) DEFAULT NULL AFTER redemption_code/);
  assert.match(service, /ADD UNIQUE KEY uq_reward_claims_qr_token \(qr_token\)/);
  assert.match(service, /redemptionPayload/);
  assert.match(service, /qr_payload, qr_svg, status, expires_at\)/);
  assert.match(service, /const REWARD_QR_EXPIRATION_MINUTES = 20/);
  assert.match(service, /expirePendingRewardClaimsInTransaction/);
  assert.match(service, /This Reward QR Code has expired\./);
});

test("reward claim lookup accepts typed reward QR content and legacy token QR content", () => {
  const service = read("backend/services/customerLoyaltyService.js");

  assert.match(service, /function normalizeRewardClaimLookup/);
  assert.match(service, /raw\.toUpperCase\(\)\.startsWith\(LOYALTY_REWARD_PREFIX\)/);
  assert.match(service, /type === "LOYALTY_REWARD"/);
  assert.match(service, /redemption_code \|\| payload\.redemptionCode/);
  assert.match(service, /raw\.toUpperCase\(\)\.startsWith\(REWARD_CLAIM_PREFIX\)/);
  assert.match(service, /redemption_code = \?/);
  assert.match(service, /qr_token = \?/);
});

test("cashier scanner routes reward QR codes before customer cards and product barcodes", () => {
  const dashboard = read("views/cashier/dashboard.html");

  assert.match(dashboard, /function parseScannedQrContent/);
  assert.match(dashboard, /type === "LOYALTY_REWARD"/);
  assert.match(dashboard, /route = "Reward Validation Flow"/);
  assert.match(dashboard, /route = "Customer Loyalty Flow"/);
  assert.match(dashboard, /route: "Product Lookup Flow"/);
  assert.match(dashboard, /handleRewardClaimScan\(scan\.lookupValue\)/);
  assert.match(dashboard, /attachCustomerByCode\(scan\.lookupValue\)/);
  assert.match(dashboard, /addSearchMatch\(scan\.lookupValue\)/);
});

test("cashier scanner logs raw QR content, parsed content, detected type, and route", () => {
  const dashboard = read("views/cashier/dashboard.html");

  assert.match(dashboard, /function logScanRouting/);
  assert.match(dashboard, /rawQrContent: scan\.rawContent/);
  assert.match(dashboard, /parsedQrContent: scan\.parsedContent/);
  assert.match(dashboard, /detectedQrType: scan\.type/);
  assert.match(dashboard, /routingDecision: scan\.route/);
});

test("cashier reward validation uses POS modal instead of browser dialogs", () => {
  const dashboard = read("views/cashier/dashboard.html");
  const rewardScanFlow = dashboard.slice(
    dashboard.indexOf("async function handleRewardClaimScan"),
    dashboard.indexOf("function injectRewardIntoCart")
  );

  assert.match(dashboard, /data-reward-validation-modal/);
  assert.match(dashboard, /Reward Redemption/);
  assert.match(dashboard, /data-reward-validation-submit/);
  assert.match(dashboard, /function openRewardValidationModal/);
  assert.match(dashboard, /function confirmRewardValidation/);
  assert.match(rewardScanFlow, /openRewardValidationModal\(token, preview\)/);
  assert.doesNotMatch(rewardScanFlow, /window\.confirm|window\.alert|confirm\(/);
  assert.doesNotMatch(rewardScanFlow, /finalizeRewardClaim/);
  assert.match(dashboard, /Reward added to cart\. Complete the sale to claim it\./);
  assert.match(dashboard, /rewardRedemptionCode: result\.redemptionCode/);
  assert.match(dashboard, /rewardRedemptionCode: item\.product\.rewardRedemptionCode/);
});

test("reward claims are marked claimed only during confirmed sale completion", () => {
  const loyaltyService = read("backend/services/customerLoyaltyService.js");
  const productService = read("backend/services/productService.js");
  const migration = read("database/migrations/20260623_customer_reward_claims.sql");

  assert.match(loyaltyService, /claimed_by_user_id INT UNSIGNED DEFAULT NULL/);
  assert.match(loyaltyService, /claimed_store_id INT UNSIGNED DEFAULT NULL/);
  assert.match(loyaltyService, /Reward claims are completed only when the cashier confirms the sale/);
  assert.match(migration, /claimed_by_user_id INT UNSIGNED DEFAULT NULL/);
  assert.match(migration, /claimed_store_id INT UNSIGNED DEFAULT NULL/);
  assert.match(productService, /function rewardClaimTransactionItems/);
  assert.match(productService, /INSERT INTO cashier_transaction_items/);
  assert.match(productService, /VALUES \(\?, \?, \?, \?, 'redemption', \?, \?, 1, \?, \?, \?, \?\)/);
  assert.match(productService, /rewardRedemptionCode \|\| item\.reward_redemption_code/);
  assert.match(productService, /String\(row\.status \|\| ""\)\.toLowerCase\(\) !== "pending_claim"/);
  assert.match(productService, /product_store_inventory/);
  assert.match(productService, /Reward item is out of stock/);
  assert.match(productService, /setStoreStock\(connection, linkedProduct, saleStoreId/);
  assert.match(productService, /'Reward Redemption'/);
  assert.match(productService, /INSERT INTO inventory_history/);
  assert.match(productService, /SET status = 'claimed'/);
  assert.match(productService, /claimed_by_user_id = \?/);
  assert.match(productService, /claimed_store_id = \?/);
  assert.match(productService, /if \(!claimUpdate\.affectedRows\)/);
});

test("reward cart items keep string keys so they can be voided before checkout", () => {
  const dashboard = read("views/cashier/dashboard.html");

  assert.match(dashboard, /function cartKey\(value\)/);
  assert.match(dashboard, /if \(text\.indexOf\("reward-"\) === 0\) return text;/);
  assert.match(dashboard, /selectedCartItemId = cartKey\(row\.dataset\.cartRow\)/);
  assert.match(dashboard, /const item = cart\.get\(cartKey\(selectedCartItemId\)\)/);
  assert.match(dashboard, /pendingVoidItemId = cartKey\(item\.product\.id\)/);
  assert.match(dashboard, /const voidItemId = cartKey\(pendingVoidItemId\)/);
  assert.match(dashboard, /cart\.delete\(voidItemId\)/);
  assert.match(dashboard, /cart\.set\(cartKey\(product\.id\), \{ product: product, quantity: quantity \}\)/);
});

test("legacy reward finalize endpoint cannot claim outside sale completion", () => {
  const loyaltyService = read("backend/services/customerLoyaltyService.js");
  const finalizeFlow = loyaltyService.slice(
    loyaltyService.indexOf("async function finalizeRewardClaimByQrToken"),
    loyaltyService.indexOf("module.exports")
  );

  assert.match(finalizeFlow, /Reward claims are completed only when the cashier confirms the sale\./);
  assert.doesNotMatch(finalizeFlow, /SET status = 'claimed'/);
  assert.doesNotMatch(finalizeFlow, /Reward successfully claimed/);
});

test("reward QR modal displays a server-backed expiration countdown", () => {
  const dashboard = read("views/customer/dashboard.html");
  const customerApi = read("backend/api/customer/customerApi.js");
  const loyaltyService = read("backend/services/customerLoyaltyService.js");
  const app = read("backend/app.js");

  assert.match(dashboard, /class="reward-qr-countdown"/);
  assert.match(dashboard, /<span>Expires in<\/span><strong data-reward-qr-time>--:--<\/strong>/);
  assert.match(dashboard, /function startRewardQrCountdown/);
  assert.match(dashboard, /fetchRewardQrStatus/);
  assert.match(dashboard, /serverOffsetFrom/);
  assert.match(dashboard, /formatCountdown\(remainingSeconds\)/);
  assert.match(dashboard, /remainingSeconds <= 5 \* 60/);
  assert.match(dashboard, /This Reward QR Code has expired\. Your reward points have been restored\./);
  assert.match(customerApi, /router\.get\("\/rewards\/:id\/status"/);
  assert.match(loyaltyService, /async function getCustomerRewardClaimStatus/);
  assert.match(loyaltyService, /serverTime/);
  assert.match(loyaltyService, /existingClaim: true/);
  assert.match(app, /startRewardQrExpirationSweep/);
  assert.match(app, /expirePendingRewardClaims\(\)/);
});

test("cashier reward validation rejects expired and already redeemed reward QR codes", () => {
  const loyaltyService = read("backend/services/customerLoyaltyService.js");
  const productService = read("backend/services/productService.js");

  assert.match(loyaltyService, /expirePendingRewardClaimsInTransaction\(connection, \{ claimIds: \[claimRow\.id\] \}\)/);
  assert.match(loyaltyService, /This Reward QR Code has expired\./);
  assert.match(loyaltyService, /This Reward QR Code has already been redeemed\./);
  assert.match(productService, /expirePendingRewardClaimsInTransaction\(connection, \{ claimIds: \[row\.id\] \}\)/);
  assert.match(productService, /expirePendingRewardClaimsInTransaction/);
});
