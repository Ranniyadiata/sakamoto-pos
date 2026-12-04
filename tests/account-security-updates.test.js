const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

function functionBlock(source, name) {
  const start = source.indexOf("function " + name + "(");
  assert.notEqual(start, -1, name + " should exist");
  const next = source.indexOf("\nfunction ", start + 1);
  return source.slice(start, next === -1 ? source.length : next);
}

test("account security audit table exists in schema, migration, and bootstrap", function () {
  const schema = read("database/schema.sql");
  const migration = read("database/migrations/20260621_user_account_audit_logs.sql");
  const bootstrap = read("backend/services/databaseSchemaService.js");

  [schema, migration, bootstrap].forEach(function (source) {
    assert.match(source, /CREATE TABLE IF NOT EXISTS user_account_audit_logs/);
    assert.match(source, /event_type ENUM\('name_change', 'email_change', 'password_change', 'pin_change'\) NOT NULL/);
    assert.match(source, /actor_user_id INT UNSIGNED DEFAULT NULL/);
    assert.match(source, /detail_json JSON DEFAULT NULL/);
    assert.match(source, /created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP/);
    assert.match(source, /idx_user_account_audit_user/);
    assert.match(source, /idx_user_account_audit_created/);
  });
});

test("account security emails reuse branded email templates without exposing PIN values", function () {
  const emailService = read("backend/services/emailService.js");

  [
    "sendProfileNameChangedEmail",
    "sendAccountEmailChangedEmail",
    "sendAccountEmailChangedOldAddressNotice",
    "sendPasswordChangedEmail",
    "sendAuthorizationPinChangedEmail"
  ].forEach(function (name) {
    const block = functionBlock(emailService, name);
    assert.match(block, /brandedEmailHtml/);
    assert.match(block, /Sakamoto/);
    assert.match(emailService, new RegExp(name));
  });

  const nameEmail = functionBlock(emailService, "sendProfileNameChangedEmail");
  assert.match(nameEmail, /Previous name/);
  assert.match(nameEmail, /New name/);
  assert.match(nameEmail, /Changed at/);

  const pinEmail = functionBlock(emailService, "sendAuthorizationPinChangedEmail");
  assert.match(pinEmail, /does not include your PIN/);
  assert.doesNotMatch(pinEmail, /newPin|currentPin|confirmPin|authorizationPin/);

  const passwordEmail = functionBlock(emailService, "sendPasswordChangedEmail");
  assert.match(passwordEmail, /User name/);
  assert.match(passwordEmail, /Changed at/);
  assert.match(passwordEmail, /does not include your old or new password/);
  assert.doesNotMatch(passwordEmail, /oldPassword|newPassword|currentPassword|confirmPassword/);
});

test("profile updates commit user changes and audit records in one transaction", function () {
  const api = read("backend/api/shared/profileApi.js");

  assert.match(api, /let passwordChange = null;\s*let nextHash = null;\s*try \{\s*await connection\.beginTransaction/);
  assert.match(api, /await connection\.beginTransaction\(\)/);
  assert.match(api, /FOR UPDATE/);
  assert.match(api, /UPDATE users SET/);
  assert.match(api, /await insertAccountAuditLog\(connection,[\s\S]*eventType: "name_change"/);
  assert.match(api, /await insertAccountAuditLog\(connection,[\s\S]*eventType: "email_change"/);
  assert.match(api, /await insertAccountAuditLog\(connection,[\s\S]*eventType: "password_change"/);
  assert.match(api, /password_reset_token = NULL/);
  assert.match(api, /password_reset_expires_at = NULL/);
  assert.match(api, /sendProfileNameChangedEmail/);
  assert.match(api, /sendAccountEmailChangedEmail/);
  assert.match(api, /sendAccountEmailChangedOldAddressNotice/);
  assert.match(api, /sendPasswordChangedEmail/);
});

test("password updates require current password, replace hash, audit, and email confirmation", function () {
  const api = read("backend/api/shared/profileApi.js");
  const authService = read("backend/services/authService.js");
  const sessionLock = read("backend/services/sessionLockService.js");

  assert.match(api, /router\.put\("\/password"/);
  assert.match(api, /Current password is required to change password/);
  assert.match(api, /New password must be at least 8 characters/);
  assert.match(api, /New password and confirmation do not match/);
  assert.match(api, /New password must be different from the current password/);
  assert.match(api, /bcrypt\.compare\(currentPassword, passwordHash\)/);
  assert.match(api, /bcrypt\.hash\(newPassword, 10\)/);
  assert.match(api, /assignments\.push\("password_hash = \?"\)/);
  assert.match(api, /eventType: "password_change"/);
  assert.match(api, /sendPasswordChangedEmail/);
  assert.match(authService, /SELECT users\.id, users\.username, users\.email, users\.password_hash/);
  assert.match(authService, /bcrypt\.compare\(password, user\.password_hash\)/);
  assert.match(sessionLock, /SELECT users\.id, users\.password_hash/);
});

test("profile updates do not require a new password when only profile fields or current password are provided", function () {
  const api = read("backend/api/shared/profileApi.js");
  const cashierScript = read("views/cashier/assets/cashier.js");
  const cashierSettings = read("views/cashier/settings.html");

  assert.match(api, /const passwordChangeRequested = Boolean\(newPassword \|\| confirmPassword\)/);
  assert.match(cashierScript, /const passwordRequested = Boolean\(newPassword \|\| confirmPassword\)/);
  assert.match(cashierSettings, /if \(payload\.newPassword \|\| payload\.confirmPassword\)/);
  assert.match(api, /if \(previous\.password_hash && !currentPassword\)/);
  assert.match(api, /if \(passwordChangeRequested && previous\.password_hash\)/);
  assert.match(api, /!previous\.password_hash && !isCustomerProfile\(req\.user\)/);
  assert.match(api, /if \(!newPassword\) throw httpError\(400, "New password is required\."/);
});

test("email changes preserve unique login identity and invalidate old email fallback", function () {
  const api = read("backend/api/shared/profileApi.js");
  const authService = read("backend/services/authService.js");
  const notificationService = read("backend/services/notificationService.js");

  assert.match(api, /LOWER\(username\) = LOWER\(\?\) OR LOWER\(email\) = LOWER\(\?\)\) AND id <> \?/);
  assert.match(api, /emailChanged \|\| nextHash/);
  assert.match(api, /function accountUsernameAfterEmailChange/);
  assert.match(api, /currentEmail !== normalizedNextEmail/);
  assert.match(api, /normalizedUsername === currentEmail/);
  assert.match(api, /currentUsername === currentEmail/);
  assert.match(api, /return nextEmail/);
  assert.match(authService, /LOWER\(TRIM\(users\.username\)\) = \?[\s\S]*LOWER\(TRIM\(users\.email\)\) = \?/);
  assert.match(notificationService, /SELECT users\.id,[\s\S]*users\.email/);
  assert.match(notificationService, /email:\s*row\.email/);
});

test("PIN updates require current PIN, replace the hash, audit, and email confirmation", function () {
  const api = read("backend/api/shared/profileApi.js");
  const authorization = read("backend/services/authorizationService.js");
  const shiftSummary = read("backend/services/shiftSummaryService.js");
  const workspace = read("assets/js/role-workspace.js");

  assert.match(api, /Current PIN is required/);
  assert.match(api, /New PIN must be different from the current PIN/);
  assert.match(api, /bcrypt\.compare\(currentPin, pinHash\)/);
  assert.match(api, /temporaryActive = Boolean\(/);
  assert.match(api, /bcrypt\.hash\(newPin, 10\)/);
  assert.match(api, /temporary_authorization_pin_hash = NULL/);
  assert.match(api, /authorization_pin_must_change = 0/);
  assert.match(api, /clearCurrentSessionPinRecoveryState\(req\)/);
  assert.match(api, /current\.session\.refreshedAt = 0/);
  assert.match(api, /eventType: "pin_change"/);
  assert.match(api, /sendAuthorizationPinChangedEmail/);
  assert.match(authorization, /bcrypt\.compare\(pin, candidate\.authorization_pin_hash\)/);
  assert.match(shiftSummary, /resolveAuthorizedApproverByPin/);
  assert.doesNotMatch(shiftSummary, /bcrypt\.compare\(pin, user\.authorization_pin_hash\)/);
  assert.match(workspace, /if \(!navigator\.onLine\) \{[\s\S]*?PIN Change Unavailable[\s\S]*?Reconnect to update it/);
  assert.match(workspace, /if \(!navigator\.onLine\) \{[\s\S]*?Reconnect to reset it/);
});

test("forgot PIN emails an expiring hashed temporary PIN before activation", function () {
  const api = read("backend/api/shared/profileApi.js");
  const emailService = read("backend/services/emailService.js");
  const schema = read("database/schema.sql");

  assert.match(api, /router\.post\("\/authorization-pin\/forgot"/);
  assert.match(api, /crypto\.randomInt\(100000, 1000000\)/);
  assert.match(api, /bcrypt\.hash\(temporaryPin, 10\)/);
  assert.match(api, /temporary_authorization_pin_expires_at/);
  assert.match(api, /authorization_pin_must_change = 0/);
  assert.doesNotMatch(api, /authorization_pin_must_change = 1/);
  assert.match(api, /updateCurrentSessionPinRecoveryState\(req/);
  assert.match(api, /AUTHORIZATION_PIN_RESET_COOLDOWN_MS/);
  assert.match(api, /eventType: "pin_reset_requested"/);
  assert.match(emailService, /function sendAuthorizationPinResetEmail/);
  assert.match(emailService, /Temporary Authorization PIN/);
  assert.match(schema, /temporary_authorization_pin_hash VARCHAR\(255\)/);
});
