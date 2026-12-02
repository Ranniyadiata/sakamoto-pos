const pool = require("../config/database");
const { httpError } = require("./httpError");

const DEACTIVATED_BRANCH_MESSAGE = "This branch has been deactivated. Please contact the system administrator.";

function positiveId(value) {
  const number = Number(value || 0);
  return Number.isInteger(number) && number > 0 ? number : null;
}

async function getBranchStatus(storeId, connection) {
  const id = positiveId(storeId);
  if (!id) return null;
  const db = connection || pool;
  const [rows] = await db.execute(
    "SELECT id, name, is_active FROM stores WHERE id = ? LIMIT 1",
    [id]
  );
  const row = rows[0];
  return row ? {
    id: Number(row.id),
    name: row.name || "",
    isActive: Boolean(row.is_active),
    is_active: Boolean(row.is_active)
  } : null;
}

async function assertActiveBranch(storeId, options) {
  const settings = options || {};
  const id = positiveId(storeId);
  if (!id) throw httpError(400, settings.missingMessage || "A valid branch is required.");
  const branch = await getBranchStatus(id, settings.connection);
  if (!branch) throw httpError(400, settings.notFoundMessage || "Selected branch was not found.");
  if (!branch.isActive) throw httpError(settings.status || 403, settings.message || DEACTIVATED_BRANCH_MESSAGE);
  return branch;
}

async function filterActiveBranchIds(storeIds, connection) {
  const ids = Array.from(new Set((storeIds || []).map(positiveId).filter(Boolean)));
  if (!ids.length) return [];
  const db = connection || pool;
  const [rows] = await db.query(
    "SELECT id FROM stores WHERE id IN (?) AND is_active = 1 ORDER BY name ASC, id ASC",
    [ids]
  );
  return rows.map(function (row) { return Number(row.id); }).filter(Boolean);
}

module.exports = {
  DEACTIVATED_BRANCH_MESSAGE,
  assertActiveBranch,
  filterActiveBranchIds,
  getBranchStatus
};
