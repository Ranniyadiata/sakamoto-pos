const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const pool = require("../config/database");
const env = require("../config/env");
const { ensureEmployeeTables } = require("./databaseSchemaService");
const { activeBranchForSession, applyBranchContext, branchesForUserRow } = require("./branchSessionService");
const { sendPasswordResetEmail } = require("./emailService");
const { httpError } = require("../utils/httpError");
const { DEACTIVATED_BRANCH_MESSAGE } = require("../utils/branchStatus");
const { hasAllBranchAccess } = require("../utils/storeAccess");

const PASSWORD_RESET_EXPIRY_MS = 60 * 60 * 1000;
const PASSWORD_RESET_OTP_TTL_MINUTES = 10;
const PASSWORD_RESET_GENERIC_MESSAGE = "If an active account matches that username or email, a verification code has been sent.";
const CUSTOMER_LOGIN_PATH = "/views/auth/customer-login.html";
const STAFF_LOGIN_PATH = "/views/auth/login.html";

async function ensurePasswordResetOtpTable() {
  await ensureEmployeeTables();
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS password_reset_otp_entries (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      user_id INT UNSIGNED NOT NULL,
      email VARCHAR(150) NOT NULL,
      otp_hash VARCHAR(255) NOT NULL,
      session_token VARCHAR(255) DEFAULT NULL,
      attempts INT UNSIGNED NOT NULL DEFAULT 0,
      expires_at DATETIME NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_password_reset_otp_entries_email (email),
      INDEX idx_password_reset_otp_entries_session (session_token),
      INDEX idx_password_reset_otp_entries_expires (expires_at)
    )`
  );
}

function normalizeLoginIdentifier(value) {
  return String(value || "").normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
}

function logAuth(event, details) {
  const safeDetails = {};
  Object.keys(details || {}).forEach(function (key) {
    if (/email|identifier|password|otp|token|secret|authorization|mobile|phone|code/i.test(key)) return;
    const value = details[key];
    if (value === null || ["string", "number", "boolean"].includes(typeof value)) safeDetails[key] = value;
  });
  console.log("[auth]", event, safeDetails);
}

async function findLoginUserByIdentifier(identifier, options) {
  const normalizedIdentifier = normalizeLoginIdentifier(identifier);
  const allowFullName = Boolean(options && options.allowFullName);
  const identityConditions = [
    "LOWER(TRIM(users.username)) = ?",
    "LOWER(TRIM(users.email)) = ?"
  ];
  const identityParams = [normalizedIdentifier, normalizedIdentifier];
  if (allowFullName) {
    identityConditions.push("LOWER(TRIM(users.full_name)) = ?");
    identityParams.push(normalizedIdentifier);
  }
  const [rows] = await pool.execute(
    `SELECT users.id, users.username, users.email, users.password_hash, users.full_name, users.phone, users.profile_image_url,
            users.is_active, users.is_activated,
            users.available_all_stores,
            roles.name AS role,
            GROUP_CONCAT(user_stores.store_id ORDER BY user_stores.store_id) AS store_ids,
            GROUP_CONCAT(stores.name ORDER BY user_stores.store_id SEPARATOR '||') AS store_names
     FROM users JOIN roles ON roles.id = users.role_id
     LEFT JOIN user_stores ON user_stores.user_id = users.id
     LEFT JOIN stores ON stores.id = user_stores.store_id
     WHERE ${identityConditions.join(" OR ")}
     GROUP BY users.id, roles.name
     ORDER BY users.id ASC
     LIMIT 2`,
    identityParams
  );

  if (rows.length > 1) {
    throw httpError(409, "That username, email, or name matches more than one account. Please use a unique identifier.");
  }
  return rows[0] || null;
}

async function loginUser(credentials, options) {
  await ensureEmployeeTables();
  const username = normalizeLoginIdentifier(credentials.username);
  const password = String(credentials.password || "");
  logAuth("login_attempt", { identifier: username });

  const user = options && options.resolvedUserKnown
    ? options.resolvedUser || null
    : await findLoginUserByIdentifier(username, options);
  if (!user) {
    logAuth("login_user_not_found", { identifier: username });
    throw httpError(401, "Incorrect username or password.");
  }
  logAuth("login_user_found", {
    id: user.id,
    email: user.email,
    role: user.role,
    isActive: Boolean(user.is_active),
    isActivated: Boolean(user.is_activated),
    hasPasswordHash: Boolean(user.password_hash)
  });

  if (!Number(user.is_active)) {
    throw httpError(401, "Incorrect username or password.");
  }
  if (!Number(user.is_activated)) {
    throw httpError(401, "Incorrect username or password.");
  }
  if (!user.password_hash) {
    logAuth("login_missing_password_hash", { id: user.id, email: user.email, role: user.role });
    throw httpError(401, "Incorrect username or password.");
  }

  const passwordMatches = await bcrypt.compare(password, user.password_hash);
  logAuth("login_password_check", { id: user.id, email: user.email, role: user.role, passwordMatches });
  if (!passwordMatches) {
    throw httpError(401, "Incorrect username or password.");
  }
  const storeIds = user.store_ids ? String(user.store_ids).split(",").map(Number).filter(Boolean) : [];
  const storeNames = user.store_names ? String(user.store_names).split("||").filter(Boolean) : [];

  const branches = await branchesForUserRow(user);
  const role = String(user.role || "").toLowerCase();
  if (
    ((role === "cashier" || role === "manager") && !branches.length) ||
    (role === "owner" && !Number(user.available_all_stores) && !branches.length)
  ) {
    if (role === "owner") throw httpError(403, "Your account is not assigned to an active branch.");
    throw httpError(403, DEACTIVATED_BRANCH_MESSAGE);
  }
  const activeBranch = activeBranchForSession({}, branches);
  const allBranchAccess = hasAllBranchAccess(user);
  return applyBranchContext({
    id: user.id,
    username: user.username,
    email: user.email,
    phone: user.phone,
    contactNumber: user.phone,
    contact_number: user.phone,
    fullName: user.full_name,
    profileImageUrl: user.profile_image_url,
    profile_image_url: user.profile_image_url,
    role: user.role,
    availableAllStores: allBranchAccess,
    available_all_stores: allBranchAccess,
    allBranchAccess,
    all_branch_access: allBranchAccess,
    storeIds,
    storeNames
  }, branches, activeBranch);
}

async function validateActivationToken(token) {
  await ensureEmployeeTables();
  const user = await getActivationUser(token);
  return {
    employee: {
      name: user.full_name,
      email: user.email,
      role: user.role
    }
  };
}

async function activateAccount(body) {
  await ensureEmployeeTables();
  const token = String(body.token || "").trim();
  const password = String(body.password || "");
  const confirmPassword = String(body.confirmPassword || body.confirm_password || "");

  if (!password) throw httpError(400, "Password is required.");
  if (!confirmPassword) throw httpError(400, "Please confirm your password.");
  if (password.length < 8) throw httpError(400, "Password must be at least 8 characters.");
  if (password !== confirmPassword) throw httpError(400, "Passwords do not match. Please ensure both password fields are identical.");

  const user = await getActivationUser(token);
  const passwordHash = await bcrypt.hash(password, 10);
  const [result] = await pool.execute(
    `UPDATE users
     SET password_hash = ?, is_activated = 1, activation_token = NULL,
         activation_expires_at = NULL, pin_code = NULL, updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [passwordHash, user.id]
  );
  logAuth("activation_update", { id: user.id, email: user.email, affectedRows: result.affectedRows });
  if (!result.affectedRows) throw httpError(500, "Unable to activate account. Please request a new invitation.");

  const [verifyRows] = await pool.execute(
    `SELECT users.id, users.email, users.password_hash, users.is_activated,
            users.activation_token, users.activation_expires_at, roles.name AS role
     FROM users
     JOIN roles ON roles.id = users.role_id
     WHERE users.id = ?
     LIMIT 1`,
    [user.id]
  );
  const verified = verifyRows[0];
  logAuth("activation_verify", {
    id: verified && verified.id,
    email: verified && verified.email,
    role: verified && verified.role,
    hasPasswordHash: Boolean(verified && verified.password_hash),
    isActivated: Boolean(verified && verified.is_activated),
    activationTokenCleared: !verified || !verified.activation_token,
    activationExpiresAtCleared: !verified || !verified.activation_expires_at
  });
  if (!verified || !verified.password_hash || !Number(verified.is_activated) || verified.activation_token || verified.activation_expires_at) {
    throw httpError(500, "Account activation could not be completed. Please try again.");
  }

  await pool.execute(
    "INSERT INTO employee_audit_trail (user_id, user_name, action, created_by) VALUES (?, ?, ?, ?)",
    [user.id, user.full_name, "Account activated", user.created_by || user.full_name]
  );

  return { message: "Account activated successfully. You can now log in." };
}

async function requestPasswordReset(body, req) {
  console.log("[FORGOT PASSWORD] Request handler reached — using OTP flow");
  await ensurePasswordResetOtpTable();
  const identifier = normalizeLoginIdentifier(
    body && (body.account || body.username || body.email || body.identifier)
  );
  if (!identifier) throw httpError(400, "Username or email is required.");

  const [rows] = await pool.execute(
    `SELECT users.id, users.username, users.email, users.full_name, users.is_active,
            users.is_activated, roles.name AS role
     FROM users
     JOIN roles ON roles.id = users.role_id
     WHERE LOWER(users.username) = ? OR LOWER(users.email) = ?
     LIMIT 1`,
    [identifier, identifier]
  );
  const user = rows[0];
  if (!user || !Number(user.is_active) || !Number(user.is_activated) || !user.email) {
    logAuth("password_reset_skipped", {
      identifier,
      found: Boolean(user),
      isActive: Boolean(user && user.is_active),
      isActivated: Boolean(user && user.is_activated)
    });
    return { message: PASSWORD_RESET_GENERIC_MESSAGE };
  }

  const [existing] = await pool.execute(
    `SELECT id, expires_at FROM password_reset_otp_entries
     WHERE user_id = ? AND session_token IS NULL AND expires_at > NOW()
     LIMIT 1`,
    [user.id]
  );
  if (existing.length) {
    return { message: PASSWORD_RESET_GENERIC_MESSAGE };
  }

  await pool.execute("DELETE FROM password_reset_otp_entries WHERE user_id = ?", [user.id]);

  const otp = String(crypto.randomInt(100000, 1000000));
  console.log("[OTP] Generated 6-digit OTP for user " + user.id + " — email will use OTP template");
  const otpHash = await bcrypt.hash(otp, 10);
  const expiresAt = new Date(Date.now() + PASSWORD_RESET_OTP_TTL_MINUTES * 60 * 1000);

  await pool.execute(
    `INSERT INTO password_reset_otp_entries
     (user_id, email, otp_hash, attempts, expires_at)
     VALUES (?, ?, ?, 0, ?)`,
    [user.id, user.email, otpHash, expiresAt]
  );

  try {
    await sendPasswordResetEmail({
      email: user.email,
      name: user.full_name || user.username || user.email
    }, otp);
  } catch (error) {
    await pool.execute("DELETE FROM password_reset_otp_entries WHERE user_id = ?", [user.id]);
    throw error;
  }

  logAuth("password_reset_otp_sent", { id: user.id, email: user.email, role: user.role });
  return {
    message: PASSWORD_RESET_GENERIC_MESSAGE
  };
}

async function verifyPasswordResetOtp(body) {
  await ensurePasswordResetOtpTable();
  const accountIdentifier = normalizeLoginIdentifier(body && (body.account || body.email));
  const otp = String(body && body.otp || "").trim();
  if (!accountIdentifier) throw httpError(400, "Username or email is required.");
  if (!/^\d{6}$/.test(otp)) throw httpError(400, "Enter the 6-digit OTP sent to your email.");

  const [pendingRows] = await pool.execute(
    `SELECT password_reset_otp_entries.id, password_reset_otp_entries.user_id,
            password_reset_otp_entries.email, password_reset_otp_entries.otp_hash,
            password_reset_otp_entries.attempts, password_reset_otp_entries.expires_at
     FROM password_reset_otp_entries
     JOIN users ON users.id = password_reset_otp_entries.user_id
     WHERE (LOWER(password_reset_otp_entries.email) = ? OR LOWER(users.username) = ?)
       AND password_reset_otp_entries.session_token IS NULL
     ORDER BY password_reset_otp_entries.created_at DESC, password_reset_otp_entries.id DESC
     LIMIT 1`,
    [accountIdentifier, accountIdentifier]
  );
  const pending = pendingRows[0];
  if (!pending) throw httpError(404, "No pending OTP was found for this account. Please request a new code.");
  if (new Date(pending.expires_at).getTime() <= Date.now()) {
    await pool.execute("DELETE FROM password_reset_otp_entries WHERE id = ?", [pending.id]);
    throw httpError(400, "This OTP has expired. Please request a new code.");
  }
  const otpMatches = await bcrypt.compare(otp, pending.otp_hash);
  if (!otpMatches) {
    await pool.execute("UPDATE password_reset_otp_entries SET attempts = LEAST(attempts + 1, 100000) WHERE id = ?", [pending.id]);
    await progressiveOtpDelay(Number(pending.attempts) + 1);
    throw httpError(401, "Incorrect OTP. Please use the latest code sent to your email.");
  }

  const [userRows] = await pool.execute(
    `SELECT users.id, users.email, users.full_name, roles.name AS role
     FROM users
     JOIN roles ON roles.id = users.role_id
     WHERE users.id = ? AND users.is_active = 1 AND users.is_activated = 1
     LIMIT 1`,
    [pending.user_id]
  );
  if (!userRows.length) throw httpError(404, "User account not found or inactive.");

  const userRecord = userRows[0];
  const sessionToken = crypto.randomBytes(32).toString("hex");

  await pool.execute(
    `UPDATE password_reset_otp_entries
     SET session_token = ?, updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [sessionToken, pending.id]
  );

  logAuth("password_reset_otp_verified", { id: userRecord.id, email: userRecord.email, role: userRecord.role });
  return {
    message: "OTP verified successfully. You can now reset your password.",
    sessionToken,
    email: userRecord.email,
    name: userRecord.full_name,
    role: userRecord.role,
    redirectUrl: passwordResetLoginPathForRole(userRecord.role)
  };
}

function progressiveOtpDelay(failedAttempts) {
  const delayMs = Math.min(1500, Math.max(0, Number(failedAttempts || 0) - 4) * 100);
  return delayMs ? new Promise((resolve) => setTimeout(resolve, delayMs)) : Promise.resolve();
}

async function validatePasswordResetToken(token) {
  await ensurePasswordResetOtpTable();
  const cleanToken = String(token || "").trim();
  if (!cleanToken) throw httpError(400, "Session token is required.");

  const [rows] = await pool.execute(
    `SELECT p.id, p.email, p.user_id, p.expires_at,
            u.full_name, roles.name AS role
     FROM password_reset_otp_entries p
     JOIN users u ON u.id = p.user_id
     JOIN roles ON roles.id = u.role_id
     WHERE p.session_token = ? AND u.is_active = 1 AND u.is_activated = 1
     LIMIT 1`,
    [cleanToken]
  );
  const entry = rows[0];
  if (!entry) throw httpError(400, "Invalid or expired session. Please restart the password reset process.");
  if (!entry.expires_at || new Date(entry.expires_at).getTime() <= Date.now()) {
    await pool.execute("DELETE FROM password_reset_otp_entries WHERE id = ?", [entry.id]);
    throw httpError(400, "This password reset session has expired. Please request a new code.");
  }

  return {
    account: {
      name: entry.full_name,
      email: entry.email,
      role: entry.role
    },
    redirectUrl: passwordResetLoginPathForRole(entry.role)
  };
}

async function resetPassword(body) {
  await ensurePasswordResetOtpTable();
  const sessionToken = String(body.sessionToken || body.session_token || "").trim();
  const password = String(body.password || "");
  const confirmPassword = String(body.confirmPassword || body.confirm_password || "");

  if (!password) throw httpError(400, "Password is required.");
  if (!confirmPassword) throw httpError(400, "Please confirm your password.");
  if (password.length < 8) throw httpError(400, "Password must be at least 8 characters.");
  if (password !== confirmPassword) throw httpError(400, "Passwords do not match. Please ensure both password fields are identical.");

  const [entryRows] = await pool.execute(
    `SELECT p.id, p.user_id, p.email, p.expires_at,
            u.full_name, roles.name AS role
     FROM password_reset_otp_entries p
     JOIN users u ON u.id = p.user_id
     JOIN roles ON roles.id = u.role_id
     WHERE p.session_token = ? AND u.is_active = 1 AND u.is_activated = 1
     LIMIT 1`,
    [sessionToken]
  );
  const entry = entryRows[0];
  if (!entry) throw httpError(400, "Invalid or expired session. Please restart the password reset process.");
  if (!entry.expires_at || new Date(entry.expires_at).getTime() <= Date.now()) {
    await pool.execute("DELETE FROM password_reset_otp_entries WHERE id = ?", [entry.id]);
    throw httpError(400, "This password reset session has expired. Please request a new code.");
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const [result] = await pool.execute(
    `UPDATE users
     SET password_hash = ?, password_reset_token = NULL, password_reset_expires_at = NULL,
         updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [passwordHash, entry.user_id]
  );
  logAuth("password_reset_update", { id: entry.user_id, email: entry.email, affectedRows: result.affectedRows });
  if (!result.affectedRows) throw httpError(500, "Unable to reset password. Please try again.");

  await pool.execute("DELETE FROM password_reset_otp_entries WHERE id = ?", [entry.id]);

  return {
    message: "Password reset successfully. You can now log in.",
    redirectUrl: passwordResetLoginPathForRole(entry.role)
  };
}

async function getActivationUser(token) {
  const cleanToken = String(token || "").trim();
  if (!cleanToken) throw httpError(400, "Activation token is required.");

  const [rows] = await pool.execute(
    `SELECT users.id, users.email, users.full_name, users.is_activated,
            users.activation_expires_at, users.created_by, roles.name AS role
     FROM users
     JOIN roles ON roles.id = users.role_id
     WHERE users.activation_token = ? AND users.is_active = 1
     LIMIT 1`,
    [cleanToken]
  );
  const user = rows[0];
  if (!user) throw httpError(400, "Invalid activation token.");
  if (Number(user.is_activated)) throw httpError(400, "This account has already been activated.");
  if (!user.activation_expires_at || new Date(user.activation_expires_at).getTime() <= Date.now()) {
    throw httpError(400, "This activation link has expired.");
  }
  return user;
}

async function getPasswordResetUser(token) {
  const cleanToken = String(token || "").trim();
  if (!cleanToken) throw httpError(400, "Password reset token is required.");

  const [rows] = await pool.execute(
    `SELECT users.id, users.email, users.full_name, users.password_reset_expires_at,
            roles.name AS role
     FROM users
     JOIN roles ON roles.id = users.role_id
     WHERE users.password_reset_token = ?
       AND users.is_active = 1
       AND users.is_activated = 1
     LIMIT 1`,
    [cleanToken]
  );
  const user = rows[0];
  if (!user) throw httpError(400, "Invalid password reset token.");
  if (!user.password_reset_expires_at || new Date(user.password_reset_expires_at).getTime() <= Date.now()) {
    throw httpError(400, "This password reset link has expired.");
  }
  return user;
}

function passwordResetLinkFor(req, token) {
  return buildBaseUrl(req) + "/reset-password?token=" + encodeURIComponent(token);
}

function passwordResetLoginPathForRole(role) {
  return String(role || "").trim().toLowerCase() === "customer"
    ? CUSTOMER_LOGIN_PATH
    : STAFF_LOGIN_PATH;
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

function mysqlDateTime(date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")
  ].join("-") + " " + [
    String(date.getHours()).padStart(2, "0"),
    String(date.getMinutes()).padStart(2, "0"),
    String(date.getSeconds()).padStart(2, "0")
  ].join(":");
}

module.exports = {
  activateAccount,
  findLoginUserByIdentifier,
  normalizeLoginIdentifier,
  loginUser,
  requestPasswordReset,
  resetPassword,
  validateActivationToken,
  validatePasswordResetToken,
  verifyPasswordResetOtp
};
