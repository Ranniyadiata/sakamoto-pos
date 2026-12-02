const pool = require("../config/database");
const { accessibleStoreIds, hasAllBranchAccess } = require("../utils/storeAccess");
const { httpError } = require("../utils/httpError");

const MAX_REASON_LENGTH = 2000;

function roleOf(user) {
  return String(user && user.role || "").trim().toLowerCase();
}

function userId(user) {
  const id = Number(user && user.id || 0);
  return Number.isInteger(id) && id > 0 ? id : 0;
}

function requireReviewer(user) {
  const role = roleOf(user);
  const id = userId(user);
  if (!id || !["owner", "admin"].includes(role)) {
    throw httpError(403, "You do not have permission to access branch assignment issues.");
  }
  return { id, role };
}

function cleanReason(value) {
  const reason = String(value || "").trim();
  if (!reason) throw httpError(400, "A review reason is required.");
  if (reason.length > MAX_REASON_LENGTH) throw httpError(400, "Review reason must be 2000 characters or fewer.");
  return reason;
}

function assertResolutionAction(value) {
  const action = String(value || "").trim().toLowerCase();
  if (!["assignment_corrected", "false_positive"].includes(action)) {
    throw httpError(400, "Select a valid resolution action.");
  }
  return action;
}

function caseKey(managerUserId, storeId) {
  return String(managerUserId) + ":" + String(storeId);
}

async function assertStoreAccess(user, storeId, connection) {
  const role = roleOf(user);
  if (role === "admin") return;
  const ids = accessibleStoreIds(user);
  if (hasAllBranchAccess(user) || ids.includes(Number(storeId))) return;
  throw httpError(404, "Branch assignment issue not found.");
}

async function notifyAuthorizedReviewers(connection, caseId, storeId) {
  const [recipientRows] = await connection.execute(
    `SELECT DISTINCT users.id
     FROM users
     JOIN roles ON roles.id = users.role_id
     LEFT JOIN user_stores ON user_stores.user_id = users.id AND user_stores.store_id = ?
     WHERE users.is_active = 1
       AND users.is_activated = 1
       AND LOWER(roles.name) IN ('owner', 'admin')
       AND (
         LOWER(roles.name) = 'admin'
         OR users.available_all_stores = 1
         OR user_stores.store_id = ?
       )`,
    [storeId, storeId]
  );
  if (!recipientRows.length) return;

  const dedupeKey = "branch-assignment-mismatch:" + String(caseId);
  await connection.execute(
    `INSERT IGNORE INTO notifications
       (type, severity, module, title, message, source_type, source_id, store_id, metadata_json, dedupe_key)
     VALUES (?, 'warning', 'system', ?, ?, ?, ?, ?, JSON_OBJECT(), ?)`,
    [
      "branch_assignment.mismatch",
      "Branch assignment issue",
      "A branch assignment review is required.",
      "branch_assignment_mismatch",
      String(caseId),
      storeId,
      dedupeKey
    ]
  );
  const [notificationRows] = await connection.execute(
    "SELECT id FROM notifications WHERE dedupe_key = ? LIMIT 1",
    [dedupeKey]
  );
  if (!notificationRows.length) throw new Error("Branch assignment alert was not persisted.");
  const notificationId = Number(notificationRows[0].id);
  await connection.query(
    "INSERT IGNORE INTO notification_recipients (notification_id, user_id) VALUES ?",
    [recipientRows.map(function (row) { return [notificationId, Number(row.id)]; })]
  );
}

async function recordBranchAssignmentMismatch(user, storeId, hasUserStoreAssignment, storeManagerId) {
  const managerUserId = userId(user);
  const branchId = Number(storeId);
  if (roleOf(user) !== "manager" || !managerUserId || !Number.isInteger(branchId) || branchId <= 0) {
    throw new Error("Invalid Manager branch assignment mismatch context.");
  }
  if (Boolean(hasUserStoreAssignment) === (Number(storeManagerId || 0) === managerUserId)) {
    throw new Error("Branch assignment mismatch recorder received consistent assignment state.");
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [result] = await connection.execute(
      `INSERT INTO branch_assignment_mismatch_cases
         (store_id, manager_user_id, status, active_dedupe_key,
          first_has_user_store_assignment, last_has_user_store_assignment,
          first_store_manager_id, last_store_manager_id,
          first_observed_at, last_observed_at, occurrence_count)
       VALUES (?, ?, 'open', ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 1)
       ON DUPLICATE KEY UPDATE
         id = LAST_INSERT_ID(id),
         last_has_user_store_assignment = VALUES(last_has_user_store_assignment),
         last_store_manager_id = VALUES(last_store_manager_id),
         last_observed_at = CURRENT_TIMESTAMP,
         occurrence_count = occurrence_count + 1,
         updated_at = CURRENT_TIMESTAMP`,
      [
        branchId,
        managerUserId,
        caseKey(managerUserId, branchId),
        hasUserStoreAssignment ? 1 : 0,
        hasUserStoreAssignment ? 1 : 0,
        Number(storeManagerId || 0) || null,
        Number(storeManagerId || 0) || null
      ]
    );
    const caseId = Number(result.insertId || 0);
    if (!caseId) throw new Error("Branch assignment mismatch case ID was not returned.");
    if (Number(result.affectedRows) === 1) {
      await notifyAuthorizedReviewers(connection, caseId, branchId);
    }
    await connection.commit();
    return { caseId, created: Number(result.affectedRows) === 1 };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

function caseFromRow(row) {
  return {
    id: Number(row.id),
    storeId: Number(row.store_id),
    storeName: row.store_name || "",
    managerUserId: Number(row.manager_user_id),
    managerName: row.manager_name || "",
    status: row.status,
    firstHasUserStoreAssignment: Boolean(row.first_has_user_store_assignment),
    lastHasUserStoreAssignment: Boolean(row.last_has_user_store_assignment),
    firstStoreManagerId: row.first_store_manager_id === null ? null : Number(row.first_store_manager_id),
    lastStoreManagerId: row.last_store_manager_id === null ? null : Number(row.last_store_manager_id),
    firstObservedAt: row.first_observed_at,
    lastObservedAt: row.last_observed_at,
    occurrenceCount: Number(row.occurrence_count),
    lastReviewedByUserId: row.last_reviewed_by_user_id === null ? null : Number(row.last_reviewed_by_user_id),
    lastReviewedAt: row.last_reviewed_at,
    resolutionAction: row.resolution_action,
    resolvedByUserId: row.resolved_by_user_id === null ? null : Number(row.resolved_by_user_id),
    resolvedAt: row.resolved_at
  };
}

function ownerStorePredicate(user, alias, params) {
  if (hasAllBranchAccess(user)) return "";
  const storeIds = accessibleStoreIds(user);
  if (!storeIds.length) return " AND 1 = 0";
  params.push(...storeIds);
  return " AND " + alias + ".store_id IN (" + storeIds.map(function () { return "?"; }).join(", ") + ")";
}

async function listBranchAssignmentMismatchCases(user, options) {
  const reviewer = requireReviewer(user);
  const settings = options || {};
  const status = String(settings.status || "").trim().toLowerCase();
  const allowedStatuses = ["open", "reviewed", "resolved"];
  const limitValue = Number(settings.limit || 50);
  const limit = Number.isInteger(limitValue) ? Math.max(1, Math.min(100, limitValue)) : 50;
  const params = [];
  let scope = "";
  if (reviewer.role === "owner") scope = ownerStorePredicate(user, "cases", params);
  let statusClause = "";
  if (allowedStatuses.includes(status)) {
    statusClause = " AND cases.status = ?";
    params.push(status);
  }
  params.push(limit);
  const [rows] = await pool.execute(
    `SELECT cases.*, stores.name AS store_name, users.full_name AS manager_name
     FROM branch_assignment_mismatch_cases AS cases
     JOIN stores ON stores.id = cases.store_id
     JOIN users ON users.id = cases.manager_user_id
     WHERE 1 = 1 ${scope} ${statusClause}
     ORDER BY CASE cases.status WHEN 'open' THEN 0 WHEN 'reviewed' THEN 1 ELSE 2 END,
              cases.last_observed_at DESC, cases.id DESC
     LIMIT ?`,
    params
  );
  return { cases: rows.map(caseFromRow) };
}

async function getCaseForReviewer(connection, user, caseId, lock) {
  const reviewer = requireReviewer(user);
  const id = Number(caseId);
  if (!Number.isInteger(id) || id <= 0) throw httpError(400, "Valid branch assignment issue is required.");
  const [rows] = await connection.execute(
    `SELECT cases.*, stores.name AS store_name, users.full_name AS manager_name
     FROM branch_assignment_mismatch_cases AS cases
     JOIN stores ON stores.id = cases.store_id
     JOIN users ON users.id = cases.manager_user_id
     WHERE cases.id = ?
     LIMIT 1 ${lock ? "FOR UPDATE" : ""}`,
    [id]
  );
  if (!rows.length) throw httpError(404, "Branch assignment issue not found.");
  await assertStoreAccess(user, rows[0].store_id, connection);
  return { reviewer, row: rows[0] };
}

async function getBranchAssignmentMismatchCase(user, caseId) {
  const connection = await pool.getConnection();
  try {
    const { row } = await getCaseForReviewer(connection, user, caseId, false);
    const [events] = await connection.execute(
      `SELECT id, actor_user_id, actor_name, actor_role, action, resolution_action, reason, created_at
       FROM branch_assignment_mismatch_events
       WHERE case_id = ?
       ORDER BY created_at ASC, id ASC`,
      [Number(row.id)]
    );
    return {
      case: caseFromRow(row),
      events: events.map(function (event) {
        return {
          id: Number(event.id),
          actorUserId: event.actor_user_id === null ? null : Number(event.actor_user_id),
          actorName: event.actor_name,
          actorRole: event.actor_role,
          action: event.action,
          resolutionAction: event.resolution_action,
          reason: event.reason,
          createdAt: event.created_at
        };
      })
    };
  } finally {
    connection.release();
  }
}

function actorName(user) {
  return String(user.fullName || user.full_name || user.username || "Authorized reviewer").trim().slice(0, 150);
}

async function reviewBranchAssignmentMismatchCase(user, caseId, reasonInput) {
  const reviewer = requireReviewer(user);
  const reason = cleanReason(reasonInput);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const { row } = await getCaseForReviewer(connection, user, caseId, true);
    if (row.status === "resolved") throw httpError(409, "Resolved branch assignment issues are read-only.");
    await connection.execute(
      `UPDATE branch_assignment_mismatch_cases
       SET status = 'reviewed', last_reviewed_by_user_id = ?, last_reviewed_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [reviewer.id, Number(row.id)]
    );
    await connection.execute(
      `INSERT INTO branch_assignment_mismatch_events
         (case_id, actor_user_id, actor_name, actor_role, action, reason)
       VALUES (?, ?, ?, ?, 'reviewed', ?)`,
      [Number(row.id), reviewer.id, actorName(user), reviewer.role, reason]
    );
    await connection.commit();
    return { message: "Branch assignment issue review recorded." };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function resolveBranchAssignmentMismatchCase(user, caseId, actionInput, reasonInput) {
  const reviewer = requireReviewer(user);
  const action = assertResolutionAction(actionInput);
  const reason = cleanReason(reasonInput);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const { row } = await getCaseForReviewer(connection, user, caseId, true);
    if (row.status === "resolved") throw httpError(409, "Branch assignment issue is already resolved.");
    if (action === "assignment_corrected") {
      const [assignments] = await connection.execute(
        `SELECT 1
         FROM user_stores
         JOIN stores ON stores.id = user_stores.store_id
         WHERE user_stores.user_id = ?
           AND user_stores.store_id = ?
           AND stores.manager_id = ?
         LIMIT 1`,
        [Number(row.manager_user_id), Number(row.store_id), Number(row.manager_user_id)]
      );
      if (!assignments.length) {
        throw httpError(409, "The branch assignment must be corrected before resolving this issue as corrected.");
      }
    }
    await connection.execute(
      `UPDATE branch_assignment_mismatch_cases
       SET status = 'resolved', active_dedupe_key = NULL, resolution_action = ?,
           resolved_by_user_id = ?, resolved_at = CURRENT_TIMESTAMP,
           last_reviewed_by_user_id = ?, last_reviewed_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [action, reviewer.id, reviewer.id, Number(row.id)]
    );
    await connection.execute(
      `INSERT INTO branch_assignment_mismatch_events
         (case_id, actor_user_id, actor_name, actor_role, action, resolution_action, reason)
       VALUES (?, ?, ?, ?, 'resolved', ?, ?)`,
      [Number(row.id), reviewer.id, actorName(user), reviewer.role, action, reason]
    );
    await connection.commit();
    return { message: "Branch assignment issue resolved." };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

module.exports = {
  getBranchAssignmentMismatchCase,
  listBranchAssignmentMismatchCases,
  recordBranchAssignmentMismatch,
  resolveBranchAssignmentMismatchCase,
  reviewBranchAssignmentMismatchCase
};
