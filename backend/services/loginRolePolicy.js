const { httpError } = require("../utils/httpError");

const STAFF_LOGIN_ROLES = new Set(["owner", "manager", "cashier"]);
const STAFF_ONLY_MESSAGE = "This login page is for staff members only. Please use the Customer Portal to access your account.";
const CUSTOMER_ONLY_MESSAGE = "This login is for customer accounts only. Staff should use the employee login page.";
const CUSTOMER_ACCOUNT_STAFF_LOGIN_MESSAGE = "This is a customer account. Please use the Customer Login link below.";
const STAFF_ACCOUNT_CUSTOMER_LOGIN_MESSAGE = "This is a staff account. Please use the Staff Login link below.";

function normalizedRole(user) {
  return String(user && user.role || "").trim().toLowerCase();
}

function assertStaffLoginUser(user) {
  if (!STAFF_LOGIN_ROLES.has(normalizedRole(user))) {
    if (normalizedRole(user) === "customer") {
      throw httpError(403, CUSTOMER_ACCOUNT_STAFF_LOGIN_MESSAGE);
    }
    throw httpError(403, STAFF_ONLY_MESSAGE);
  }
  return user;
}

function assertCustomerLoginUser(user) {
  if (normalizedRole(user) !== "customer") {
    if (STAFF_LOGIN_ROLES.has(normalizedRole(user))) {
      throw httpError(403, STAFF_ACCOUNT_CUSTOMER_LOGIN_MESSAGE);
    }
    throw httpError(403, CUSTOMER_ONLY_MESSAGE);
  }
  return user;
}

module.exports = {
  CUSTOMER_ONLY_MESSAGE,
  CUSTOMER_ACCOUNT_STAFF_LOGIN_MESSAGE,
  STAFF_ACCOUNT_CUSTOMER_LOGIN_MESSAGE,
  STAFF_LOGIN_ROLES,
  STAFF_ONLY_MESSAGE,
  assertCustomerLoginUser,
  assertStaffLoginUser
};
