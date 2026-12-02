const crypto = require("crypto");
const pool = require("../config/database");

let schemaReady;

async function ensureSchema() {
  if (!schemaReady) {
    schemaReady = pool.execute(`CREATE TABLE IF NOT EXISTS app_sessions (
      token_hash CHAR(64) NOT NULL PRIMARY KEY,
      session_data JSON NOT NULL,
      created_at_ms BIGINT UNSIGNED NOT NULL,
      last_seen_at_ms BIGINT UNSIGNED NOT NULL,
      KEY idx_app_sessions_last_seen (last_seen_at_ms)
    ) ENGINE=InnoDB`).catch(function (error) {
      schemaReady = null;
      throw error;
    });
  }
  await schemaReady;
}

function tokenHash(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}

async function loadSession(token) {
  if (!token) return null;
  await ensureSchema();
  const [rows] = await pool.execute(
    "SELECT session_data, created_at_ms, last_seen_at_ms FROM app_sessions WHERE token_hash = ? LIMIT 1",
    [tokenHash(token)]
  );
  if (!rows.length) return null;
  const value = rows[0].session_data;
  const session = typeof value === "string" ? JSON.parse(value) : value;
  session.createdAt = Number(rows[0].created_at_ms || session.createdAt);
  session.lastSeenAt = Number(rows[0].last_seen_at_ms || session.lastSeenAt || session.createdAt);
  const now = Date.now();
  if (!session || !session.createdAt ||
      now - Number(session.lastSeenAt || session.createdAt) >= 24 * 60 * 60 * 1000 ||
      now - Number(session.createdAt) >= 30 * 24 * 60 * 60 * 1000) {
    await deleteSession(token);
    return null;
  }
  return session;
}

async function saveSession(token, session) {
  await ensureSchema();
  const data = Object.assign({}, session);
  delete data.refreshPromise;
  const [result] = await pool.execute(
    `INSERT INTO app_sessions (token_hash, session_data, created_at_ms, last_seen_at_ms)
     VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE session_data = VALUES(session_data), last_seen_at_ms = VALUES(last_seen_at_ms)`,
    [tokenHash(token), JSON.stringify(data), Number(data.createdAt || Date.now()), Number(data.lastSeenAt || Date.now())]
  );
  return result;
}

async function deleteSession(token) {
  if (!token) return;
  await ensureSchema();
  await pool.execute("DELETE FROM app_sessions WHERE token_hash = ?", [tokenHash(token)]);
}

async function touchSession(token, now) {
  if (!token) return;
  await ensureSchema();
  await pool.execute("UPDATE app_sessions SET last_seen_at_ms = ? WHERE token_hash = ?", [Number(now || Date.now()), tokenHash(token)]);
}

async function deleteExpiredSessions(now) {
  await ensureSchema();
  const timestamp = Number(now || Date.now());
  const idleCutoff = timestamp - 24 * 60 * 60 * 1000;
  const absoluteCutoff = timestamp - 30 * 24 * 60 * 60 * 1000;
  const [result] = await pool.execute(
    "DELETE FROM app_sessions WHERE last_seen_at_ms <= ? OR created_at_ms <= ?",
    [idleCutoff, absoluteCutoff]
  );
  return Number(result.affectedRows || 0);
}

module.exports = { deleteExpiredSessions, deleteSession, loadSession, saveSession, touchSession };
