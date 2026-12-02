const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const path = require("node:path");

const notificationService = require("../backend/services/notificationService");
const inventoryWorkflowNotificationService = require("../backend/services/inventoryWorkflowNotificationService");
const { subscribeToNotificationEvents } = notificationService;

const root = path.join(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("notification service exposes realtime subscription support", function () {
  const service = read("backend/services/notificationService.js");
  const events = [];
  const unsubscribe = subscribeToNotificationEvents({ id: 9999 }, {
    emit(eventName, payload) {
      events.push({ eventName, payload });
    }
  });

  assert.equal(typeof unsubscribe, "function");
  unsubscribe();
  assert.match(service, /const notificationSubscribers = new Map\(\)/);
  assert.match(service, /function subscribeToNotificationEvents/);
  assert.match(service, /async function emitNotificationCreated/);
  assert.match(service, /function emitUnreadCount/);
  assert.match(service, /emitNotificationCreated\(notificationId, insertedRecipients\)/);
});

test("notifications API provides a protected server-sent event stream", function () {
  const api = read("backend/api/shared/notificationsApi.js");

  assert.match(api, /router\.get\("\/stream"/);
  assert.match(api, /"Content-Type": "text\/event-stream"/);
  assert.match(api, /"Cache-Control": "no-cache, no-transform"/);
  assert.match(api, /send\("ready"/);
  assert.match(api, /send\("heartbeat"/);
  assert.match(api, /subscribeToNotificationEvents/);
  assert.match(api, /req\.once\("aborted", cleanup\)/);
  assert.match(api, /res\.once\("close", cleanup\)/);
  assert.doesNotMatch(api, /req\.on\("close", cleanup\)/);
});

test("notification unread-count route refreshes inventory alerts before counting", async function () {
  const routePath = require.resolve("../backend/api/shared/notificationsApi");
  const originalGetUnreadNotificationCount = notificationService.getUnreadNotificationCount;
  const originalRefreshInventoryAlertNotifications = inventoryWorkflowNotificationService.refreshInventoryAlertNotifications;
  const order = [];
  let receivedOptions;
  let router;

  inventoryWorkflowNotificationService.refreshInventoryAlertNotifications = async function () {
    order.push("refresh");
  };
  notificationService.getUnreadNotificationCount = async function (user, options) {
    order.push("count");
    receivedOptions = options;
    return 3;
  };
  delete require.cache[routePath];

  try {
    router = require(routePath);
    const route = router.stack.find(function (layer) {
      return layer.route && layer.route.path === "/unread-count";
    });
    const handler = route.route.stack[0].handle;
    const req = { user: { id: 1 } };
    const res = {
      json(body) { this.body = body; }
    };

    await handler(req, res, function (error) { throw error; });

    assert.deepEqual(res.body, { unreadCount: 3 });
    assert.deepEqual(order, ["refresh", "count"]);
    assert.deepEqual(receivedOptions, { skipSync: true });
  } finally {
    notificationService.getUnreadNotificationCount = originalGetUnreadNotificationCount;
    inventoryWorkflowNotificationService.refreshInventoryAlertNotifications = originalRefreshInventoryAlertNotifications;
    delete require.cache[routePath];
  }
});

test("notification feed refreshes inventory alerts before listing bell notifications", async function () {
  const routePath = require.resolve("../backend/api/shared/notificationsApi");
  const originalListNotifications = notificationService.listNotifications;
  const originalRefreshInventoryAlertNotifications = inventoryWorkflowNotificationService.refreshInventoryAlertNotifications;
  const order = [];
  let router;

  inventoryWorkflowNotificationService.refreshInventoryAlertNotifications = async function () {
    order.push("refresh");
  };
  notificationService.listNotifications = async function () {
    order.push("list");
    return { notifications: [], unreadCount: 0 };
  };
  delete require.cache[routePath];

  try {
    router = require(routePath);
    const route = router.stack.find(function (layer) {
      return layer.route && layer.route.path === "/";
    });
    const handler = route.route.stack[0].handle;
    const req = { user: { id: 1 }, query: {} };
    const res = {
      json(body) { this.body = body; }
    };

    await handler(req, res, function (error) { throw error; });

    assert.deepEqual(order, ["refresh", "list"]);
    assert.deepEqual(res.body, { notifications: [], unreadCount: 0 });
  } finally {
    notificationService.listNotifications = originalListNotifications;
    inventoryWorkflowNotificationService.refreshInventoryAlertNotifications = originalRefreshInventoryAlertNotifications;
    delete require.cache[routePath];
  }
});

test("notification list starts low-stock synchronization without waiting for it", function () {
  const service = read("backend/services/notificationService.js");
  const start = service.indexOf("async function listNotifications(user, options) {");
  const end = service.indexOf("\nfunction listNotificationModules()", start);
  const listNotifications = service.slice(start, end);

  assert.ok(start >= 0 && end > start);
  assert.match(listNotifications, /syncLowStockNotifications\(\)\.catch\(/);
  assert.doesNotMatch(listNotifications, /await syncLowStockNotifications\(\)/);
});

test("notification stream cleanup waits for the response connection to close", async function () {
  const routePath = require.resolve("../backend/api/shared/notificationsApi");
  const originalGetUnreadNotificationCount = notificationService.getUnreadNotificationCount;
  const originalSubscribeToNotificationEvents = notificationService.subscribeToNotificationEvents;
  let unsubscribeCount = 0;
  let unreadCountOptions;
  let router;

  notificationService.getUnreadNotificationCount = async function (user, options) {
    unreadCountOptions = options;
    return 0;
  };
  notificationService.subscribeToNotificationEvents = function () {
    return function () { unsubscribeCount += 1; };
  };
  delete require.cache[routePath];

  try {
    router = require(routePath);
    const streamRoute = router.stack.find(function (layer) {
      return layer.route && layer.route.path === "/stream";
    });
    const handler = streamRoute.route.stack[0].handle;
    const req = new EventEmitter();
    req.user = { id: 1 };
    const chunks = [];
    const res = Object.assign(new EventEmitter(), {
      destroyed: false,
      writableEnded: false,
      headersSent: false,
      status(code) {
        this.statusCode = code;
        return this;
      },
      set() { return this; },
      flushHeaders() { this.headersSent = true; },
      write(chunk) {
        chunks.push(chunk);
        return true;
      },
      end() { this.writableEnded = true; }
    });

    await handler(req, res, function (error) { throw error; });
    assert.match(chunks.join(""), /event: ready/);
    assert.deepEqual(unreadCountOptions, { skipSync: true });

    req.emit("close");
    assert.equal(unsubscribeCount, 0);

    res.emit("close");
    assert.equal(unsubscribeCount, 1);
  } finally {
    notificationService.getUnreadNotificationCount = originalGetUnreadNotificationCount;
    notificationService.subscribeToNotificationEvents = originalSubscribeToNotificationEvents;
    delete require.cache[routePath];
  }
});

test("notification stream cleans up when the client disconnects during initialization", async function () {
  const routePath = require.resolve("../backend/api/shared/notificationsApi");
  const originalGetUnreadNotificationCount = notificationService.getUnreadNotificationCount;
  const originalSubscribeToNotificationEvents = notificationService.subscribeToNotificationEvents;
  const originalSetInterval = global.setInterval;
  const originalClearInterval = global.clearInterval;
  let resolveUnreadCount;
  let unsubscribeCount = 0;
  let intervalCount = 0;
  let router;

  notificationService.getUnreadNotificationCount = function () {
    return new Promise(function (resolve) { resolveUnreadCount = resolve; });
  };
  notificationService.subscribeToNotificationEvents = function () {
    return function () { unsubscribeCount += 1; };
  };
  global.setInterval = function () {
    intervalCount += 1;
    return intervalCount;
  };
  global.clearInterval = function () {};
  delete require.cache[routePath];

  try {
    router = require(routePath);
    const streamRoute = router.stack.find(function (layer) {
      return layer.route && layer.route.path === "/stream";
    });
    const handler = streamRoute.route.stack[0].handle;
    const req = new EventEmitter();
    req.user = { id: 1 };
    const res = Object.assign(new EventEmitter(), {
      destroyed: false,
      writableEnded: false,
      headersSent: false,
      status() { return this; },
      set() { return this; },
      flushHeaders() { this.headersSent = true; },
      write() { return true; },
      end() { this.writableEnded = true; }
    });

    const handlerPromise = handler(req, res, function (error) { throw error; });
    assert.equal(typeof resolveUnreadCount, "function");
    res.destroyed = true;
    res.emit("close");
    resolveUnreadCount(0);
    await handlerPromise;

    assert.equal(unsubscribeCount, 1);
    assert.equal(intervalCount, 0);
  } finally {
    notificationService.getUnreadNotificationCount = originalGetUnreadNotificationCount;
    notificationService.subscribeToNotificationEvents = originalSubscribeToNotificationEvents;
    global.setInterval = originalSetInterval;
    global.clearInterval = originalClearInterval;
    delete require.cache[routePath];
  }
});

test("frontend notification stream uses authenticated fetch and updates shared UI", function () {
  const client = read("assets/js/api.js");
  const workspace = read("assets/js/role-workspace.js");
  const history = read("assets/js/notifications-page.js");

  assert.match(client, /streamNotifications\(handlers\)/);
  assert.match(client, /streamEventRequest\("\/api\/shared\/notifications\/stream"/);
  assert.match(client, /headers: authHeaders\(\)/);
  assert.match(client, /onNotification/);
  assert.match(client, /onUnreadCount/);
  assert.match(workspace, /streamNotifications/);
  assert.match(workspace, /__sakamotoNotificationRealtimeBound/);
  assert.match(workspace, /document\.visibilityState === "hidden"/);
  assert.match(workspace, /document\.addEventListener\("visibilitychange"/);
  assert.match(workspace, /window\.addEventListener\("pagehide", disconnect\)/);
  assert.match(workspace, /window\.addEventListener\("pageshow", connect\)/);
  assert.match(workspace, /navigator\.locks\.request\(lockName, \{ ifAvailable: true \}/);
  assert.match(workspace, /new window\.BroadcastChannel\(lockName\)/);
  assert.match(workspace, /publish\(\{ type: "notification" \}\)/);
  assert.doesNotMatch(workspace, /publish\(\{\s*type:\s*"notification",\s*data/);
  assert.match(workspace, /sakamoto:notifications-updated/);
  assert.match(history, /bindRealtimeRefresh/);
  assert.match(history, /sakamoto:notifications-updated/);
});

test("stock-changing workflows queue low-stock sync after successful commits", function () {
  assert.match(read("backend/services/inventoryService.js"), /syncLowStockNotifications/);
  assert.match(read("backend/services/purchaseOrderService.js"), /syncLowStockNotifications/);
  assert.match(read("backend/services/transferOrderService.js"), /syncLowStockNotifications/);
  assert.match(read("backend/services/productService.js"), /syncLowStockNotifications/);
});
