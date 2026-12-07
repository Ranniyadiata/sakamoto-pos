const pool = require("../config/database");

// Leave enough time for TiDB Cloud Starter to wake after its idle shutdown.
const DEFAULT_QUERY_TIMEOUT_MS = 15000;

function timeoutError(label, timeoutMs) {
  const error = new Error(`${label || "Database query"} timed out after ${timeoutMs}ms.`);
  error.code = "DB_QUERY_TIMEOUT";
  error.status = 503;
  error.publicMessage = "The POS database is taking too long to respond. Please try again.";
  return error;
}

function withTimeout(promise, timeoutMs, label) {
  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(timeoutError(label, timeoutMs)), timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

async function executeRows(sql, params, options) {
  const settings = options || {};
  const timeoutMs = Number(settings.timeoutMs || DEFAULT_QUERY_TIMEOUT_MS);
  const label = settings.label || "Database query";
  const [rows] = await withTimeout(
    pool.execute({ sql, timeout: timeoutMs }, params || []),
    timeoutMs + 250,
    label
  );
  return rows;
}

async function queryRows(sql, params, options) {
  const settings = options || {};
  const timeoutMs = Number(settings.timeoutMs || DEFAULT_QUERY_TIMEOUT_MS);
  const label = settings.label || "Database query";
  const [rows] = await withTimeout(
    pool.query({ sql, timeout: timeoutMs }, params || []),
    timeoutMs + 250,
    label
  );
  return rows;
}

module.exports = {
  DEFAULT_QUERY_TIMEOUT_MS,
  executeRows,
  queryRows,
  withTimeout
};
