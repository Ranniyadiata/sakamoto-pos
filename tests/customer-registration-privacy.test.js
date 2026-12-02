const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const service = fs.readFileSync(path.join(root, "backend/services/customerRegistrationService.js"), "utf8");
const authApi = fs.readFileSync(path.join(root, "backend/api/auth/authApi.js"), "utf8");
const protection = fs.readFileSync(path.join(root, "backend/middleware/externalApiProtection.js"), "utf8");
const registerPage = fs.readFileSync(path.join(root, "views/auth/customer-register.html"), "utf8");
const passwordPage = fs.readFileSync(path.join(root, "views/auth/customer-register-password.html"), "utf8");
const otpPage = fs.readFileSync(path.join(root, "views/auth/customer-register-otp.html"), "utf8");

test("registration preflight responses do not disclose account or pending state", function () {
  assert.match(service, /async function checkCustomerRegistrationEmailAvailability[\s\S]*?await lookupRegistrationEmailState\(normalizedEmail\)[\s\S]*?available: true,[\s\S]*?pending: false/);
  assert.match(service, /async function checkCustomerRegistrationPendingStatus[\s\S]*?await lookupRegistrationEmailState\(normalizedEmail\)[\s\S]*?return \{ pending: false \}/);
  assert.match(service, /async function lookupRegistrationEmailState[\s\S]*?Promise\.all\([\s\S]*?SELECT id FROM users[\s\S]*?SELECT email FROM customer_registration_otp_entries/);
  assert.doesNotMatch(service.match(/async function checkCustomerRegistrationEmailAvailability[\s\S]*?\n}\n/)[0], /EMAIL_IN_USE_MESSAGE|expiresAt|pendingStatus/);
});

test("registration OTP request uses the same acknowledgement for pending, existing, and new addresses", function () {
  const request = service.match(/async function requestCustomerRegistrationOtp[\s\S]*?\n}\n/)[0];
  assert.match(service, /const REGISTRATION_OTP_ACKNOWLEDGEMENT = "If this address can be registered/);
  assert.match(request, /if \(existingPendingRows\.length\) \{\s*return registrationOtpAcknowledgement/);
  assert.match(request, /if \(Number\(existingUser\.is_activated\)\) \{\s*return registrationOtpAcknowledgement/);
  assert.match(request, /return registrationOtpAcknowledgement\(registration\.email, startedAt\)/);
  assert.doesNotMatch(request, /EMAIL_IN_USE_MESSAGE|otpAlreadySent|OTP has already been sent/);
  assert.match(authApi, /router\.post\("\/customer-register\/request-otp", otpRequestLimit, requireFields/);
  assert.match(authApi, /if \(Number\(error && error\.status\) === 409 \|\| error && error\.code === "ER_DUP_ENTRY"\)/);
});

test("registration lookup endpoints are rate limited and OTP failures stay generic", function () {
  assert.match(protection, /registrationLookupLimit: limits\("customer-registration-lookup", \[\s*\{ dimension: "ip", max: 20, windowMs: 15 \* MINUTE \}/);
  assert.match(authApi, /router\.get\("\/customer-register\/email-availability", registrationLookupLimit/);
  assert.match(authApi, /router\.get\("\/customer-register\/pending-status", registrationLookupLimit/);
  assert.match(authApi, /router\.post\("\/customer-register\/verify-otp", otpVerifyLimit, requireFields/);
  assert.match(authApi, /function genericOtpFailure\(error\)[\s\S]*?invalid or expired/);
});

test("registration UI keeps new OTP verification and returning-customer login paths", function () {
  assert.match(passwordPage, /postJson\("\/api\/auth\/customer-register\/request-otp", payload\)/);
  assert.match(otpPage, /postJson\("\/api\/auth\/customer-register\/verify-otp"/);
  assert.match(otpPage, /If a verification code was sent[\s\S]*Customer Login/);
  assert.match(otpPage, /customer-login\.html/);
});
