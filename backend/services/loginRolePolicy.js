const { httpError } = require("../utils/httpError");

const STAFF_LOGIN_ROLES = new Set(["owner", "manager", "cashier"]);
const STAFF_ONLY_MESSAGE = "This login page is for staff members only. Please use the Customer Portal to access your account.";
const CUSTOMER_ONLY_MESSAGE = "This login is for customer accounts only. Staff should use the employee login page.";

function normalizedRole(user) {
  return String(user && user.role || "").trim().toLowerCase();
}

function assertStaffLoginUser(user) {
  if (!STAFF_LOGIN_ROLES.has(normalizedRole(user))) {
    throw httpError(403, STAFF_ONLY_MESSAGE);
  }
  return user;
}

function assertCustomerLoginUser(user) {
  if (normalizedRole(user) !== "customer") {
    throw httpError(403, CUSTOMER_ONLY_MESSAGE);
  }
  return user;
}

module.exports = {
  CUSTOMER_ONLY_MESSAGE,
  STAFF_LOGIN_ROLES,
  STAFF_ONLY_MESSAGE,
  assertCustomerLoginUser,
  assertStaffLoginUser
};
