const mysql = require("mysql2/promise");
const env = require("./env");
const { instrumentPool } = require("../utils/performanceDiagnostics");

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
  connectTimeout: 5000
};

const pool = mysql.createPool(Object.assign({}, databaseConnectionOptions, {
  waitForConnections: true,
  connectionLimit: env.database.poolConnectionLimit,
  maxIdle: env.database.poolConnectionLimit,
  idleTimeout: 60000,
  queueLimit: 30
}));

// Schema guards hold an advisory lock while nested initializers use the pool.
// A dedicated connection prevents those nested queries from exhausting a small
// serverless pool (Vercel defaults to two connections per function instance).
pool.createDedicatedConnection = function () {
  return mysql.createConnection(databaseConnectionOptions);
};

module.exports = instrumentPool(pool);
