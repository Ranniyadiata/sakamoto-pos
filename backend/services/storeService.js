const pool = require("../config/database");
const { ensureStoresTable } = require("./databaseSchemaService");
const { nullableText } = require("../utils/dataHelpers");
const { httpError } = require("../utils/httpError");
const { accessibleStoreIds, hasAllBranchAccess, noStoreAccess } = require("../utils/storeAccess");
const { recordBranchAssignmentMismatch } = require("./branchAssignmentMismatchService");

function normalizeStore(body) {
  const managerId = Number(body.managerId || body.manager_id || 0);
  const statusValue = String(body.status || body.branchStatus || body.branch_status || "").trim().toLowerCase();
  return {
    name: nullableText(body.name),
    address: nullableText(body.address),
    city: nullableText(body.city),
    province: nullableText(body.province),
    postalCode: nullableText(Object.prototype.hasOwnProperty.call(body, "postalCode") ? body.postalCode : body.postal_code),
    contactNumber: nullableText(Object.prototype.hasOwnProperty.call(body, "contactNumber") ? body.contactNumber : body.contact_number),
    country: nullableText(Object.prototype.hasOwnProperty.call(body, "country") ? body.country : "Philippines"),
    description: nullableText(body.description),
    managerId: Number.isInteger(managerId) && managerId > 0 ? managerId : null,
    isActive: statusValue ? statusValue !== "inactive" : body.isActive !== false && body.is_active !== false
  };
}

function validateStore(store) {
  if (!store.name) throw httpError(400, "Branch name is required.");
  if (["all stores", "all branches"].includes(store.name.trim().toLowerCase())) {
    throw httpError(400, "All Branches is a filter option, not a branch name.");
  }
  if (!store.address) throw httpError(400, "Address is required.");
  if (!store.city) throw httpError(400, "City is required.");
  if (!store.province) throw httpError(400, "Province is required.");
  if (!store.postalCode) throw httpError(400, "Postal code is required.");
  if (!store.contactNumber) throw httpError(400, "Branch contact number is required.");
  if (!store.country) throw httpError(400, "Country is required.");
}

function mapStoreRow(row) {
  return {
    id: row.id,
    name: row.name,
    address: row.address,
    city: row.city,
    province: row.province,
    postalCode: row.postal_code,
    contactNumber: row.contact_number || "",
    contact_number: row.contact_number || "",
    country: row.country,
    description: row.description,
    managerId: row.manager_id || null,
    manager_id: row.manager_id || null,
    managerName: row.manager_name || "",
    manager_name: row.manager_name || "",
    isActive: Boolean(row.is_active),
    is_active: Boolean(row.is_active),
    status: Number(row.is_active) ? "Active" : "Deactivated",
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function userRole(user) {
  return String(user?.role || "").trim().toLowerCase();
}

function isManagerUser(user) {
  return userRole(user) === "manager";
}

function isOwnerUser(user) {
  return userRole(user) === "owner";
}

function canManageStore(user, storeId) {
  if (hasAllBranchAccess(user)) return true;
  return accessibleStoreIds(user).some(function (id) { return Number(id) === Number(storeId); });
}

function managerAssignmentError(user, storeId, managerId, hasUserStoreAssignment) {
  const managerUserId = Number(user && user.id || 0);
  const managerIdMatches = Number(managerId || 0) === managerUserId;
  const assignmentMismatch = hasUserStoreAssignment !== managerIdMatches;
  const error = httpError(403, "You do not have permission to manage this branch.");
  if (assignmentMismatch) {
    error.code = "BRANCH_ASSIGNMENT_MISMATCH";
    error.storeId = storeId;
    error.managerUserId = managerUserId;
    error.hasUserStoreAssignment = hasUserStoreAssignment;
    error.storeManagerId = managerId || null;
  }
  return error;
}

async function assertManagerCanEditStore(user, storeId, store) {
  const managerUserId = Number(user && user.id || 0);
  if (!Number.isInteger(managerUserId) || managerUserId <= 0) {
    throw httpError(403, "You do not have permission to manage this branch.");
  }

  const [assignments] = await pool.execute(
    "SELECT store_id FROM user_stores WHERE user_id = ? AND store_id = ? LIMIT 1",
    [managerUserId, storeId]
  );
  const hasUserStoreAssignment = assignments.length > 0;
  const managerIdMatches = Number(store.manager_id || 0) === managerUserId;
  if (!hasUserStoreAssignment || !managerIdMatches) {
    if (hasUserStoreAssignment !== managerIdMatches) {
      await recordBranchAssignmentMismatch(user, storeId, hasUserStoreAssignment, store.manager_id);
    }
    throw managerAssignmentError(user, storeId, store.manager_id, hasUserStoreAssignment);
  }
}

const MANAGER_STORE_METADATA_FIELDS = new Set([
  "name",
  "address",
  "city",
  "province",
  "postalCode",
  "postal_code",
  "contactNumber",
  "contact_number",
  "country",
  "description"
]);

function validateManagerMetadataUpdate(body) {
  const fields = Object.keys(body || {});
  if (fields.some(function (field) { return !MANAGER_STORE_METADATA_FIELDS.has(field); })) {
    throw httpError(400, "Managers may update basic branch information only.");
  }
}

function uniquePositiveIds(values) {
  return Array.from(new Set((Array.isArray(values) ? values : [values]).map(function (value) {
    return Number(value);
  }).filter(function (value) {
    return Number.isInteger(value) && value > 0;
  })));
}

const STORE_DEPENDENCY_CHECKS = [
  { table: "cashier_transactions", column: "store_id", label: "sales records" },
  { table: "product_store_inventory", column: "store_id", label: "inventory data" },
  { table: "product_stores", column: "store_id", label: "product branch assignments" },
  { table: "inventory_history", column: "store_id", label: "inventory history" },
  { table: "stock_adjustments", column: "store_id", label: "stock adjustments" },
  { table: "inventory_counts", column: "store_id", label: "inventory counts" },
  { table: "purchase_orders", column: "store_id", label: "purchase orders" },
  { table: "transfer_orders", columns: ["source_store_id", "destination_store_id"], label: "transfer records" },
  { table: "customer_loyalty_ledger_live", column: "store_id", label: "loyalty transactions" },
  { table: "customer_loyalty_adjustment_audit_live", column: "store_id", label: "loyalty audit records" },
  { table: "customer_reward_claims_live", column: "claimed_store_id", label: "reward claim records" },
  { table: "user_stores", column: "store_id", label: "employee branch assignments" },
  { table: "notifications", column: "store_id", label: "notifications" },
  { table: "pos_auth_audit", column: "store_id", label: "authorization audit records" },
  { table: "pos_void_item_audit", column: "store_id", label: "voided item audit records" },
  { table: "pos_void_sale_audit", column: "store_id", label: "voided sale audit records" },
  { table: "cashier_lock_audit", column: "store_id", label: "cashier lock audit records" },
  { table: "cashier_switch_audit", column: "store_id", label: "cashier switch audit records" },
  { table: "receipt_reprint_audit", column: "store_id", label: "receipt reprint audit records" },
  { table: "refund_audit", column: "store_id", label: "refund audit records" },
  { table: "redeem_items", column: "store_id", label: "redeemable item records" },
  { table: "discount_stores", column: "store_id", label: "discount branch assignments" }
];

async function tableExists(connection, tableName) {
  const [rows] = await connection.execute(
    "SELECT 1 FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ? LIMIT 1",
    [tableName]
  );
  return Boolean(rows.length);
}

async function dependencyCount(connection, check, storeIds) {
  if (!(await tableExists(connection, check.table))) return 0;
  if (check.columns && check.columns.length) {
    const where = check.columns.map(function () {
      return "?? IN (?)";
    }).join(" OR ");
    const params = [];
    check.columns.forEach(function (column) {
      params.push(column, storeIds);
    });
    const [rows] = await connection.query("SELECT COUNT(*) AS count FROM ?? WHERE " + where, [check.table].concat(params));
    return Number(rows[0] && rows[0].count || 0);
  }
  const [rows] = await connection.query("SELECT COUNT(*) AS count FROM ?? WHERE ?? IN (?)", [check.table, check.column, storeIds]);
  return Number(rows[0] && rows[0].count || 0);
}

function dependencyMessage(storeIds, dependencies) {
  const labels = dependencies.map(function (dependency) {
    return dependency.label;
  });
  const prefix = storeIds.length === 1 ? "This branch cannot be deleted" : "The selected branches cannot be deleted";
  if (!labels.length) return prefix + " because related records exist.";
  if (labels.length === 1) return prefix + " because it still contains " + labels[0] + ".";
  return prefix + " because it still contains " + labels.slice(0, -1).join(", ") + " and " + labels[labels.length - 1] + ".";
}

async function validateStoresCanBeDeleted(connection, storeIds) {
  const [rows] = await connection.query("SELECT id FROM stores WHERE id IN (?)", [storeIds]);
  if (rows.length !== storeIds.length) throw httpError(404, "One or more selected branches were not found.");

  const dependencies = [];
  for (const check of STORE_DEPENDENCY_CHECKS) {
    const count = await dependencyCount(connection, check, storeIds);
    if (count > 0) dependencies.push({ label: check.label, count });
  }
  if (dependencies.length) {
    throw httpError(409, dependencyMessage(storeIds, dependencies));
  }
}

async function getStoreRowById(storeId) {
  const [rows] = await pool.execute(
    `SELECT stores.id, stores.name, stores.address, stores.city, stores.province, stores.postal_code,
            stores.contact_number,
            stores.country, stores.description, stores.manager_id, stores.is_active, stores.created_at,
            stores.updated_at, users.full_name AS manager_name
     FROM stores
     LEFT JOIN users ON users.id = stores.manager_id
     WHERE stores.id = ?
     LIMIT 1`,
    [storeId]
  );
  return rows[0] || null;
}

async function listStores(user, options) {
  await ensureStoresTable();
  const settings = options || {};
  const includeInactive = Boolean(settings.includeInactive);
  if (noStoreAccess(user)) return [];
  const storeIds = accessibleStoreIds(user);
  const filter = storeIds.length ? " AND stores.id IN (?)" : "";
  const activeFilter = includeInactive ? "" : " AND stores.is_active = 1";
  const dateFilters = [];
  const dateParams = [];
  const startDate = String(settings.startDate || settings.start_date || "").trim();
  const endDate = String(settings.endDate || settings.end_date || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(startDate)) { dateFilters.push("DATE(stores.created_at) >= ?"); dateParams.push(startDate); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(endDate)) { dateFilters.push("DATE(stores.created_at) <= ?"); dateParams.push(endDate); }
  const dateFilter = dateFilters.length ? " AND " + dateFilters.join(" AND ") : "";
  const [rows] = await pool.query(
    `SELECT stores.id, stores.name, stores.address, stores.city, stores.province, stores.postal_code,
            stores.contact_number,
            stores.country, stores.description, stores.manager_id, stores.is_active, stores.created_at,
            stores.updated_at, users.full_name AS manager_name
     FROM stores
     LEFT JOIN users ON users.id = stores.manager_id
     WHERE LOWER(TRIM(stores.name)) NOT IN ('all stores', 'all branches')
     ${activeFilter}
     ${filter}
     ${dateFilter}
     ORDER BY stores.updated_at DESC, stores.id DESC`
    ,
    (storeIds.length ? [storeIds] : []).concat(dateParams)
  );
  return rows.map(mapStoreRow);
}

async function listTransferRequestSourceBranches(user) {
  const role = userRole(user);
  if (!["owner", "manager"].includes(role)) {
    throw httpError(403, "This account cannot request transfer inventory.");
  }
  if (!hasAllBranchAccess(user) && !accessibleStoreIds(user).length) {
    throw httpError(403, "A requesting branch assignment is required to request inventory.");
  }
  await ensureStoresTable();
  const [rows] = await pool.query(
    `SELECT id, name
     FROM stores
     WHERE is_active = 1 AND LOWER(TRIM(name)) NOT IN ('all stores', 'all branches')
     ORDER BY name ASC, id ASC`
  );
  return rows.map(function (row) {
    return { id: row.id, name: row.name };
  });
}

async function validateManager(managerId) {
  if (!managerId) return;
  const [rows] = await pool.execute(
    `SELECT users.id
     FROM users
     JOIN roles ON roles.id = users.role_id
     WHERE users.id = ? AND users.is_active = 1 AND roles.name = 'manager'
     LIMIT 1`,
    [managerId]
  );
  if (!rows.length) throw httpError(400, "Selected branch manager was not found.");
}

async function saveStore(body, user) {
  await ensureStoresTable();
  if (isManagerUser(user)) throw httpError(403, "Managers cannot add new branches.");
  const store = normalizeStore(body || {});
  validateStore(store);
  await validateManager(store.managerId);
  const [result] = await pool.execute(
    `INSERT INTO stores (name, address, city, province, postal_code, contact_number, country, description, manager_id, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
      address = VALUES(address),
      city = VALUES(city),
      province = VALUES(province),
      postal_code = VALUES(postal_code),
      contact_number = VALUES(contact_number),
      country = VALUES(country),
      description = VALUES(description),
      manager_id = VALUES(manager_id),
      is_active = VALUES(is_active),
      updated_at = CURRENT_TIMESTAMP`,
    [store.name, store.address, store.city, store.province, store.postalCode, store.contactNumber, store.country, store.description, store.managerId, store.isActive ? 1 : 0]
  );
  const [rows] = await pool.execute(
    `SELECT stores.id, stores.name, stores.address, stores.city, stores.province, stores.postal_code,
            stores.contact_number,
            stores.country, stores.description, stores.manager_id, stores.is_active, stores.created_at,
            stores.updated_at, users.full_name AS manager_name
     FROM stores
     LEFT JOIN users ON users.id = stores.manager_id
     WHERE stores.name = ?
     LIMIT 1`,
    [store.name]
  );
  return {
    id: rows[0]?.id || result.insertId || null,
    store: rows[0] ? mapStoreRow(rows[0]) : null,
    message: "Branch saved."
  };
}

async function updateStore(id, body, user) {
  await ensureStoresTable();
  const storeId = Number(id);
  if (!Number.isInteger(storeId) || storeId <= 0) throw httpError(400, "Valid branch ID is required.");
  const existing = await getStoreRowById(storeId);
  if (!existing) throw httpError(404, "Branch not found.");
  const manager = isManagerUser(user);
  if (manager) {
    await assertManagerCanEditStore(user, storeId, existing);
    validateManagerMetadataUpdate(body);
  } else if (!canManageStore(user, storeId)) {
    throw httpError(403, "You do not have permission to manage this branch.");
  }
  const store = normalizeStore(body || {});
  if (manager) {
    store.managerId = existing.manager_id || null;
    store.isActive = Boolean(existing.is_active);
  } else if (!Object.prototype.hasOwnProperty.call(body || {}, "managerId") &&
    !Object.prototype.hasOwnProperty.call(body || {}, "manager_id")) {
    store.managerId = existing.manager_id || null;
  }
  validateStore(store);
  if (!manager) await validateManager(store.managerId);
  try {
    let result;
    if (manager) {
      const [updateResult] = await pool.execute(
        `UPDATE stores
         SET name = ?, address = ?, city = ?, province = ?, postal_code = ?, country = ?, description = ?,
             contact_number = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND manager_id = ?
           AND EXISTS (
             SELECT 1 FROM user_stores
             WHERE user_stores.user_id = ? AND user_stores.store_id = stores.id
           )`,
        [
          store.name, store.address, store.city, store.province, store.postalCode,
          store.country, store.description, store.contactNumber, storeId,
          Number(user.id), Number(user.id)
        ]
      );
      result = updateResult;
      if (!result.affectedRows) {
        const currentStore = await getStoreRowById(storeId);
        if (!currentStore) throw httpError(404, "Branch not found.");
        await assertManagerCanEditStore(user, storeId, currentStore);
      }
    } else {
      const [updateResult] = await pool.execute(
        `UPDATE stores
         SET name = ?, address = ?, city = ?, province = ?, postal_code = ?, country = ?, description = ?,
             contact_number = ?,
             manager_id = ?, is_active = ?,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [store.name, store.address, store.city, store.province, store.postalCode, store.country, store.description, store.contactNumber, store.managerId, store.isActive ? 1 : 0, storeId]
      );
      result = updateResult;
      if (!result.affectedRows) throw httpError(404, "Branch not found.");
    }
    const updatedStore = await getStoreRowById(storeId);
    if (!updatedStore) throw httpError(404, "Branch not found.");
    return { id: storeId, store: mapStoreRow(updatedStore), message: "Branch updated." };
  } catch (error) {
    if (error && error.code === "ER_DUP_ENTRY") throw httpError(409, "A branch with that name already exists.");
    throw error;
  }
}

async function deleteStores(ids, user) {
  await ensureStoresTable();
  if (!isOwnerUser(user)) throw httpError(403, "Only owner users can permanently delete branches.");
  const storeIds = uniquePositiveIds(ids);
  if (!storeIds.length) throw httpError(400, "Select at least one branch to delete.");
  if (noStoreAccess(user) || (!hasAllBranchAccess(user) && storeIds.some(function (storeId) {
    return !accessibleStoreIds(user).includes(storeId);
  }))) {
    throw httpError(403, "You do not have permission to manage one or more selected branches.");
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await validateStoresCanBeDeleted(connection, storeIds);
    const [result] = await connection.query("DELETE FROM stores WHERE id IN (?)", [storeIds]);
    await connection.commit();
    return {
      deletedCount: result.affectedRows || 0,
      deleted_count: result.affectedRows || 0,
      message: (result.affectedRows || 0) + " branch" + ((result.affectedRows || 0) === 1 ? "" : "es") + " deleted successfully."
    };
  } catch (error) {
    await connection.rollback();
    if (error && error.code === "ER_ROW_IS_REFERENCED_2") {
      throw httpError(409, "This branch cannot be deleted because related records still reference it.");
    }
    throw error;
  } finally {
    connection.release();
  }
}

async function deleteStore(id, user) {
  const result = await deleteStores([id], user);
  return {
    deletedCount: result.deletedCount,
    deleted_count: result.deleted_count,
    message: result.deletedCount === 1 ? "Branch deleted successfully." : result.message
  };
}

module.exports = {
  deleteStore,
  deleteStores,
  listStores,
  listTransferRequestSourceBranches,
  saveStore,
  updateStore
};
