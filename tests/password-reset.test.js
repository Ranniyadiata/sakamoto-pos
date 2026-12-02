const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("forgot password page submits to the password reset API", function () {
  const page = read("views/auth/forgot-password.html");

  assert.match(page, /fetch\(path/);
  assert.match(page, /\/api\/auth\/forgot-password/);
  assert.match(page, /Send Verification Code/);
  assert.doesNotMatch(page, /Request received for/);
});

test("password reset API routes and token handling are wired", function () {
  const api = read("backend/api/auth/authApi.js");
  const service = read("backend/services/authService.js");

  assert.match(api, /router\.post\("\/forgot-password"/);
  assert.match(api, /router\.get\("\/reset-password"/);
  assert.match(api, /router\.post\("\/reset-password"/);
  assert.match(service, /crypto\.randomBytes\(32\)\.toString\("hex"\)/);
  assert.match(service, /password_reset_token = \?/);
  assert.match(service, /password_reset_token = NULL/);
  assert.match(service, /PASSWORD_RESET_GENERIC_MESSAGE/);
  const verifyBlock = service.slice(service.indexOf("async function verifyPasswordResetOtp"), service.indexOf("async function validatePasswordResetToken"));
  assert.doesNotMatch(verifyBlock, /PASSWORD_RESET_OTP_MAX_ATTEMPTS|Too many OTP attempts|DELETE FROM password_reset_otp_entries WHERE id = \?\s*\);\s*throw httpError\(429/);
  assert.match(verifyBlock, /LEAST\(attempts \+ 1, 100000\)/);
  assert.doesNotMatch(service, /otpAlreadySent:\s*true/);
  assert.doesNotMatch(service, /return \{\s*message: PASSWORD_RESET_GENERIC_MESSAGE,\s*email:/);
});

test("password reset emails use the branded SMTP email sender", function () {
  const emailService = read("backend/services/emailService.js");

  assert.match(emailService, /function sendPasswordResetEmail/);
  assert.match(emailService, /sendPasswordResetEmail[\s\S]*brandedEmailHtml/);
  assert.match(emailService, /centeredCodeHtml\("Verification Code", otp/);
  assert.match(emailService, /sendPasswordResetEmail/);
});

test("password reset token columns exist in schema and runtime bootstrap", function () {
  const schema = read("database/schema.sql");
  const migration = read("database/migrations/20260620_password_reset_tokens.sql");
  const bootstrap = read("backend/services/databaseSchemaService.js");

  assert.match(schema, /password_reset_token VARCHAR\(128\) DEFAULT NULL/);
  assert.match(schema, /password_reset_expires_at DATETIME DEFAULT NULL/);
  assert.match(schema, /UNIQUE KEY idx_users_password_reset_token/);
  assert.match(migration, /password_reset_token VARCHAR\(128\) DEFAULT NULL/);
  assert.match(bootstrap, /ADD COLUMN password_reset_token VARCHAR\(128\) DEFAULT NULL/);
  assert.match(bootstrap, /ADD UNIQUE INDEX idx_users_password_reset_token/);
});

test("reset password page validates emailed tokens and posts the new password", function () {
  const staticRoutes = read("backend/routes/staticRoutes.js");
  const page = read("views/auth/reset-password.html");
  const service = read("backend/services/authService.js");

  assert.match(staticRoutes, /router\.get\("\/reset-password"/);
  assert.match(page, /\/api\/auth\/reset-password\?session=/);
  assert.match(page, /method: "POST"/);
  assert.match(page, /Reset Password/);
  assert.match(page, /setResetLoginUrl\(result\.redirectUrl\)/);
  assert.match(page, /if \(resetLoginUrl\) window\.location\.href = resetLoginUrl/);
  assert.doesNotMatch(page, /window\.location\.href = "\/views\/auth\/login\.html"/);
  assert.match(service, /function passwordResetLoginPathForRole\(role\)/);
  assert.match(service, /String\(role \|\| ""\)\.trim\(\)\.toLowerCase\(\) === "customer"/);
  assert.match(service, /redirectUrl: passwordResetLoginPathForRole\(entry\.role\)/);
});
