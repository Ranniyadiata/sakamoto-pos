const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("customer auth pages keep existing google button UI and load GIS integration", function () {
  const customerLogin = read("views/auth/customer-login.html");
  const customerRegister = read("views/auth/customer-register.html");
  const googleAuthScript = read("assets/js/customer-google-auth.js");
  const clientApi = read("assets/js/api.js");
  const authApi = read("backend/api/auth/authApi.js");
  const registrationService = read("backend/services/customerRegistrationService.js");
  const staffLogin = read("views/auth/login.html");
  const forgotPassword = read("views/auth/forgot-password.html");

  [customerLogin, customerRegister].forEach(function (page) {
    assert.doesNotMatch(page, /class="auth-stack"/);
    assert.match(page, /<form class="login-card">[\s\S]*<div class="auth-divider" aria-hidden="true">OR<\/div>\s*<button class="google-auth-button" type="button" data-google-auth-placeholder>/);
    assert.match(page, /Continue with Google/);
    assert.match(page, /fill="#4285F4"[\s\S]*fill="#34A853"[\s\S]*fill="#FBBC05"[\s\S]*fill="#EA4335"/);
    assert.match(page, /\.auth-divider[\s\S]*margin:\s*18px 0/);
    assert.match(page, /\.auth-divider::before,[\s\S]*\.auth-divider::after/);
    assert.match(page, /\.google-auth-button[\s\S]*background:\s*#ffffff/);
    assert.match(page, /\.google-auth-button[\s\S]*border:\s*1px solid #d8dee8/);
    assert.match(page, /data-google-auth-placeholder>[\s\S]*Continue with Google[\s\S]*<p class="login-message" role="alert"><\/p>[\s\S]*<p class="auth-switch">/);
    assert.match(page, /api\.js\?v=google-signin-4/);
    assert.match(page, /customer-google-auth\.js\?v=google-signin-4/);
    assert.doesNotMatch(page, /GoogleAuthProvider|passport/);
  });

  assert.match(customerRegister, /api\.js\?v=google-signin-4/);
  assert.match(googleAuthScript, /https:\/\/accounts\.google\.com\/gsi\/client/);
  assert.match(googleAuthScript, /\[sakamoto-google-auth\]/);
  assert.match(googleAuthScript, /window\.location\.origin/);
  assert.match(googleAuthScript, /clientId:\s*config/);
  assert.match(googleAuthScript, /initializationCount/);
  assert.match(googleAuthScript, /initialize-complete/);
  assert.match(googleAuthScript, /typeof window\.SakamotoApi\.getGoogleAuthConfig !== "function"/);
  assert.match(googleAuthScript, /typeof window\.SakamotoApi\.googleAuth !== "function"/);
  assert.match(googleAuthScript, /google\.accounts\.oauth2\.initCodeClient/);
  assert.match(googleAuthScript, /requestCode\(\)/);
  assert.match(googleAuthScript, /ux_mode:\s*"popup"/);
  assert.match(googleAuthScript, /scope:\s*"openid email profile"/);
  assert.doesNotMatch(googleAuthScript, /google\.accounts\.id\.prompt/);
  assert.match(googleAuthScript, /SakamotoApi\.googleAuth/);
  assert.match(googleAuthScript, /sakamotoGoogleRegistrationToken/);
  assert.match(clientApi, /getGoogleAuthConfig\(\)/);
  assert.match(clientApi, /cache:\s*"no-store"/);
  assert.match(clientApi, /googleAuth\(credential, options\)/);
  assert.match(clientApi, /typeof credential === "string"/);
  assert.match(clientApi, /\/api\/auth\/google/);
  assert.match(authApi, /router\.post\("\/google"/);
  assert.match(registrationService, /OAuth2Client/);
  assert.match(registrationService, /getToken/);
  assert.match(registrationService, /redirect_uri:\s*"postmessage"/);
  assert.match(registrationService, /verifyIdToken/);
  assert.match(registrationService, /audience:\s*env\.google\.clientId/);
  assert.doesNotMatch(registrationService, /passport/i);
  assert.doesNotMatch(staffLogin, /Continue with Google|data-google-auth-placeholder|google-auth-button/);
  assert.doesNotMatch(forgotPassword, /Continue with Google|data-google-auth-placeholder|google-auth-button/);
});
