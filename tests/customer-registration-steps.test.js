const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("customer registration is split into contact, personal, and security steps", function () {
  const page = read("views/auth/customer-register.html");

  assert.doesNotMatch(page, /data-registration-progress|Step 1 of 2|Step 1 of 3|Step 2 of 3|Step 3 of 3/);
  assert.match(page, /data-registration-step="1"[\s\S]*name="email"[\s\S]*data-continue-registration/);
  assert.match(page, /data-registration-step="2" hidden[\s\S]*name="firstName"[\s\S]*name="lastName"[\s\S]*name="mobile"[\s\S]*data-back-registration[\s\S]*data-continue-registration/);
  assert.match(page, /data-registration-step="3" hidden[\s\S]*name="password"[\s\S]*name="confirmPassword"[\s\S]*data-back-registration[\s\S]*data-submit-button>Create Account/);
  assert.match(page, /function validateContactInformation\(payload\)/);
  assert.match(page, /function validatePersonalInformation\(payload\)/);
  assert.match(page, /registrationStep === 1[\s\S]*validateContactInformation\(payload\)[\s\S]*validatePersonalInformation\(payload\)/);
  assert.match(page, /showRegistrationStep\(2\)/);
  assert.match(page, /showRegistrationStep\(3\)/);
  assert.match(page, /showRegistrationStep\(registrationStep === 3 \? 2 : 1\)/);
  assert.match(page, /if \(registrationStep !== 3\)[\s\S]*activeContinue\.click\(\)/);
  assert.match(page, /function validateRegistration\(payload\)[\s\S]*const contactError = validateContactInformation\(payload\)[\s\S]*const personalError = validatePersonalInformation\(payload\)/);
  assert.match(page, /postJson\("\/api\/auth\/customer-register\/request-otp", payload\)/);
  assert.match(page, /postJson\("\/api\/auth\/customer-register\/verify-otp"/);
});

test("OTP verification keeps a valid code after failed guesses and scopes hard limits to the source", function () {
  const service = read("backend/services/customerRegistrationService.js");
  const limits = read("backend/middleware/externalApiProtection.js");
  const route = read("backend/api/auth/authApi.js");
  const verifyBlock = service.slice(service.indexOf("async function verifyCustomerRegistrationOtp"));

  assert.match(verifyBlock, /FOR UPDATE/);
  assert.doesNotMatch(verifyBlock, /MAX_OTP_ATTEMPTS|Too many OTP attempts/);
  assert.match(verifyBlock, /LEAST\(attempts \+ 1, 100000\)/);
  assert.match(limits, /dimension: "accountIp", max: 5, windowMs: 15 \* MINUTE/);
  assert.match(route, /resolveLoginRateIdentity\(true\)/);
  assert.match(route, /resolveLoginRateIdentity\(false\)/);
  assert.match(route, /function genericLoginFailure\(error\)/);
  assert.match(route, /function genericOtpFailure\(error\)/);
});
