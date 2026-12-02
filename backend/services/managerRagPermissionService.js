const pool = require("../config/database");

const MANAGER_PERMISSION_GROUPS = Object.freeze([
  "reports",
  "product",
  "inventory",
  "cashierList",
  "store",
  "customers",
  "notifications"
]);

let permissionTablePromise = null;

async function ensurePermissionTable(database) {
  const db = database || pool;
  if (db !== pool) return createPermissionTable(db);
  if (!permissionTablePromise) {
    permissionTablePromise = createPermissionTable(db).catch(function (error) {
      permissionTablePromise = null;
      throw error;
    });
  }
  return permissionTablePromise;
}

async function createPermissionTable(database) {
  await database.execute(
    `CREATE TABLE IF NOT EXISTS manager_rag_page_permissions (
      manager_user_id INT UNSIGNED NOT NULL,
      permission_key VARCHAR(32) NOT NULL,
      is_allowed TINYINT(1) NOT NULL DEFAULT 1,
      updated_by_user_id INT UNSIGNED DEFAULT NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (manager_user_id, permission_key),
      CONSTRAINT fk_manager_rag_permission_user FOREIGN KEY (manager_user_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_manager_rag_permission_actor FOREIGN KEY (updated_by_user_id) REFERENCES users(id) ON DELETE SET NULL
    )`
  );
}

function createManagerRagPermissionResolver(options) {
  const database = options && options.pool || pool;
  const ensure = options && options.ensurePermissionTable || ensurePermissionTable;
  return async function resolveManagerPermissions(user) {
    if (!user || String(user.role || "").toLowerCase() !== "manager") {
      const error = new Error("Manager access is required.");
      error.status = 403;
      error.publicMessage = error.message;
      throw error;
    }
    const userId = Number(user.id);
    if (!Number.isInteger(userId) || userId <= 0) {
      const error = new Error("Manager access could not be verified.");
      error.status = 403;
      error.publicMessage = error.message;
      throw error;
    }
    await ensure(database);
    const [rows] = await database.execute(
      "SELECT permission_key, is_allowed FROM manager_rag_page_permissions WHERE manager_user_id = ?",
      [userId]
    );
    // Match the Manager workspace's verified defaults. Explicit server-side rows
    // override them; browser localStorage and request-body permissions are ignored.
    const permissions = Object.fromEntries(MANAGER_PERMISSION_GROUPS.map((key) => [key, true]));
    for (const row of rows || []) {
      const key = String(row.permission_key || "");
      if (!MANAGER_PERMISSION_GROUPS.includes(key)) continue;
      permissions[key] = Number(row.is_allowed) === 1;
    }
    return Object.freeze(permissions);
  };
}

const resolveManagerPermissions = createManagerRagPermissionResolver();

module.exports = {
  MANAGER_PERMISSION_GROUPS,
  createManagerRagPermissionResolver,
  ensurePermissionTable,
  resolveManagerPermissions
};
