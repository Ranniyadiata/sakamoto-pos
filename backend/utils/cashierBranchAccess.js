const { hasAllBranchAccess } = require("./storeAccess");
const { httpError } = require("./httpError");

function positiveId(value) {
  const number = Number(value || 0);
  return Number.isInteger(number) && number > 0 ? number : null;
}

function assignedBranchIds(user) {
  const values = []
    .concat(user.assignedBranches || user.assigned_branches || [])
    .concat(user.assignedStoreIds || user.assigned_store_ids || [])
    .concat(user.accessibleBranches || user.accessible_branches || [])
    .concat(user.storeIds || user.store_ids || [])
    .concat(user.branchIds || user.branch_ids || []);

  return Array.from(new Set(values.reduce(function (ids, value) {
    const rawId = value && typeof value === "object"
      ? value.id || value.storeId || value.store_id || value.branchId || value.branch_id
      : value;
    String(rawId || "").split(",").forEach(function (entry) {
      const id = positiveId(entry);
      if (id) ids.push(id);
    });
    return ids;
  }, [])));
}

function resolveCashierBranchId(user, requestedBranchId) {
  const role = String(user && user.role || "").toLowerCase();
  if (role !== "cashier") {
    throw httpError(403, "This account is not a cashier.");
  }

  const activeBranchId = positiveId(
    user.activeBranchId || user.active_branch_id ||
    user.branchId || user.branch_id || user.storeId || user.store_id
  );
  if (!activeBranchId) {
    throw httpError(428, "Select a branch before using the cashier workspace.");
  }

  if (!hasAllBranchAccess(user) && !assignedBranchIds(user).includes(activeBranchId)) {
    throw httpError(403, "You are not assigned to this branch.");
  }

  const hasRequestedBranch = requestedBranchId !== undefined &&
    requestedBranchId !== null && String(requestedBranchId).trim() !== "";
  const requestedId = positiveId(requestedBranchId);
  if (hasRequestedBranch && !requestedId) {
    throw httpError(400, "A valid branch is required.");
  }
  if (requestedId && requestedId !== activeBranchId) {
    throw httpError(403, "This cashier cannot access another branch.");
  }

  return activeBranchId;
}

function cashierBranchScopedUser(user) {
  const branchId = resolveCashierBranchId(user);
  const assignedBranch = (user.assignedBranches || user.assigned_branches || []).find(function (branch) {
    return Number(branch && branch.id) === branchId;
  });
  const branch = assignedBranch || {
    id: branchId,
    name: user.activeBranchName || user.active_branch_name || user.branchName || user.branch_name || "Branch " + branchId
  };
  const branches = [{ id: branchId, name: branch.name }];

  return Object.assign({}, user, {
    availableAllStores: false,
    available_all_stores: false,
    allBranchAccess: false,
    all_branch_access: false,
    assignedBranches: branches,
    assigned_branches: branches,
    assignedStoreIds: [branchId],
    assigned_store_ids: [branchId],
    accessibleBranches: [branchId],
    accessible_branches: [branchId],
    branchIds: [branchId],
    branch_ids: [branchId],
    storeIds: [branchId],
    store_ids: [branchId],
    activeBranchId: branchId,
    active_branch_id: branchId,
    branchId,
    branch_id: branchId,
    storeId: branchId,
    store_id: branchId,
    requiresBranchSelection: false,
    requires_branch_selection: false,
    branchSelectionRequired: false,
    branch_selection_required: false
  });
}

function cashierBranchStockViewUser(user) {
  const activeBranchId = resolveCashierBranchId(user);
  return Object.assign({}, user, {
    activeBranchId,
    active_branch_id: activeBranchId,
    availableAllStores: true,
    available_all_stores: true,
    allBranchAccess: true,
    all_branch_access: true
  });
}

module.exports = {
  cashierBranchStockViewUser,
  cashierBranchScopedUser,
  resolveCashierBranchId
};
