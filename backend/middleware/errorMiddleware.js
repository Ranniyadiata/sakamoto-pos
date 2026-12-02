const { notifySystemError, queueNotification } = require("../services/notificationService");
const { AUTHORIZATION_ERRORS } = require("../utils/authorizationErrors");

function errorHandler(err, req, res, next) {
  const authorizationRequest = isAuthorizationRequest(req);
  const status = err.status || 500;
  const databaseError = isDatabaseError(err);
  if (status >= 500) {
    if (databaseError) {
      console.error("[database] request failed", {
        method: req.method,
        path: req.path,
        status,
        name: err.name || "Error",
        code: err.code || null,
        errno: err.errno || null,
        sqlState: err.sqlState || null,
        message: err.message || "Database request failed.",
        stack: err.stack || ""
      });
    } else {
      console.error(err);
    }
    if (!err.skipSystemNotification) {
      queueNotification(function () {
        return notifySystemError(err, req);
      });
    }
  } else {
    console.warn("[request]", status, err.publicMessage || err.message || "Request failed.");
  }
  const unexpectedAuthorizationError = authorizationRequest && status >= 500;
  res.status(status).json({
    message: unexpectedAuthorizationError
      ? AUTHORIZATION_ERRORS.system.message
      : databaseError
        ? "The POS is temporarily unavailable. Please try again shortly."
        : err.publicMessage || err.message || "Server error. Check the backend terminal.",
    ...(unexpectedAuthorizationError
      ? { errorCode: AUTHORIZATION_ERRORS.system.code }
      : err.errorCode ? { errorCode: err.errorCode } : {})
  });
}

function isAuthorizationRequest(req) {
  const path = String(req && (req.originalUrl || req.path) || "").split("?")[0];
  return /^\/api\/shared\/authorization\/manager-override\/?$/.test(path) ||
    /^\/api\/shared\/authorization\/offline-credential\/?$/.test(path) ||
    /^\/api\/shared\/authorization\/offline-credentials\/validate\/?$/.test(path) ||
    /^\/api\/cashier\/offline-approvals\/sync\/?$/.test(path) ||
    /^\/api\/cashier\/products\/sale\/[^/]+\/void\/?$/.test(path) ||
    /^\/api\/cashier\/shift-summary\/(?:authorize|report)\/?$/.test(path) ||
    /^\/api\/(?:cashier|owner|manager)\/reports\/receipts\/[^/]+\/refund-authorizations\/?$/.test(path) ||
    /^\/api\/(?:cashier|owner|manager)\/reports\/receipts\/[^/]+\/refunds\/?$/.test(path);
}

function isDatabaseError(err) {
  const code = String(err && err.code || "");
  return Boolean(
    err &&
    (err.sqlState || err.errno === 1130 || /^(ER_|ECONN|PROTOCOL_)/.test(code))
  );
}

module.exports = {
  errorHandler
};
