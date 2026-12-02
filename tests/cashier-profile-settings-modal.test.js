const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const script = fs.readFileSync(path.join(root, "views/cashier/assets/cashier.js"), "utf8");
const styles = fs.readFileSync(path.join(root, "views/cashier/assets/cashier.css"), "utf8");
const dashboard = fs.readFileSync(path.join(root, "views/cashier/dashboard.html"), "utf8");

test("cashier account menu opens a functional profile settings modal", function () {
  assert.match(script, /data-profile-settings/);
  assert.match(script, /<span>Profile Settings<\/span>/);
  assert.match(script, /data-cashier-profile-modal/);
  assert.match(script, /data-profile-name/);
  assert.match(script, /data-profile-email/);
  assert.match(script, /data-profile-current-password/);
  assert.match(script, /data-profile-new-password/);
  assert.match(script, /data-profile-confirm-password/);
  assert.match(script, /fetch\(apiBase \+ "\/api\/shared\/profile"/);
  assert.match(script, /profileRequest\("GET"\)/);
  assert.match(script, /loadAuthenticatedProfile/);
  assert.match(script, /\/api\/auth\/session-status/);
  assert.match(script, /profileRequest\("PUT"/);
  assert.match(script, /modal\.dataset\.profileSubmitting/);
  assert.match(script, /Password updated successfully\./);
  assert.match(script, /Profile updated successfully\./);
  assert.match(script, /showCashierProfileToast/);
  assert.match(styles, /\.cashier-profile-modal/);
  assert.match(styles, /\.cashier-profile-spinner/);
  assert.match(dashboard, /cashier\.js\?v=cashier-branch-current-name-1/);
});

test("cashier logout uses the shared custom modal rather than a browser dialog", function () {
  assert.match(script, /data-cashier-logout-modal/);
  assert.match(script, /Confirm Logout/);
  assert.match(script, /Are you sure you want to log out of the current POS session\?/);
  assert.match(script, /class="secondary-button" type="button" data-logout-cancel>Cancel/);
  assert.match(script, /class="primary-button" type="button" data-logout-confirm>Log Out/);
  assert.match(script, /modal\.classList\.add\("open"\)/);
  assert.match(script, /modal\.querySelector\("\[data-logout-confirm\]"\)\.addEventListener\("click", logoutCurrentSession\)/);
  assert.doesNotMatch(script, /window\.(?:alert|confirm|prompt)\(/);
});
