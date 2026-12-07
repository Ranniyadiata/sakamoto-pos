const mysql = require("mysql2/promise");
const env = require("./env");
const { instrumentPool } = require("../utils/performanceDiagnostics");

const databaseConnectTimeoutMs = Number(process.env.DB_CONNECT_TIMEOUT_MS || 20000);
if (!Number.isInteger(databaseConnectTimeoutMs) || databaseConnectTimeoutMs < 5000 || databaseConnectTimeoutMs > 30000) {
  throw new Error("DB_CONNECT_TIMEOUT_MS must be an integer between 5000 and 30000.");
}

const databaseConnectionOptions = {
  host: env.database.host,
  port: env.database.port,
  user: env.database.user,
  password: env.database.password,
  database: env.database.database,
  ...(env.database.ssl ? {
    ssl: Object.assign({ rejectUnauthorized: true, minVersion: "TLSv1.2" }, env.database.sslCa ? { ca: env.database.sslCa } : {})
  } : {}),
  charset: "UTF8MB4_UNICODE_CI",
  // TiDB Cloud Starter can need several seconds to wake after an idle period.
  connectTimeout: databaseConnectTimeoutMs
};

const pool = mysql.createPool(Object.assign({}, databaseConnectionOptions, {
  waitForConnections: true,
  connectionLimit: env.database.poolConnectionLimit,
  maxIdle: env.database.poolConnectionLimit,
  idleTimeout: 60000,
  queueLimit: 30
}));

function sqlText(statement) {
  return typeof statement === "string"
    ? statement
    : statement && typeof statement.sql === "string"
      ? statement.sql
      : "";
}

function isReadOnlyStatement(statement) {
  return /^\s*(SELECT|SHOW|DESCRIBE|EXPLAIN)\b/i.test(sqlText(statement));
}

function isTransientConnectionError(error) {
  return Boolean(error && [
    "ECONNRESET",
    "ECONNREFUSED",
    "ETIMEDOUT",
    "EHOSTUNREACH",
    "ENETUNREACH",
    "EPIPE",
    "PROTOCOL_CONNECTION_LOST",
    "PROTOCOL_ENQUEUE_AFTER_FATAL_ERROR"
  ].includes(String(error.code || "").toUpperCase()));
}

function retryReadOnce(method) {
  const original = pool[method].bind(pool);
  pool[method] = function () {
    const args = Array.prototype.slice.call(arguments);
    const callbackBased = typeof args[args.length - 1] === "function";
    if (callbackBased || !isReadOnlyStatement(args[0])) return original.apply(null, args);
    return original.apply(null, args).catch(function (error) {
      if (!isTransientConnectionError(error)) throw error;
      return new Promise(function (resolve) { setTimeout(resolve, 750); })
        .then(function () { return original.apply(null, args); });
    });
  };
}

// TiDB Cloud Starter can close idle connections after its idle shutdown window.
// Retry one time only for idempotent reads when the network drops during wake-up.
retryReadOnce("execute");
retryReadOnce("query");

// Schema guards hold an advisory lock while nested initializers use the pool.
// A dedicated connection prevents those nested queries from exhausting a small
// serverless pool (Vercel defaults to two connections per function instance).
pool.createDedicatedConnection = function () {
  return mysql.createConnection(databaseConnectionOptions);
};

module.exports = instrumentPool(pool);
