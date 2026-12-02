const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const {
  STAFF_ONLY_MESSAGE,
  assertCustomerLoginUser,
  assertStaffLoginUser
} = require("../backend/services/loginRolePolicy");

const root = path.join(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("staff login allows only Owner, Manager, and Cashier roles", function () {
  ["Owner", "manager", "CASHIER"].forEach(function (role) {
    const user = { id: 1, role };
    assert.equal(assertStaffLoginUser(user), user);
  });

  ["Customer", "", "administrator"].forEach(function (role) {
    assert.throws(
      () => assertStaffLoginUser({ id: 2, role }),
      (error) => error.status === 403 && error.message === STAFF_ONLY_MESSAGE
    );
  });
});

test("customer portal has a separate customer-only role policy", function () {
  assert.equal(assertCustomerLoginUser({ role: "Customer" }).role, "Customer");
  ["owner", "manager", "cashier"].forEach(function (role) {
    assert.throws(() => assertCustomerLoginUser({ role }), (error) => error.status === 403);
  });
});

test("staff role is checked before session or token issuance", function () {
  const api = read("backend/api/auth/authApi.js");
  const staffRoute = api.match(/router\.post\("\/login"[\s\S]*?\n\}\);/)[0];
  assert.ok(staffRoute.indexOf("loginUser") < staffRoute.indexOf("assertStaffLoginUser"));
  assert.ok(staffRoute.indexOf("assertStaffLoginUser") < staffRoute.indexOf("createSession"));
  assert.ok(staffRoute.indexOf("assertStaffLoginUser") < staffRoute.indexOf("attachSessionCookie"));

  const staffPage = read("views/auth/login.html");
  const customerPage = read("views/auth/customer-login.html");
  const clientApi = read("assets/js/api.js");
  assert.match(staffPage, /This login page is for staff members only/);
  assert.match(staffPage, /api\.js\?v=staff-login-role-1/);
  assert.doesNotMatch(staffPage, /redirects\[role\] \|\| "\.\.\/customer\/dashboard\.html"/);
  assert.match(customerPage, /SakamotoApi\.customerLogin/);
  assert.match(customerPage, /api\.js\?v=/);
  assert.match(clientApi, /request\("\/api\/auth\/customer-login"/);
  assert.doesNotMatch(clientApi, /function clearStoredSession/);
  assert.match(clientApi, /function isAuthPage/);
  assert.match(clientApi, /if \(isAuthPage\(\)\) return;/);
});
