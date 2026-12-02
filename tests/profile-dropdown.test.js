const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("profile dropdown hydrates user details from the authenticated session", function () {
  const workspace = read("assets/js/role-workspace.js");
  const authApi = read("backend/api/auth/authApi.js");
  const branchSessionService = read("backend/services/branchSessionService.js");

  assert.match(workspace, /function hydrateCurrentUserFromSession\(\)/);
  assert.match(workspace, /\/api\/auth\/session-status/);
  assert.match(workspace, /persistCurrentUser\(status\.user\)/);
  assert.match(workspace, /refreshUserSummary\(\)/);
  assert.match(workspace, /sessionStorage\.setItem\("sakamotoUser", value\)/);
  assert.match(workspace, /data-profile-form/);
  assert.match(workspace, /name="fullName"/);
  assert.match(workspace, /name="email"/);
  assert.match(workspace, /\/api\/shared\/profile/);
  assert.match(workspace, /updateStoredUser\(result\.user/);

  assert.match(authApi, /function publicSessionUser\(user\)/);
  assert.match(authApi, /fullName:\s*user\.fullName \|\| user\.full_name/);
  assert.match(authApi, /username:\s*user\.username/);
  assert.match(authApi, /availableAllStores:\s*Boolean/);
  assert.match(authApi, /assignedBranches:\s*user\.assignedBranches/);
  assert.match(authApi, /accessibleBranchNames:\s*user\.accessibleBranchNames/);
  assert.match(branchSessionService, /SELECT id, name FROM stores WHERE id IN \(\?\)/);
  assert.match(branchSessionService, /assignedBranches,[\s\S]*accessibleBranchNames: storeNames/);
});

test("profile dropdown formats authenticated branch permissions without changing the role label", function () {
  const workspace = read("assets/js/role-workspace.js");

  assert.match(workspace, /function userHasAllBranchAccess\(user\)[\s\S]*availableAllStores[\s\S]*allBranchAccess/);
  assert.match(workspace, /function userAssignedBranchNames\(user\)[\s\S]*assignedBranches[\s\S]*accessibleBranchNames[\s\S]*storeNames/);
  assert.match(workspace, /function selectedBranchAccessLabel\(names, assignedCount\)[\s\S]*branchCount > 5[\s\S]*branchCount \+ " Branches"[\s\S]*branchNames\.join\("\\n"\)/);
  assert.match(workspace, /function branchAccessMarkup\(label\)[\s\S]*split\("\\n"\)[\s\S]*join\("<br>"\)/);
  assert.match(workspace, /if \(userHasAllBranchAccess\(user\)\) return "All Branches"/);
  assert.match(workspace, /updateBranchAccessNodes\(branchNodes, selectedBranchAccessLabel\(names, ids\.length\)\)/);
  assert.doesNotMatch(workspace, /return "Branch " \+ ids\[0\]/);
  assert.match(workspace, /const roleLabel = userRoleLabel\(user\)/);
});

test("profile modal styling uses workspace theme colors", function () {
  const workspace = read("assets/js/role-workspace.js");
  const styleMatch = workspace.match(/style\.textContent = \[([\s\S]*?)\]\.join\(""\);/);

  assert.ok(styleMatch, "profile modal style block should be injected from role-workspace.js");
  const styleBlock = styleMatch[1];

  assert.match(styleBlock, /var\(--panel,#fff\)/);
  assert.match(styleBlock, /var\(--border,#d6dbe1\)/);
  assert.match(styleBlock, /var\(--text,#1f2933\)/);
  assert.match(styleBlock, /var\(--muted,#697386\)/);
  assert.match(styleBlock, /var\(--primary,#1f2933\)/);
  assert.match(styleBlock, /var\(--primary-dark,#111827\)/);
  assert.match(styleBlock, /var\(--surface-muted,#FFF1F3\)/);
  assert.match(styleBlock, /var\(--danger,#9b1c1c\)/);
  assert.match(styleBlock, /var\(--success,#16794c\)/);
  assert.doesNotMatch(styleBlock, /#15803d/);
});

test("view profile modal separates profile information and security actions", function () {
  const workspace = read("assets/js/role-workspace.js");
  const profileApi = read("backend/api/shared/profileApi.js");

  assert.doesNotMatch(workspace, /data-user-password-change/);
  assert.doesNotMatch(workspace, /data-profile-password-toggle/);
  assert.doesNotMatch(workspace, /data-profile-password-panel/);
  assert.match(workspace, /Profile Information/);
  assert.match(workspace, /Security/);
  assert.match(workspace, /Save Profile/);
  assert.match(workspace, /Change Password/);
  assert.match(workspace, /data-profile-form/);
  assert.match(workspace, /data-password-form/);
  assert.doesNotMatch(workspace, /name="profileCurrentPassword"/);
  assert.doesNotMatch(workspace, /data-email-password-field/);
  assert.match(workspace, /function promptForEmailChangePassword/);
  assert.match(workspace, /data-profile-email-password-modal/);
  assert.match(workspace, /name="emailCurrentPassword"/);
  assert.match(workspace, /profile-password-section/);
  assert.match(workspace, /name="currentPassword"/);
  assert.match(workspace, /name="newPassword"/);
  assert.match(workspace, /name="confirmPassword"/);
  assert.match(workspace, /Current password is required to change email address/);
  assert.match(workspace, /\/api\/shared\/profile\/password/);
  assert.match(workspace, /New password must be at least 8 characters/);
  assert.match(workspace, /New password must be different from the current password/);
  assert.match(workspace, /current_password: currentPassword/);
  assert.match(workspace, /new_password: newPassword/);
  assert.match(workspace, /confirm_password: confirmPassword/);
  assert.match(profileApi, /router\.put\("\/password"/);
  assert.match(profileApi, /router\.get\("\/"/);
  assert.match(profileApi, /Current password is required to change password/);
  assert.match(profileApi, /bcrypt\.compare\(currentPassword, passwordHash\)/);
  assert.match(profileApi, /bcrypt\.hash\(newPassword, 10\)/);
  assert.match(workspace, /data-profile-forgot-pin/);
  assert.match(workspace, /A temporary PIN has been sent to your registered email address\./);
  assert.match(workspace, /function clearPinDialogState\(\)/);
  assert.match(workspace, /function closePinDialog\(\)/);
  assert.match(workspace, /document\.addEventListener\("keydown", onPinKeydown\)/);
  assert.doesNotMatch(workspace, /data-profile-pin-cancel"\]\)\.forEach\(function \(button\) \{\s*if \(button\.tagName === "BUTTON"\) button\.disabled = true/s);
  assert.match(profileApi, /router\.post\("\/authorization-pin\/forgot"/);
});
