const bcrypt = require("bcryptjs");
const pool = require("../config/database");
const {
  ensureCashierSessionLockLogsTable,
  ensureEmployeeTables
} = require("./databaseSchemaService");
const { accessibleStoreIds, hasAllBranchAccess } = require("../utils/storeAccess");
const { httpError } = require("../utils/httpError");

async function recordSessionLock(user, context) {
  await ensureEmployeeTables();
  const branch = await branchContext(user, context);
  const [result] = await pool.execute(
    `INSERT INTO cashier_session_lock_audit_logs
       (user_id, user_name, user_role, store_id, store_name, lock_time, outcome)
     VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP, 'locked')`,
    [
      user.id || null,
      displayName(user),
      user.role || null,
      branch.storeId,
      branch.storeName
    ]
  );

  return {
    id: result.insertId,
    lockTime: new Date().toISOString(),
    storeId: branch.storeId,
    storeName: branch.storeName
  };
}

async function unlockCurrentUser(user, password, lockLogId) {
  await verifyUserPassword(user && user.id, password);
  await recordSessionUnlock(lockLogId, "unlocked");
  return { ok: true };
}

async function recordSessionUnlock(lockLogId, outcome) {
  if (!lockLogId) return;
  await ensureCashierSessionLockLogsTable();
  await pool.execute(
    `UPDATE cashier_session_lock_audit_logs
     SET unlock_time = COALESCE(unlock_time, CURRENT_TIMESTAMP),
         outcome = ?
     WHERE id = ?`,
    [outcome || "unlocked", lockLogId]
  );
}

async function recordAccountSwitchAttempt(details) {
  const source = details || {};
  await ensureEmployeeTables();
  await pool.execute(
    `INSERT INTO cashier_account_switch_audit_logs
       (previous_user_id, previous_user_name, new_user_id, new_user_name,
        attempted_identifier, store_id, store_name, switch_event,
        transaction_action, hold_transaction_id, hold_reference,
        outcome, failure_reason, ip_address, user_agent)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'account_switch', ?, ?, ?, ?, ?, ?, ?)`,
    [
      numericOrNull(source.previousUser && source.previousUser.id),
      displayName(source.previousUser),
      numericOrNull(source.newUser && source.newUser.id),
      source.newUser ? displayName(source.newUser) : null,
      limitedText(source.attemptedIdentifier, 190),
      numericOrNull(source.storeId),
      limitedText(source.storeName, 180),
      switchTransactionAction(source.transactionAction),
      numericOrNull(source.holdTransactionId),
      limitedText(source.holdReference, 80),
      source.outcome === "success" ? "success" : "failed",
      limitedText(source.failureReason, 255),
      limitedText(source.ipAddress, 64),
      limitedText(source.userAgent, 255)
    ]
  );
}

async function verifyUserPassword(userId, password) {
  const id = Number(userId || 0);
  const plainPassword = String(password || "");
  if (!Number.isInteger(id) || id <= 0) throw httpError(401, "Authentication is required.");
  if (!plainPassword) throw httpError(400, "Password is required.");

  await ensureEmployeeTables();
  const [rows] = await pool.execute(
    `SELECT users.id, users.password_hash, users.is_active, users.is_activated
     FROM users
     WHERE users.id = ?
     LIMIT 1`,
    [id]
  );
  const user = rows[0];
  if (!user || !Number(user.is_active) || !Number(user.is_activated) || !user.password_hash) {
    throw httpError(401, "Incorrect password.");
  }

  const matches = await bcrypt.compare(plainPassword, user.password_hash);
  if (!matches) throw httpError(401, "Incorrect password.");
  return true;
}

async function branchContext(user, context) {
  const source = context || {};
  const userStoreIds = Array.isArray(user && (user.storeIds || user.store_ids)) ? (user.storeIds || user.store_ids) : [];
  const userStoreNames = Array.isArray(user && (user.storeNames || user.store_names)) ? (user.storeNames || user.store_names) : [];
  const requestedStoreId = numericOrNull(source.storeId || source.store_id || source.branchId || source.branch_id);
  const allowedStoreIds = accessibleStoreIds(user || {});
  if (requestedStoreId && !hasAllBranchAccess(user || {}) && !allowedStoreIds.includes(requestedStoreId)) {
    throw httpError(403, "This account is not authorized for the selected branch.");
  }
  const storeId = requestedStoreId || numericOrNull(
    user && (user.storeId || user.store_id || user.branchId || user.branch_id) ||
    (allowedStoreIds.length === 1 ? allowedStoreIds[0] : null) ||
    (userStoreIds.length === 1 ? userStoreIds[0] : null)
  );
  let storeName = firstText(
    source.storeName || source.store_name || source.branchName || source.branch_name,
    user && (user.storeName || user.store_name || user.branchName || user.branch_name),
    userStoreNames.length === 1 ? userStoreNames[0] : ""
  );
  if (storeId) {
    const [rows] = await pool.execute("SELECT name FROM stores WHERE id = ? LIMIT 1", [storeId]);
    if (!rows[0]) throw httpError(400, "The selected branch was not found.");
    storeName = rows[0].name;
  }

  return { storeId, storeName };
}

function numericOrNull(value) {
  const number = Number(value || 0);
  return Number.isInteger(number) && number > 0 ? number : null;
}

function firstText() {
  for (const value of arguments) {
    const text = String(value || "").trim();
    if (text) return text;
  }
  return null;
}

function displayName(user) {
  if (!user) return null;
  return firstText(user.fullName || user.full_name, user.username, user.email, "Cashier");
}

function switchTransactionAction(value) {
  const action = String(value || "").toLowerCase();
  if (action === "hold" || action === "held") return "held";
  if (action === "discard" || action === "discarded") return "discarded";
  return "none";
}

function limitedText(value, length) {
  const text = String(value === undefined || value === null ? "" : value).trim();
  return text ? text.slice(0, length) : null;
}

module.exports = {
  branchContext,
  recordAccountSwitchAttempt,
  recordSessionLock,
  recordSessionUnlock,
  switchTransactionAction,
  unlockCurrentUser
};
