const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("customer dashboard loads rewards and images through the Node API when opened from XAMPP", () => {
  const dashboard = read("views/customer/dashboard.html");

  assert.match(dashboard, /function resolveApiBase/);
  assert.match(dashboard, /\/\\\/capstone\\\/\//);
  assert.match(dashboard, /displayImageUrl\(imageUrl\)/);
  assert.match(dashboard, /\[hidden\]\s*\{\s*display:\s*none !important;/);
  assert.match(dashboard, /credentials:\s*requestCredentials\(\)/);
  assert.match(dashboard, /function requestCredentials/);
  assert.match(dashboard, /href="my-points\.html"/);
  assert.doesNotMatch(dashboard, /href="\/views\/customer\/my-points\.html"/);
});

test("customer dashboard supports authenticated edit profile updates", () => {
  const dashboard = read("views/customer/dashboard.html");
  const customerRoutes = read("backend/routes/customerRoutes.js");
  const customerApi = read("backend/api/customer/customerApi.js");
  const sharedRoutes = read("backend/routes/sharedRoutes.js");
  const profileApi = read("backend/api/shared/profileApi.js");

  assert.match(customerRoutes, /router\.use\(require\("\.\.\/api\/customer\/customerApi"\)\)/);
  assert.match(customerApi, /router\.use\("\/profile", require\("\.\.\/shared\/profileApi"\)\)/);
  assert.match(sharedRoutes, /allowRoles\("owner", "manager", "admin", "cashier"\)/);
  assert.doesNotMatch(sharedRoutes, /allowRoles\("owner", "manager", "admin", "cashier", "customer"\)/);
  assert.doesNotMatch(dashboard, /data-view-profile/);
  assert.doesNotMatch(dashboard, />View Profile</);
  assert.match(dashboard, /data-edit-profile-modal/);
  assert.match(dashboard, /id="edit-profile-title">Edit Profile/);
  assert.match(dashboard, /name="firstName"/);
  assert.match(dashboard, /name="lastName"/);
  assert.match(dashboard, /name="email"/);
  assert.match(dashboard, /name="mobile"/);
  assert.match(dashboard, /data-change-password-toggle/);
  assert.match(dashboard, /data-password-panel hidden/);
  assert.match(dashboard, /name="currentPassword"/);
  assert.match(dashboard, /name="newPassword"/);
  assert.match(dashboard, /name="confirmPassword"/);
  assert.match(dashboard, /data-current-password-field/);
  assert.match(dashboard, /editProfileHasPassword = customer\.hasPassword === true \|\| customer\.has_password === true/);
  assert.match(dashboard, /if \(typeof user\.hasPassword !== "boolean" && typeof user\.has_password !== "boolean"\)/);
  assert.match(dashboard, /Could not verify your password status/);
  assert.match(dashboard, /input\.required = passwordChangeOpen && \(name !== "currentPassword" \|\| editProfileHasPassword\)/);
  assert.match(profileApi, /hasPassword: Boolean\(account\.password_hash\)/);
  assert.match(dashboard, /Save Changes/);
  assert.match(dashboard, /\/api\/customer\/profile/);
  assert.doesNotMatch(dashboard, /\/api\/shared\/profile/);
  assert.match(dashboard, /Profile updated successfully/);
  assert.match(dashboard, /updateStoredCustomerUser\(result\.user\)/);
  assert.match(profileApi, /function isCustomerProfile/);
  assert.match(profileApi, /Mobile number is required/);
  assert.match(profileApi, /function validMobileNumber/);
});

test("Google customer without a password can set one without entering a current password", () => {
  const dashboard = read("views/customer/dashboard.html");
  const profileApi = read("backend/api/shared/profileApi.js");
  const registrationService = read("backend/services/customerRegistrationService.js");

  assert.match(registrationService, /VALUES \(\?, \?, \?, NULL, \?, \?, \?, 1, 1, \?\)/);
  assert.match(profileApi, /hasPassword: Boolean\(account\.password_hash\)/);
  assert.match(dashboard, /currentPasswordField\.hidden = !editProfileHasPassword/);
  assert.match(dashboard, /input\.required = passwordChangeOpen && \(name !== "currentPassword" \|\| editProfileHasPassword\)/);
  assert.match(dashboard, /if \(editProfileHasPassword && !payload\.currentPassword\)/);
  assert.match(profileApi, /if \(previous\.password_hash && !currentPassword\)/);
  assert.match(profileApi, /if \(passwordChangeRequested && previous\.password_hash\)/);
  assert.match(profileApi, /!previous\.password_hash && !isCustomerProfile\(req\.user\)/);
});

test("customer dashboard keeps the original shell and styles only reward items as cards", () => {
  const dashboard = read("views/customer/dashboard.html");

  assert.match(dashboard, /class="panel qr-panel"/);
  assert.match(dashboard, /Customer QR Code/);
  assert.match(dashboard, /class="qr-points-line"/);
  assert.match(dashboard, /class="panel rewards-panel"/);
  assert.match(dashboard, /Redeemable Rewards/);
  assert.match(dashboard, /class="reward-list"/);
  assert.match(dashboard, /grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(dashboard, /class="reward-row is-' \+ state \+ '"/);
  assert.match(dashboard, /class="reward-thumb"/);
  assert.match(dashboard, /function rewardStateIcon/);
  assert.match(dashboard, /Need " \+ formatNumber\(pointsNeeded\) \+ " more pts/);
  assert.match(dashboard, /data-reward-id/);
  assert.match(dashboard, /Redeem Reward/);
  assert.doesNotMatch(dashboard, /data-redeem-id/);
  assert.match(dashboard, /\/api\/customer\/rewards\/" \+ encodeURIComponent\(rewardId\) \+ "\/redeem/);
  assert.doesNotMatch(dashboard, /class="points-card"/);
  assert.doesNotMatch(dashboard, /class="reward-card is-/);
  assert.doesNotMatch(dashboard, /class="reward-grid"/);
  assert.doesNotMatch(dashboard, /All rewards/);
});

test("customer dashboard opens a phase one reward details view from reward cards", () => {
  const dashboard = read("views/customer/dashboard.html");

  assert.match(dashboard, /data-reward-detail/);
  assert.match(dashboard, /data-close-reward-detail/);
  assert.match(dashboard, /data-detail-image/);
  assert.match(dashboard, /data-detail-progress-bar/);
  assert.match(dashboard, /Reward Description/);
  assert.match(dashboard, /Rules & Conditions/);
  assert.match(dashboard, /function openRewardDetail/);
  assert.match(dashboard, /You have enough points to redeem this reward\./);
  assert.match(dashboard, /Not Enough Points/);
  assert.doesNotMatch(dashboard, /data-claim-modal|My Reward Claims|Present this QR code/);
});

test("customer reward detail states are scoped per current customer and reward", () => {
  const dashboard = read("views/customer/dashboard.html");
  const service = read("backend/services/customerLoyaltyService.js");

  assert.match(dashboard, /function latestRewardClaimForCurrentCustomer/);
  assert.match(dashboard, /claimBelongsToCurrentCustomer\(claim, currentAccountId, currentUserId\) &&/);
  assert.match(dashboard, /claimBelongsToReward\(claim, targetRewardId\)/);
  assert.match(dashboard, /function claimBelongsToReward/);
  assert.match(dashboard, /claimRewardId === targetRewardId/);
  assert.match(service, /redemption_code, qr_token, qr_payload/);
});

test("customer reward detail uses only active pending claims for reward state", () => {
  const dashboard = read("views/customer/dashboard.html");
  const service = read("backend/services/customerLoyaltyService.js");
  const rewardListService = service.slice(
    service.indexOf("async function listCustomerRewards"),
    service.indexOf("function redeemItemSummary")
  );

  assert.match(service, /listCustomerRewardClaims\(Number\(customer\.loyalty_id\), \{ activeOnly: true \}\)/);
  assert.match(service, /customerAccountId: Number\(customer\.loyalty_id\)/);
  assert.match(service, /activeClaim/);
  assert.match(rewardListService, /WHERE customer_account_id = \? AND status = 'pending_claim'\s+ORDER BY created_at DESC, id DESC/);
  assert.match(rewardListService, /activeClaimsByReward\.set\(rewardId, claim\)/);
  assert.doesNotMatch(rewardListService, /ON\s+active_claim\.id\s*=\s*\(\s*SELECT/);
  assert.match(service, /Reward QR Code is already pending cashier validation/);
  assert.match(dashboard, /function activeClaimForReward/);
  assert.match(dashboard, /reward && \(reward\.activeClaim \|\| reward\.active_claim\)/);
  assert.match(dashboard, /return scopedEmbeddedClaim \|\| null/);
  assert.doesNotMatch(dashboard, /renderRewards\(data\.rewards \|\| \[\], points, data\.rewardClaims/);
  assert.doesNotMatch(dashboard, /function renderRewards\(rewards, points, claims\)/);
  assert.doesNotMatch(dashboard, /fallbackClaims/);
  assert.match(dashboard, /function isActiveRewardClaim/);
  assert.match(dashboard, /function isPendingRewardClaimStatus/);
  assert.match(dashboard, /return Boolean\(claim && isPendingRewardClaimStatus\(claim\.status\)\)/);
  assert.match(dashboard, /const isPending = isActiveRewardClaim\(claim\)/);
  assert.match(service, /if \(normalized === "pending" \|\| normalized === "pending_claim"\) return "pending_claim";/);
  assert.match(service, /if \(normalized === "claimed" \|\| normalized === "cancelled" \|\| normalized === "expired"\) return normalized;/);
  assert.match(service, /return "";/);
  assert.doesNotMatch(dashboard, /const isClaimed/);
  assert.doesNotMatch(dashboard, /Reward Claimed/);
  assert.doesNotMatch(dashboard, /This reward has already been claimed/);
});

test("customer reward detail pending and normal states are mutually exclusive", () => {
  const dashboard = read("views/customer/dashboard.html");

  assert.match(dashboard, /progressSection\.hidden = true;\s*[\s\S]*detailRedeemButton\.style\.display = "none";/);
  assert.match(dashboard, /scanButton\.hidden = true;\s*[\s\S]*scanButton\.onclick = null;/);
  assert.match(dashboard, /claimedDate\.textContent = "";/);
  assert.match(dashboard, /claimedDate\.hidden = true;/);
  assert.match(dashboard, /scanButton\.style\.display = "none";/);
  assert.match(dashboard, /scanButton\.style\.display = "flex";/);
  assert.match(dashboard, /claimView\.style\.display = "none";/);
  assert.match(dashboard, /progressSection\.hidden = false;/);
  assert.match(dashboard, /claimView\.hidden = true;/);
});

test("customer reward detail logs the active pending redemption decision", () => {
  const dashboard = read("views/customer/dashboard.html");

  assert.match(dashboard, /function logRewardDetailState/);
  assert.match(dashboard, /\[Reward Detail State\]/);
  assert.match(dashboard, /currentRewardId: details\.rewardId/);
  assert.match(dashboard, /currentCustomerId: details\.customerId/);
  assert.match(dashboard, /pendingRedemptionFound: Boolean\(details\.pendingRedemptionFound\)/);
  assert.match(dashboard, /redemptionStatus: details\.redemptionStatus/);
});
