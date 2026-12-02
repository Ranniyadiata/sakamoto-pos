const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
  normalizeSecurityProfile,
  securityProfileForStore
} = require("../backend/services/storeSecuritySettingsService");

const root = path.join(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("security preferences default to manager approval and support legacy fallback", function () {
  const result = normalizeSecurityProfile({});
  assert.equal(result.requireManagerOverrideVoids, true);
  assert.equal(result.requireManagerOverrideRefunds, true);
  assert.equal(result.requireManagerOverrideDiscounts, true);
  assert.equal(result.sessionTimeout, "30");
  // requireManagerOverride is no longer in the global settings (always true)

  const legacyDisabled = normalizeSecurityProfile({ requireManagerOverride: false, sessionTimeout: 0 });
  assert.equal(legacyDisabled.requireManagerOverrideVoids, true);
  assert.equal(legacyDisabled.requireManagerOverrideRefunds, false);
  assert.equal(legacyDisabled.requireManagerOverrideDiscounts, false);
  assert.equal(legacyDisabled.sessionTimeout, "0");
});

test("security settings are global (no per-branch overrides)", function () {
  const settings = {
    requireManagerOverrideVoids: true,
    requireManagerOverrideRefunds: true,
    requireManagerOverrideDiscounts: false,
    sessionTimeout: "20",
    branchSettings: {
      7: {
        requireManagerOverrideRefunds: false
      },
      8: {
        requireManagerOverride: false
      }
    }
  };

  // With global settings, branch overrides are ignored
  const branchSeven = securityProfileForStore(settings, 7);
  assert.equal(branchSeven.requireManagerOverrideVoids, true);
  assert.equal(branchSeven.requireManagerOverrideRefunds, true); // Global setting used, not branch override
  assert.equal(branchSeven.requireManagerOverrideDiscounts, false);
  assert.equal(branchSeven.sessionTimeout, "20");

  const branchEight = securityProfileForStore(settings, 8);
  assert.equal(branchEight.requireManagerOverrideVoids, true);
  assert.equal(branchEight.requireManagerOverrideRefunds, true); // Global setting used
  assert.equal(branchEight.requireManagerOverrideDiscounts, false);
});

test("store settings page exposes granular security controls and preserves the legacy field", function () {
  const module = read("assets/js/owner-store-module.js");
  const ownerPage = read("views/owner/store/settings.html");
  const managerPage = read("views/manager/store/settings.html");
  const securityApi = read("backend/api/shared/securitySettingsApi.js");
  const securityService = read("backend/services/securitySettingsService.js");

  assert.match(module, /Manager authorization for voids \(always required\)/);
  assert.match(module, /Require manager authorization for refunds/);
  assert.match(module, /Require manager authorization for restricted discounts/);
  assert.match(module, /requireManagerOverride:\s*true/);
  assert.match(module, /requireManagerOverrideVoids:\s*true/);
  assert.doesNotMatch(module, /restricted POS actions/);
  assert.match(ownerPage, /owner-store-module\.js/);
  assert.match(managerPage, /owner-store-module\.js/);
  assert.match(securityApi, /router\.get\("\/", allowRoles\("owner", "admin"\)/);
  assert.match(securityApi, /router\.put\("\/", allowRoles\("owner", "admin"\)/);
  assert.match(securityService, /isOwnerOrAdminUser/);
  assert.match(securityService, /\["owner", "admin"\]\.includes/);
  assert.match(securityService, /Security settings can only be modified by the owner or admin/);
});

test("backend always requires void authorization while other actions honor security preferences", function () {
  const productService = read("backend/services/productService.js");
  const cashierProductsApi = read("backend/api/cashier/cashierProductsApi.js");
  const receiptWorkflow = read("backend/services/receiptWorkflowService.js");
  const receiptReportApi = read("backend/api/shared/receiptReportApi.js");
  const shiftSummary = read("backend/services/shiftSummaryService.js");

  assert.match(productService, /isSecurityActionRequired\("discounts", saleStoreId\)/);
  assert.doesNotMatch(cashierProductsApi, /isSecurityActionRequired\("voids", storeId\)/);
  assert.match(cashierProductsApi, /authorizeManagerOverride/);
  assert.match(cashierProductsApi, /actionType: "Void Sale"/);
  assert.match(cashierProductsApi, /reasonRequired: true/);
  assert.match(receiptWorkflow, /isSecurityActionRequired\("refunds", transaction\.store_id\)/);
  assert.match(receiptWorkflow, /refundWithoutAuthorization\(\)/);
  assert.match(receiptWorkflow, /requesterCanApproveRefund\(options\.requester\)/);
  assert.match(receiptReportApi, /processReceiptRefund\(req\.params\.identifier, req\.body \|\| \{\}, req\.user \|\| null\)/);
  assert.doesNotMatch(receiptReportApi, /returnCashierSaleItems/);
  assert.doesNotMatch(productService, /returnCashierSaleItems/);
  assert.match(cashierProductsApi, /Refunds are processed through the receipt refund workflow/);
  assert.match(shiftSummary, /row\.refundCount \+= Number\(refund\.count_value \|\| 0\)/);
  assert.doesNotMatch(shiftSummary, /row\.refunds \+= Number\(refund\.amount_value \|\| 0\)/);
});

test("cashier frontend always prompts for void PINs and honors other security preferences", function () {
  const dashboard = read("views/cashier/dashboard.html");
  const receipts = read("views/cashier/assets/cashier-receipts.js");
  const lock = read("views/cashier/assets/cashier-lock.js");
  const receiptsPage = read("views/cashier/receipts.html");

  assert.match(dashboard, /discountRequiresAuthorization\(item\)/);
  assert.doesNotMatch(dashboard, /if \(managerOverrideRequired\("voids"\)\)/);
  assert.match(dashboard, /message: "Manager authorization is required to void this sale\."/);
  assert.match(dashboard, /message: "Manager authorization is required to void this item\."/);
  assert.match(dashboard, /authorizationStatus: "Approved"/);
  assert.match(receipts, /refundAuthorizationRequired\(receipt\)/);
  assert.match(receipts, /refundAuthorizationNotRequired\(\)/);
  assert.match(lock, /sessionTimeoutMinutes/);
  assert.match(lock, /loadAutoLockPreference/);
  assert.match(receiptsPage, /cashier-receipts\.js\?v=/);
});
