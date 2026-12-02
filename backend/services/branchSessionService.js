const { executeRows, queryRows } = require("../utils/databaseTimeout");

function positiveId(value) {
  const number = Number(value || 0);
  return Number.isInteger(number) && number > 0 ? number : null;
}

function text(value) {
  return String(value || "").trim();
}

function splitIds(value) {
  if (Array.isArray(value)) return value.map(Number).filter(function (id) {
    return Number.isInteger(id) && id > 0;
  });
  return String(value || "").split(",").map(Number).filter(function (id) {
    return Number.isInteger(id) && id > 0;
  });
}

function splitNames(value) {
  if (Array.isArray(value)) return value.map(text).filter(Boolean);
  return String(value || "").split("||").map(text).filter(Boolean);
}

function uniqueBranches(branches) {
  const seen = new Set();
  return (branches || []).filter(function (branch) {
    const id = positiveId(branch && branch.id);
    if (!id || seen.has(id)) return false;
    seen.add(id);
    branch.id = id;
    branch.name = text(branch.name) || "Branch " + id;
    return true;
  });
}

async function branchesForUserRow(row) {
  const hasAllStores = Boolean(row && (
    Number(row.available_all_stores) ||
    String(row.role || "").toLowerCase() === "admin"
  ));
  if (hasAllStores) {
    return listActiveBranches();
  }

  const ids = splitIds(row && row.store_ids);
  if (!ids.length) return [];
  const rows = await queryRows(
    "SELECT id, name FROM stores WHERE id IN (?) AND is_active = 1 ORDER BY name ASC, id ASC",
    [ids],
    { label: "session branch lookup" }
  );
  return uniqueBranches(rows.map(function (branch) {
    return { id: branch.id, name: branch.name };
  }));
}

async function listActiveBranches() {
  const rows = await executeRows(
    "SELECT id, name FROM stores WHERE is_active = 1 ORDER BY name ASC, id ASC",
    [],
    { label: "active branch list lookup" }
  );
  return rows.map(function (row) {
    return { id: Number(row.id), name: row.name || "Branch " + row.id };
  });
}

function branchById(branches, branchId) {
  const id = positiveId(branchId);
  if (!id) return null;
  return (branches || []).find(function (branch) {
    return Number(branch.id) === id;
  }) || null;
}

function activeBranchForSession(session, branches) {
  const selected = branchById(branches, session && session.activeBranchId);
  if (selected) return selected;
  return branches && branches.length === 1 ? branches[0] : null;
}

function applyBranchContext(user, branches, activeBranch) {
  const assignedBranches = uniqueBranches((branches || []).map(function (branch) {
    return { id: branch.id, name: branch.name };
  }));
  const storeIds = assignedBranches.map(function (branch) { return branch.id; });
  const storeNames = assignedBranches.map(function (branch) { return branch.name; });
  const branch = activeBranch || null;
  const requiresBranchSelection = String(user && user.role || "").toLowerCase() === "cashier" &&
    assignedBranches.length > 1 &&
    !branch;

  return Object.assign({}, user, {
    assignedBranches,
    assigned_branches: assignedBranches,
    storeIds,
    store_ids: storeIds,
    storeNames,
    store_names: storeNames,
    accessibleBranches: storeIds,
    accessible_branches: storeIds,
    accessibleBranchNames: storeNames,
    accessible_branch_names: storeNames,
    activeBranchId: branch ? branch.id : null,
    active_branch_id: branch ? branch.id : null,
    activeBranchName: branch ? branch.name : null,
    active_branch_name: branch ? branch.name : null,
    branchId: branch ? branch.id : null,
    branch_id: branch ? branch.id : null,
    storeId: branch ? branch.id : null,
    store_id: branch ? branch.id : null,
    branchName: branch ? branch.name : null,
    branch_name: branch ? branch.name : null,
    storeName: branch ? branch.name : null,
    store_name: branch ? branch.name : null,
    requiresBranchSelection,
    requires_branch_selection: requiresBranchSelection,
    branchSelectionRequired: requiresBranchSelection,
    branch_selection_required: requiresBranchSelection
  });
}

function publicBranchList(user) {
  return (user && (user.assignedBranches || user.assigned_branches) || []).map(function (branch) {
    return { id: Number(branch.id), name: branch.name || "Branch " + branch.id };
  });
}

module.exports = {
  activeBranchForSession,
  applyBranchContext,
  branchById,
  branchesForUserRow,
  listActiveBranches,
  positiveId,
  publicBranchList
};
