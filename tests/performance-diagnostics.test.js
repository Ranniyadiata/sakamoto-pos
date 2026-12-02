const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { createAsyncRefreshGate } = require("../backend/utils/asyncRefreshGate");
const { createAsyncValueCache } = require("../backend/utils/asyncValueCache");
const { injectPwaAssets } = require("../backend/services/pwaPageService");
const {
  createRequestTimingMiddleware,
  instrumentPool,
  normalizedPath
} = require("../backend/utils/performanceDiagnostics");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

function findHtmlFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).reduce(function (files, entry) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return files.concat(findHtmlFiles(entryPath));
    if (entry.isFile() && entry.name.toLowerCase().endsWith(".html")) files.push(entryPath);
    return files;
  }, []);
}

test("notification refresh gate coalesces reads, honors freshness, and allows explicit refreshes", async function () {
  let releaseRefresh;
  let refreshCount = 0;
  const gate = createAsyncRefreshGate(function () {
    refreshCount += 1;
    if (refreshCount === 1) {
      return new Promise(function (resolve) {
        releaseRefresh = resolve;
      });
    }
    return Promise.resolve();
  }, 30000);

  const first = gate(false);
  const concurrent = gate(false);
  assert.equal(first, concurrent);
  assert.equal(refreshCount, 0);
  await Promise.resolve();
  assert.equal(refreshCount, 1);
  releaseRefresh();
  await Promise.all([first, concurrent]);

  await gate(false);
  assert.equal(refreshCount, 1);
  await gate(true);
  assert.equal(refreshCount, 2);
});

test("a failed refresh is not considered fresh", async function () {
  let attempts = 0;
  const gate = createAsyncRefreshGate(function () {
    attempts += 1;
    if (attempts === 1) return Promise.reject(new Error("refresh failed"));
    return Promise.resolve();
  }, 30000);

  await assert.rejects(gate(false), /refresh failed/);
  await gate(false);
  assert.equal(attempts, 2);
});

test("inventory version cache coalesces concurrent branch reads and preserves scope keys", async function () {
  let refreshCount = 0;
  const cache = createAsyncValueCache(async function (scope) {
    refreshCount += 1;
    return scope + ":" + refreshCount;
  }, 1000, 10);

  const [first, concurrent] = await Promise.all([
    cache("cashier:branch-2"),
    cache("cashier:branch-2")
  ]);
  assert.equal(first, "cashier:branch-2:1");
  assert.equal(concurrent, first);
  assert.equal(await cache("cashier:branch-5"), "cashier:branch-5:2");
  assert.equal(await cache("cashier:branch-2"), first);
  assert.equal(refreshCount, 2);
});

test("pool timing preserves results and errors without logging SQL or parameter values", async function () {
  const logs = [];
  const seenArgs = [];
  const connection = {
    execute() {
      return Promise.resolve([{ rows: 1 }, []]);
    },
    release() {}
  };
  const pool = {
    execute() {
      seenArgs.push(Array.from(arguments));
      return Promise.resolve([{ affectedRows: 1 }, []]);
    },
    query() {
      return Promise.reject(Object.assign(new Error("query failed"), { code: "ER_QUERY_FAILURE" }));
    },
    getConnection() { return Promise.resolve(connection); }
  };
  instrumentPool(pool, {
    thresholdMs: 0,
    logger(label, detail) { logs.push({ label, detail }); }
  });

  const result = await pool.execute("UPDATE inventory SET quantity = ? WHERE id = ?", ["secret-value", 12]);
  assert.deepEqual(result, [{ affectedRows: 1 }, []]);
  assert.deepEqual(seenArgs[0], ["UPDATE inventory SET quantity = ? WHERE id = ?", ["secret-value", 12]]);
  await assert.rejects(pool.query("SELECT * FROM inventory WHERE id = ?", ["secret-value"]));
  const acquiredConnection = await pool.getConnection();
  assert.equal(acquiredConnection, connection);
  assert.deepEqual(await acquiredConnection.execute("SELECT id FROM inventory WHERE id = ?", [12]), [{ rows: 1 }, []]);

  assert.equal(logs.length, 3);
  assert.equal(logs[0].label, "[performance:sql]");
  assert.equal(logs[0].detail.operation, "UPDATE");
  assert.match(logs[0].detail.fingerprint, /^[a-f0-9]{12}$/);
  assert.equal(logs[1].detail.error, "ER_QUERY_FAILURE");
  assert.equal(logs[2].detail.operation, "SELECT");
  assert.doesNotMatch(JSON.stringify(logs), /secret-value|UPDATE inventory/);
});

test("request timing logs relevant owner requests with normalized paths only", function () {
  const logs = [];
  const middleware = createRequestTimingMiddleware({
    thresholdMs: 0,
    logger(label, detail) { logs.push({ label, detail }); }
  });
  const handlers = {};
  let nextCalled = false;
  const req = {
    method: "GET",
    path: "/api/owner/inventory/stock-adjustments/123",
    user: { role: "owner" }
  };
  const res = {
    statusCode: 200,
    once(eventName, callback) {
      handlers[eventName] = callback;
    }
  };

  middleware(req, res, function () { nextCalled = true; });
  assert.equal(nextCalled, true);
  handlers.finish();

  assert.equal(logs.length, 1);
  assert.equal(logs[0].label, "[performance:request]");
  assert.equal(logs[0].detail.path, "/api/owner/inventory/stock-adjustments/:id");
  assert.equal(logs[0].detail.role, "owner");
  assert.equal(logs[0].detail.outcome, "finished");
  assert.equal(normalizedPath("/api/shared/stores?includeInactive=1"), "/api/shared/stores");

  const cashierHandlers = {};
  middleware({
    method: "GET",
    path: "/api/shared/stores",
    user: { role: "cashier" }
  }, {
    statusCode: 200,
    once(eventName, callback) { cashierHandlers[eventName] = callback; }
  }, function () {});
  cashierHandlers.finish();
  assert.equal(logs.length, 1);

  const correlatedLogs = [];
  const correlatedMiddleware = createRequestTimingMiddleware({
    thresholdMs: 10000,
    logger(label, detail) { correlatedLogs.push({ label, detail }); }
  });
  const correlatedHandlers = {};
  correlatedMiddleware({
    method: "GET",
    path: "/views/manager/reports/sales-summary.html",
    headers: { "x-pos-navigation-diagnostic-id": "nav-123abc" },
    user: { role: "manager" }
  }, {
    statusCode: 200,
    once(eventName, callback) { correlatedHandlers[eventName] = callback; }
  }, function () {});
  correlatedHandlers.finish();
  assert.equal(correlatedLogs.length, 1);
  assert.equal(correlatedLogs[0].detail.diagnosticId, "nav-123abc");
  assert.equal(correlatedLogs[0].detail.path, "/views/manager/reports/sales-summary.html");
});

test("workspace navigation and notification calls remain non-blocking and deduplicated", function () {
  const workspace = read("assets/js/role-workspace.js");
  const notificationsApi = read("backend/api/shared/notificationsApi.js");
  const workflow = read("backend/services/inventoryWorkflowNotificationService.js");
  const notificationService = read("backend/services/notificationService.js");
  const inventoryCounts = workflow.match(/async function getInventoryNotificationCounts\(user\) \{([\s\S]*?)\n\}/);

  const bindStart = workspace.indexOf("function bindInventoryNotificationTabs()");
  const bindEnd = workspace.indexOf("function setNotificationListState", bindStart);
  const bindSource = workspace.slice(bindStart, bindEnd);
  assert.doesNotMatch(bindSource, /event\.preventDefault|window\.location\.assign/);
  assert.match(bindSource, /markInventoryTabRead\(activeTab\)/);
  assert.match(bindSource, /window\.setInterval\(refreshInventoryTabBadges, 30000\)/);
  assert.match(workspace, /if \(inventoryBadgeRefreshPromise\) return inventoryBadgeRefreshPromise/);
  assert.match(workspace, /window\.setTimeout\(function \(\) \{ refreshNotificationSummary\(shell\); \}, 150\)/);
  assert.doesNotMatch(workspace, /\[150,\s*700,\s*1800\]/);
  assert.match(workspace, /shell\._notificationSummaryPromise/);

  assert.match(notificationsApi, /router\.get\("\/inventory-badges"[\s\S]*?getInventoryNotificationCounts/);
  assert.match(workflow, /INVENTORY_NOTIFICATION_SYNC_TTL_MS = 30000/);
  assert.match(workflow, /async function getInventoryNotificationCounts\(user\)/);
  assert.ok(inventoryCounts);
  assert.match(inventoryCounts[1], /refreshInventoryNotifications\(false\)\.catch/);
  assert.doesNotMatch(inventoryCounts[1], /await refreshInventoryNotifications/);
  assert.match(inventoryCounts[1], /console\.error\("\[inventory-notifications\]/);
  assert.match(workflow, /async function markInventoryNotificationsForTabRead\(type, user\)[\s\S]*?refreshInventoryNotificationCounts\(user\)/);
  assert.match(notificationService, /notificationAccessibleToUser\(user, notification\)/);
  assert.match(notificationService, /LOW_STOCK_NOTIFICATION_SYNC_TTL_MS = 30000/);
  assert.match(notificationService, /createAsyncRefreshGate\(\s*performLowStockNotificationSync/);
  assert.match(notificationService, /function syncLowStockNotifications\(\) \{\s*return refreshLowStockNotifications\(false\)/);
});

test("navigation diagnostics include service-worker and document timing fields", function () {
  const pwa = read("pwa/pwa.js");
  const worker = read("pwa/service-worker.js");
  const api = read("assets/js/api.js");
  const performance = read("backend/utils/performanceDiagnostics.js");
  const auth = read("backend/middleware/authMiddleware.js");

  assert.match(pwa, /workerStart: navigation\.workerStart/);
  assert.match(pwa, /clickToDomContentLoadedMs/);
  assert.match(pwa, /networkInterfaceOnline: window\.navigator\.onLine === true/);
  assert.match(pwa, /apiRequests: \{\s*timings: apiTimingEvents\.slice\(\)/);
  assert.match(worker, /reportWorkspaceNavigationTiming\(request, "network"/);
  assert.doesNotMatch(worker, /PAGE_NAVIGATION_TIMEOUT_MS|network-timeout/);
  assert.match(worker, /response = await fetch\(fetchRequest\)/);
  assert.match(worker, /isProtectedWorkspaceNavigation/);
  assert.match(worker, /networkInterfaceOnline/);
  assert.match(api, /window\.dispatchEvent\(new CustomEvent\("sakamoto:api-timing"/);
  assert.match(performance, /diagnosticId/);
  assert.match(auth, /\[performance:auth-page\]/);
});

test("PWA HTML transformation remains valid for every Owner and Manager page", function () {
  const pages = ["owner", "manager"].flatMap(function (role) {
    return findHtmlFiles(path.join(root, "views", role));
  });

  assert.ok(pages.length > 0);
  pages.forEach(function (pagePath) {
    const html = fs.readFileSync(pagePath, "utf8");
    const transformed = injectPwaAssets(html);
    assert.match(transformed, /data-sakamoto-pwa/, pagePath);
    assert.equal(injectPwaAssets(transformed), transformed, pagePath);
  });
});
