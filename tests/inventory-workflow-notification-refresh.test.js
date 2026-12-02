const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const root = path.join(__dirname, "..");
const modulePaths = {
  database: path.join(root, "backend/config/database.js"),
  notification: path.join(root, "backend/services/notificationService.js"),
  schema: path.join(root, "backend/services/databaseSchemaService.js"),
  transferRequest: path.join(root, "backend/services/transferRequestService.js"),
  storeConfiguration: path.join(root, "backend/services/storeConfigurationService.js"),
  inventoryAlerts: path.join(root, "backend/services/inventoryAlertService.js"),
  inventoryBatches: path.join(root, "backend/services/inventoryBatchService.js"),
  service: path.join(root, "backend/services/inventoryWorkflowNotificationService.js")
};

function cacheEntry(filename, exports) {
  return { id: filename, filename, loaded: true, exports, children: [], paths: [] };
}

function restoreCache(previous) {
  Object.keys(modulePaths).forEach(function (key) {
    const filename = modulePaths[key];
    delete require.cache[filename];
    if (previous[key]) require.cache[filename] = previous[key];
  });
}

test("inventory badge counts return while the workflow refresh continues", async function () {
  const previous = {};
  Object.keys(modulePaths).forEach(function (key) {
    previous[key] = require.cache[modulePaths[key]];
  });

  let releaseConfiguration;
  let signalRefreshStarted;
  const refreshStarted = new Promise(function (resolve) {
    signalRefreshStarted = resolve;
  });
  const refreshBlocked = new Promise(function (resolve) {
    releaseConfiguration = resolve;
  });
  const counts = {
    purchase_orders: 1,
    transfer_requests: 0,
    transfer_items: 0,
    inventory_counts: 0,
    inventory_alerts: 2
  };

  require.cache[modulePaths.database] = cacheEntry(modulePaths.database, {
    async execute(sql) {
      if (String(sql).includes("DATE_FORMAT(CURRENT_DATE")) {
        return [[{ today: "2026-11-23" }], []];
      }
      return [[], []];
    }
  });

  require.cache[modulePaths.notification] = cacheEntry(modulePaths.notification, {
    createInventoryBadgeNotification: async function () { return null; },
    ensureNotificationTables: async function () {},
    getInventoryBadgeCounts: async function () { return counts; },
    markInventoryTabNotificationsRead: async function () {}
  });
  require.cache[modulePaths.schema] = cacheEntry(modulePaths.schema, {
    ensureInventoryCountTables: async function () {},
    ensurePurchaseOrderTables: async function () {},
    ensureTransferOrderTables: async function () {},
    ensureProductStoreAvailability: async function () {}
  });
  require.cache[modulePaths.transferRequest] = cacheEntry(modulePaths.transferRequest, {
    ensureTransferRequestTables: async function () {}
  });
  require.cache[modulePaths.storeConfiguration] = cacheEntry(modulePaths.storeConfiguration, {
    async getStoreConfiguration() {
      signalRefreshStarted();
      return refreshBlocked;
    }
  });
  require.cache[modulePaths.inventoryAlerts] = cacheEntry(modulePaths.inventoryAlerts, {
    listDamageAlerts: async function () { return []; },
    listMissingAlerts: async function () { return []; }
  });
  require.cache[modulePaths.inventoryBatches] = cacheEntry(modulePaths.inventoryBatches, {
    listInventoryExpiryBatches: async function () { return []; }
  });
  delete require.cache[modulePaths.service];

  try {
    const service = require(modulePaths.service);
    const response = service.getInventoryNotificationCounts({ id: 1, role: "owner" });
    await refreshStarted;

    const returnedBeforeRefresh = await Promise.race([
      response.then(function () { return true; }),
      new Promise(function (resolve) { setTimeout(function () { resolve(false); }, 1000); })
    ]);

    assert.equal(returnedBeforeRefresh, true);
    assert.deepEqual(await response, { counts });
    releaseConfiguration({ settings: {} });
    await service.refreshInventoryNotificationCounts({ id: 1, role: "owner" });
  } finally {
    releaseConfiguration({ settings: {} });
    restoreCache(previous);
  }
});
