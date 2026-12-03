const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const pool = require("../config/database");
const env = require("../config/env");
const { ensureEmployeeTables } = require("./databaseSchemaService");
const { sendEmployeeInvitationEmail } = require("./emailService");
const { nullablePositiveInteger, nullableText } = require("../utils/dataHelpers");
const { httpError } = require("../utils/httpError");
const { normalizePin } = require("./authorizationService");
const { accessibleStoreIds, hasAllBranchAccess } = require("../utils/storeAccess");

const ROLES = ["owner", "manager", "cashier"];
const INVITABLE_ROLES = ["owner", "manager", "cashier"];
const EMPLOYEE_ROLE_FILTER_SQL = "roles.name IN ('owner', 'manager', 'cashier')";

function mapEmployeeRow(row) {
  const storeIds = row.store_ids ? String(row.store_ids).split(",").map(Number).filter(Boolean) : [];
  const storeNames = row.store_names ? String(row.store_names).split("||").filter(Boolean) : [];
  const availableAllStores = Boolean(row.available_all_stores);

  return {
    id: Number(row.id),
    username: row.username || "",
    name: row.full_name || "",
    fullName: row.full_name || "",
    email: row.email || "",
    phone: row.phone || "",
    role: titleRole(row.role),
    storeAccess: availableAllStores ? "all" : "specific",
    availableAllStores,
    available_all_stores: availableAllStores,
    storeIds,
    store_ids: storeIds,
    stores: availableAllStores ? [] : storeNames,
    storeNames,
    store_names: storeNames,
    hasAuthorizationPin: Boolean(row.authorization_pin_hash),
    has_authorization_pin: Boolean(row.authorization_pin_hash),
    managerCanChangePin: Boolean(row.manager_can_change_pin),
    manager_can_change_pin: Boolean(row.manager_can_change_pin),
    isActive: Boolean(row.is_active),
    is_active: Boolean(row.is_active),
    isActivated: Boolean(row.is_activated),
    is_activated: Boolean(row.is_activated),
    status: row.is_active ? "Active" : "Inactive",
    activationStatus: row.is_activated ? "Activated" : "Pending Activation",
    activation_status: row.is_activated ? "Activated" : "Pending Activation",
    activationExpiresAt: row.activation_expires_at,
    createdBy: row.created_by || "",
    created_by: row.created_by || "",
    createdAt: row.created_at
  };
}

function titleRole(role) {
  const value = String(role || "").toLowerCase();
  if (value === "owner") return "Owner";
  if (value === "manager") return "Manager";
  if (value === "cashier") return "Cashier";
  return value || "Cashier";
}

function normalizeRole(role) {
  const value = String(role || "").trim().toLowerCase();
  return ROLES.includes(value) ? value : "";
}

function normalizeEmail(email) {
  return nullableText(email).toLowerCase();
}

function normalizeStoreIds(body) {
  const raw = Array.isArray(body.storeIds) ? body.storeIds
    : Array.isArray(body.store_ids) ? body.store_ids
      : Array.isArray(body.stores) ? body.stores
        : [];
  const seen = new Set();
  return raw.map(Number).filter(function (id) {
    if (!Number.isInteger(id) || id <= 0 || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

function normalizeEmployee(body) {
  const role = normalizeRole(body.role);
  const availableAllStores = Boolean(body.availableAllStores ?? body.available_all_stores ?? body.accessAllStores ?? body.access_all_stores);
  const authorizationPinRaw = body.authorizationPin ?? body.authorization_pin ?? body.pin ?? body.pinCode ?? body.pin_code ?? "";
  const confirmPinRaw = body.confirmAuthorizationPin ?? body.confirm_authorization_pin ?? body.confirmPin ?? body.confirm_pin ?? "";
  const authorizationPin = normalizePin(authorizationPinRaw);
  const confirmAuthorizationPin = normalizePin(confirmPinRaw);
  return {
    name: nullableText(body.name || body.fullName || body.full_name),
    email: normalizeEmail(body.email),
    phone: nullableText(body.phone),
    role,
    authorizationPin,
    confirmAuthorizationPin,
    authorizationPinProvided: String(authorizationPinRaw || confirmPinRaw || "").trim() !== "",
    managerCanChangePin: role === "manager" && Boolean(body.managerCanChangePin || body.manager_can_change_pin),
    availableAllStores,
    storeIds: normalizeStoreIds(body)
  };
}

function isManagerCashierContext(context) {
  return Boolean(context && context.managerCashierScope);
}

function employeeListOptionsForContext(context, options) {
  const listOptions = Object.assign({}, options || {});
  if (isManagerCashierContext(context)) {
    listOptions.user = context.user;
    listOptions.role = "cashier";
    listOptions.includeInactive = true;
    listOptions.managerCashierScope = true;
  }
  return listOptions;
}

function managerAllowedStoreIds(user) {
  return hasAllBranchAccess(user) ? null : accessibleStoreIds(user || {});
}

function applyManagerCashierRules(employee, context) {
  if (!isManagerCashierContext(context)) return;
  if (employee.role && employee.role !== "cashier") {
    throw httpError(403, "Managers can only create and manage cashier accounts.");
  }
  if (employee.availableAllStores) {
    throw httpError(403, "Managers must assign cashiers to specific authorized branches.");
  }

  employee.role = "cashier";
  employee.availableAllStores = false;
  employee.managerCanChangePin = false;
  employee.authorizationPin = "";
  employee.confirmAuthorizationPin = "";
  employee.authorizationPinProvided = false;

  const allowedIds = managerAllowedStoreIds(context.user);
  if (!allowedIds) return;
  if (!allowedIds.length) throw httpError(403, "No branch access is assigned to this manager account.");

  if (allowedIds.length === 1 && !employee.storeIds.length) {
    employee.storeIds = allowedIds.slice();
  }

  const forbiddenIds = employee.storeIds.filter(function (storeId) {
    return !allowedIds.includes(storeId);
  });
  if (forbiddenIds.length) {
    throw httpError(403, "You cannot assign cashiers to branches outside your access.");
  }
}

function creatorName(user) {
  return nullableText(user?.fullName || user?.full_name || user?.name || user?.username || user?.email) || "System";
}

function buildBaseUrl(req) {
  const configuredBaseUrl = env.appBaseUrl || env.appNetworkUrl;
  if (configuredBaseUrl && !/app\.sakamotopos\.com/i.test(configuredBaseUrl)) {
    return configuredBaseUrl.replace(/\/+$/, "");
  }
  if (env.appNetworkUrl) return env.appNetworkUrl.replace(/\/+$/, "");
  if (!req) return "http://" + (process.env.HOST || "0.0.0.0") + ":" + env.port;
  const protocol = req.headers["x-forwarded-proto"] || req.protocol || "http";
  const host = req.headers["x-forwarded-host"] || req.get("host") || ((process.env.HOST || "0.0.0.0") + ":" + env.port);
  return String(protocol).split(",")[0] + "://" + String(host).split(",")[0];
}

function activationLinkFor(req, token) {
  return buildBaseUrl(req) + "/activate-account?token=" + encodeURIComponent(token);
}

async function recordEmployeeAudit(connection, userId, userName, action, createdBy) {
  await connection.execute(
    "INSERT INTO employee_audit_trail (user_id, user_name, action, created_by) VALUES (?, ?, ?, ?)",
    [userId || null, userName || null, action, createdBy || null]
  );
}

async function listEmployees(options) {
  await ensureEmployeeTables();
  const listOptions = options || {};
  const role = normalizeRole(listOptions.role);
  const whereClauses = [EMPLOYEE_ROLE_FILTER_SQL];
  const values = [];

  if (!listOptions.includeInactive) {
    whereClauses.unshift("users.is_active = 1");
  }
  if (role) {
    whereClauses.push("roles.name = ?");
    values.push(role);
  }
  const startDate = String(listOptions.startDate || listOptions.start_date || "").trim();
  const endDate = String(listOptions.endDate || listOptions.end_date || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(startDate)) { whereClauses.push("DATE(users.created_at) >= ?"); values.push(startDate); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(endDate)) { whereClauses.push("DATE(users.created_at) <= ?"); values.push(endDate); }

  if (listOptions.managerCashierScope) {
    const allowedIds = managerAllowedStoreIds(listOptions.user);
    if (allowedIds && !allowedIds.length) return [];
    if (allowedIds) {
      whereClauses.push(
        "(users.available_all_stores = 1 OR (users.available_all_stores = 0 " +
        "AND EXISTS (SELECT 1 FROM user_stores scoped_user_stores WHERE scoped_user_stores.user_id = users.id AND scoped_user_stores.store_id IN (?)) " +
        "AND NOT EXISTS (SELECT 1 FROM user_stores forbidden_user_stores WHERE forbidden_user_stores.user_id = users.id AND forbidden_user_stores.store_id NOT IN (?))))"
      );
      values.push(allowedIds, allowedIds);
    }
  }

  const [rows] = await pool.query(
    `SELECT users.id, users.username, users.email, users.full_name, users.phone,
            users.authorization_pin_hash, users.manager_can_change_pin, users.available_all_stores, users.is_active,
            users.is_activated, users.activation_expires_at, users.created_by, users.created_at,
            roles.name AS role,
            GROUP_CONCAT(stores.id ORDER BY stores.name) AS store_ids,
            GROUP_CONCAT(stores.name ORDER BY stores.name SEPARATOR '||') AS store_names
     FROM users
     JOIN roles ON roles.id = users.role_id
     LEFT JOIN user_stores ON user_stores.user_id = users.id
     LEFT JOIN stores ON stores.id = user_stores.store_id
     WHERE ${whereClauses.join(" AND ")}
     GROUP BY users.id, roles.name
     ORDER BY users.created_at DESC, users.id DESC`,
    values
  );
  return rows.map(mapEmployeeRow);
}

async function saveEmployee(body, context) {
  await ensureEmployeeTables();
  const employee = normalizeEmployee(body || {});
  applyManagerCashierRules(employee, context);
  validateEmployee(employee);
  validateInvitableEmployee(employee, context);
  await ensureEmailAvailable(employee.email);
  const generatedAuthorizationPin = await generateUniqueAuthorizationPin(employee.role);
  const authorizationPinHash = generatedAuthorizationPin
    ? await bcrypt.hash(generatedAuthorizationPin, 10)
    : null;

  const activationToken = crypto.randomBytes(32).toString("hex");
  const activationExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const createdBy = creatorName(context && context.user);

  const connection = await pool.getConnection();
  let insertedId = null;
  try {
    await connection.beginTransaction();
    await validateStoreAccess(connection, employee);
    const [roleRows] = await connection.execute("SELECT id FROM roles WHERE name = ? LIMIT 1", [employee.role]);
    if (!roleRows[0]) throw httpError(400, "Selected role was not found.");

    const username = await uniqueUsername(connection, employee.email, employee.name);
    const [result] = await connection.execute(
      `INSERT INTO users
       (role_id, username, email, password_hash, full_name, phone, pin_code, authorization_pin_hash, manager_can_change_pin,
        available_all_stores, is_activated, activation_token, activation_expires_at, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        roleRows[0].id,
        username,
        employee.email,
        null,
        employee.name,
        employee.phone,
        generatedAuthorizationPin || null,
        authorizationPinHash,
        0,
        employee.availableAllStores ? 1 : 0,
        0,
        activationToken,
        activationExpiresAt,
        createdBy
      ]
    );
    insertedId = result.insertId;
    await replaceUserStores(connection, insertedId, employee);
    await recordEmployeeAudit(connection, insertedId, employee.name, "Employee created", createdBy);
    await connection.commit();
  } catch (error) {
    await connection.rollback().catch(function () {});
    if (error && error.code === "ER_DUP_ENTRY") throw httpError(409, "An employee with that email or username already exists.");
    throw error;
  } finally {
    connection.release();
  }

  let emailSent = true;
  let emailError = "";
  try {
    await sendEmployeeInvitationEmail({
      name: employee.name,
      email: employee.email,
      role: titleRole(employee.role),
      branchAccess: await branchAccessSummary(employee),
      authorizationPin: generatedAuthorizationPin
    }, activationLinkFor(context && context.req, activationToken), context && context.user);
  } catch (error) {
    emailSent = false;
    emailError = error.publicMessage || error.message || "Activation email could not be sent.";
  }

  if (emailSent) {
    await pool.execute(
      "INSERT INTO employee_audit_trail (user_id, user_name, action, created_by) VALUES (?, ?, ?, ?)",
      [insertedId, employee.name, "Invitation email sent", createdBy]
    );
  }

  return {
    message: emailSent
      ? "Employee account created successfully.\n\nActivation email has been sent to:\n" + employee.email
      : "Employee account was created, but the activation email could not be sent.",
    emailSent,
    emailError,
    employee: await getEmployee(insertedId, employeeListOptionsForContext(context))
  };
}

async function resendInvitation(id, context) {
  await ensureEmployeeTables();
  const employeeId = nullablePositiveInteger(id);
  if (!employeeId) throw httpError(400, "Valid employee id is required.");
  const managerCashierScope = isManagerCashierContext(context);

  if (managerCashierScope) {
    const connection = await pool.getConnection();
    try {
      await assertManagerCanManageEmployee(connection, employeeId, context, { includeInactive: false });
    } finally {
      connection.release();
    }
  }

  const [rows] = await pool.execute(
    `SELECT users.id, users.email, users.full_name, users.is_activated, users.available_all_stores,
            users.pin_code,
            roles.name AS role,
            GROUP_CONCAT(stores.name ORDER BY stores.name SEPARATOR '||') AS store_names
     FROM users
     JOIN roles ON roles.id = users.role_id
     LEFT JOIN user_stores ON user_stores.user_id = users.id
     LEFT JOIN stores ON stores.id = user_stores.store_id
     WHERE users.id = ? AND users.is_active = 1
       AND ${managerCashierScope ? "roles.name = 'cashier'" : EMPLOYEE_ROLE_FILTER_SQL}
     GROUP BY users.id, roles.name
     LIMIT 1`,
    [employeeId]
  );
  const row = rows[0];
  if (!row) throw httpError(404, "Employee was not found.");
  if (row.is_activated) throw httpError(400, "This employee account is already activated.");

  const activationToken = crypto.randomBytes(32).toString("hex");
  const activationExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  let authorizationPin = normalizePin(row.pin_code);
  let resetAuthorizationPinHash = null;
  if ((row.role === "owner" || row.role === "manager") && !authorizationPin) {
    if (!context || !context.resetAuthorizationPin) {
      throw httpError(409, "This pending account has no recoverable Authorization PIN. Confirm an explicit PIN reset to generate a new PIN and resend the activation email.");
    }
    authorizationPin = await generateUniqueAuthorizationPin(row.role);
    resetAuthorizationPinHash = await bcrypt.hash(authorizationPin, 10);
  }
  if (resetAuthorizationPinHash) {
    await pool.execute(
      `UPDATE users
       SET activation_token = ?, activation_expires_at = ?, pin_code = ?, authorization_pin_hash = ?,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [activationToken, activationExpiresAt, authorizationPin, resetAuthorizationPinHash, employeeId]
    );
  } else {
    await pool.execute(
      `UPDATE users
       SET activation_token = ?, activation_expires_at = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [activationToken, activationExpiresAt, employeeId]
    );
  }

  await sendEmployeeInvitationEmail({
    name: row.full_name,
    email: row.email,
    role: titleRole(row.role),
    branchAccess: row.available_all_stores ? "All Branches" : (row.store_names ? String(row.store_names).split("||").join(", ") : "No branch access"),
    authorizationPin
  }, activationLinkFor(context && context.req, activationToken), context && context.user);

  await pool.execute(
    "INSERT INTO employee_audit_trail (user_id, user_name, action, created_by) VALUES (?, ?, ?, ?)",
    [employeeId, row.full_name, resetAuthorizationPinHash ? "Authorization PIN reset and invitation email sent" : "Invitation email sent", creatorName(context && context.user)]
  );

  return { message: "Activation email has been sent to:\n" + row.email, email: row.email, emailSent: true };
}

async function updateEmployee(id, body, context) {
  await ensureEmployeeTables();
  const employeeId = nullablePositiveInteger(id);
  if (!employeeId) throw httpError(400, "Valid employee id is required.");
  const employee = normalizeEmployee(body || {});
  applyManagerCashierRules(employee, context);
  validateEmployee(employee);
  const managerCashierScope = isManagerCashierContext(context);

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [existingRows] = await connection.execute(
      `SELECT users.authorization_pin_hash, users.pin_code, users.is_activated, roles.name AS role
       FROM users
       JOIN roles ON roles.id = users.role_id
       WHERE users.id = ?
         ${managerCashierScope ? "" : "AND users.is_active = 1"}
         AND ${EMPLOYEE_ROLE_FILTER_SQL}
       LIMIT 1`,
      [employeeId]
    );
    if (!existingRows[0]) throw httpError(404, "Employee was not found.");
    await assertManagerCanManageEmployee(connection, employeeId, context, { includeInactive: true });
    validateAuthorizationPin(employee);
    await validateStoreAccess(connection, employee);
    const [roleRows] = await connection.execute("SELECT id FROM roles WHERE name = ? LIMIT 1", [employee.role]);
    if (!roleRows[0]) throw httpError(400, "Selected role was not found.");
    const generatedAuthorizationPin = employee.role === "cashier" || existingRows[0].authorization_pin_hash || employee.authorizationPinProvided
      ? ""
      : await generateUniqueAuthorizationPin(employee.role);
    const authorizationPinHash = employee.role === "cashier"
      ? null
      : employee.authorizationPinProvided
        ? await bcrypt.hash(employee.authorizationPin, 10)
        : generatedAuthorizationPin
          ? await bcrypt.hash(generatedAuthorizationPin, 10)
          : existingRows[0].authorization_pin_hash;
    const invitationPinCode = employee.role === "cashier" || Number(existingRows[0].is_activated)
      ? null
      : employee.authorizationPinProvided
        ? employee.authorizationPin
        : generatedAuthorizationPin || existingRows[0].pin_code;

    const [result] = await connection.execute(
      `UPDATE users
       SET role_id = ?, email = ?, full_name = ?, phone = ?, pin_code = ?, authorization_pin_hash = ?,
           manager_can_change_pin = ?, available_all_stores = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?
         ${managerCashierScope ? "" : "AND is_active = 1"}`,
      [
        roleRows[0].id,
        employee.email,
        employee.name,
        employee.phone,
        invitationPinCode,
        authorizationPinHash,
        employee.managerCanChangePin ? 1 : 0,
        employee.availableAllStores ? 1 : 0,
        employeeId
      ]
    );
    if (!result.affectedRows) throw httpError(404, "Employee was not found.");
    await replaceUserStores(connection, employeeId, employee);
    await connection.commit();
    return { message: "Employee updated.", employee: await getEmployee(employeeId, employeeListOptionsForContext(context)) };
  } catch (error) {
    await connection.rollback().catch(function () {});
    if (error && error.code === "ER_DUP_ENTRY") throw httpError(409, "An employee with that email already exists.");
    throw error;
  } finally {
    connection.release();
  }
}

async function deleteEmployee(id, context) {
  await ensureEmployeeTables();
  const employeeId = nullablePositiveInteger(id);
  if (!employeeId) throw httpError(400, "Valid employee id is required.");
  const managerCashierScope = isManagerCashierContext(context);
  const connection = await pool.getConnection();
  try {
    await assertManagerCanManageEmployee(connection, employeeId, context, { includeInactive: false });
    const [result] = await connection.execute(
      `UPDATE users
       JOIN roles ON roles.id = users.role_id
       SET users.is_active = 0, users.updated_at = CURRENT_TIMESTAMP
       WHERE users.id = ?
         AND users.is_active = 1
         AND ${managerCashierScope ? "roles.name = 'cashier'" : EMPLOYEE_ROLE_FILTER_SQL}`,
      [employeeId]
    );
    if (!result.affectedRows) throw httpError(404, "Employee was not found.");
    return { message: managerCashierScope ? "Cashier account deleted." : "Employee deleted." };
  } finally {
    connection.release();
  }
}

async function setEmployeeActiveStatus(id, isActive, context) {
  await ensureEmployeeTables();
  const employeeId = nullablePositiveInteger(id);
  if (!employeeId) throw httpError(400, "Valid employee id is required.");
  const managerCashierScope = isManagerCashierContext(context);
  const nextActive = Boolean(isActive);
  const connection = await pool.getConnection();
  try {
    await assertManagerCanManageEmployee(connection, employeeId, context, { includeInactive: true });
    const [result] = await connection.execute(
      `UPDATE users
       JOIN roles ON roles.id = users.role_id
       SET users.is_active = ?, users.updated_at = CURRENT_TIMESTAMP
       WHERE users.id = ?
         AND ${managerCashierScope ? "roles.name = 'cashier'" : EMPLOYEE_ROLE_FILTER_SQL}`,
      [nextActive ? 1 : 0, employeeId]
    );
    if (!result.affectedRows) throw httpError(404, "Employee was not found.");
    return {
      message: managerCashierScope
        ? "Cashier account " + (nextActive ? "activated." : "deactivated.")
        : "Employee account " + (nextActive ? "activated." : "deactivated."),
      employee: await getEmployee(employeeId, employeeListOptionsForContext(context, { includeInactive: true }))
    };
  } finally {
    connection.release();
  }
}

async function getEmployee(id, options) {
  const employees = await listEmployees(options);
  return employees.find(function (employee) {
    return Number(employee.id) === Number(id);
  }) || null;
}

function validateEmployee(employee) {
  if (!employee.name) throw httpError(400, "Employee name is required.");
  if (!employee.email) throw httpError(400, "Email is required.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(employee.email)) throw httpError(400, "Enter a valid email address.");
  if (!employee.phone) throw httpError(400, "Phone number is required.");
  if (!employee.role) throw httpError(400, "Role is required.");
  if (!employee.availableAllStores && !employee.storeIds.length) throw httpError(400, "Select at least one branch.");
}

function validateAuthorizationPin(employee) {
  const needsPin = employee.role === "owner" || employee.role === "manager";
  if (!needsPin) return;
  if (!employee.authorizationPinProvided) return;
  if (!/^\d{4,6}$/.test(employee.authorizationPin)) throw httpError(400, "Authorization PIN must be 4 to 6 digits.");
  if (employee.authorizationPin !== employee.confirmAuthorizationPin) throw httpError(400, "Authorization PIN and Confirm PIN must match.");
}

function validateInvitableEmployee(employee, context) {
  if (isManagerCashierContext(context) && employee.role !== "cashier") {
    throw httpError(403, "Managers can only create cashier accounts.");
  }
  if (!INVITABLE_ROLES.includes(employee.role)) {
    throw httpError(400, "Employee role must be Owner, Manager, or Cashier.");
  }
}

async function ensureEmailAvailable(email) {
  const [rows] = await pool.execute("SELECT id FROM users WHERE LOWER(email) = ? LIMIT 1", [normalizeEmail(email)]);
  if (rows.length) throw httpError(409, "An employee with that email already exists.");
}

async function checkEmailAvailability(email, excludeId) {
  await ensureEmployeeTables();
  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail) throw httpError(400, "Email is required.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) throw httpError(400, "Enter a valid email address.");

  const employeeId = nullablePositiveInteger(excludeId);
  const values = [normalizedEmail];
  let sql = "SELECT id FROM users WHERE LOWER(email) = ?";
  if (employeeId) {
    sql += " AND id <> ?";
    values.push(employeeId);
  }
  sql += " LIMIT 1";

  const [rows] = await pool.execute(sql, values);
  return {
    email: normalizedEmail,
    available: rows.length === 0
  };
}

async function validateStoreAccess(connection, employee) {
  if (employee.availableAllStores) return;
  const [rows] = await connection.query("SELECT id FROM stores WHERE id IN (?)", [employee.storeIds]);
  if (rows.length !== employee.storeIds.length) throw httpError(400, "One or more selected branches were not found.");
}

async function assertManagerCanManageEmployee(connection, employeeId, context, options) {
  if (!isManagerCashierContext(context)) return null;
  const activeCondition = options && options.includeInactive ? "" : "AND users.is_active = 1";
  const [rows] = await connection.query(
    `SELECT users.id, users.available_all_stores, roles.name AS role,
            GROUP_CONCAT(user_stores.store_id ORDER BY user_stores.store_id) AS store_ids
     FROM users
     JOIN roles ON roles.id = users.role_id
     LEFT JOIN user_stores ON user_stores.user_id = users.id
     WHERE users.id = ?
       ${activeCondition}
     GROUP BY users.id, roles.name
     LIMIT 1`,
    [employeeId]
  );
  const row = rows[0];
  if (!row) throw httpError(404, "Cashier account was not found.");
  if (String(row.role || "").toLowerCase() !== "cashier") {
    throw httpError(403, "Managers can only manage cashier accounts.");
  }
  if (hasAllBranchAccess(context.user)) return row;

  const allowedIds = accessibleStoreIds(context.user || {});
  if (!allowedIds.length) throw httpError(403, "No branch access is assigned to this manager account.");
  if (Number(row.available_all_stores)) throw httpError(404, "Cashier account was not found.");

  const assignedIds = String(row.store_ids || "").split(",").map(Number).filter(function (storeId) {
    return Number.isInteger(storeId) && storeId > 0;
  });
  if (!assignedIds.length) throw httpError(404, "Cashier account was not found.");

  const hasForbiddenBranch = assignedIds.some(function (storeId) {
    return !allowedIds.includes(storeId);
  });
  if (hasForbiddenBranch) throw httpError(404, "Cashier account was not found.");
  return row;
}

async function replaceUserStores(connection, userId, employee) {
  await connection.execute("DELETE FROM user_stores WHERE user_id = ?", [userId]);
  if (employee.availableAllStores) return;
  for (const storeId of employee.storeIds) {
    await connection.execute("INSERT IGNORE INTO user_stores (user_id, store_id) VALUES (?, ?)", [userId, storeId]);
  }
}

async function generateUniqueAuthorizationPin(role) {
  if (role !== "owner" && role !== "manager") return "";
  await ensureEmployeeTables();
  const [rows] = await pool.execute(
    `SELECT users.pin_code, users.authorization_pin_hash
     FROM users
     JOIN roles ON roles.id = users.role_id
     WHERE users.is_active = 1
       AND roles.name IN ('owner', 'manager')`
  );
  for (let attempt = 0; attempt < 80; attempt += 1) {
    const pin = String(crypto.randomInt(1000, 10000));
    let exists = false;
    for (const row of rows) {
      if (row.pin_code && String(row.pin_code) === pin) {
        exists = true;
        break;
      }
      if (row.authorization_pin_hash && await bcrypt.compare(pin, row.authorization_pin_hash)) {
        exists = true;
        break;
      }
    }
    if (!exists) return pin;
  }
  throw httpError(500, "Unable to generate a unique Authorization PIN. Please try again.");
}

async function branchAccessSummary(employee) {
  if (employee.availableAllStores) return "All Branches";
  if (!employee.storeIds.length) return "No branch access";
  const [rows] = await pool.query("SELECT name FROM stores WHERE id IN (?) ORDER BY name", [employee.storeIds]);
  return rows.map(function (row) {
    return row.name;
  }).filter(Boolean).join(", ") || "No branch access";
}

async function uniqueUsername(connection, email, name) {
  const emailBase = String(email || "").split("@")[0];
  const nameBase = String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
  const base = (emailBase || nameBase || "employee").toLowerCase().replace(/[^a-z0-9._-]+/g, "") || "employee";
  let candidate = base;
  let counter = 1;
  while (true) {
    const [rows] = await connection.execute("SELECT id FROM users WHERE username = ? LIMIT 1", [candidate]);
    if (!rows.length) return candidate;
    counter += 1;
    candidate = base + counter;
  }
}

module.exports = {
  deleteEmployee,
  checkEmailAvailability,
  listEmployees,
  resendInvitation,
  saveEmployee,
  setEmployeeActiveStatus,
  updateEmployee
};
