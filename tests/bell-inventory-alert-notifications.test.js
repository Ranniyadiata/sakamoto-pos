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

test("bell inventory alert refresh creates notifications for damage, missing, near-expiry, and expired stock only", async function () {
  const previous = {};
  Object.keys(modulePaths).forEach(function (key) {
    previous[key] = require.cache[modulePaths[key]];
  });

  const created = [];
  const persistedStates = [];
  let nextNotificationId = 1;
  require.cache[modulePaths.database] = cacheEntry(modulePaths.database, {
    async execute(sql, params) {
      const statement = String(sql);
      if (statement.includes("DATE_FORMAT(CURRENT_DATE")) {
        return [[{ today: "2026-12-03" }], []];
      }
      if (statement.includes("SELECT reference_id, phase_key")) return [[], []];
      if (statement.includes("INSERT INTO inventory_notification_states")) {
        persistedStates.push(params);
      }
      return [{ affectedRows: 1 }, []];
    }
  });
  require.cache[modulePaths.notification] = cacheEntry(modulePaths.notification, {
    createInventoryBadgeNotification: async function (type, id, message, stores, generation) {
      created.push({ type, id, message, stores, generation });
      return nextNotificationId++;
    },
    ensureNotificationTables: async function () {},
    getInventoryBadgeCounts: async function () { return {}; },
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
    async getStoreConfiguration() { return { settings: { nearExpiryAlertMonths: 3 } }; }
  });
  require.cache[modulePaths.inventoryAlerts] = cacheEntry(modulePaths.inventoryAlerts, {
    listDamageAlerts: async function () {
      return [{ id: "adjustment:11", storeId: 1, message: "Damaged stock recorded." }];
    },
    listMissingAlerts: async function () {
      return [{
        id: "transfer:12",
        storeId: 2,
        estimatedValue: 25,
        sourceLabel: "Transfer",
        orderNumber: "TR-12",
        quantity: 2,
        stockUnit: "pcs",
        productName: "Rice",
        storeName: "Branch 2",
        valueDescription: "Estimated loss"
      }];
    }
  });
  require.cache[modulePaths.inventoryBatches] = cacheEntry(modulePaths.inventoryBatches, {
    listInventoryExpiryBatches: async function () {
      return [
        { batchId: 21, storeId: 1, productName: "Milk", storeName: "Branch 1", expirationDate: "2026-12-20" },
        { batchId: 22, storeId: 2, productName: "Yogurt", storeName: "Branch 2", expirationDate: "2026-12-02" }
      ];
    }
  });
  delete require.cache[modulePaths.service];

  try {
    const service = require(modulePaths.service);
    await service.refreshInventoryAlertNotifications();

    assert.deepEqual(created.map(function (entry) { return entry.id; }), [
      "batch:21",
      "batch:22",
      "adjustment:11",
      "transfer:12"
    ]);
    assert.ok(created.every(function (entry) { return entry.type === "inventory_alerts"; }));
    assert.match(created[0].message, /Near-expiry product Milk/);
    assert.match(created[1].message, /Expired product Yogurt/);
    assert.equal(created[2].message, "Damaged stock recorded.");
    assert.match(created[3].message, /2 pcs missing for Rice/);
    assert.equal(persistedStates.length, 4);
    assert.ok(persistedStates.every(function (state) { return state[0] === "inventory_alerts"; }));
  } finally {
    restoreCache(previous);
  }
});
