const { httpError } = require("./httpError");

const AUTHORIZATION_ERRORS = Object.freeze({
  incorrectPin: {
    status: 403,
    code: "AUTH_PIN_INCORRECT",
    message: "Incorrect PIN. Please try again."
  },
  unauthorizedBranch: {
    status: 403,
    code: "AUTH_BRANCH_UNAUTHORIZED",
    message: "This Manager or Owner is not authorized to approve actions for the selected branch."
  },
  identityMismatch: {
    status: 403,
    code: "AUTH_IDENTITY_MISMATCH",
    message: "The username, email, or name does not match the account associated with this PIN."
  },
  accountNotFound: {
    status: 403,
    code: "AUTH_ACCOUNT_NOT_FOUND",
    message: "No account was found for that username, email, or name."
  },
  accountAmbiguous: {
    status: 403,
    code: "AUTH_ACCOUNT_AMBIGUOUS",
    message: "That username, email, or name matches more than one account. Contact an administrator."
  },
  accountInactive: {
    status: 403,
    code: "AUTH_ACCOUNT_INACTIVE",
    message: "This account is inactive or not yet activated."
  },
  unauthorizedRole: {
    status: 403,
    code: "AUTH_ROLE_UNAUTHORIZED",
    message: "Only an authorized Branch Manager or Owner can approve this action."
  },
  required: {
    status: 400,
    code: "AUTH_REQUIRED",
    message: "Please enter the required authorization details."
  },
  tokenInvalid: {
    status: 403,
    code: "AUTH_TOKEN_INVALID",
    message: "Authorization has expired or is invalid. Please request approval again."
  },
  system: {
    status: 500,
    code: "AUTH_SYSTEM_ERROR",
    message: "Authorization could not be completed due to a system error. Please try again."
  }
});

function authorizationError(type) {
  const definition = AUTHORIZATION_ERRORS[type] ||
    Object.values(AUTHORIZATION_ERRORS).find(function (error) { return error.code === type; });
  if (!definition) throw new Error("Unknown authorization error type: " + type);
  return httpError(definition.status, definition.message, definition.code);
}

module.exports = {
  AUTHORIZATION_ERRORS,
  authorizationError
};