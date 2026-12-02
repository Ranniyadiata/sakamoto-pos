const crypto = require("crypto");
const { performance } = require("perf_hooks");

const DEFAULT_SLOW_QUERY_MS = 50;
const DEFAULT_SLOW_REQUEST_MS = 50;

function normalizedPath(value) {
  return String(value || "")
    .split("?")[0]
    .replace(/\/(?:\d+|[0-9a-f]{8}-[0-9a-f-]{27}|[a-z]{1,8}-\d[\w-]*|[a-z0-9_-]{24,})(?=\/|$)/gi, "/:id");
}

function isTrackedRequest(req, role) {
  const path = String(req.path || "");
  if (/^\/api\/shared\/notifications\/stream$/i.test(path)) return false;
  if (/^\/views\/(?:owner|manager|user)(?:\/|$)/i.test(path)) return true;
  if (/^\/api\/(?:owner|manager)(?:\/|$)/i.test(path)) return true;
  if (!/^\/api\/shared\/(?:notifications(?:\/|$)|products\/inventory-sync-state(?:\/|$)|stores(?:\/|$))/i.test(path)) {
    return false;
  }
  return !role || !["cashier", "customer"].includes(role);
}

function createRequestTimingMiddleware(options) {
  const settings = options || {};
  const thresholdMs = Number.isFinite(Number(settings.thresholdMs))
    ? Number(settings.thresholdMs)
    : DEFAULT_SLOW_REQUEST_MS;
  const logger = settings.logger || console.info;

  return function performanceRequestTiming(req, res, next) {
    const startedAt = performance.now();
    const diagnosticId = readNavigationDiagnosticId(req);
    let reported = false;
    function report(outcome) {
      if (reported) return;
      reported = true;
      const durationMs = Math.round((performance.now() - startedAt) * 100) / 100;
      const role = String(req.user && req.user.role || "").toLowerCase();
      const status = Number(res.statusCode || 0);
      if (!isTrackedRequest(req, role) ||
          (!diagnosticId && durationMs < thresholdMs && status < 400 && outcome === "finished")) return;

      logger("[performance:request]", {
        diagnosticId,
        method: String(req.method || "GET").toUpperCase(),
        path: normalizedPath(req.path),
        role: role || "unauthenticated",
        status,
        outcome,
        durationMs
      });
    }

    res.once("finish", function () { report("finished"); });
    res.once("close", function () {
      if (!res.writableFinished) report("closed");
    });
    next();
  };
}

function readNavigationDiagnosticId(req) {
  const value = req && req.headers
    ? String(req.headers["x-pos-navigation-diagnostic-id"] || "")
    : "";
  return /^[a-z0-9-]{1,80}$/i.test(value) ? value : "";
}

function sqlDescription(args) {
  const statement = args && args[0];
  const sql = typeof statement === "string"
    ? statement
    : statement && typeof statement.sql === "string"
      ? statement.sql
      : "";
  if (!sql) return { operation: "unknown", fingerprint: "unknown" };
  const operation = (sql.match(/^\s*([a-z]+)/i) || [])[1];
  return {
    operation: String(operation || "unknown").toUpperCase(),
    fingerprint: crypto.createHash("sha256").update(sql).digest("hex").slice(0, 12)
  };
}

function instrumentQueryMethods(target, settings) {
  if (!target || target.__sakamotoPerformanceInstrumented) return target;
  const thresholdMs = settings.thresholdMs;
  const logger = settings.logger;

  ["execute", "query"].forEach(function (method) {
    if (typeof target[method] !== "function") return;
    const original = target[method];
    target[method] = function () {
      const args = Array.prototype.slice.call(arguments);
      const startedAt = performance.now();

      function report(error) {
        const durationMs = Math.round((performance.now() - startedAt) * 100) / 100;
        if (!error && durationMs < thresholdMs) return;
        logger("[performance:sql]", Object.assign({
          method,
          durationMs,
          error: error ? String(error.code || error.name || "DatabaseError") : ""
        }, sqlDescription(args)));
      }

      let result;
      try {
        result = original.apply(this, args);
      } catch (error) {
        report(error);
        throw error;
      }

      return Promise.resolve(result).then(function (value) {
        report(null);
        return value;
      }, function (error) {
        report(error);
        throw error;
      });
    };
  });

  Object.defineProperty(target, "__sakamotoPerformanceInstrumented", {
    value: true,
    configurable: false
  });
  return target;
}

function instrumentPool(pool, options) {
  const settings = Object.assign({}, options || {});
  settings.thresholdMs = Number.isFinite(Number(settings.thresholdMs))
    ? Number(settings.thresholdMs)
    : DEFAULT_SLOW_QUERY_MS;
  settings.logger = settings.logger || console.info;
  if (!pool || pool.__sakamotoPerformanceInstrumented) return pool;

  instrumentQueryMethods(pool, settings);
  if (typeof pool.getConnection === "function") {
    const originalGetConnection = pool.getConnection;
    pool.getConnection = function () {
      const connectionPromise = originalGetConnection.apply(this, arguments);
      return Promise.resolve(connectionPromise).then(function (connection) {
        return instrumentQueryMethods(connection, settings);
      });
    };
  }
  return pool;
}

module.exports = {
  createRequestTimingMiddleware,
  instrumentPool,
  normalizedPath
};
