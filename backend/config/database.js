const mysql = require("mysql2/promise");
const env = require("./env");
const { instrumentPool } = require("../utils/performanceDiagnostics");

const pool = mysql.createPool({
  host: env.database.host,
  port: env.database.port,
  user: env.database.user,
  password: env.database.password,
  database: env.database.database,
  ...(env.database.ssl ? {
    ssl: Object.assign({ rejectUnauthorized: true, minVersion: "TLSv1.2" }, env.database.sslCa ? { ca: env.database.sslCa } : {})
  } : {}),
  charset: "UTF8MB4_UNICODE_CI",
  connectTimeout: 5000,
  waitForConnections: true,
  connectionLimit: env.database.poolConnectionLimit,
  maxIdle: env.database.poolConnectionLimit,
  idleTimeout: 60000,
  queueLimit: 30
});

module.exports = instrumentPool(pool);
