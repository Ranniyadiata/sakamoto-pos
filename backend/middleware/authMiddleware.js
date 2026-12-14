const crypto = require("crypto");
const { performance } = require("perf_hooks");
const env = require("../config/env");
const { executeRows, withTimeout } = require("../utils/databaseTimeout");
const { safeCashierReturnPath, setPrivateNoStore } = require("../services/cashierLockPageService");
const {
  activeBranchForSession,
  applyBranchContext,
  branchById,
  branchesForUserRow,
  positiveId,
  publicBranchList
} = require("../services/branchSessionService");
const { DEACTIVATED_BRANCH_MESSAGE } = require("../utils/branchStatus");
const { hasAllBranchAccess } = require("../utils/storeAccess");
const { recordLoginHistoryEvent } = require("../services/loginHistoryService");
const persistentSessionStore = require("../services/persistentSessionStore");

const SESSION_COOKIE = env.sessionCookieName;
const sessions = new Map();
const SESSION_REFRESH_TTL_MS = 15000;
// Session hydration performs several DB reads. Allow for TiDB Cloud Starter's
// cold wake-up after the database has been idle.
const SESSION_REFRESH_TIMEOUT_MS = 30000;
const SESSION_IDLE_TTL_MS = 24 * 60 * 60 * 1000;
const SESSION_ABSOLUTE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SESSION_CLEANUP_INTERVAL_MS = 5 * 60 * 1000;
let sessionCleanupInterval = null;

function startSessionCleanupWorker() {
  if (sessionCleanupInterval) return stopSessionCleanupWorker;
  sessionCleanupInterval = setInterval(cleanupExpiredSessions, SESSION_CLEANUP_INTERVAL_MS);
  if (typeof sessionCleanupInterval.unref === "function") sessionCleanupInterval.unref();
  return stopSessionCleanupWorker;
}

function stopSessionCleanupWorker() {
  if (sessionCleanupInterval) clearInterval(sessionCleanupInterval);
  sessionCleanupInterval = null;
}

function createSession(user, context) {
  const now = Date.now();
  const token = crypto.randomBytes(32).toString("hex");
  const request = context || {};
  sessions.set(token, {
    user,
    createdAt: now,
    lastSeenAt: now,
    activeBranchId: positiveId(user && (user.activeBranchId || user.active_branch_id || user.branchId || user.branch_id || user.storeId || user.store_id)),
    activeBranchName: user && (user.activeBranchName || user.active_branch_name || user.branchName || user.branch_name || user.storeName || user.store_name) || null,
    locked: false,
    lockedAt: null,
    lockLogId: null,
    lockStoreId: null,
    lockStoreName: null,
    lockReturnTo: null,
    ipAddress: request.ip || request.socket && request.socket.remoteAddress || null,
    userAgent: request.get ? request.get("user-agent") || null : null
  });
  return token;
}

function attachSessionCookie(res, token, remember) {
  const cookieOptions = {
    httpOnly: true,
    sameSite: "lax",
    secure: env.isProduction || Boolean(res.req && res.req.secure),
    path: "/"
  };
  if (remember === true) {
    cookieOptions.maxAge = SESSION_ABSOLUTE_TTL_MS;
  }
  res.cookie(SESSION_COOKIE, token, cookieOptions);
}

async function persistSession(token) {
  const session = sessions.get(token);
  if (session) await persistentSessionStore.saveSession(token, session);
}

async function hydrateSessionForRequest(req, res, next) {
  const requestPath = String(req.path || "");
  if (!requestPath.startsWith("/api/") && !requestPath.startsWith("/views/")) return next();
  const token = readCookie(req, SESSION_COOKIE) || readBearerToken(req);
  if (!token) return next();
  try {
    let session = sessions.get(token);
    const assignedBranches = session && session.user &&
      (session.user.assignedBranches || session.user.assigned_branches || []);
    const reloadMultiBranchCashier = session &&
      String(session.user && session.user.role || "").toLowerCase() === "cashier" &&
      Array.isArray(assignedBranches) && assignedBranches.length > 1;
    if (!session || reloadMultiBranchCashier) {
      const persistedSession = await persistentSessionStore.loadSession(token);
      if (persistedSession) {
        session = persistedSession;
        sessions.set(token, session);
      } else if (reloadMultiBranchCashier) {
        // The persistent record is authoritative across serverless instances.
        // Do not keep using a warm instance's stale branch selection.
        sessions.delete(token);
        session = null;
      } else {
        session = null;
      }
    }
    if (session) {
      session.lastSeenAt = Date.now();
      await persistentSessionStore.touchSession(token, session.lastSeenAt);
    }
    next();
  } catch (error) {
    next(error);
  }
}

function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE, {
    sameSite: "lax",
    secure: env.isProduction || Boolean(res.req && res.req.secure),
    path: "/"
  });
}

async function destroyCurrentSession(req) {
  const token = resolveSessionToken(req);
  if (token) {
    sessions.delete(token);
    await persistentSessionStore.deleteSession(token);
  }
}

function getCurrentSession(req) {
  const token = resolveSessionToken(req);
  const session = token ? sessions.get(token) : null;
  if (!session) return null;
  const now = Date.now();
  if (isSessionExpired(session, now)) {
    sessions.delete(token);
    persistentSessionStore.deleteSession(token).catch(() => {});
    recordSessionExpirationSafely(session);
    return null;
  }
  session.lastSeenAt = now;
  return { token, session };
}

function cleanupExpiredSessions(now) {
  const currentTime = Number.isFinite(Number(now)) ? Number(now) : Date.now();
  let removed = 0;
  for (const [token, session] of sessions) {
    if (!session || isSessionExpired(session, currentTime)) {
      sessions.delete(token);
      persistentSessionStore.deleteSession(token).catch(() => {});
      recordSessionExpirationSafely(session);
      removed += 1;
    }
  }
  return removed;
}

function isSessionExpired(session, now) {
  const createdAt = Number(session && session.createdAt || 0);
  const lastSeenAt = Number(session && (session.lastSeenAt || session.createdAt) || 0);
  return !createdAt ||
    now - lastSeenAt >= SESSION_IDLE_TTL_MS ||
    now - createdAt >= SESSION_ABSOLUTE_TTL_MS;
}

async function recordSessionExpirationSafely(session) {
  if (!session || !session.user || session.expirationRecorded) return;
  session.expirationRecorded = true;
  const role = String(session.user.role || "").toLowerCase();
  if (!["owner", "manager", "cashier"].includes(role)) return;
  try {
    await recordLoginHistoryEvent({
      eventType: "session_expired",
      status: "success",
      user: session.user,
      storeId: session.activeBranchId,
      storeName: session.activeBranchName,
      ipAddress: session.ipAddress || "",
      userAgent: session.userAgent || ""
    });
  } catch (error) {
    console.error("[login-history] Unable to record session expiration.", {
      event: "session_expired",
      code: error && error.code || "LOGIN_HISTORY_WRITE_FAILED"
    });
  }
}

async function getSessionState(req) {
  const current = getCurrentSession(req);
  if (!current) return { authenticated: false, locked: false, lockedAt: null, user: null };
  const user = await refreshSessionUser(current.token, current.session, {
    requestId: req && req.sessionVerificationId,
    route: req && req.originalUrl || req && req.url || "session"
  });
  if (!user) return { authenticated: false, locked: false, lockedAt: null, user: null };
  return {
    authenticated: true,
    locked: Boolean(current.session.locked),
    lockedAt: current.session.lockedAt || null,
    lockReturnTo: current.session.lockReturnTo || null,
    user,
    session: current.session,
    token: current.token
  };
}

function lockCurrentSession(req, details) {
  const current = getCurrentSession(req);
  if (!current) return null;
  const lockDetails = details || {};
  current.session.locked = true;
  current.session.lockedAt = lockDetails.lockedAt || new Date().toISOString();
  current.session.lockLogId = lockDetails.lockLogId || null;
  current.session.lockStoreId = lockDetails.storeId || null;
  current.session.lockStoreName = lockDetails.storeName || null;
  current.session.lockReturnTo = safeCashierReturnPath(lockDetails.returnTo || current.session.lockReturnTo);
  return current.session;
}

function unlockCurrentSession(req) {
  const current = getCurrentSession(req);
  if (!current) return null;
  current.session.locked = false;
  current.session.lockedAt = null;
  current.session.lockLogId = null;
  current.session.lockStoreId = null;
  current.session.lockStoreName = null;
  current.session.lockReturnTo = null;
  return current.session;
}

async function refreshSessionUser(token, session, context) {
  const userId = Number(session?.user?.id || 0);
  if (!token || !session || !Number.isInteger(userId) || userId <= 0) return session?.user || null;

  const now = Date.now();
  if (session.refreshPromise) {
    logSessionRefresh("join", token, userId, context);
    return withTimeout(session.refreshPromise, SESSION_REFRESH_TIMEOUT_MS, "Session refresh");
  }
  if (session.user && session.refreshedAt && now - session.refreshedAt < SESSION_REFRESH_TTL_MS &&
      mayReuseCachedSessionUser(session)) {
    logSessionRefresh("cache", token, userId, context);
    return session.user;
  }

  session.refreshPromise = performSessionRefresh(token, session, userId, context);
  try {
    return await withTimeout(session.refreshPromise, SESSION_REFRESH_TIMEOUT_MS, "Session refresh");
  } finally {
    session.refreshPromise = null;
  }
}

function mayReuseCachedSessionUser(session) {
  const user = session && session.user;
  if (String(user && user.role || "").toLowerCase() !== "cashier") return true;
  const branches = user.assignedBranches || user.assigned_branches || [];
  // A branch choice may be saved by another Vercel function instance. Always
  // refresh multi-branch cashier context so a warm instance cannot keep using
  // a stale branchless (or previously selected) session.
  return Array.isArray(branches) && branches.length === 1;
}

async function performSessionRefresh(token, session, userId, context) {
  logSessionRefresh("start", token, userId, context);
  const startedAt = Date.now();
  const rows = await executeRows(
    `SELECT users.id, users.username, users.email, users.full_name, users.phone, users.profile_image_url,
            users.authorization_pin_must_change, users.temporary_authorization_pin_expires_at,
            users.is_activated,
            users.available_all_stores,
            roles.name AS role,
            GROUP_CONCAT(user_stores.store_id ORDER BY user_stores.store_id) AS store_ids,
            GROUP_CONCAT(stores.name ORDER BY user_stores.store_id SEPARATOR '||') AS store_names
     FROM users
     JOIN roles ON roles.id = users.role_id
     LEFT JOIN user_stores ON user_stores.user_id = users.id
     LEFT JOIN stores ON stores.id = user_stores.store_id
     WHERE users.id = ? AND users.is_active = 1 AND users.is_activated = 1
     GROUP BY users.id, roles.name
     LIMIT 1`,
    [userId],
    { label: "session user refresh" }
  );
  const row = rows[0];
  if (!row) {
    sessions.delete(token);
    await persistentSessionStore.deleteSession(token);
    logSessionRefresh("missing-user", token, userId, context);
    return null;
  }
  const storeIds = row.store_ids ? String(row.store_ids).split(",").map(Number).filter(Boolean) : [];
  const storeNames = row.store_names ? String(row.store_names).split("||").filter(Boolean) : [];
  const branches = await branchesForUserRow(row);
  if (
    ((row.role === "cashier" || row.role === "manager") && !branches.length) ||
    (String(row.role || "").toLowerCase() === "owner" && !Number(row.available_all_stores) && !branches.length)
  ) {
    sessions.delete(token);
    await persistentSessionStore.deleteSession(token);
    logSessionRefresh("no-active-branches", token, userId, context);
    const error = new Error(String(row.role || "").toLowerCase() === "owner"
      ? "Your account is not assigned to an active branch."
      : DEACTIVATED_BRANCH_MESSAGE);
    error.status = 403;
    throw error;
  }
  const activeBranch = activeBranchForSession(session, branches);
  const allBranchAccess = hasAllBranchAccess(row);
  if (activeBranch) {
    session.activeBranchId = activeBranch.id;
    session.activeBranchName = activeBranch.name;
  } else {
    session.activeBranchId = null;
    session.activeBranchName = null;
  }
  session.user = applyBranchContext({
    id: row.id,
    username: row.username,
    email: row.email,
    phone: row.phone,
    contactNumber: row.phone,
    contact_number: row.phone,
    fullName: row.full_name,
    full_name: row.full_name,
    profileImageUrl: row.profile_image_url,
    profile_image_url: row.profile_image_url,
    authorizationPinMustChange: Boolean(row.authorization_pin_must_change),
    authorization_pin_must_change: Boolean(row.authorization_pin_must_change),
    temporaryAuthorizationPinExpiresAt: row.temporary_authorization_pin_expires_at,
    temporary_authorization_pin_expires_at: row.temporary_authorization_pin_expires_at,
    role: row.role,
    isActivated: Boolean(row.is_activated),
    is_activated: Boolean(row.is_activated),
    availableAllStores: allBranchAccess,
    available_all_stores: allBranchAccess,
    allBranchAccess,
    all_branch_access: allBranchAccess,
    storeIds,
    storeNames
  }, branches, activeBranch);
  session.refreshedAt = Date.now();
  logSessionRefresh("done", token, userId, Object.assign({}, context || {}, {
    durationMs: Date.now() - startedAt,
    role: row.role,
    branches: branches.length
  }));
  return session.user;
}

async function setCurrentSessionBranch(req, branchId) {
  const current = getCurrentSession(req);
  if (!current || !current.session) return null;
  const user = await refreshSessionUser(current.token, current.session);
  if (!user) return null;
  const role = String(user.role || "").toLowerCase();
  if (role !== "cashier") {
    const error = new Error("Branch selection is only available for cashier sessions.");
    error.status = 403;
    throw error;
  }
  const branch = branchById(publicBranchList(user), branchId);
  if (!branch) {
    const error = new Error("You are not assigned to this branch.");
    error.status = 403;
    throw error;
  }
  current.session.activeBranchId = branch.id;
  current.session.activeBranchName = branch.name;
  current.session.refreshedAt = 0;
  const refreshedUser = await refreshSessionUser(current.token, current.session);
  await persistSession(current.token);
  return refreshedUser;
}

function getCurrentUser(req) {
  const current = getCurrentSession(req);
  return current ? current.session.user : null;
}

async function requireAuth(req, res, next) {
  try {
    const current = getCurrentSession(req);
    const session = current && current.session;
    const user = current ? await refreshSessionUser(current.token, session) : null;
    if (!user) {
      return res.status(401).json({ message: "Authentication is required." });
    }
    if (session.locked) {
      return res.status(423).json({
        code: "SESSION_LOCKED",
        message: "Session is locked. Enter your password to continue."
      });
    }

    req.user = user;
    console.info("[notifications:auth-context]", {
      method: req.method,
      path: req.originalUrl || req.url || "",
      authenticatedUserId: user.id,
      role: user.role || ""
    });
    next();
  } catch (error) {
    next(error);
  }
}

async function requirePageAuth(req, res, next) {
  const startedAt = performance.now();
  const diagnosticId = readNavigationDiagnosticId(req);
  try {
    setPrivateNoStore(res);
    const state = await getSessionState(req);
    if (diagnosticId && /^\/views\/(?:owner|manager|user)(?:\/|$)/i.test(String(req.path || ""))) {
      console.info("[performance:auth-page]", {
        diagnosticId,
        path: String(req.path || ""),
        outcome: state.authenticated ? "authenticated" : "unauthenticated",
        durationMs: Math.round((performance.now() - startedAt) * 100) / 100
      });
    }
    if (!state.authenticated) {
      return res.redirect(302, "/views/auth/login.html");
    }

    req.user = state.user;
    req.authSession = state.session;
    req.authToken = state.token;
    if (cashierNeedsBranchSelection(state.user) && !isCashierBranchSelectionPage(req)) {
      return res.redirect(302, "/views/cashier/select-branch.html");
    }
    next();
  } catch (error) {
    if (diagnosticId && /^\/views\/(?:owner|manager|user)(?:\/|$)/i.test(String(req.path || ""))) {
      console.info("[performance:auth-page]", {
        diagnosticId,
        path: String(req.path || ""),
        outcome: "error",
        durationMs: Math.round((performance.now() - startedAt) * 100) / 100
      });
    }
    next(error);
  }
}

function readNavigationDiagnosticId(req) {
  const value = req && req.headers
    ? String(req.headers["x-pos-navigation-diagnostic-id"] || "")
    : "";
  return /^[a-z0-9-]{1,80}$/i.test(value) ? value : "";
}

function requireCashierActiveBranch(req, res, next) {
  if (!cashierNeedsBranchSelection(req.user)) return next();
  return res.status(428).json({
    code: "BRANCH_SELECTION_REQUIRED",
    message: "Select a branch before using the cashier workspace."
  });
}

function cashierNeedsBranchSelection(user) {
  return String(user && user.role || "").toLowerCase() === "cashier" &&
    Boolean(user.requiresBranchSelection || user.requires_branch_selection || user.branchSelectionRequired || user.branch_selection_required);
}

function isCashierBranchSelectionPage(req) {
  return String(req.path || req.originalUrl || "").toLowerCase().endsWith("/select-branch.html") ||
    String(req.originalUrl || "").toLowerCase().includes("/views/cashier/select-branch.html");
}

function readBearerToken(req) {
  const header = String(req.headers.authorization || "");
  if (!header.toLowerCase().startsWith("bearer ")) return "";
  return header.slice(7).trim();
}

function readCookie(req, name) {
  const cookieHeader = String(req.headers.cookie || "");
  const cookies = cookieHeader.split(";").map((cookie) => cookie.trim()).filter(Boolean);
  for (const cookie of cookies) {
    const separatorIndex = cookie.indexOf("=");
    if (separatorIndex < 0) continue;
    const key = decodeURIComponent(cookie.slice(0, separatorIndex).trim());
    if (key !== name) continue;
    return decodeURIComponent(cookie.slice(separatorIndex + 1));
  }
  return "";
}

function sessionCookieMatches(req, token) {
  const cookieToken = readCookie(req, SESSION_COOKIE);
  return Boolean(cookieToken && token && cookieToken === token);
}

function resolveSessionToken(req) {
  const cookieToken = readCookie(req, SESSION_COOKIE);
  if (cookieToken && sessions.has(cookieToken)) return cookieToken;

  const bearerToken = readBearerToken(req);
  if (bearerToken && sessions.has(bearerToken)) return bearerToken;

  return cookieToken || bearerToken;
}

function logSessionRefresh(event, token, userId, details) {
  const payload = Object.assign({
    event,
    userId
  }, details || {});
  console.info("[auth:session-refresh]", payload);
}

module.exports = {
  createSession,
  attachSessionCookie,
  clearSessionCookie,
  destroyCurrentSession,
  getCurrentSession,
  cleanupExpiredSessions,
  startSessionCleanupWorker,
  stopSessionCleanupWorker,
  getSessionState,
  sessionCookieMatches,
  getCurrentUser,
  mayReuseCachedSessionUser,
  lockCurrentSession,
  requireCashierActiveBranch,
  unlockCurrentSession,
  setCurrentSessionBranch,
  requireAuth,
  requirePageAuth,
  persistSession,
  hydrateSessionForRequest
};
