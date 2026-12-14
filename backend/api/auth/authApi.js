const express = require("express");
const {
  attachSessionCookie,
  clearSessionCookie,
  createSession,
  destroyCurrentSession,
  getCurrentSession,
  getSessionState,
  lockCurrentSession,
  persistSession,
  sessionCookieMatches,
  setCurrentSessionBranch,
  unlockCurrentSession
} = require("../../middleware/authMiddleware");
const { requireFields } = require("../../middleware/validationMiddleware");
const {
  activateAccount,
  findLoginUserByIdentifier,
  loginUser,
  normalizeLoginIdentifier,
  requestPasswordReset,
  resetPassword,
  validateActivationToken,
  validatePasswordResetToken,
  verifyPasswordResetOtp
} = require("../../services/authService");
const {
  checkCustomerRegistrationEmailAvailability,
  checkCustomerRegistrationPendingStatus,
  findAnyPendingRegistrationByEmail,
  completeGoogleCustomerRegistration,
  getGoogleClientConfig,
  handleGoogleCustomerAuthentication,
  requestCustomerRegistrationOtp,
  verifyCustomerRegistrationOtp
} = require("../../services/customerRegistrationService");
const { recordSessionLock, recordSessionUnlock, unlockCurrentUser } = require("../../services/sessionLockService");
const { prepareSwitchHold, switchLockedAccount } = require("../../services/accountSwitchService");
const {
  assertCustomerLoginUser,
  assertStaffLoginUser,
  CUSTOMER_ACCOUNT_STAFF_LOGIN_MESSAGE,
  STAFF_ACCOUNT_CUSTOMER_LOGIN_MESSAGE
} = require("../../services/loginRolePolicy");
const { hasAllBranchAccess } = require("../../utils/storeAccess");
const { recordLoginHistoryEvent } = require("../../services/loginHistoryService");
const { recordProgressiveAccountFailure } = require("../../services/apiUsageProtectionService");

const router = express.Router();
const {
  staffLoginLimit, staffLoginAccountLimit,
  customerLoginLimit, customerLoginAccountLimit, otpRequestLimit, otpVerifyLimit,
  passwordRecoveryLimit, googleAuthLimit, registrationLookupLimit
} = require("../../middleware/externalApiProtection");
let sessionStatusRequestCounter = 0;

router.get("/session-status", async (req, res, next) => {
  const requestId = "session-status-" + Date.now().toString(36) + "-" + (++sessionStatusRequestCounter).toString(36);
  const startedAt = Date.now();
  req.sessionVerificationId = requestId;
  console.info("[auth:session-status]", {
    requestId,
    event: "start",
    hasAuthorization: Boolean(req.headers.authorization),
    hasCookie: Boolean(req.headers.cookie),
    userAgent: req.get("user-agent") || ""
  });
  res.once("finish", () => {
    console.info("[auth:session-status]", {
      requestId,
      event: "finish",
      statusCode: res.statusCode,
      durationMs: Date.now() - startedAt
    });
  });
  res.once("close", () => {
    if (!res.writableEnded) {
      console.warn("[auth:session-status]", {
        requestId,
        event: "client-closed",
        durationMs: Date.now() - startedAt
      });
    }
  });
  try {
    const state = await getSessionState(req);
    console.info("[auth:session-status]", {
      requestId,
      event: "state",
      authenticated: state.authenticated,
      locked: state.locked,
      userId: state.user && state.user.id || null,
      role: state.user && state.user.role || null
    });
    res.set({
      "Cache-Control": "private, no-store, no-cache, must-revalidate, max-age=0",
      "Pragma": "no-cache",
      "Expires": "0"
    });
    if (req.query.remember === "1" && state.authenticated && state.token) {
      attachSessionCookie(res, state.token, true);
    }
    res.json({
      authenticated: state.authenticated,
      locked: state.locked,
      lockedAt: state.lockedAt,
      returnTo: state.lockReturnTo,
      branchSelectionRequired: Boolean(state.user && state.user.branchSelectionRequired),
      branch_selection_required: Boolean(state.user && state.user.branch_selection_required),
      sessionCookieAvailable: Boolean(state.authenticated && sessionCookieMatches(req, state.token)),
      user: publicSessionUser(state.user)
    });
  } catch (error) {
    next(error);
  }
});

router.post("/login", requireStaffLoginFields, staffLoginLimit, resolveLoginRateIdentity(true), staffLoginAccountLimit, async (req, res, next) => {
  try {
    const user = await loginUser(req.body || {}, {
      allowFullName: true,
      resolvedUserKnown: req.loginRateLimitResolved === true,
      resolvedUser: req.loginRateLimitUser || null
    });
    assertStaffLoginUser(user);
    const token = createSession(user, req);
    await persistSession(token);
    attachSessionCookie(res, token, req.body && req.body.remember === true);
    await recordLoginHistorySafely({
      eventType: "login",
      status: "success",
      user,
      storeId: user.activeBranchId,
      storeName: user.activeBranchName
    }, req);
    res.json({
      token,
      user,
      branchSelectionRequired: Boolean(user.branchSelectionRequired),
      branch_selection_required: Boolean(user.branch_selection_required)
    });
  } catch (error) {
    await recordLoginHistorySafely({
      eventType: "login",
      status: "failed",
      accountIdentifier: req.body && req.body.username
    }, req);
    await recordLoginFailureRisk(req, "staff-login", error);
    next(genericLoginFailure(error));
  }
});

router.post("/customer-login", requireFields("username", "password"), customerLoginLimit, resolveLoginRateIdentity(false), customerLoginAccountLimit, async (req, res, next) => {
  try {
    const email = String(req.body && req.body.username || "").trim().toLowerCase();
    if (!email) throw httpError(400, "Email address is required.");

    const otpEntry = await findAnyPendingRegistrationByEmail(email);
    if (otpEntry) {
      return res.status(401).json({ message: "Incorrect username or password." });
    }

    const user = await loginUser(req.body || {}, {
      resolvedUserKnown: req.loginRateLimitResolved === true,
      resolvedUser: req.loginRateLimitUser || null
    });
    assertCustomerLoginUser(user);
    const token = createSession(user, req);
    await persistSession(token);
    attachSessionCookie(res, token, req.body && req.body.remember === true);
    res.json({ token, user });
  } catch (error) {
    await recordLoginFailureRisk(req, "customer-login", error);
    next(genericLoginFailure(error));
  }
});

router.get("/branches", async (req, res, next) => {
  try {
    const current = getCurrentSession(req);
    const state = await getSessionState(req);
    if (!current || !state.authenticated || !state.user) {
      return res.status(401).json({ message: "Authentication is required." });
    }
    const branches = (state.user.assignedBranches || state.user.assigned_branches || []).map(function (branch) {
      return { id: Number(branch.id), name: branch.name || "Branch " + branch.id };
    });
    res.json({
      branches,
      activeBranch: state.user.branchId ? {
        id: state.user.branchId,
        name: state.user.branchName || state.user.storeName || "Branch " + state.user.branchId
      } : null,
      branchSelectionRequired: Boolean(state.user.branchSelectionRequired),
      user: state.user
    });
  } catch (error) {
    next(error);
  }
});

router.post("/select-branch", async (req, res, next) => {
  try {
    const current = getCurrentSession(req);
    const previousBranchId = current && current.session.activeBranchId;
    const previousBranchName = current && current.session.activeBranchName;
    const user = await setCurrentSessionBranch(req, req.body && (req.body.branchId || req.body.branch_id || req.body.storeId || req.body.store_id));
    if (!user) return res.status(401).json({ message: "Authentication is required." });
    if (String(previousBranchId || "") !== String(user.activeBranchId || user.branchId || "")) {
      await recordLoginHistorySafely({
        eventType: "branch_switch",
        status: "success",
        user,
        previousStoreId: previousBranchId,
        previousStoreName: previousBranchName,
        storeId: user.activeBranchId || user.branchId,
        storeName: user.activeBranchName || user.branchName || user.storeName
      }, req);
    }
    res.json({
      ok: true,
      user,
      activeBranch: {
        id: user.branchId,
        name: user.branchName || user.storeName
      }
    });
  } catch (error) {
    const current = getCurrentSession(req);
    if (current && current.session && current.session.user) {
      await recordLoginHistorySafely({
        eventType: "branch_switch",
        status: "failed",
        user: current.session.user,
        previousStoreId: current.session.activeBranchId,
        previousStoreName: current.session.activeBranchName,
        storeId: req.body && (req.body.branchId || req.body.branch_id || req.body.storeId || req.body.store_id)
      }, req);
    }
    next(error);
  }
});

router.post("/change-branch", async (req, res, next) => {
  try {
    const current = getCurrentSession(req);
    const previousBranchId = current && current.session.activeBranchId;
    const previousBranchName = current && current.session.activeBranchName;
    const user = await setCurrentSessionBranch(req, req.body && (req.body.branchId || req.body.branch_id || req.body.storeId || req.body.store_id));
    if (!user) return res.status(401).json({ message: "Authentication is required." });
    if (String(previousBranchId || "") !== String(user.activeBranchId || user.branchId || "")) {
      await recordLoginHistorySafely({
        eventType: "branch_switch",
        status: "success",
        user,
        previousStoreId: previousBranchId,
        previousStoreName: previousBranchName,
        storeId: user.activeBranchId || user.branchId,
        storeName: user.activeBranchName || user.branchName || user.storeName
      }, req);
    }
    res.json({
      ok: true,
      user,
      activeBranch: {
        id: user.branchId,
        name: user.branchName || user.storeName
      }
    });
  } catch (error) {
    const current = getCurrentSession(req);
    if (current && current.session && current.session.user) {
      await recordLoginHistorySafely({
        eventType: "branch_switch",
        status: "failed",
        user: current.session.user,
        previousStoreId: current.session.activeBranchId,
        previousStoreName: current.session.activeBranchName,
        storeId: req.body && (req.body.branchId || req.body.branch_id || req.body.storeId || req.body.store_id)
      }, req);
    }
    next(error);
  }
});

router.post("/lock", async (req, res, next) => {
  try {
    const current = getCurrentSession(req);
    if (!current || !current.session || !current.session.user) {
      return res.status(401).json({ message: "Authentication is required." });
    }
    if (current.session.locked) {
      return res.json({
        locked: true,
        lockTime: current.session.lockedAt,
        user: current.session.user
      });
    }

    const audit = await recordSessionLock(current.session.user, req.body || {});
    lockCurrentSession(req, {
      lockedAt: audit.lockTime,
      lockLogId: audit.id,
      storeId: audit.storeId,
      storeName: audit.storeName,
      returnTo: req.body && req.body.returnTo
    });
    await persistSession(current.token);
    await recordLoginHistorySafely({
      eventType: "session_lock",
      status: "success",
      user: current.session.user,
      storeId: audit.storeId,
      storeName: audit.storeName
    }, req);
    res.json({
      locked: true,
      lockTime: audit.lockTime,
      user: current.session.user
    });
  } catch (error) {
    const current = getCurrentSession(req);
    if (current && current.session && current.session.user) {
      await recordLoginHistorySafely({
        eventType: "session_lock",
        status: "failed",
        user: current.session.user,
        storeId: current.session.activeBranchId,
        storeName: current.session.activeBranchName
      }, req);
    }
    next(error);
  }
});

router.post("/unlock", requireSessionUnlockPassword, async (req, res, next) => {
  const current = getCurrentSession(req);
  try {
    if (!current || !current.session || !current.session.user) {
      return res.status(401).json({ message: "Authentication is required." });
    }

    const returnTo = current.session.lockReturnTo;
    await unlockCurrentUser(current.session.user, req.body.password, current.session.lockLogId);
    unlockCurrentSession(req);
    await persistSession(current.token);
    await recordLoginHistorySafely({
      eventType: "session_unlock",
      status: "success",
      user: current.session.user,
      storeId: current.session.activeBranchId,
      storeName: current.session.activeBranchName
    }, req);
    res.json({
      ok: true,
      user: current.session.user,
      returnTo
    });
  } catch (error) {
    if (current && current.session && current.session.user) {
      await recordLoginHistorySafely({
        eventType: "session_unlock",
        status: "failed",
        user: current.session.user,
        storeId: current.session.activeBranchId,
        storeName: current.session.activeBranchName
      }, req);
    }
    next(error);
  }
});

router.post("/switch-account/hold", async (req, res, next) => {
  try {
    const current = getCurrentSession(req);
    res.json(await prepareSwitchHold(current, req.body || {}));
  } catch (error) {
    next(error);
  }
});

router.post("/switch-account", requireAccountSwitchFields, async (req, res, next) => {
  const current = getCurrentSession(req);
  try {
    const switched = await switchLockedAccount(current, req.body || {}, {
      ipAddress: req.ip || req.socket && req.socket.remoteAddress || "",
      userAgent: req.get("user-agent") || ""
    });
    await destroyCurrentSession(req);
    clearSessionCookie(res);
    const user = switched.user;
    const token = createSession(user, req);
    await persistSession(token);
    attachSessionCookie(res, token, req.body && req.body.remember === true);
    await recordLoginHistorySafely({
      eventType: "account_switch",
      status: "success",
      user,
      storeId: user.activeBranchId || user.branchId || user.storeId,
      storeName: user.activeBranchName || user.branchName || user.storeName
    }, req);
    res.json({
      token,
      user,
      transactionAction: switched.transactionAction,
      holdTransaction: switched.holdTransaction
    });
  } catch (error) {
    if (current && current.session && current.session.user) {
      await recordLoginHistorySafely({
        eventType: "account_switch",
        status: "failed",
        user: current.session.user,
        accountIdentifier: req.body && req.body.username,
        storeId: current.session.activeBranchId,
        storeName: current.session.activeBranchName
      }, req);
    }
    next(error);
  }
});

router.post("/customer-register/request-otp", otpRequestLimit, requireFields("firstName", "lastName", "email", "mobile", "password", "confirmPassword"), async (req, res, next) => {
  const requestStartedAt = Date.now();
  try {
    res.json(await requestCustomerRegistrationOtp(req.body || {}));
  } catch (error) {
    if (Number(error && error.status) === 409 || error && error.code === "ER_DUP_ENTRY") {
      const remainingDelayMs = 750 - (Date.now() - requestStartedAt);
      if (remainingDelayMs > 0) await new Promise(resolve => setTimeout(resolve, remainingDelayMs));
      return res.status(200).json({
        message: "If this address can be registered, a verification code has been sent. If you already have an account, use Customer Login.",
        email: normalizeLoginIdentifier(req.body && req.body.email),
        expiresInMinutes: 10
      });
    }
    next(error);
  }
});

router.get("/customer-register/email-availability", registrationLookupLimit, async (req, res, next) => {
  try {
    res.json(await checkCustomerRegistrationEmailAvailability(req.query.email || ""));
  } catch (error) {
    next(error);
  }
});

router.get("/customer-register/pending-status", registrationLookupLimit, async (req, res, next) => {
  try {
    res.json(await checkCustomerRegistrationPendingStatus(req.query.email || ""));
  } catch (error) {
    next(error);
  }
});

router.post("/customer-register/verify-otp", otpVerifyLimit, requireFields("email", "otp"), async (req, res, next) => {
  try {
    const result = await verifyCustomerRegistrationOtp(req.body || {});
    const token = createSession(result.user);
    await persistSession(token);
    attachSessionCookie(res, token, true);
    res.json(Object.assign({ token }, result));
  } catch (error) {
    next(genericOtpFailure(error));
  }
});

router.get("/google/config", async (req, res, next) => {
  try {
    res.set({
      "Cache-Control": "private, no-store, no-cache, must-revalidate, max-age=0",
      "Pragma": "no-cache",
      "Expires": "0"
    });
    res.json(getGoogleClientConfig());
  } catch (error) {
    next(error);
  }
});

router.post("/google", googleAuthLimit, async (req, res, next) => {
  console.log("[google-auth] Request received", {
    hasCode: Boolean(req.body && req.body.code),
    hasRedirectUri: Boolean(req.body && req.body.redirect_uri),
    origin: req.headers.origin,
    secure: req.secure,
    host: req.headers.host
  });
  try {
    const result = await handleGoogleCustomerAuthentication(req.body || {});
    console.log("[google-auth] Authentication result:", result.status);
    if (result.status === "authenticated") {
      const token = createSession(result.user);
      await persistSession(token);
      attachSessionCookie(res, token, req.body && req.body.remember === true);
      console.log("[google-auth] Session created, cookie attached");
      return res.json(Object.assign({ token }, result));
    }
    res.json(result);
  } catch (error) {
    console.log("[google-auth] Authentication failed.");
    next(error);
  }
});

router.post("/customer-google/complete-registration", googleAuthLimit, async (req, res, next) => {
  try {
    const result = await completeGoogleCustomerRegistration(req.body || {});
    const token = createSession(result.user);
    await persistSession(token);
    attachSessionCookie(res, token, req.body && req.body.remember === true);
    res.json(Object.assign({ token }, result));
  } catch (error) {
    next(error);
  }
});

router.post("/forgot-password", requireFields("account"), passwordRecoveryLimit, async (req, res, next) => {
  try {
    res.json(await requestPasswordReset(req.body || {}, req));
  } catch (error) {
    next(error);
  }
});

router.get("/activate-account", async (req, res, next) => {
  try {
    res.json(await validateActivationToken(req.query.token || ""));
  } catch (error) {
    next(error);
  }
});

router.post("/activate-account", async (req, res, next) => {
  try {
    res.json(await activateAccount(req.body || {}));
  } catch (error) {
    next(error);
  }
});

router.post("/password-reset/verify-otp", requireFields("otp"), otpVerifyLimit, async (req, res, next) => {
  try {
    res.json(await verifyPasswordResetOtp(req.body || {}));
  } catch (error) {
    next(genericOtpFailure(error));
  }
});

router.get("/reset-password", async (req, res, next) => {
  try {
    res.json(await validatePasswordResetToken(req.query.session || req.query.sessionToken || req.query.token || ""));
  } catch (error) {
    next(error);
  }
});

router.post("/reset-password", async (req, res, next) => {
  try {
    const body = req.body || {};
    if (body.sessionToken && !body.session_token) body.session_token = body.sessionToken;
    res.json(await resetPassword(body));
  } catch (error) {
    next(error);
  }
});

router.post("/logout", async (req, res) => {
  const current = getCurrentSession(req);
  if (current && current.session && current.session.user) {
    await recordLoginHistorySafely({
      eventType: "logout",
      status: "success",
      user: current.session.user,
      storeId: current.session.activeBranchId,
      storeName: current.session.activeBranchName
    }, req);
  }
  await destroyCurrentSession(req);
  clearSessionCookie(res);
  res.json({ ok: true });
});

async function recordLoginHistorySafely(event, req) {
  try {
    await recordLoginHistoryEvent(Object.assign({}, event, {
      ipAddress: req.ip || req.socket && req.socket.remoteAddress || "",
      userAgent: req.get("user-agent") || ""
    }));
  } catch (error) {
    console.error("[login-history] Unable to record authentication event.", {
      event: event.eventType,
      code: error && error.code || "LOGIN_HISTORY_WRITE_FAILED"
    });
  }
}

async function requireStaffLoginFields(req, res, next) {
  if (!req.body || !String(req.body.username || "").trim() || !String(req.body.password || "").trim()) {
    await recordLoginHistorySafely({
      eventType: "login",
      status: "failed",
      accountIdentifier: req.body && req.body.username
    }, req);
    return res.status(400).json({ message: "username and password are required." });
  }
  next();
}

function resolveLoginRateIdentity(allowFullName) {
  return async function resolveCanonicalLoginRateIdentity(req, _res, next) {
    const rawIdentifier = req.body && (req.body.username || req.body.email || req.body.account || req.body.identifier);
    const normalizedIdentifier = normalizeLoginIdentifier(rawIdentifier);
    req.authRateLimitAccountId = normalizedIdentifier ? "identifier:" + normalizedIdentifier : "identifier:unknown";
    if (!normalizedIdentifier) return next();
    try {
      const user = await findLoginUserByIdentifier(rawIdentifier, { allowFullName: Boolean(allowFullName) });
      req.loginRateLimitResolved = true;
      req.loginRateLimitUser = user || null;
      if (user) req.authRateLimitAccountId = "user:" + String(user.id);
    } catch (_error) {
      // Authentication performs its normal lookup and returns a generic failure.
    }
    next();
  };
}

async function recordLoginFailureRisk(req, name, error) {
  if (Number(error && error.status || 500) >= 500) return;
  try {
    await recordProgressiveAccountFailure(req, name, {
      threshold: 5,
      riskRange: 20,
      stepDelayMs: 100,
      maxDelayMs: 2000
    });
  } catch (_error) {
    // Failed-login telemetry must not change authentication responses.
  }
}

function genericLoginFailure(error) {
  // The role check runs only after the supplied password has been verified,
  // so this hint does not reveal account type from an email/username alone.
  if (error && [CUSTOMER_ACCOUNT_STAFF_LOGIN_MESSAGE, STAFF_ACCOUNT_CUSTOMER_LOGIN_MESSAGE].includes(error.message)) return error;
  if (![401, 403, 404, 409].includes(Number(error && error.status))) return error;
  const generic = new Error("Incorrect username or password.");
  generic.status = 401;
  generic.publicMessage = generic.message;
  generic.skipSystemNotification = true;
  return generic;
}

function genericOtpFailure(error) {
  if (![401, 404].includes(Number(error && error.status))) return error;
  const generic = new Error("The verification code is invalid or expired. Please request a new code and try again.");
  generic.status = 400;
  generic.publicMessage = generic.message;
  generic.skipSystemNotification = true;
  return generic;
}

async function requireSessionUnlockPassword(req, res, next) {
  if (!req.body || !String(req.body.password || "").trim()) {
    const current = getCurrentSession(req);
    if (current && current.session && current.session.user) {
      await recordLoginHistorySafely({
        eventType: "session_unlock",
        status: "failed",
        user: current.session.user,
        storeId: current.session.activeBranchId,
        storeName: current.session.activeBranchName
      }, req);
    }
    return res.status(400).json({ message: "Password is required." });
  }
  next();
}

async function requireAccountSwitchFields(req, res, next) {
  if (!req.body || !String(req.body.username || "").trim() || !String(req.body.password || "").trim()) {
    const current = getCurrentSession(req);
    if (current && current.session && current.session.user) {
      await recordLoginHistorySafely({
        eventType: "account_switch",
        status: "failed",
        user: current.session.user,
        accountIdentifier: req.body && req.body.username,
        storeId: current.session.activeBranchId,
        storeName: current.session.activeBranchName
      }, req);
    }
    return res.status(400).json({ message: "username and password are required." });
  }
  next();
}

function publicSessionUser(user) {
  if (!user) return null;
  const allBranchAccess = hasAllBranchAccess(user);
  return {
    id: user.id,
    username: user.username || "",
    email: user.email || "",
    phone: user.phone || "",
    contactNumber: user.contactNumber || user.contact_number || user.phone || "",
    contact_number: user.contact_number || user.contactNumber || user.phone || "",
    fullName: user.fullName || user.full_name || "",
    full_name: user.full_name || user.fullName || "",
    profileImageUrl: user.profileImageUrl || user.profile_image_url || null,
    profile_image_url: user.profile_image_url || user.profileImageUrl || null,
    authorizationPinMustChange: Boolean(user.authorizationPinMustChange || user.authorization_pin_must_change),
    authorization_pin_must_change: Boolean(user.authorizationPinMustChange || user.authorization_pin_must_change),
    temporaryAuthorizationPinExpiresAt: user.temporaryAuthorizationPinExpiresAt || user.temporary_authorization_pin_expires_at || null,
    temporary_authorization_pin_expires_at: user.temporary_authorization_pin_expires_at || user.temporaryAuthorizationPinExpiresAt || null,
    role: user.role,
    availableAllStores: allBranchAccess,
    available_all_stores: allBranchAccess,
    allBranchAccess,
    all_branch_access: allBranchAccess,
    assignedBranches: user.assignedBranches || user.assigned_branches || [],
    assigned_branches: user.assigned_branches || user.assignedBranches || [],
    storeIds: user.storeIds || user.store_ids || [],
    store_ids: user.store_ids || user.storeIds || [],
    storeNames: user.storeNames || user.store_names || [],
    store_names: user.store_names || user.storeNames || [],
    accessibleBranches: user.accessibleBranches || user.accessible_branches || [],
    accessible_branches: user.accessible_branches || user.accessibleBranches || [],
    accessibleBranchNames: user.accessibleBranchNames || user.accessible_branch_names || [],
    accessible_branch_names: user.accessible_branch_names || user.accessibleBranchNames || [],
    activeBranchId: user.activeBranchId || user.active_branch_id || null,
    active_branch_id: user.active_branch_id || user.activeBranchId || null,
    activeBranchName: user.activeBranchName || user.active_branch_name || null,
    active_branch_name: user.active_branch_name || user.activeBranchName || null,
    branchId: user.branchId || user.branch_id || null,
    branch_id: user.branch_id || user.branchId || null,
    branchName: user.branchName || user.branch_name || null,
    branch_name: user.branch_name || user.branchName || null,
    storeId: user.storeId || user.store_id || null,
    store_id: user.store_id || user.storeId || null,
    storeName: user.storeName || user.store_name || null,
    store_name: user.store_name || user.storeName || null,
    branchSelectionRequired: Boolean(user.branchSelectionRequired || user.branch_selection_required),
    branch_selection_required: Boolean(user.branchSelectionRequired || user.branch_selection_required)
  };
}

module.exports = router;
