const express = require("express");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const pool = require("../../config/database");
const { ensureEmployeeTables } = require("../../services/databaseSchemaService");
const { getCurrentSession } = require("../../middleware/authMiddleware");
const {
  sendAccountEmailChangedEmail,
  sendAccountEmailChangedOldAddressNotice,
  sendAuthorizationPinChangedEmail,
  sendAuthorizationPinResetEmail,
  sendPasswordChangedEmail,
  sendProfileNameChangedEmail
} = require("../../services/emailService");
const { httpError } = require("../../utils/httpError");

const router = express.Router();
const { accountSecurityEmailLimit } = require("../../middleware/externalApiProtection");
const authorizationPinResetRequests = new Map();
const AUTHORIZATION_PIN_RESET_COOLDOWN_MS = 60 * 1000;

router.get("/", async (req, res, next) => {
  try {
    const userId = Number(req.user && req.user.id);
    if (!Number.isInteger(userId) || userId <= 0) throw httpError(401, "Authentication is required.");

    await ensureEmployeeTables();
    const [rows] = await pool.execute(
      `SELECT id, username, email, full_name, phone, profile_image_url, password_hash, updated_at
       FROM users
       WHERE id = ? AND is_active = 1
       LIMIT 1`,
      [userId]
    );
    const account = rows[0];
    if (!account) throw httpError(404, "Account not found.");

    res.json({
      user: Object.assign({}, req.user, {
        id: account.id,
        username: account.username,
        email: account.email,
        phone: account.phone,
        contactNumber: account.phone,
        contact_number: account.phone,
        fullName: account.full_name,
        full_name: account.full_name,
        hasPassword: Boolean(account.password_hash),
        has_password: Boolean(account.password_hash),
        profileImageUrl: account.profile_image_url,
        profile_image_url: account.profile_image_url,
        updatedAt: account.updated_at,
        updated_at: account.updated_at
      })
    });
  } catch (error) {
    next(error);
  }
});

router.put("/", accountSecurityEmailLimit, async (req, res, next) => {
  try {
    const userId = Number(req.user && req.user.id);
    if (!Number.isInteger(userId) || userId <= 0) throw httpError(401, "Authentication is required.");

    const fullName = normalizeText(req.body && (req.body.fullName || req.body.full_name));
    const requestedUsername = normalizeText(req.body && req.body.username);
    const email = normalizeEmail(req.body && req.body.email);
    let phone = normalizeText(req.body && (req.body.phone || req.body.contactNumber || req.body.contact_number));
    const currentPassword = String(req.body && (req.body.currentPassword || req.body.current_password) || "");
    const newPassword = String(req.body && (req.body.newPassword || req.body.new_password) || "");
    const confirmPassword = String(req.body && (req.body.confirmPassword || req.body.confirm_password) || "");
    const passwordChangeRequested = Boolean(newPassword || confirmPassword);

    if (!fullName) throw httpError(400, "Full name is required.");
    if (!email) throw httpError(400, "Email address is required.");
    if (!validEmail(email)) throw httpError(400, "Enter a valid email address.");
    if (isCustomerProfile(req.user)) {
      if (!phone) throw httpError(400, "Mobile number is required.");
      if (!validMobileNumber(phone)) throw httpError(400, "Enter a valid mobile number.");
    }

    await ensureEmployeeTables();
    const changedAt = new Date();
    const connection = await pool.getConnection();
    let previous = null;
    let updated = {};
    let nameChange = null;
    let emailChange = null;
    let passwordChange = null;
    let nextHash = null;

    try {
      await connection.beginTransaction();
      const [currentRows] = await connection.execute(
        `SELECT id, username, email, full_name, phone, profile_image_url, password_hash
         FROM users
         WHERE id = ? AND is_active = 1
         LIMIT 1
         FOR UPDATE`,
        [userId]
      );
      previous = currentRows[0];
      if (!previous) throw httpError(404, "Account not found.");

      const previousEmail = normalizeEmail(previous.email);
      const emailChanged = previousEmail !== email;
      if (!phone) phone = normalizeText(previous.phone);
      const username = accountUsernameAfterEmailChange(previous, requestedUsername || previous.username || previous.email, email);
      const [duplicates] = await connection.execute(
        "SELECT id FROM users WHERE (LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?)) AND id <> ? LIMIT 1",
        [username, email, userId]
      );
      if (duplicates.length) throw httpError(409, "Username or email is already used by another account.");

      if (passwordChangeRequested) {
        if (!previous.password_hash && !isCustomerProfile(req.user)) {
          throw httpError(403, "Password setup is not available for this account.");
        }
        if (previous.password_hash && !currentPassword) {
          throw httpError(400, "Current password is required to change password.");
        }
        if (!newPassword) throw httpError(400, "New password is required.");
        if (newPassword.length < 8) throw httpError(400, "New password must be at least 8 characters.");
        if (newPassword !== confirmPassword) throw httpError(400, "New password and confirmation do not match.");
        if (previous.password_hash && newPassword === currentPassword) {
          throw httpError(400, "New password must be different from the current password.");
        }
      }

      if (passwordChangeRequested && previous.password_hash) {
        const passwordHash = previous.password_hash;
        const passwordMatches = passwordHash ? await bcrypt.compare(currentPassword, passwordHash) : false;
        if (!passwordMatches) throw httpError(401, "Current password is incorrect.");
      }

      if (passwordChangeRequested) {
        nextHash = await bcrypt.hash(newPassword, 10);
        passwordChange = { method: "profile_password" };
      }

      const assignments = [
        "username = ?",
        "email = ?",
        "full_name = ?",
        "phone = ?"
      ];
      const values = [username, email, fullName, phone];
      if (nextHash) {
        assignments.push("password_hash = ?");
        values.push(nextHash);
      }
      if (emailChanged || nextHash) {
        assignments.push("password_reset_token = NULL");
        assignments.push("password_reset_expires_at = NULL");
      }
      assignments.push("updated_at = CURRENT_TIMESTAMP");
      values.push(userId);
      await connection.execute(
        "UPDATE users SET " + assignments.join(", ") + " WHERE id = ?",
        values
      );

      const previousName = normalizeText(previous.full_name);
      const nextName = normalizeText(fullName);
      if (previousName !== nextName) {
        nameChange = { previousName, newName: nextName };
        await insertAccountAuditLog(connection, {
          userId,
          userName: nextName,
          userEmail: email,
          eventType: "name_change",
          actorUserId: userId,
          actorName: nextName,
          ipAddress: clientIp(req),
          userAgent: req.get("user-agent") || "",
          detail: nameChange
        });
      }
      if (emailChanged) {
        emailChange = { previousEmail: previousEmail, newEmail: email };
        await insertAccountAuditLog(connection, {
          userId,
          userName: nextName,
          userEmail: email,
          eventType: "email_change",
          actorUserId: userId,
          actorName: nextName,
          ipAddress: clientIp(req),
          userAgent: req.get("user-agent") || "",
          detail: emailChange
        });
      }
      if (passwordChange) {
        await insertAccountAuditLog(connection, {
          userId,
          userName: nextName,
          userEmail: email,
          eventType: "password_change",
          actorUserId: userId,
          actorName: nextName,
          ipAddress: clientIp(req),
          userAgent: req.get("user-agent") || "",
          detail: passwordChange
        });
      }

      const [updatedRows] = await connection.execute(
        "SELECT id, username, email, full_name, phone, profile_image_url FROM users WHERE id = ? LIMIT 1",
        [userId]
      );
      updated = updatedRows[0] || {};
      await connection.commit();
    } catch (error) {
      try {
        await connection.rollback();
      } catch (_rollbackError) {}
      throw error;
    } finally {
      connection.release();
    }

    const emailDelivery = await deliverAccountSecurityEmails([
      nameChange ? {
        type: "name_change",
        send: function () {
          return sendProfileNameChangedEmail(updated, Object.assign({ changedAt }, nameChange), req.user);
        }
      } : null,
      emailChange ? {
        type: "email_change_new",
        send: function () {
          return sendAccountEmailChangedEmail(updated, Object.assign({ changedAt }, emailChange), req.user);
        }
      } : null,
      emailChange ? {
        type: "email_change_old_notice",
        send: function () {
          return sendAccountEmailChangedOldAddressNotice({
            email: emailChange.previousEmail,
            name: previous.full_name || previous.username || previous.email
          }, { changedAt }, req.user);
        }
      } : null,
      passwordChange ? {
        type: "password_change",
        send: function () {
          return sendPasswordChangedEmail(updated, { changedAt }, req.user);
        }
      } : null
    ]);

    res.json({
      message: responseMessage(passwordChange ? "Password updated successfully." : "Profile updated successfully.", emailDelivery),
      passwordChanged: Boolean(passwordChange),
      password_changed: Boolean(passwordChange),
      emailNotifications: emailDelivery,
      user: Object.assign({}, req.user, {
        id: updated.id || userId,
        username: updated.username,
        email: updated.email,
        phone: updated.phone,
        contactNumber: updated.phone,
        contact_number: updated.phone,
        fullName: updated.full_name,
        full_name: updated.full_name,
        hasPassword: Boolean(previous.password_hash || nextHash),
        has_password: Boolean(previous.password_hash || nextHash),
        profileImageUrl: updated.profile_image_url,
        profile_image_url: updated.profile_image_url
      })
    });
  } catch (error) {
    next(error);
  }
});

router.put("/password", accountSecurityEmailLimit, async (req, res, next) => {
  try {
    const userId = Number(req.user && req.user.id);
    if (!Number.isInteger(userId) || userId <= 0) throw httpError(401, "Authentication is required.");

    const currentPassword = String(req.body && (req.body.currentPassword || req.body.current_password) || "");
    const newPassword = String(req.body && (req.body.newPassword || req.body.new_password) || "");
    const confirmPassword = String(req.body && (req.body.confirmPassword || req.body.confirm_password) || "");

    if (!currentPassword) throw httpError(400, "Current password is required to change password.");
    if (!newPassword) throw httpError(400, "New password is required.");
    if (newPassword.length < 8) throw httpError(400, "New password must be at least 8 characters.");
    if (newPassword !== confirmPassword) throw httpError(400, "New password and confirmation do not match.");
    if (newPassword === currentPassword) throw httpError(400, "New password must be different from the current password.");

    await ensureEmployeeTables();
    const changedAt = new Date();
    const connection = await pool.getConnection();
    let updated = {};
    try {
      await connection.beginTransaction();
      const [rows] = await connection.execute(
        `SELECT id, username, email, full_name, password_hash
         FROM users
         WHERE id = ? AND is_active = 1
         LIMIT 1
         FOR UPDATE`,
        [userId]
      );
      const account = rows[0];
      if (!account) throw httpError(404, "Account not found.");

      const passwordHash = account.password_hash;
      const passwordMatches = passwordHash ? await bcrypt.compare(currentPassword, passwordHash) : false;
      if (!passwordMatches) throw httpError(401, "Current password is incorrect.");

      const nextHash = await bcrypt.hash(newPassword, 10);
      await connection.execute(
        `UPDATE users
         SET password_hash = ?, password_reset_token = NULL, password_reset_expires_at = NULL,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [nextHash, userId]
      );
      await insertAccountAuditLog(connection, {
        userId,
        userName: account.full_name || account.username || "",
        userEmail: account.email || "",
        eventType: "password_change",
        actorUserId: userId,
        actorName: account.full_name || account.username || "",
        ipAddress: clientIp(req),
        userAgent: req.get("user-agent") || "",
        detail: { method: "profile_security" }
      });
      updated = account;
      await connection.commit();
    } catch (error) {
      try {
        await connection.rollback();
      } catch (_rollbackError) {}
      throw error;
    } finally {
      connection.release();
    }

    const emailDelivery = await deliverAccountSecurityEmails([{
      type: "password_change",
      send: function () {
        return sendPasswordChangedEmail(updated, { changedAt }, req.user);
      }
    }]);

    res.json({
      message: responseMessage("Password changed.", emailDelivery),
      emailNotifications: emailDelivery
    });
  } catch (error) {
    next(error);
  }
});

router.put("/picture", async (req, res, next) => {
  try {
    const userId = Number(req.user && req.user.id);
    if (!Number.isInteger(userId) || userId <= 0) throw httpError(401, "Authentication is required.");

    const imageUrl = normalizeProfileImage(req.body && (req.body.profileImageUrl || req.body.profile_image_url));
    await ensureEmployeeTables();
    await pool.execute(
      "UPDATE users SET profile_image_url = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
      [imageUrl, userId]
    );

    res.json({
      user: Object.assign({}, req.user, {
        profileImageUrl: imageUrl,
        profile_image_url: imageUrl
      }),
      profileImageUrl: imageUrl,
      profile_image_url: imageUrl,
      message: imageUrl ? "Profile picture updated." : "Profile picture removed."
    });
  } catch (error) {
    next(error);
  }
});

router.put("/authorization-pin", accountSecurityEmailLimit, async (req, res, next) => {
  try {
    const userId = Number(req.user && req.user.id);
    if (!Number.isInteger(userId) || userId <= 0) throw httpError(401, "Authentication is required.");
    const role = String(req.user && req.user.role || "").toLowerCase();
    if (role !== "owner" && role !== "manager") throw httpError(403, "Authorization PIN is only available for Owner and Manager accounts.");

    const currentPin = normalizePin(req.body && (req.body.currentPin || req.body.current_pin));
    const newPin = normalizePin(req.body && (req.body.newPin || req.body.new_pin));
    const confirmPin = normalizePin(req.body && (req.body.confirmPin || req.body.confirm_pin));
    if (!currentPin) throw httpError(400, "Current PIN is required.");
    if (!/^\d{4,6}$/.test(newPin)) throw httpError(400, "New PIN must be 4 to 6 digits.");
    if (newPin !== confirmPin) throw httpError(400, "New PIN and confirmation do not match.");
    if (newPin === currentPin) throw httpError(400, "New PIN must be different from the current PIN.");

    await ensureEmployeeTables();
    const changedAt = new Date();
    const connection = await pool.getConnection();
    let updated = {};
    try {
      await connection.beginTransaction();
      const [rows] = await connection.execute(
        `SELECT id, username, email, full_name, authorization_pin_hash,
                temporary_authorization_pin_hash, temporary_authorization_pin_expires_at,
                authorization_pin_must_change
         FROM users
         WHERE id = ? AND is_active = 1
         LIMIT 1
         FOR UPDATE`,
        [userId]
      );
      const account = rows[0];
      const pinHash = account && account.authorization_pin_hash;
      const permanentMatches = Boolean(pinHash && await bcrypt.compare(currentPin, pinHash));
      const temporaryExpiresAt = account && account.temporary_authorization_pin_expires_at
        ? new Date(account.temporary_authorization_pin_expires_at)
        : null;
      const temporaryActive = Boolean(
        account &&
        account.temporary_authorization_pin_hash &&
        temporaryExpiresAt &&
        temporaryExpiresAt.getTime() > Date.now()
      );
      const temporaryMatches = Boolean(
        temporaryActive &&
        await bcrypt.compare(currentPin, account.temporary_authorization_pin_hash)
      );
      if (!permanentMatches && !temporaryMatches) {
        const temporaryExpired = Boolean(
          account &&
          account.temporary_authorization_pin_hash &&
          temporaryExpiresAt &&
          temporaryExpiresAt.getTime() <= Date.now()
        );
        const expiredTemporaryMatches = Boolean(
          temporaryExpired &&
          await bcrypt.compare(currentPin, account.temporary_authorization_pin_hash)
        );
        if (expiredTemporaryMatches) {
          throw httpError(401, "Temporary PIN has expired. Request another temporary PIN.");
        }
        throw httpError(401, "Current PIN is incorrect.");
      }
      const nextHash = await bcrypt.hash(newPin, 10);
      await connection.execute(
        `UPDATE users
         SET authorization_pin_hash = ?,
             temporary_authorization_pin_hash = NULL,
             temporary_authorization_pin_expires_at = NULL,
             authorization_pin_must_change = 0,
             pin_code = NULL,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [nextHash, userId]
      );
      await insertAccountAuditLog(connection, {
        userId,
        userName: account.full_name || account.username || "",
        userEmail: account.email || "",
        eventType: "pin_change",
        actorUserId: userId,
        actorName: account.full_name || account.username || "",
        ipAddress: clientIp(req),
        userAgent: req.get("user-agent") || "",
        detail: { method: "authorization_pin" }
      });
      updated = account || {};
      await connection.commit();
    } catch (error) {
      try {
        await connection.rollback();
      } catch (_rollbackError) {}
      throw error;
    } finally {
      connection.release();
    }

    const emailDelivery = await deliverAccountSecurityEmails([{
      type: "pin_change",
      send: function () {
        return sendAuthorizationPinChangedEmail(updated, { changedAt }, req.user);
      }
    }]);
    const userPinState = clearCurrentSessionPinRecoveryState(req);
    res.json({
      message: responseMessage("Authorization PIN updated.", emailDelivery),
      user: userPinState,
      emailNotifications: emailDelivery
    });
  } catch (error) {
    next(error);
  }
});

router.post("/authorization-pin/forgot", accountSecurityEmailLimit, async (req, res, next) => {
  try {
    const userId = Number(req.user && req.user.id);
    if (!Number.isInteger(userId) || userId <= 0) throw httpError(401, "Authentication is required.");
    const role = String(req.user && req.user.role || "").toLowerCase();
    if (role !== "owner" && role !== "manager") throw httpError(403, "Authorization PIN is only available for Owner and Manager accounts.");
    const lastRequest = authorizationPinResetRequests.get(userId) || 0;
    if (Date.now() - lastRequest < AUTHORIZATION_PIN_RESET_COOLDOWN_MS) {
      throw httpError(429, "Please wait before requesting another Authorization PIN.");
    }
    authorizationPinResetRequests.set(userId, Date.now());

    await ensureEmployeeTables();
    const temporaryPin = String(crypto.randomInt(100000, 1000000));
    const temporaryPinHash = await bcrypt.hash(temporaryPin, 10);
    const changedAt = new Date();
    const expiresAt = new Date(changedAt.getTime() + 15 * 60 * 1000);
    const [accountRows] = await pool.execute(
      `SELECT id, username, email, full_name FROM users
       WHERE id = ? AND is_active = 1 LIMIT 1`,
      [userId]
    );
    const account = accountRows[0];
    if (!account) throw httpError(404, "Account not found.");
    if (!validEmail(account.email)) throw httpError(400, "A valid account email is required to reset the Authorization PIN.");

    const delivery = await sendAuthorizationPinResetEmail(account, {
      authorizationPin: temporaryPin,
      changedAt,
      expiresAt
    }, req.user);
    if (!delivery || delivery.skipped || delivery.ok === false) {
      await insertAccountAuditLog(pool, {
        userId,
        userName: account.full_name || account.username || "",
        userEmail: account.email,
        eventType: "pin_reset_email_failed",
        actorUserId: userId,
        actorName: account.full_name || account.username || "",
        ipAddress: clientIp(req),
        userAgent: req.get("user-agent") || "",
        detail: { method: "forgot_authorization_pin" }
      });
      throw httpError(502, "The temporary PIN email could not be delivered. Your current PIN is still active.");
    }

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      await connection.execute(
        `UPDATE users
         SET temporary_authorization_pin_hash = ?,
             temporary_authorization_pin_expires_at = ?,
             authorization_pin_must_change = 0,
             pin_code = NULL,
             updated_at = CURRENT_TIMESTAMP
          WHERE id = ?`,
        [temporaryPinHash, expiresAt, userId]
      );
      await insertAccountAuditLog(connection, {
        userId,
        userName: account.full_name || account.username || "",
        userEmail: account.email,
        eventType: "pin_reset_requested",
        actorUserId: userId,
        actorName: account.full_name || account.username || "",
        ipAddress: clientIp(req),
        userAgent: req.get("user-agent") || "",
        detail: { method: "forgot_authorization_pin" }
      });
      await connection.commit();
    } catch (error) {
      try { await connection.rollback(); } catch (_rollbackError) {}
      throw error;
    } finally {
      connection.release();
    }
    const userPinState = updateCurrentSessionPinRecoveryState(req, {
      authorizationPinMustChange: false,
      authorization_pin_must_change: false,
      temporaryAuthorizationPinExpiresAt: expiresAt,
      temporary_authorization_pin_expires_at: expiresAt
    });

    res.json({
      message: "A temporary PIN has been sent to your registered email address.",
      email: maskEmail(account.email),
      emailDelivery: {
        provider: delivery.provider || "email",
        id: delivery.id || delivery.messageId || null
      },
      expiresAt,
      expires_at: expiresAt,
      user: userPinState
    });
  } catch (error) {
    next(error);
  }
});

router.delete("/picture", async (req, res, next) => {
  try {
    const userId = Number(req.user && req.user.id);
    if (!Number.isInteger(userId) || userId <= 0) throw httpError(401, "Authentication is required.");

    await ensureEmployeeTables();
    await pool.execute(
      "UPDATE users SET profile_image_url = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
      [userId]
    );

    res.json({
      user: Object.assign({}, req.user, {
        profileImageUrl: null,
        profile_image_url: null
      }),
      profileImageUrl: null,
      profile_image_url: null,
      message: "Profile picture removed."
    });
  } catch (error) {
    next(error);
  }
});

function clearCurrentSessionPinRecoveryState(req) {
  return updateCurrentSessionPinRecoveryState(req, {
    authorizationPinMustChange: false,
    authorization_pin_must_change: false,
    temporaryAuthorizationPinExpiresAt: null,
    temporary_authorization_pin_expires_at: null
  });
}

function updateCurrentSessionPinRecoveryState(req, updates) {
  const nextState = Object.assign({
    authorizationPinMustChange: false,
    authorization_pin_must_change: false,
    temporaryAuthorizationPinExpiresAt: null,
    temporary_authorization_pin_expires_at: null
  }, updates || {});
  if (req && req.user) Object.assign(req.user, nextState);
  const current = getCurrentSession(req);
  if (current && current.session) {
    current.session.user = Object.assign({}, current.session.user || {}, nextState);
    current.session.refreshedAt = 0;
  }
  return nextState;
}

function normalizeProfileImage(value) {
  const imageUrl = String(value || "").trim();
  if (!imageUrl) return null;
  if (!/^data:image\/(?:png|jpe?g|webp);base64,[A-Za-z0-9+/=]+$/i.test(imageUrl)) {
    throw httpError(400, "Upload a valid PNG, JPG, or WebP profile picture.");
  }
  if (imageUrl.length > 700000) {
    throw httpError(413, "Profile picture is too large.");
  }
  return imageUrl;
}

function normalizeText(value) {
  return String(value || "").trim();
}

function normalizeEmail(value) {
  return normalizeText(value).toLowerCase();
}

function maskEmail(value) {
  const email = normalizeEmail(value);
  const separator = email.indexOf("@");
  if (separator <= 1) return email;
  return email.charAt(0) + "*".repeat(Math.min(6, separator - 1)) + email.slice(separator);
}

function validEmail(value) {
  const email = normalizeEmail(value);
  return email.length <= 150 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function validMobileNumber(value) {
  const mobile = normalizeText(value);
  return /^(09\d{9}|\+639\d{9})$/.test(mobile);
}

function isCustomerProfile(user) {
  return String(user && user.role || "").trim().toLowerCase() === "customer";
}

function normalizePin(value) {
  return String(value || "").replace(/\D/g, "").slice(0, 6);
}

function accountUsernameAfterEmailChange(current, requestedUsername, nextEmail) {
  const username = normalizeText(requestedUsername);
  const currentUsername = normalizeEmail(current && current.username);
  const currentEmail = normalizeEmail(current && current.email);
  const normalizedUsername = normalizeEmail(username);
  const normalizedNextEmail = normalizeEmail(nextEmail);
  if (currentEmail && currentEmail !== normalizedNextEmail && normalizedUsername === currentEmail) {
    return nextEmail;
  }
  if (currentEmail && currentUsername === currentEmail && normalizedUsername === currentEmail) {
    return nextEmail;
  }
  return username;
}

async function insertAccountAuditLog(connection, details) {
  const source = details || {};
  await connection.execute(
    `INSERT INTO user_account_audit_logs
     (user_id, user_name, user_email, event_type, actor_user_id, actor_name, ip_address, user_agent, detail_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      positiveId(source.userId),
      normalizeText(source.userName).slice(0, 150) || null,
      normalizeEmail(source.userEmail).slice(0, 150) || null,
      source.eventType,
      positiveId(source.actorUserId),
      normalizeText(source.actorName).slice(0, 150) || null,
      normalizeText(source.ipAddress).slice(0, 64) || null,
      normalizeText(source.userAgent).slice(0, 255) || null,
      JSON.stringify(source.detail || {})
    ]
  );
}

async function deliverAccountSecurityEmails(tasks) {
  const pending = (Array.isArray(tasks) ? tasks : []).filter(Boolean);
  if (!pending.length) {
    return { attempted: 0, sent: 0, failed: 0, skipped: 0, results: [] };
  }
  const results = await Promise.all(pending.map(async function (task) {
    try {
      const delivery = await task.send();
      const skipped = Boolean(delivery && delivery.skipped);
      return {
        type: task.type,
        ok: !skipped,
        skipped,
        id: delivery && delivery.id || ""
      };
    } catch (error) {
      if (process.env.NODE_ENV !== "test") {
        console.warn("[account-security-email] " + task.type + " failed", {
          message: error && error.message || "Email could not be sent."
        });
      }
      return {
        type: task.type,
        ok: false,
        skipped: false,
        message: "Email could not be sent."
      };
    }
  }));
  const summary = results.reduce(function (memo, result) {
    if (result.ok) memo.sent += 1;
    else if (result.skipped) memo.skipped += 1;
    else memo.failed += 1;
    return memo;
  }, { attempted: pending.length, sent: 0, failed: 0, skipped: 0, results });

  if (summary.failed && process.env.NODE_ENV !== "test") {
    console.warn("[account-security-email] delivery failed", summary.results.filter(function (result) {
      return !result.ok && !result.skipped;
    }));
  }
  return summary;
}

function responseMessage(message, emailDelivery) {
  if (!emailDelivery || !emailDelivery.attempted || !emailDelivery.failed) return message;
  return message + " Security email delivery needs attention.";
}

function clientIp(req) {
  const forwarded = String(req.headers && req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return forwarded || req.ip || req.socket && req.socket.remoteAddress || "";
}

function positiveId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

module.exports = router;
