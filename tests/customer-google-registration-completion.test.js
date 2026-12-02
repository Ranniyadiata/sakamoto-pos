const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("google customer registration completion page has isolated form structure", function () {
  const page = read("views/auth/customer-google-complete-rgistration.html");
  const emailRegistrationPage = read("views/auth/customer-register.html");
  const authApi = read("backend/api/auth/authApi.js");
  const registrationService = read("backend/services/customerRegistrationService.js");
  const clientApi = read("assets/js/api.js");
  const staticRoutes = read("backend/routes/staticRoutes.js");
  const schema = read("database/schema.sql");

  assert.match(page, /data-google-welcome/);
  assert.match(page, /"Welcome, " \+ firstName \+ "!"/);
  assert.match(page, /You're almost done\./);
  assert.match(page, /Please add your mobile number to complete your Sakamoto customer account\./);
  assert.match(page, /cropped_circle_image\.png/);
  assert.match(page, /Sakamoto Convenience Store/);
  assert.match(page, /Customer Registration/);
  assert.match(page, /name="mobile"[\s\S]*required[\s\S]*data-google-mobile/);
  assert.match(page, /Complete Registration/);
  assert.match(page, /function validateMobileNumber\(value\)/);
  assert.match(page, /Mobile number is required\./);
  assert.ok(page.includes('pattern="(09\\d{9}|\\+639\\d{9})"'));
  assert.match(page, /sakamotoGoogleRegistrationProfile/);
  assert.match(page, /sakamotoGoogleRegistrationToken/);
  assert.match(page, /registrationToken:\s*googleRegistrationToken/);
  assert.match(page, /SakamotoApi\.completeGoogleCustomerRegistration/);
  assert.match(page, /Account created successfully\./);
  assert.match(page, /Welcome to Sakamoto Convenience Store!/);
  assert.match(page, /\.\.\/customer\/dashboard\.html/);
  assert.doesNotMatch(page, /data-google-first-name|data-google-last-name|data-google-email/);
  assert.doesNotMatch(page, /customer-register\/request-otp|customer-register\/verify-otp/);
  assert.doesNotMatch(emailRegistrationPage, /customer-google-complete-rgistration\.html/);
  assert.match(authApi, /customer-google\/complete-registration/);
  assert.match(authApi, /router\.post\("\/customer-google\/complete-registration", googleAuthLimit/);
  assert.match(authApi, /router\.post\("\/google"/);
  assert.match(authApi, /completeGoogleCustomerRegistration/);
  assert.match(registrationService, /CREATE TABLE IF NOT EXISTS customer_google_accounts/);
  assert.match(registrationService, /google_first_name/);
  assert.match(registrationService, /google_last_name/);
  assert.match(registrationService, /google_picture_url/);
  assert.match(registrationService, /password_hash, full_name, phone, profile_image_url, available_all_stores, is_activated, created_by/);
  assert.match(registrationService, /VALUES \(\?, \?, \?, NULL, \?, \?, \?, 1, 1, \?\)/);
  assert.match(registrationService, /getVerifiedGoogleProfile\(registrationToken\)/);
  assert.match(registrationService, /deleteVerifiedGoogleProfile\(registrationToken\)/);
  assert.match(registrationService, /MOBILE_IN_USE_MESSAGE/);
  const googleCompletionBlock = registrationService.slice(registrationService.indexOf("async function completeGoogleCustomerRegistration"));
  assert.doesNotMatch(googleCompletionBlock, /sendCustomerOtpEmail|otp_hash|customer_registration_otp_entries/);
  assert.match(clientApi, /completeGoogleCustomerRegistration\(profile, options\)/);
  assert.match(clientApi, /\/api\/auth\/customer-google\/complete-registration/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS customer_google_accounts/);
  assert.match(schema, /google_picture_url TEXT DEFAULT NULL/);
  assert.match(staticRoutes, /customer-google-complete-registration\.html/);
  assert.match(staticRoutes, /customer-google-complete-rgistration\.html/);
});
