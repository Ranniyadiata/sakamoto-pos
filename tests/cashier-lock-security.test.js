const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const env = require("../backend/config/env");
const pool = require("../backend/config/database");
const {
  createSession,
  cleanupExpiredSessions,
  destroyCurrentSession,
  getCurrentSession,
  lockCurrentSession,
  unlockCurrentSession
} = require("../backend/middleware/authMiddleware");
const {
  injectCashierSessionGuard,
  injectLoginSessionGuard,
  renderCashierLockDocument,
  resolveCashierHtmlPath,
  safeCashierReturnPath,
  setPrivateNoStore
} = require("../backend/services/cashierLockPageService");

test("server session lock remains authoritative until explicitly unlocked", function () {
  const token = createSession({ id: 6, role: "cashier", fullName: "Cashier Test" });
  const req = { headers: { authorization: "Bearer " + token } };

  lockCurrentSession(req, {
    lockedAt: "2026-06-11T00:00:00.000Z",
    lockLogId: 100,
    storeId: 2,
    storeName: "Main Branch",
    returnTo: "/views/cashier/held-orders.html"
  });
  assert.equal(getCurrentSession(req).session.locked, true);
  assert.equal(Boolean(getCurrentSession(req).session.lockedAt), true);
  assert.equal(getCurrentSession(req).session.lockReturnTo, "/views/cashier/held-orders.html");

  unlockCurrentSession(req);
  assert.equal(getCurrentSession(req).session.locked, false);
  assert.equal(getCurrentSession(req).session.lockedAt, null);
  assert.equal(getCurrentSession(req).session.lockReturnTo, null);
  destroyCurrentSession(req);
});

test("a stale bearer token falls back to the valid session cookie", function () {
  const token = createSession({ id: 7, role: "cashier", fullName: "Cookie Cashier" });
  const req = {
    headers: {
      authorization: "Bearer stale-browser-token",
      cookie: encodeURIComponent(env.sessionCookieName) + "=" + encodeURIComponent(token)
    }
  };

  assert.equal(getCurrentSession(req).token, token);
  destroyCurrentSession(req);
});

test("expired process-local sessions are removed while active sessions are retained", async function () {
  const now = Date.now();
  const originalExecute = pool.execute;
  pool.execute = async function (sql) {
    if (/INSERT INTO login_history/.test(sql)) return [{ insertId: 1 }, []];
    return [{}, []];
  };
  const idleToken = createSession({ id: 8, role: "manager" });
  const absoluteToken = createSession({ id: 9, role: "owner" });
  const activeToken = createSession({ id: 10, role: "cashier" });
  const idleSession = getCurrentSession({ headers: { authorization: "Bearer " + idleToken } }).session;
  const absoluteSession = getCurrentSession({ headers: { authorization: "Bearer " + absoluteToken } }).session;
  const activeSession = getCurrentSession({ headers: { authorization: "Bearer " + activeToken } }).session;

  idleSession.lastSeenAt = now - 25 * 60 * 60 * 1000;
  absoluteSession.createdAt = now - 31 * 24 * 60 * 60 * 1000;
  activeSession.lastSeenAt = now - 60 * 1000;

  assert.equal(cleanupExpiredSessions(now), 2);
  assert.equal(getCurrentSession({ headers: { authorization: "Bearer " + idleToken } }), null);
  assert.equal(getCurrentSession({ headers: { authorization: "Bearer " + absoluteToken } }), null);
  const active = getCurrentSession({ headers: { authorization: "Bearer " + activeToken } });
  assert.equal(active.token, activeToken);
  assert.ok(active.session.lastSeenAt > now - 60 * 1000);

  destroyCurrentSession({ headers: { authorization: "Bearer " + activeToken } });
  await new Promise(function (resolve) { setImmediate(resolve); });
  pool.execute = originalExecute;
});

test("locked response contains only lock assets and no cashier workspace markup", function () {
  const html = renderCashierLockDocument(
    { id: 6, role: "cashier", fullName: "Reham Diata", branchName: "Main Branch" },
    {
      lockedAt: "2026-06-11T00:00:00.000Z",
      lockStoreId: 2,
      lockStoreName: "Main Branch",
      lockReturnTo: "/views/cashier/held-orders.html"
    },
    "/views/auth/login.html"
  );

  assert.match(html, /__SAKAMOTO_LOCK_BOOTSTRAP__/);
  assert.match(html, /cashier-lock\.js/);
  assert.match(html, /"serverRendered":true/);
  assert.match(html, /\/views\/cashier\/held-orders\.html/);
  assert.doesNotMatch(html, /cashier-shell|Tender Payment|Hold Transactions|data-lock-screen/);
});

test("login page checks for an existing session only after page load", function () {
  const guarded = injectLoginSessionGuard("<html><head><title>Login</title></head><body>Login Form</body></html>");
  assert.match(guarded, /login-session-guard\.js/);
  assert.ok(guarded.indexOf("login-session-guard.js") < guarded.indexOf("</head>"));
  assert.equal(injectLoginSessionGuard(guarded), guarded);

  const staffLoginPage = fs.readFileSync(path.join(__dirname, "..", "views", "auth", "login.html"), "utf8");
  const customerLoginPage = fs.readFileSync(path.join(__dirname, "..", "views", "auth", "customer-login.html"), "utf8");
  assert.match(staffLoginPage, /login-session-guard\.js/);
  assert.match(customerLoginPage, /login-session-guard\.js/);

  const guardSource = fs.readFileSync(
    path.join(__dirname, "..", "assets", "js", "login-session-guard.js"),
    "utf8"
  );
  assert.match(guardSource, /window\.addEventListener\("load", verifySession\)/);
  assert.match(guardSource, /pageshow/);
  assert.match(guardSource, /loginRequestInProgress/);
  assert.match(guardSource, /\/api\/auth\/session-status/);
  assert.match(guardSource, /AbortController/);
  assert.match(guardSource, /VERIFY_TIMEOUT_MS/);
  assert.match(guardSource, /status\.locked/);
  assert.match(guardSource, /window\.location\.replace/);
  assert.doesNotMatch(guardSource, /clearStoredSession/);
  assert.doesNotMatch(guarded, /visibility:hidden/);
});

test("all served cashier HTML receives a cache-restoration session guard", function () {
  const guarded = injectCashierSessionGuard("<html><head><title>POS</title></head><body>Workspace</body></html>");
  assert.match(guarded, /cashier-session-checking/);
  assert.match(guarded, /cashier-session-guard\.js/);
  assert.ok(guarded.indexOf("cashier-session-guard.js") < guarded.indexOf("</head>"));

  const guardSource = fs.readFileSync(
    path.join(__dirname, "..", "assets", "js", "cashier-session-guard.js"),
    "utf8"
  );
  assert.match(guardSource, /pageshow/);
  assert.match(guardSource, /popstate/);
  assert.match(guardSource, /\/api\/auth\/session-status/);
  assert.match(guardSource, /AbortController/);
  assert.match(guardSource, /authHeaders/);
  assert.match(guardSource, /document\.documentElement\.classList\.remove\("cashier-session-checking"\)/);
  assert.match(guardSource, /window\.location\.replace/);
});

test("session refresh is bounded and deduplicated for concurrent verification", function () {
  const source = fs.readFileSync(
    path.join(__dirname, "..", "backend", "middleware", "authMiddleware.js"),
    "utf8"
  );
  const authApi = fs.readFileSync(
    path.join(__dirname, "..", "backend", "api", "auth", "authApi.js"),
    "utf8"
  );

  assert.match(source, /SESSION_REFRESH_TIMEOUT_MS/);
  assert.match(source, /session\.refreshPromise/);
  assert.match(source, /performSessionRefresh/);
  assert.match(source, /executeRows/);
  assert.match(source, /logSessionRefresh/);
  assert.match(authApi, /\[auth:session-status\]/);
  assert.match(authApi, /res\.once\("finish"/);
});

test("cashier page paths cannot escape the protected cashier directory", function () {
  const root = path.join("C:\\", "app", "views", "cashier");
  assert.equal(resolveCashierHtmlPath(root, "/dashboard.html"), path.resolve(root, "dashboard.html"));
  assert.equal(resolveCashierHtmlPath(root, "/assets/cashier.css"), null);
  assert.equal(resolveCashierHtmlPath(root, "/../../views/auth/login.html"), null);
  assert.equal(safeCashierReturnPath("/views/cashier/settings.html"), "/views/cashier/settings.html");
  assert.equal(safeCashierReturnPath("/views/owner/dashboard.html"), "/views/cashier/dashboard.html");
});

test("protected responses disable browser and intermediary caching", function () {
  const headers = {};
  setPrivateNoStore({
    set(values) {
      Object.assign(headers, values);
    }
  });
  assert.match(headers["Cache-Control"], /no-store/);
  assert.match(headers["Cache-Control"], /private/);
  assert.equal(headers.Pragma, "no-cache");
  assert.equal(headers.Expires, "0");
});

test("lock client replaces the POS entry and uses one temporary same-page guard", function () {
  const source = fs.readFileSync(
    path.join(__dirname, "..", "views", "cashier", "assets", "cashier-lock.js"),
    "utf8"
  );
  assert.match(source, /window\.addEventListener\("popstate", handleLockedHistory\)/);
  assert.match(source, /window\.history\.replaceState/);
  assert.match(source, /window\.history\.pushState\(\{ sakamotoLockSentinel: true \}/);
  assert.match(source, /window\.history\.forward\(\)/);
  assert.match(source, /window\.history\.back\(\)/);
  assert.match(source, /navigateAfterLock/);
  assert.match(source, /redirectToServerLockDocument/);
  assert.match(source, /persistActiveTransactionForReload/);
});

test("successful login replaces the login history entry", function () {
  const source = fs.readFileSync(
    path.join(__dirname, "..", "views", "auth", "login.html"),
    "utf8"
  );
  assert.match(source, /window\.location\.replace\(redirects\[role\]/);
  assert.doesNotMatch(source, /window\.location\.href\s*=\s*redirects\[role\]/);
});

test("protected route layer keeps login serving separate from role redirects", function () {
  const routeSource = fs.readFileSync(
    path.join(__dirname, "..", "backend", "routes", "staticRoutes.js"),
    "utf8"
  );
  assert.match(routeSource, /\["\/login",\s*"\/views\/auth\/login\.html"\].*createLoginPageHandler/);
  const loginHandler = routeSource.match(/function createLoginPageHandler[\s\S]*?function roleHomePath/)[0];
  assert.doesNotMatch(loginHandler, /getSessionState/);
  assert.doesNotMatch(loginHandler, /res\.redirect/);
  assert.match(routeSource, /requirePageAuth,\s*serveLockedSessionPage,\s*allowPageRoles/s);
  assert.match(routeSource, /res\.status\(423\).*renderCashierLockDocument/s);
});

test("lock workflow uses one self-contained visual design in every context", function () {
  const script = fs.readFileSync(
    path.join(__dirname, "..", "views", "cashier", "assets", "cashier-lock.js"),
    "utf8"
  );
  const css = fs.readFileSync(
    path.join(__dirname, "..", "views", "cashier", "assets", "cashier.css"),
    "utf8"
  );
  const pageService = fs.readFileSync(
    path.join(__dirname, "..", "backend", "services", "cashierLockPageService.js"),
    "utf8"
  );

  assert.equal((script.match(/cashier-lock-view-heading/g) || []).length, 3);
  assert.match(css, /\.cashier-lock-backdrop\s*\{[^}]*background:\s*#eef1f5/s);
  assert.match(css, /\.cashier-lock-card \.primary-button\s*\{/);
  assert.match(css, /\.cashier-lock-card \.ghost-button\s*\{/);
  assert.match(css, /\.cashier-lock-card \.danger-button\s*\{/);
  assert.match(pageService, /background:#eef1f5/);
  assert.doesNotMatch(pageService, /background:#111827/);
});

test("cashier dashboard keeps branch menu while secondary pages omit the top account header", function () {
  const dashboard = fs.readFileSync(path.join(__dirname, "..", "views", "cashier", "dashboard.html"), "utf8");
  assert.match(dashboard, /data-cashier-account-menu/);
  assert.doesNotMatch(dashboard, /data-user-avatar|profile-menu-trigger|profile-dropdown/);
  assert.doesNotMatch(dashboard, /Redeemable Items|data-loyalty-rewards|data-redeem-reward|loyalty-redemption-panel|loyalty-reward-card/);

  const secondaryPages = ["receipts.html", "held-orders.html", "settings.html", "customers.html"];
  secondaryPages.forEach(function (file) {
    const html = fs.readFileSync(path.join(__dirname, "..", "views", "cashier", file), "utf8");
    assert.match(html, /cashier-secondary-page/);
    assert.doesNotMatch(html, /data-cashier-account-menu|cashier-account-header|pos-top-brand|data-cashier-layout/);
  });

  const source = fs.readFileSync(
    path.join(__dirname, "..", "views", "cashier", "assets", "cashier.js"),
    "utf8"
  );
  assert.match(source, /data-account-menu-trigger/);
  assert.match(source, /data-account-branch-trigger/);
  assert.match(source, /data-account-user/);
  assert.match(source, /data-account-role/);
  assert.doesNotMatch(source, />Account</);
  assert.match(source, />Receipts &amp; Refunds</);
  assert.match(source, />Hold Transactions</);
  assert.match(source, />Shift Summary</);
  assert.match(source, /shift-summary\.html/);
  assert.doesNotMatch(source, /data-shift-summary-modal/);
  assert.match(source, />Switch Branch</);
  assert.match(source, />Lock Screen</);
  assert.match(source, />Logout</);
  assert.match(source, /Confirm Logout/);
  assert.match(source, /Are you sure you want to log out of the current POS session\?/);
  assert.doesNotMatch(source, /window\.confirm\("Log out of the current POS session\?"\)/);
  assert.match(source, /data-logout-confirm/);
  assert.match(source, /modal\.dataset\.logoutSubmitting === "true"/);
  assert.match(source, /confirmButton\.textContent = "Logging Out\.\.\."/);
  assert.match(source, /window\.location\.replace\(appPath\("\/views\/auth\/login\.html"\)\)/);

  const page = fs.readFileSync(
    path.join(__dirname, "..", "views", "cashier", "shift-summary.html"),
    "utf8"
  );
  assert.match(page, /Manager \/ Owner Authorization Required/);
  assert.match(page, /authorizeShiftSummary/);
  assert.match(page, /getShiftSummaryReport/);
  assert.doesNotMatch(page, /role="dialog"/);

  const initialMarkup = page.split('<script src="../../assets/js/api.js')[0];
  assert.match(initialMarkup, /data-authorization-screen/);
  assert.doesNotMatch(initialMarkup, /data-report-page/);
  assert.doesNotMatch(initialMarkup, /data-summary-cards/);
  assert.doesNotMatch(initialMarkup, /data-report-body/);
  assert.doesNotMatch(initialMarkup, /data-chart/);

  const service = fs.readFileSync(
    path.join(__dirname, "..", "backend", "services", "shiftSummaryService.js"),
    "utf8"
  );
  assert.doesNotMatch(service, /const report = await buildShiftSummaryReport/);
  assert.doesNotMatch(service, /summary: report\.summary/);

  const cardLabels = Array.from(page.matchAll(/<div class="summary-label">([^<]+)<\/div>/g)).map(match => match[1]);
  assert.deepStrictEqual(cardLabels, [
    "Gross Sales",
    "Net Sales",
    "Total Transactions",
    "Refunds",
    "Discounts",
    "Voided Items",
    "Voided Sales",
    "Cash Payments",
    "Digital Payments",
    "Loyalty Points Earned"
  ]);
  assert.doesNotMatch(page, /Loyalty Redemptions/);
});

test("account menu supports outside click, escape, and keyboard item navigation", function () {
  const source = fs.readFileSync(
    path.join(__dirname, "..", "views", "cashier", "assets", "cashier.js"),
    "utf8"
  );
  assert.match(source, /event\.target\.closest\("\[data-cashier-account-menu\]"\)/);
  assert.match(source, /event\.key === "Escape"/);
  assert.match(source, /event\.key === "ArrowDown"/);
  assert.match(source, /event\.key === "ArrowUp"/);
  assert.match(source, /event\.key === "Home"/);
  assert.match(source, /event\.key === "End"/);
  assert.match(source, /aria-expanded/);
});
