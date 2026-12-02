const path = require("path");

const CASHIER_GUARD_VERSION = "cashier-lock-10";

function renderCashierLockDocument(user, session, returnTo) {
  const bootstrap = {
    locked: true,
    serverRendered: true,
    lockedAt: session && session.lockedAt || null,
    returnTo: safeCashierReturnPath(session && session.lockReturnTo || returnTo),
    user: publicLockUser(user, session)
  };

  return [
    "<!DOCTYPE html>",
    '<html lang="en">',
    "<head>",
    '  <meta charset="UTF-8">',
    '  <meta name="viewport" content="width=device-width, initial-scale=1.0">',
    "  <title>Sakamoto POS | Session Locked</title>",
    '  <meta name="robots" content="noindex, nofollow, noarchive">',
    '  <link rel="stylesheet" href="/views/cashier/assets/cashier.css?v=' + CASHIER_GUARD_VERSION + '">',
    "  <style>html,body{margin:0;min-height:100%;background:#eef1f5}</style>",
    "  <script>window.__SAKAMOTO_LOCK_BOOTSTRAP__=" + safeJson(bootstrap) + ";</script>",
    '  <script src="/assets/js/api.js?v=' + CASHIER_GUARD_VERSION + '" defer></script>',
    '  <script src="/views/cashier/assets/cashier-lock.js?v=' + CASHIER_GUARD_VERSION + '" defer></script>',
    "</head>",
    '<body class="cashier-lock-document"></body>',
    "</html>"
  ].join("\n");
}

function injectLoginSessionGuard(html) {
  const source = String(html || "");
  if (source.includes("login-session-guard.js")) return source;

  const markup = [
    '<script src="/assets/js/login-session-guard.js?v=' + CASHIER_GUARD_VERSION + '" defer></script>'
  ].join("");

  return source.includes("</head>") ? source.replace("</head>", markup + "</head>") : markup + source;
}

function injectCashierSessionGuard(html) {
  const markup = [
    '<style id="cashier-session-guard-style">',
    "html.cashier-session-checking body{visibility:hidden!important}",
    "html.cashier-session-checking::after{content:'Verifying session...';position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;background:#eef1f5;color:#344054;font:600 14px Arial,sans-serif;visibility:visible}",
    "</style>",
    "<script>document.documentElement.classList.add('cashier-session-checking');</script>",
    '<script src="/assets/js/cashier-session-guard.js?v=' + CASHIER_GUARD_VERSION + '" defer></script>'
  ].join("");

  const source = String(html || "");
  return source.includes("</head>") ? source.replace("</head>", markup + "</head>") : markup + source;
}

function setPrivateNoStore(res) {
  res.set({
    "Cache-Control": "private, no-store, no-cache, must-revalidate, max-age=0",
    "Pragma": "no-cache",
    "Expires": "0",
    "Surrogate-Control": "no-store"
  });
}

function publicLockUser(user, session) {
  const source = user || {};
  const storeIds = arrayValue(source.storeIds || source.store_ids);
  const storeNames = arrayValue(source.storeNames || source.store_names);
  const sessionStoreId = positiveId(session && session.lockStoreId);
  const sessionStoreName = text(session && session.lockStoreName);
  return {
    id: positiveId(source.id),
    username: text(source.username),
    email: text(source.email),
    fullName: text(source.fullName || source.full_name),
    full_name: text(source.fullName || source.full_name),
    role: text(source.role),
    storeIds,
    store_ids: storeIds,
    storeNames,
    store_names: storeNames,
    branchId: sessionStoreId || positiveId(source.branchId || source.branch_id || source.storeId || source.store_id),
    branch_id: sessionStoreId || positiveId(source.branchId || source.branch_id || source.storeId || source.store_id),
    branchName: sessionStoreName || text(source.branchName || source.branch_name || source.storeName || source.store_name),
    branch_name: sessionStoreName || text(source.branchName || source.branch_name || source.storeName || source.store_name)
  };
}

function safeCashierReturnPath(value) {
  const candidate = String(value || "").trim();
  if (candidate.startsWith("/views/cashier/")) return candidate;
  return "/views/cashier/dashboard.html";
}

function resolveCashierHtmlPath(cashierRoot, requestPath) {
  const relativePath = requestPath === "/" ? "dashboard.html" : String(requestPath || "").replace(/^\/+/, "");
  if (!relativePath.toLowerCase().endsWith(".html")) return null;
  const root = path.resolve(cashierRoot);
  const target = path.resolve(root, relativePath);
  if (target !== root && !target.startsWith(root + path.sep)) return null;
  return target;
}

function safeJson(value) {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
}

function arrayValue(value) {
  return Array.isArray(value) ? value.slice() : [];
}

function positiveId(value) {
  const number = Number(value || 0);
  return Number.isInteger(number) && number > 0 ? number : null;
}

function text(value) {
  return String(value || "").trim() || null;
}

module.exports = {
  CASHIER_GUARD_VERSION,
  injectCashierSessionGuard,
  injectLoginSessionGuard,
  renderCashierLockDocument,
  resolveCashierHtmlPath,
  safeCashierReturnPath,
  setPrivateNoStore
};
