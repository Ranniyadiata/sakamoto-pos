function hasAllBranchAccess(user) {
  const role = String(user?.role || "").toLowerCase();
  if (role === "admin") return true;
  return [
    user?.availableAllStores,
    user?.available_all_stores,
    user?.allBranchAccess,
    user?.all_branch_access
  ].some(function (grant) {
    return grant === true || grant === 1 || String(grant || "").toLowerCase() === "true" || String(grant || "") === "1";
  });
}

function isRestrictedUser(user) {
  return !hasAllBranchAccess(user);
}

function accessibleStoreIds(user) {
  if (hasAllBranchAccess(user)) return [];
  return assignedStoreIds(user);
}

function assignedStoreIds(user) {
  const rawIds = []
    .concat(user?.assignedStoreIds || [])
    .concat(user?.assigned_store_ids || [])
    .concat(user?.accessibleBranches || [])
    .concat(user?.accessible_branches || [])
    .concat(user?.storeIds || [])
    .concat(user?.store_ids || [])
    .concat(user?.branchIds || [])
    .concat(user?.branch_ids || [])
    .concat(user?.assignedBranches || [])
    .concat(user?.assigned_branches || [])
    .concat([user?.activeBranchId, user?.active_branch_id, user?.branchId, user?.branch_id, user?.storeId, user?.store_id]);
  return rawIds.reduce(function (ids, value) {
    const branchId = value && typeof value === "object"
      ? value.id || value.storeId || value.store_id || value.branchId || value.branch_id
      : value;
    const parsedIds = Array.isArray(branchId) ? branchId : String(branchId || "").split(",");
    parsedIds.forEach(function (id) {
      const number = Number(id);
      if (Number.isInteger(number) && number > 0 && !ids.includes(number)) ids.push(number);
    });
    return ids;
  }, []);
}

function noStoreAccess(user) {
  return isRestrictedUser(user) && !accessibleStoreIds(user).length;
}

module.exports = {
  accessibleStoreIds,
  assignedStoreIds,
  hasAllBranchAccess,
  isRestrictedUser,
  noStoreAccess
};
