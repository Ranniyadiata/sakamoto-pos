const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const { OAuth2Client } = require("google-auth-library");
const pool = require("../config/database");
const env = require("../config/env");
const { ensureEmployeeTables } = require("./databaseSchemaService");
const { createCustomerLoyaltyAccount, ensureCustomerLoyaltyTables } = require("./customerLoyaltyService");
const { sendCustomerOtpEmail } = require("./emailService");
const { httpError } = require("../utils/httpError");

const OTP_TTL_MINUTES = 10;
const GOOGLE_REGISTRATION_TTL_MS = 10 * 60 * 1000;
const GOOGLE_COMPLETION_PATH = "/views/auth/customer-google-complete-registration.html";
const EMAIL_IN_USE_MESSAGE = "This email address is already associated with an existing account.";
const REGISTRATION_OTP_ACKNOWLEDGEMENT = "If this address can be registered, a verification code has been sent. If you already have an account, use Customer Login.";
const REGISTRATION_RESPONSE_FLOOR_MS = 750;
const MOBILE_IN_USE_MESSAGE = "This mobile number is already associated with an existing account.";
const GOOGLE_CUSTOMER_ONLY_MESSAGE = "This Google account is linked to a staff account. Please sign in using the employee login page instead.";
const STAFF_ROLES = new Set(["owner", "manager", "cashier"]);
const googleRegistrationProfiles = new Map();
let googleOAuthClient = null;

function normalizeEmail(value) {
  return String(value || "").normalize("NFKC").trim().toLowerCase();
}

function normalizeText(value) {
  return String(value || "").trim().replace(/\s+/g, " ");
}

function normalizeMobile(value) {
  return String(value || "").trim();
}

function normalizeRegistration(body) {
  return {
    firstName: normalizeText(body.firstName || body.first_name),
    lastName: normalizeText(body.lastName || body.last_name),
    email: normalizeEmail(body.email),
    mobile: normalizeMobile(body.mobile || body.mobileNumber || body.mobile_number),
    password: String(body.password || ""),
    confirmPassword: String(body.confirmPassword || body.confirm_password || "")
  };
}

function normalizeGoogleRegistration(body) {
  const profile = body && body.profile || {};
  const merged = Object.assign({}, profile, body);
  return {
    firstName: normalizeText(merged.firstName || merged.first_name || merged.given_name || merged.givenName),
    lastName: normalizeText(merged.lastName || merged.last_name || merged.family_name || merged.familyName),
    email: normalizeEmail(merged.email),
    mobile: normalizeMobile(merged.mobile || merged.mobileNumber || merged.mobile_number),
    googleSubject: normalizeText(merged.googleSubject || merged.google_subject || merged.sub || merged.googleId || merged.google_id),
    googleEmailVerified: merged.emailVerified !== false && merged.email_verified !== false,
    profileImageUrl: normalizeText(merged.profileImageUrl || merged.profile_image_url || merged.picture)
  };
}

function getGoogleClientConfig() {
  return {
    clientId: env.google.clientId,
    enabled: Boolean(env.google.clientId && env.google.clientSecret)
  };
}

async function ensureCustomerRegistrationTables() {
  await ensureEmployeeTables();
  await pool.execute("INSERT INTO roles (name) VALUES ('customer') ON DUPLICATE KEY UPDATE name = VALUES(name)");
  await ensureUsersEmailUniqueIndex();
  await ensureCustomerLoyaltyTables();
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS customer_registration_otp_entries (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      email VARCHAR(150) NOT NULL UNIQUE,
      first_name VARCHAR(100) NOT NULL,
      last_name VARCHAR(100) NOT NULL,
      mobile_number VARCHAR(60) NOT NULL,
      password_hash VARCHAR(255) NOT NULL,
      otp_hash VARCHAR(255) NOT NULL,
      attempts INT UNSIGNED NOT NULL DEFAULT 0,
      expires_at DATETIME NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_customer_registration_otp_entries_expires (expires_at)
    )`
  );
  await ensureCustomerGoogleAccountsTable();
}

async function checkCustomerRegistrationEmailAvailability(email) {
  await ensureCustomerRegistrationTables();
  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail) throw httpError(400, "Email address is required.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) throw httpError(400, "Enter a valid email address.");
  await lookupRegistrationEmailState(normalizedEmail);
  return {
    email: normalizedEmail,
    available: true,
    message: "Continue to verify this email address.",
    pending: false
  };
}

async function checkCustomerRegistrationPendingStatus(email) {
  await ensureCustomerRegistrationTables();
  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail) throw httpError(400, "Email address is required.");
  await lookupRegistrationEmailState(normalizedEmail);
  return { pending: false };
}

async function lookupRegistrationEmailState(email) {
  return Promise.all([
    pool.execute("SELECT id FROM users WHERE LOWER(email) = ? LIMIT 1", [email]),
    pool.execute(
      `SELECT email FROM customer_registration_otp_entries
       WHERE email = ? AND expires_at > NOW() LIMIT 1`,
      [email]
    )
  ]);
}

async function findAnyPendingRegistrationByEmail(email) {
  await ensureCustomerRegistrationTables();
  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail) return null;
  const [rows] = await pool.execute(
    `SELECT email, expires_at
     FROM customer_registration_otp_entries
     WHERE email = ?
     LIMIT 1`,
    [normalizedEmail]
  );
  return rows[0] || null;
}

async function requestCustomerRegistrationOtp(body) {
  const startedAt = Date.now();
  await ensureCustomerRegistrationTables();
  const registration = normalizeRegistration(body || {});
  validateRegistration(registration);

  const [existingPendingRows] = await pool.execute(
    `SELECT email FROM customer_registration_otp_entries
     WHERE email = ? AND expires_at > NOW() LIMIT 1`,
    [registration.email]
  );
  if (existingPendingRows.length) {
    return registrationOtpAcknowledgement(registration.email, startedAt);
  }

  const passwordHash = await bcrypt.hash(registration.password, 10);
  const fullName = normalizeText(registration.firstName + " " + registration.lastName);

  const [existingUserRows] = await pool.execute(
    `SELECT id, username, is_activated FROM users WHERE LOWER(email) = ? LIMIT 1`,
    [registration.email]
  );
  const existingUser = existingUserRows[0];

  let userId;
  let username;
  if (existingUser) {
    if (Number(existingUser.is_activated)) {
      return registrationOtpAcknowledgement(registration.email, startedAt);
    }
    userId = existingUser.id;
    username = existingUser.username;
    await pool.execute(
      `UPDATE users
       SET password_hash = ?, full_name = ?, phone = ?, is_activated = 0, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [passwordHash, fullName, registration.mobile, userId]
    );
  } else {
    const [roleRows] = await pool.execute("SELECT id FROM roles WHERE name = 'customer' LIMIT 1");
    if (!roleRows[0]) throw httpError(500, "Customer role is not configured.");
    username = await uniqueUsername(pool, registration.email, fullName);
    const [result] = await pool.execute(
      `INSERT INTO users
       (role_id, username, email, password_hash, full_name, phone, available_all_stores, is_activated, created_by)
       VALUES (?, ?, ?, ?, ?, ?, 1, 0, ?)`,
      [
        roleRows[0].id,
        username,
        registration.email,
        passwordHash,
        fullName,
        registration.mobile,
        "Customer Registration"
      ]
    );
    userId = result.insertId;
  }

  const otp = String(crypto.randomInt(100000, 1000000));
  const otpHash = await bcrypt.hash(otp, 10);
  const expiresAt = new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000);

  await pool.execute(
    `INSERT INTO customer_registration_otp_entries
     (email, first_name, last_name, mobile_number, password_hash, otp_hash, attempts, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?)
     ON DUPLICATE KEY UPDATE
       first_name = VALUES(first_name),
       last_name = VALUES(last_name),
       mobile_number = VALUES(mobile_number),
       password_hash = VALUES(password_hash),
       otp_hash = VALUES(otp_hash),
       attempts = 0,
       expires_at = VALUES(expires_at),
       updated_at = CURRENT_TIMESTAMP`,
    [
      registration.email,
      registration.firstName,
      registration.lastName,
      registration.mobile,
      passwordHash,
      otpHash,
      expiresAt
    ]
  );

  try {
    await sendCustomerOtpEmail({
      name: registration.firstName + " " + registration.lastName,
      email: registration.email,
      otp,
      expiresInMinutes: OTP_TTL_MINUTES
    });
  } catch (error) {
    await pool.execute("DELETE FROM customer_registration_otp_entries WHERE email = ?", [registration.email]).catch(function () {});
    console.warn("[customer-registration] OTP delivery failed", { code: error && error.code || "EMAIL_DELIVERY_FAILED" });
  }

  return registrationOtpAcknowledgement(registration.email, startedAt);
}

async function registrationOtpAcknowledgement(email, startedAt) {
  const remainingDelayMs = REGISTRATION_RESPONSE_FLOOR_MS - (Date.now() - startedAt);
  if (remainingDelayMs > 0) await new Promise(resolve => setTimeout(resolve, remainingDelayMs));
  return {
    message: REGISTRATION_OTP_ACKNOWLEDGEMENT,
    email,
    expiresInMinutes: OTP_TTL_MINUTES
  };
}

async function verifyCustomerRegistrationOtp(body) {
  await ensureCustomerRegistrationTables();
  const email = normalizeEmail(body && body.email);
  const otp = String(body && body.otp || "").trim();
  if (!email) throw httpError(400, "Email address is required.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw httpError(400, "Enter a valid email address.");
  if (!/^\d{6}$/.test(otp)) throw httpError(400, "Enter the 6-digit OTP sent to your email.");

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [pendingRows] = await connection.execute(
      `SELECT id, email, first_name, last_name, mobile_number, password_hash, otp_hash, attempts, expires_at
       FROM customer_registration_otp_entries
       WHERE email = ?
       LIMIT 1
       FOR UPDATE`,
      [email]
    );
    const pending = pendingRows[0];
    if (!pending) throw httpError(404, "No pending OTP was found for this email. Please request a new code.");
    if (new Date(pending.expires_at).getTime() <= Date.now()) {
      await connection.execute("DELETE FROM customer_registration_otp_entries WHERE id = ?", [pending.id]);
      throw httpError(400, "This OTP has expired. Please request a new code.");
    }
    const otpMatches = await bcrypt.compare(otp, pending.otp_hash);
    if (!otpMatches) {
      await connection.execute("UPDATE customer_registration_otp_entries SET attempts = LEAST(attempts + 1, 100000) WHERE id = ?", [pending.id]);
      const delayMs = Math.min(1500, Math.max(0, Number(pending.attempts) + 1 - 4) * 100);
      await connection.commit();
      if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
      throw httpError(401, "Incorrect OTP. Please use the latest code sent to your email.");
    }

    const [userRows] = await connection.execute(
      `SELECT id, username, email, full_name, phone
       FROM users WHERE LOWER(email) = ? AND is_activated = 0 LIMIT 1`,
      [email]
    );
    if (!userRows.length) throw httpError(404, "Pending registration not found. Please start the registration again.");

    const userRecord = userRows[0];
    const fullName = normalizeText(pending.first_name + " " + pending.last_name);

    await connection.execute(
      `UPDATE users
       SET full_name = ?, phone = ?, password_hash = ?, is_activated = 1, available_all_stores = 1, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [fullName, pending.mobile_number, pending.password_hash, userRecord.id]
    );

    const loyaltyAccount = await createCustomerLoyaltyAccount(connection, userRecord.id);

    await connection.execute("DELETE FROM customer_registration_otp_entries WHERE id = ?", [pending.id]);
    await connection.commit();
    const user = {
      id: userRecord.id,
      username: userRecord.username,
      email: userRecord.email,
      phone: pending.mobile_number,
      contactNumber: pending.mobile_number,
      contact_number: pending.mobile_number,
      fullName,
      full_name: fullName,
      role: "customer",
      isActivated: true,
      is_activated: true,
      availableAllStores: true,
      available_all_stores: true,
      allBranchAccess: true,
      all_branch_access: true,
      storeIds: [],
      store_ids: [],
      accessibleBranches: [],
      accessible_branches: [],
      customerId: loyaltyAccount.customerCode,
      customer_id: loyaltyAccount.customerCode
    };
    return {
      message: "Customer account activated successfully.",
      user,
      customer: {
        id: userRecord.id,
        email: userRecord.email,
        fullName,
        customerId: loyaltyAccount.customerCode,
        customer_id: loyaltyAccount.customerCode
      },
      loyalty: loyaltyAccount
    };
  } catch (error) {
    await connection.rollback().catch(function () {});
    if (error && error.code === "ER_DUP_ENTRY") throw httpError(409, EMAIL_IN_USE_MESSAGE);
    throw error;
  } finally {
    connection.release();
  }
}

async function handleGoogleCustomerAuthentication(body) {
  await ensureCustomerRegistrationTables();
  const googleProfile = body && body.code
    ? await verifyGoogleAuthorizationCode(body.code, body.redirect_uri)
    : await verifyGoogleIdToken(body && (body.credential || body.idToken || body.id_token));
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    let existingUser = await findCustomerByGoogleSubject(connection, googleProfile.googleSubject);
    if (!existingUser) existingUser = await findCustomerByEmail(connection, googleProfile.email);
    if (existingUser) {
      assertGoogleCustomerCanSignIn(existingUser);
      const loyaltyAccount = await createCustomerLoyaltyAccount(connection, existingUser.id);
      await linkGoogleAccount(connection, existingUser.id, googleProfile);
      await connection.commit();
      return Object.assign(googleRegistrationResult(existingUser.id, {
        username: existingUser.username,
        email: existingUser.email,
        fullName: existingUser.full_name,
        phone: existingUser.phone,
        profileImageUrl: existingUser.profile_image_url || googleProfile.profileImageUrl
      }, loyaltyAccount, "Signed in with Google."), {
        status: "authenticated",
        redirectUrl: "/views/customer/dashboard.html"
      });
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }

  const registrationToken = storeVerifiedGoogleProfile(googleProfile);
  return {
    status: "needs_registration",
    message: "Complete your customer registration.",
    registrationToken,
    registration_token: registrationToken,
    redirectUrl: GOOGLE_COMPLETION_PATH,
    redirect_url: GOOGLE_COMPLETION_PATH,
    profile: publicGoogleProfile(googleProfile)
  };
}

async function completeGoogleCustomerRegistration(body) {
  await ensureCustomerRegistrationTables();
  const registrationToken = normalizeText(body && (body.registrationToken || body.registration_token));
  const verifiedProfile = getVerifiedGoogleProfile(registrationToken);
  const registration = normalizeGoogleRegistration({
    profile: verifiedProfile,
    mobile: body && (body.mobile || body.mobileNumber || body.mobile_number)
  });
  validateGoogleRegistration(registration);

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    if (registration.googleSubject) {
      const [googleRows] = await connection.execute(
        `SELECT customer_google_accounts.user_id, users.email, roles.name AS role
         FROM customer_google_accounts
         JOIN users ON users.id = customer_google_accounts.user_id
         JOIN roles ON roles.id = users.role_id
         WHERE customer_google_accounts.google_subject = ?
         LIMIT 1`,
        [registration.googleSubject]
      );
      const linked = googleRows[0];
      if (linked && normalizeEmail(linked.email) !== registration.email) {
        throw httpError(409, "This Google account is already linked to another customer account.");
      }
    }

    const [existingRows] = await connection.execute(
      `SELECT users.id, users.username, users.email, users.full_name, users.phone, users.profile_image_url, users.is_active,
              users.is_activated, users.available_all_stores, roles.name AS role
       FROM users
       JOIN roles ON roles.id = users.role_id
       WHERE LOWER(users.email) = ?
       LIMIT 1`,
      [registration.email]
    );
    const existingUser = existingRows[0];
    if (existingUser) {
      if (String(existingUser.role || "").toLowerCase() !== "customer") {
        throw httpError(409, STAFF_ROLES.has(String(existingUser.role || "").toLowerCase())
          ? GOOGLE_CUSTOMER_ONLY_MESSAGE
          : EMAIL_IN_USE_MESSAGE);
      }
      if (!Number(existingUser.is_active)) {
        throw httpError(403, "Your account has been disabled. Please contact support.");
      }
      await ensureMobileAvailable(connection, registration.mobile, existingUser.id);
      await connection.execute(
        `UPDATE users
         SET phone = ?, profile_image_url = COALESCE(NULLIF(profile_image_url, ''), ?),
             is_activated = 1, available_all_stores = 1, updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [registration.mobile, registration.profileImageUrl || null, existingUser.id]
      );
      const loyaltyAccount = await createCustomerLoyaltyAccount(connection, existingUser.id);
      await linkGoogleAccount(connection, existingUser.id, registration);
      await connection.commit();
      deleteVerifiedGoogleProfile(registrationToken);
      return googleRegistrationResult(existingUser.id, {
        username: existingUser.username,
        email: existingUser.email,
        fullName: existingUser.full_name,
        phone: registration.mobile,
        profileImageUrl: existingUser.profile_image_url || registration.profileImageUrl
      }, loyaltyAccount, "Signed in with Google.");
    }

    await ensureMobileAvailable(connection, registration.mobile);
    const [roleRows] = await connection.execute("SELECT id FROM roles WHERE name = 'customer' LIMIT 1");
    if (!roleRows[0]) throw httpError(500, "Customer role is not configured.");

    const fullName = normalizeText(registration.firstName + " " + registration.lastName);
    const username = await uniqueUsername(connection, registration.email, fullName);
    const [result] = await connection.execute(
      `INSERT INTO users
       (role_id, username, email, password_hash, full_name, phone, profile_image_url, available_all_stores, is_activated, created_by)
       VALUES (?, ?, ?, NULL, ?, ?, ?, 1, 1, ?)`,
      [
        roleRows[0].id,
        username,
        registration.email,
        fullName,
        registration.mobile,
        registration.profileImageUrl || null,
        "Google Registration"
      ]
    );
    const loyaltyAccount = await createCustomerLoyaltyAccount(connection, result.insertId);
    await linkGoogleAccount(connection, result.insertId, registration);
    await connection.commit();
    deleteVerifiedGoogleProfile(registrationToken);
    return googleRegistrationResult(result.insertId, {
      username,
      email: registration.email,
      fullName,
      phone: registration.mobile,
      profileImageUrl: registration.profileImageUrl
    }, loyaltyAccount, "Account created successfully.");
  } catch (error) {
    await connection.rollback().catch(function () {});
    if (error && error.code === "ER_DUP_ENTRY") throw httpError(409, EMAIL_IN_USE_MESSAGE);
    throw error;
  } finally {
    connection.release();
  }
}

function validateRegistration(registration) {
  if (!registration.firstName) throw httpError(400, "First name is required.");
  if (!registration.lastName) throw httpError(400, "Last name is required.");
  if (!registration.email) throw httpError(400, "Email address is required.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(registration.email)) throw httpError(400, "Enter a valid email address.");
  if (!registration.mobile) throw httpError(400, "Mobile number is required.");
  if (!registration.password) throw httpError(400, "Password is required.");
  if (registration.password.length < 8) throw httpError(400, "Password must be at least 8 characters.");
  if (registration.password !== registration.confirmPassword) {
    throw httpError(400, "Passwords do not match. Please check both password fields.");
  }
}

function validateGoogleRegistration(registration) {
  if (!registration.firstName) throw httpError(400, "First name is required from your Google account.");
  if (!registration.lastName) throw httpError(400, "Last name is required from your Google account.");
  if (!registration.email) throw httpError(400, "Email address is required from your Google account.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(registration.email)) throw httpError(400, "Enter a valid email address.");
  if (!registration.googleEmailVerified) throw httpError(400, "Google email verification is required.");
  validateMobile(registration.mobile);
}

function validateMobile(mobile) {
  if (!mobile) throw httpError(400, "Mobile number is required.");
  if (!/^(09\d{9}|\+639\d{9})$/.test(mobile)) throw httpError(400, "Enter a valid Philippine mobile number (e.g. 09171234567 or +639171234567).");
}

async function ensureSystemEmailAvailable(email) {
  if (!await isSystemEmailAvailable(email)) throw httpError(409, EMAIL_IN_USE_MESSAGE);
}

async function ensureMobileAvailable(connection, mobile, excludeUserId) {
  const normalizedMobile = normalizeMobile(mobile);
  validateMobile(normalizedMobile);
  const params = [normalizedMobile];
  let sql = "SELECT id FROM users WHERE phone = ?";
  if (excludeUserId) {
    sql += " AND id <> ?";
    params.push(excludeUserId);
  }
  sql += " LIMIT 1";
  const [rows] = await connection.execute(sql, params);
  if (rows.length) throw httpError(409, MOBILE_IN_USE_MESSAGE);
}

async function ensureCustomerGoogleAccountsTable() {
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS customer_google_accounts (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      user_id INT UNSIGNED NOT NULL UNIQUE,
      google_subject VARCHAR(191) DEFAULT NULL,
      google_email VARCHAR(150) NOT NULL,
      google_first_name VARCHAR(100) DEFAULT NULL,
      google_last_name VARCHAR(100) DEFAULT NULL,
      google_picture_url TEXT DEFAULT NULL,
      email_verified TINYINT(1) NOT NULL DEFAULT 1,
      linked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY idx_customer_google_subject_unique (google_subject),
      INDEX idx_customer_google_email (google_email),
      CONSTRAINT fk_customer_google_accounts_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`
  );
  await ensureCustomerGoogleAccountColumn("google_first_name", "VARCHAR(100) DEFAULT NULL AFTER google_email");
  await ensureCustomerGoogleAccountColumn("google_last_name", "VARCHAR(100) DEFAULT NULL AFTER google_first_name");
  await ensureCustomerGoogleAccountColumn("google_picture_url", "TEXT DEFAULT NULL AFTER google_last_name");
}

async function ensureCustomerGoogleAccountColumn(name, definition) {
  try {
    await pool.execute("ALTER TABLE customer_google_accounts ADD COLUMN " + name + " " + definition);
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
}

async function linkGoogleAccount(connection, userId, registration) {
  await connection.execute(
    `INSERT INTO customer_google_accounts
     (user_id, google_subject, google_email, google_first_name, google_last_name, google_picture_url, email_verified)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       google_subject = VALUES(google_subject),
       google_email = VALUES(google_email),
       google_first_name = VALUES(google_first_name),
       google_last_name = VALUES(google_last_name),
       google_picture_url = VALUES(google_picture_url),
       email_verified = VALUES(email_verified),
       updated_at = CURRENT_TIMESTAMP`,
    [
      userId,
      registration.googleSubject || null,
      registration.email,
      registration.firstName || null,
      registration.lastName || null,
      registration.profileImageUrl || null,
      registration.googleEmailVerified ? 1 : 0
    ]
  );
}

async function verifyGoogleIdToken(credential) {
  const idToken = String(credential || "").trim();
  if (!idToken) throw httpError(400, "Google credential is required.");
  if (!env.google.clientId) throw httpError(503, "Google Sign-In is not configured.");
  if (!googleOAuthClient) googleOAuthClient = googleClient();
  let ticket;
  try {
    ticket = await googleOAuthClient.verifyIdToken({
      idToken,
      audience: env.google.clientId
    });
  } catch (error) {
    throw httpError(401, "Google authentication failed. Please try again.");
  }
  const payload = ticket.getPayload() || {};
  const profile = normalizeGoogleRegistration({
    googleSubject: payload.sub,
    email: payload.email,
    firstName: payload.given_name,
    lastName: payload.family_name,
    emailVerified: payload.email_verified === true || payload.email_verified === "true",
    profileImageUrl: payload.picture
  });
  if (!profile.googleSubject) throw httpError(401, "Google authentication did not include a user ID.");
  if (!profile.email) throw httpError(401, "Google authentication did not include an email address.");
  if (!profile.googleEmailVerified) throw httpError(401, "Google email verification is required.");
  if (!profile.firstName || !profile.lastName) {
    const names = splitGoogleName(payload.name || payload.email);
    profile.firstName = profile.firstName || names.firstName;
    profile.lastName = profile.lastName || names.lastName;
  }
  return profile;
}

async function verifyGoogleAuthorizationCode(value, redirectUri) {
  const code = String(value || "").trim();
  if (!code) throw httpError(400, "Google authorization code is required.");
  if (!env.google.clientId || !env.google.clientSecret) throw httpError(503, "Google Sign-In is not configured.");
  const client = googleClient();
  let tokenResponse;
  try {
    tokenResponse = await client.getToken({
      code,
      redirect_uri: redirectUri || "postmessage"
    });
  } catch (error) {
    throw httpError(401, "Google authentication failed. Please try again.");
  }
  const idToken = tokenResponse && tokenResponse.tokens && tokenResponse.tokens.id_token;
  if (!idToken) throw httpError(401, "Google authentication did not return an ID token.");
  return verifyGoogleIdToken(idToken);
}

function googleClient() {
  if (!googleOAuthClient) googleOAuthClient = new OAuth2Client(env.google.clientId, env.google.clientSecret, "postmessage");
  return googleOAuthClient;
}

async function findCustomerByGoogleSubject(connection, googleSubject) {
  if (!googleSubject) return null;
  const [rows] = await connection.execute(
    `SELECT users.id, users.username, users.email, users.full_name, users.phone, users.profile_image_url,
            users.is_active, users.is_activated, users.available_all_stores, roles.name AS role
     FROM customer_google_accounts
     JOIN users ON users.id = customer_google_accounts.user_id
     JOIN roles ON roles.id = users.role_id
     WHERE customer_google_accounts.google_subject = ?
     LIMIT 1`,
    [googleSubject]
  );
  return rows[0] || null;
}

async function findCustomerByEmail(connection, email) {
  const [rows] = await connection.execute(
    `SELECT users.id, users.username, users.email, users.full_name, users.phone, users.profile_image_url,
            users.is_active, users.is_activated, users.available_all_stores, roles.name AS role
     FROM users
     JOIN roles ON roles.id = users.role_id
     WHERE LOWER(users.email) = ?
     LIMIT 1`,
    [normalizeEmail(email)]
  );
  return rows[0] || null;
}

function assertGoogleCustomerCanSignIn(user) {
  if (String(user && user.role || "").toLowerCase() !== "customer") {
    throw httpError(409, STAFF_ROLES.has(String(user && user.role || "").toLowerCase())
      ? GOOGLE_CUSTOMER_ONLY_MESSAGE
      : EMAIL_IN_USE_MESSAGE);
  }
  if (!Number(user.is_active)) throw httpError(403, "Your account has been disabled. Please contact support.");
  if (!Number(user.is_activated)) throw httpError(403, "Your account is not active. Please contact support.");
}

function storeVerifiedGoogleProfile(profile, existingToken) {
  pruneGoogleRegistrationProfiles();
  const token = existingToken || crypto.randomBytes(32).toString("hex");
  googleRegistrationProfiles.set(token, {
    profile: Object.assign({}, profile),
    expiresAt: Date.now() + GOOGLE_REGISTRATION_TTL_MS
  });
  return token;
}

function getVerifiedGoogleProfile(token) {
  pruneGoogleRegistrationProfiles();
  const cleanToken = normalizeText(token);
  if (!cleanToken) throw httpError(400, "Google registration session is required.");
  const entry = googleRegistrationProfiles.get(cleanToken);
  if (!entry) throw httpError(401, "Your Google registration session has expired. Please continue with Google again.");
  return entry.profile;
}

function deleteVerifiedGoogleProfile(token) {
  const cleanToken = normalizeText(token);
  if (cleanToken) googleRegistrationProfiles.delete(cleanToken);
}

function pruneGoogleRegistrationProfiles() {
  const now = Date.now();
  googleRegistrationProfiles.forEach(function (entry, token) {
    if (!entry || Number(entry.expiresAt || 0) <= now) googleRegistrationProfiles.delete(token);
  });
}

function publicGoogleProfile(profile) {
  return {
    firstName: profile.firstName,
    first_name: profile.firstName,
    lastName: profile.lastName,
    last_name: profile.lastName,
    email: profile.email,
    picture: profile.profileImageUrl || "",
    profileImageUrl: profile.profileImageUrl || "",
    profile_image_url: profile.profileImageUrl || ""
  };
}

function splitGoogleName(value) {
  const clean = normalizeText(String(value || "").split("@")[0]);
  const parts = clean.split(" ").filter(Boolean);
  return {
    firstName: parts[0] || "Customer",
    lastName: parts.slice(1).join(" ") || "Google"
  };
}

function googleRegistrationResult(userId, userSource, loyaltyAccount, message) {
  const user = {
    id: userId,
    username: userSource.username,
    email: userSource.email,
    phone: userSource.phone,
    contactNumber: userSource.phone,
    contact_number: userSource.phone,
    fullName: userSource.fullName,
    full_name: userSource.fullName,
    profileImageUrl: userSource.profileImageUrl || null,
    profile_image_url: userSource.profileImageUrl || null,
    role: "customer",
    isActivated: true,
    is_activated: true,
    availableAllStores: true,
    available_all_stores: true,
    allBranchAccess: true,
    all_branch_access: true,
    storeIds: [],
    store_ids: [],
    accessibleBranches: [],
    accessible_branches: [],
    customerId: loyaltyAccount.customerCode,
    customer_id: loyaltyAccount.customerCode
  };
  return {
    message,
    user,
    customer: {
      id: userId,
      email: userSource.email,
      fullName: userSource.fullName,
      customerId: loyaltyAccount.customerCode,
      customer_id: loyaltyAccount.customerCode
    },
    loyalty: loyaltyAccount
  };
}

async function isSystemEmailAvailable(email) {
  const [rows] = await pool.execute("SELECT id, is_activated FROM users WHERE LOWER(email) = ? LIMIT 1", [email]);
  if (!rows.length) return true;
  return !Number(rows[0].is_activated);
}

async function ensureUsersEmailUniqueIndex() {
  const [indexes] = await pool.execute("SHOW INDEX FROM users WHERE Column_name = 'email'");
  const hasUniqueEmailIndex = indexes.some(function (index) {
    return Number(index.Non_unique) === 0;
  });
  if (hasUniqueEmailIndex) return;
  await pool.execute("ALTER TABLE users ADD UNIQUE INDEX idx_users_email_unique (email)");
}

async function uniqueUsername(connection, email, name) {
  const emailBase = String(email || "").split("@")[0];
  const nameBase = String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
  const base = (emailBase || nameBase || "customer").toLowerCase().replace(/[^a-z0-9._-]+/g, "") || "customer";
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
  checkCustomerRegistrationEmailAvailability,
  checkCustomerRegistrationPendingStatus,
  findAnyPendingRegistrationByEmail,
  completeGoogleCustomerRegistration,
  getGoogleClientConfig,
  handleGoogleCustomerAuthentication,
  requestCustomerRegistrationOtp,
  verifyCustomerRegistrationOtp
};
