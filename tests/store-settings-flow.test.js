const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const root = path.join(__dirname, "..");

function cacheEntry(filename, exports) {
  return {
    id: filename,
    filename,
    loaded: true,
    exports
  };
}

function normalizeSql(sql) {
  return String(sql && sql.sql || sql || "").replace(/\s+/g, " ").trim();
}

function idsFrom(value) {
  return (Array.isArray(value) ? value : [value]).map(Number).filter(function (id) {
    return Number.isInteger(id) && id > 0;
  });
}

function createSettingsFlowHarness() {
  const state = {
    nextNotificationId: 1,
    nextDeliveryId: 1,
    storeConfiguration: new Map(),
    modulePreferences: new Map(),
    emailPreferences: new Map(),
    notifications: [],
    notificationRecipients: [],
    deliveries: [],
    sentEmails: [],
    lowStockRows: [{
      product_id: 501,
      store_id: 1,
      in_stock: 2,
      sellable_stock: 2,
      low_stock: 5,
      product_name: "Test Sardines",
      stock_unit: "pcs",
      store_name: "Main Branch"
    }],
    users: [
      { id: 1, email: "owner@example.test", full_name: "Owner User", username: "owner", role: "owner", available_all_stores: 1, assigned_store_ids: "1", managed_store_ids: "" },
      { id: 2, email: "manager@example.test", full_name: "Manager User", username: "manager", role: "manager", available_all_stores: 1, assigned_store_ids: "1", managed_store_ids: "1" },
      { id: 3, email: "cashier@example.test", full_name: "Cashier User", username: "cashier", role: "cashier", available_all_stores: 0, assigned_store_ids: "1", managed_store_ids: "" },
      { id: 4, email: "admin@example.test", full_name: "Admin User", username: "admin", role: "admin", available_all_stores: 1, assigned_store_ids: "1", managed_store_ids: "" }
    ]
  };

  function moduleKey(userId, key) {
    return Number(userId) + ":" + String(key);
  }

  function emailKey(userId, key) {
    return Number(userId) + ":" + String(key);
  }

  function visibleNotificationRecipientsForStore(storeId) {
    return state.users.filter(function (user) {
      const role = String(user.role).toLowerCase();
      if (!["owner", "admin", "manager"].includes(role)) return false;
      if (role === "owner" || role === "admin" || Number(user.available_all_stores)) return true;
      return idsFrom(user.assigned_store_ids).includes(Number(storeId)) || idsFrom(user.managed_store_ids).includes(Number(storeId));
    }).map(function (user) {
      return { id: user.id };
    });
  }

  function visibleSystemRecipients() {
    return state.users.filter(function (user) {
      const role = String(user.role).toLowerCase();
      return role === "owner" || role === "admin" || (role === "manager" && Number(user.available_all_stores));
    }).map(function (user) {
      return { id: user.id };
    });
  }

  function notificationRow(notification) {
    return {
      id: notification.id,
      type: notification.type,
      severity: notification.severity,
      module: notification.module,
      title: notification.title,
      message: notification.message,
      source_type: notification.source_type,
      source_id: notification.source_id,
      store_id: notification.store_id,
      store_name: notification.store_name,
      metadata_json: notification.metadata_json,
      dedupe_key: notification.dedupe_key,
      created_at: notification.created_at,
      updated_at: notification.updated_at
    };
  }

  async function handle(sqlInput, paramsInput) {
    const sql = normalizeSql(sqlInput);
    const params = paramsInput || [];

    if (/CREATE TABLE|ALTER TABLE|SHOW COLUMNS|SHOW INDEX|UPDATE products/i.test(sql)) return [[], []];

    if (/SELECT settings_json FROM store_configuration WHERE section_key = 'security-settings'/i.test(sql)) {
      const entry = state.storeConfiguration.get("security-settings");
      return [entry ? [{ settings_json: entry.settings_json, updated_by: entry.updated_by, updated_at: entry.updated_at }] : [], []];
    }
    if (/SELECT settings_json FROM store_configuration WHERE section_key = 'settings'/i.test(sql)) {
      const entry = state.storeConfiguration.get("settings");
      return [entry ? [{ settings_json: entry.settings_json, updated_by: entry.updated_by, updated_at: entry.updated_at }] : [], []];
    }
    if (/INSERT INTO store_configuration .*VALUES \('security-settings'/i.test(sql)) {
      state.storeConfiguration.set("security-settings", {
        settings_json: params[0],
        updated_by: params[1],
        updated_at: new Date()
      });
      return [{ affectedRows: 1 }, []];
    }
    if (/SELECT id, name FROM stores WHERE is_active = 1 ORDER BY name ASC, id ASC/i.test(sql)) {
      return [[{ id: 1, name: "Main Branch" }], []];
    }

    if (/SELECT (?:id, user_id, )?module_key, enabled FROM user_notification_module_preferences WHERE user_id = \?/i.test(sql)) {
      const userId = Number(params[0]);
      return [Array.from(state.modulePreferences.entries()).filter(function ([key]) {
        return key.startsWith(userId + ":");
      }).map(function ([key, enabled]) {
        return { module_key: key.split(":")[1], enabled };
      }), []];
    }
    if (/SELECT user_id, enabled FROM user_notification_module_preferences WHERE user_id IN \(\?\) AND module_key = \?/i.test(sql)) {
      const userIds = idsFrom(params[0]);
      const key = String(params[1]);
      return [userIds.filter(function (id) {
        return state.modulePreferences.has(moduleKey(id, key));
      }).map(function (id) {
        return { user_id: id, enabled: state.modulePreferences.get(moduleKey(id, key)) ? 1 : 0 };
      }), []];
    }
    if (/DELETE FROM user_notification_module_preferences WHERE user_id = \?/i.test(sql)) {
      const userId = Number(params[0]);
      for (const [key] of state.modulePreferences.entries()) {
        if (key.startsWith(userId + ":")) {
          state.modulePreferences.delete(key);
        }
      }
      return [{ affectedRows: 1 }, []];
    }
    if (/INSERT INTO user_notification_module_preferences/i.test(sql)) {
      const values = Array.isArray(params[0]) ? params[0] : [[params[0], params[1], params[2]]];
      values.forEach(function (row) {
        state.modulePreferences.set(moduleKey(row[0], row[1]), Boolean(row[2]));
      });
      return [{ affectedRows: values.length }, []];
    }

    if (/DELETE FROM user_notification_email_preferences WHERE user_id = \?/i.test(sql)) {
      const userId = Number(params[0]);
      for (const [key] of state.emailPreferences.entries()) {
        if (key.startsWith(userId + ":")) {
          state.emailPreferences.delete(key);
        }
      }
      return [{ affectedRows: 1 }, []];
    }
    if (/SELECT notification_key, frequency FROM user_notification_email_preferences WHERE user_id = \?/i.test(sql)) {
      const userId = Number(params[0]);
      return [Array.from(state.emailPreferences.entries()).filter(function ([key]) {
        return key.startsWith(userId + ":");
      }).map(function ([key, frequency]) {
        return { notification_key: key.split(":")[1], frequency };
      }), []];
    }
    if (/SELECT user_id, frequency FROM user_notification_email_preferences WHERE user_id IN \(\?\) AND notification_key = \?/i.test(sql)) {
      const userIds = idsFrom(params[0]);
      const key = String(params[1]);
      return [userIds.filter(function (id) {
        return state.emailPreferences.has(emailKey(id, key));
      }).map(function (id) {
        return { user_id: id, frequency: state.emailPreferences.get(emailKey(id, key)) };
      }), []];
    }
    if (/INSERT INTO user_notification_email_preferences/i.test(sql)) {
      const values = Array.isArray(params[0]) ? params[0] : [[params[0], params[1], params[2]]];
      values.forEach(function (row) {
        state.emailPreferences.set(emailKey(row[0], row[1]), String(row[2]));
      });
      return [{ affectedRows: values.length }, []];
    }

    if (/SELECT DISTINCT users\.id FROM users JOIN roles/i.test(sql) && /managed_store\.id = \?/i.test(sql)) {
      return [visibleNotificationRecipientsForStore(params[0]), []];
    }
    if (/SELECT DISTINCT users\.id FROM users JOIN roles/i.test(sql)) {
      return [visibleSystemRecipients(), []];
    }
    if (/SELECT users\.id, users\.email/i.test(sql) && /WHERE users\.id IN \(\?\)/i.test(sql)) {
      const userIds = idsFrom(params[0]);
      return [state.users.filter(function (user) {
        return userIds.includes(user.id) && ["owner", "admin", "manager"].includes(String(user.role).toLowerCase());
      }).map(function (user) {
        return Object.assign({}, user);
      }), []];
    }
    if (/SELECT users\.id, users\.email/i.test(sql) && /WHERE users\.id = \?/i.test(sql)) {
      const user = state.users.find(function (entry) { return entry.id === Number(params[0]); });
      return [user ? [Object.assign({ branch_name: "Main Branch" }, user)] : [], []];
    }

    if (/INSERT IGNORE INTO notifications/i.test(sql)) {
      const existing = params[10] && state.notifications.find(function (notification) {
        return notification.dedupe_key === params[10];
      });
      if (existing) return [{ insertId: 0, affectedRows: 0 }, []];
      const notification = {
        id: state.nextNotificationId++,
        type: params[0],
        severity: params[1],
        module: params[2],
        title: params[3],
        message: params[4],
        source_type: params[5],
        source_id: params[6],
        store_id: params[7],
        store_name: params[8],
        metadata_json: params[9],
        dedupe_key: params[10],
        created_at: new Date(),
        updated_at: new Date()
      };
      state.notifications.push(notification);
      return [{ insertId: notification.id, affectedRows: 1 }, []];
    }
    if (/SELECT id FROM notifications WHERE dedupe_key = \?/i.test(sql)) {
      const notification = state.notifications.find(function (entry) { return entry.dedupe_key === params[0]; });
      return [notification ? [{ id: notification.id }] : [], []];
    }
    if (/SELECT notifications\.\*, NULL AS read_at FROM notifications WHERE id = \?/i.test(sql)) {
      const notification = state.notifications.find(function (entry) { return entry.id === Number(params[0]); });
      return [notification ? [notificationRow(notification)] : [], []];
    }

    if (/SELECT user_id FROM notification_recipients WHERE notification_id = \?/i.test(sql)) {
      const notificationId = Number(params[0]);
      const userIds = params.length > 1 ? idsFrom(params[1]) : [];
      return [state.notificationRecipients.filter(function (entry) {
        return entry.notification_id === notificationId && (!userIds.length || userIds.includes(entry.user_id));
      }).map(function (entry) {
        return { user_id: entry.user_id };
      }), []];
    }
    if (/INSERT IGNORE INTO notification_recipients/i.test(sql)) {
      (params[0] || []).forEach(function (row) {
        const entry = { notification_id: Number(row[0]), user_id: Number(row[1]), read_at: null, created_at: new Date() };
        if (!state.notificationRecipients.some(function (current) {
          return current.notification_id === entry.notification_id && current.user_id === entry.user_id;
        })) state.notificationRecipients.push(entry);
      });
      return [{ affectedRows: params[0] ? params[0].length : 0 }, []];
    }

    if (/FROM product_store_inventory/i.test(sql)) return [state.lowStockRows.slice(), []];

    if (/SELECT user_id FROM notification_email_deliveries WHERE notification_id = \?/i.test(sql)) {
      const userIds = idsFrom(params[2]);
      return [state.deliveries.filter(function (delivery) {
        return delivery.notification_id === Number(params[0]) && delivery.notification_key === params[1] && userIds.includes(delivery.user_id);
      }).map(function (delivery) {
        return { user_id: delivery.user_id };
      }), []];
    }
    if (/INSERT IGNORE INTO notification_email_deliveries/i.test(sql)) {
      (params[0] || []).forEach(function (row) {
        if (state.deliveries.some(function (delivery) {
          return delivery.notification_id === Number(row[0]) && delivery.user_id === Number(row[1]) && delivery.notification_key === row[2];
        })) return;
        state.deliveries.push({
          id: state.nextDeliveryId++,
          notification_id: Number(row[0]),
          user_id: Number(row[1]),
          notification_key: row[2],
          recipient_email: row[3],
          recipient_name: row[4],
          recipient_role: row[5],
          email_profile_json: row[6],
          actor_json: row[7],
          message_id: row[8],
          status: row[9],
          attempt_count: Number(row[10] || 0),
          max_attempts: Number(row[11] || 8),
          next_attempt_at: row[12],
          locked_by: null,
          locked_at: null,
          provider_message_id: null,
          sent_at: null
        });
      });
      return [{ affectedRows: params[0] ? params[0].length : 0 }, []];
    }
    if (/SELECT \* FROM notification_email_deliveries WHERE notification_id = \?/i.test(sql)) {
      const userIds = idsFrom(params[2]);
      return [state.deliveries.filter(function (delivery) {
        return delivery.notification_id === Number(params[0]) && delivery.notification_key === params[1] && userIds.includes(delivery.user_id);
      }).sort(function (a, b) { return a.id - b.id; }), []];
    }
    if (/UPDATE notification_email_deliveries SET status = 'processing'/i.test(sql)) {
      const delivery = state.deliveries.find(function (entry) { return entry.id === Number(params[1]); });
      if (!delivery || !["pending", "retry_scheduled"].includes(delivery.status)) return [{ affectedRows: 0 }, []];
      delivery.status = "processing";
      delivery.attempt_count += 1;
      delivery.locked_by = params[0];
      delivery.locked_at = new Date();
      return [{ affectedRows: 1 }, []];
    }
    if (/SELECT \* FROM notification_email_deliveries WHERE id = \? AND status = 'processing'/i.test(sql)) {
      const delivery = state.deliveries.find(function (entry) {
        return entry.id === Number(params[0]) && entry.status === "processing" && entry.locked_by === params[1];
      });
      return [delivery ? [delivery] : [], []];
    }
    if (/UPDATE notification_email_deliveries SET status = 'sent'/i.test(sql)) {
      const delivery = state.deliveries.find(function (entry) {
        return entry.id === Number(params[1]) && entry.status === "processing" && entry.locked_by === params[2];
      });
      if (!delivery) return [{ affectedRows: 0 }, []];
      delivery.status = "sent";
      delivery.sent_at = new Date();
      delivery.provider_message_id = params[0];
      delivery.locked_by = null;
      delivery.locked_at = null;
      return [{ affectedRows: 1 }, []];
    }
    if (/UPDATE notification_email_deliveries SET status = \?/i.test(sql)) {
      const delivery = state.deliveries.find(function (entry) { return entry.id === Number(params[4]); });
      if (!delivery) return [{ affectedRows: 0 }, []];
      delivery.status = params[0];
      delivery.next_attempt_at = params[1];
      return [{ affectedRows: 1 }, []];
    }
    if (/SELECT id FROM notification_email_deliveries WHERE status IN/i.test(sql)) {
      return [state.deliveries.filter(function (delivery) {
        return ["pending", "retry_scheduled"].includes(delivery.status);
      }).map(function (delivery) {
        return { id: delivery.id };
      }), []];
    }
    if (/SELECT \* FROM notification_email_deliveries WHERE id IN \(\?\)/i.test(sql)) {
      const deliveryIds = idsFrom(params[0]);
      return [state.deliveries.filter(function (delivery) {
        return deliveryIds.includes(delivery.id);
      }).sort(function (a, b) { return a.id - b.id; }), []];
    }
    if (/UPDATE notification_email_deliveries SET status = 'retry_scheduled'/i.test(sql)) {
      return [{ affectedRows: 0 }, []];
    }

    throw new Error("Unexpected SQL in store settings flow test: " + sql);
  }

  function createMockConnection() {
    let committed = false;
    let rolledBack = false;
    return {
      beginTransaction: async function () {
        committed = false;
        rolledBack = false;
      },
      execute: async function (sql, params) {
        return handle(sql, params);
      },
      query: async function (sql, params) {
        return handle(sql, params);
      },
      commit: async function () {
        committed = true;
      },
      rollback: async function () {
        rolledBack = true;
      },
      release: function () {
        if (!committed && !rolledBack) {
          throw new Error("Connection released without commit or rollback");
        }
      }
    };
  }

  const pool = {
    execute: handle,
    query: handle,
    getConnection: async function () {
      return createMockConnection();
    }
  };

  function install() {
    const modules = {
      database: path.join(root, "backend", "config", "database.js"),
      schema: path.join(root, "backend", "services", "databaseSchemaService.js"),
      batches: path.join(root, "backend", "services", "inventoryBatchService.js"),
      email: path.join(root, "backend", "services", "emailService.js"),
      notification: path.join(root, "backend", "services", "notificationService.js"),
      delivery: path.join(root, "backend", "services", "notificationEmailDeliveryService.js"),
      security: path.join(root, "backend", "services", "securitySettingsService.js")
    };
    const originals = {};
    Object.keys(modules).forEach(function (key) {
      originals[key] = require.cache[modules[key]];
      delete require.cache[modules[key]];
    });
    require.cache[modules.database] = cacheEntry(modules.database, pool);
    require.cache[modules.schema] = cacheEntry(modules.schema, {
      ensureNotificationTables: async function () {},
      ensureProductStoreAvailability: async function () {},
      ensureStoreConfigurationTable: async function () {}
    });
    require.cache[modules.batches] = cacheEntry(modules.batches, {
      ensureInventoryBatches: async function () {}
    });
    require.cache[modules.email] = cacheEntry(modules.email, {
      sendNotificationEmail: async function (profile, recipients) {
        state.sentEmails.push({ profile, recipients });
        return { ok: true, id: "test-email-" + state.sentEmails.length, provider: "test" };
      }
    });
    const notificationService = require(modules.notification);
    const deliveryService = require(modules.delivery);
    const securityService = require(modules.security);
    function restore() {
      Object.keys(modules).forEach(function (key) {
        delete require.cache[modules[key]];
        if (originals[key]) require.cache[modules[key]] = originals[key];
      });
    }
    return { notificationService, deliveryService, securityService, restore };
  }

  async function flushDeliveries(deliveryService) {
    await new Promise(function (resolve) { setImmediate(resolve); });
    await deliveryService.processDueNotificationEmailDeliveries();
    await new Promise(function (resolve) { setImmediate(resolve); });
  }

  function recipientsByNotificationType(type) {
    const notification = state.notifications.find(function (entry) { return entry.type === type; });
    if (!notification) return [];
    return state.notificationRecipients.filter(function (entry) {
      return entry.notification_id === notification.id;
    }).map(function (entry) {
      return entry.user_id;
    }).sort(function (a, b) { return a - b; });
  }

  function deliveriesByNotificationType(type) {
    const notification = state.notifications.find(function (entry) { return entry.type === type; });
    if (!notification) return [];
    return state.deliveries.filter(function (entry) {
      return entry.notification_id === notification.id;
    }).map(function (entry) {
      return { userId: entry.user_id, key: entry.notification_key, status: entry.status };
    }).sort(function (a, b) { return a.userId - b.userId; });
  }

  return { state, install, flushDeliveries, recipientsByNotificationType, deliveriesByNotificationType };
}

test("security preferences enforce Owner/Admin writes and persist to POS behavior", async function () {
  const harness = createSettingsFlowHarness();
  const { securityService, restore } = harness.install();
  try {
    await assert.rejects(
      securityService.saveSecuritySettings({ requireManagerOverrideRefunds: false }, { id: 2, role: "manager" }),
      /owner or admin/
    );
    await assert.rejects(
      securityService.saveSecuritySettings({ requireManagerOverrideDiscounts: false }, { id: 3, role: "cashier" }),
      /owner or admin/
    );

    await securityService.saveSecuritySettings({
      requireManagerOverrideVoids: false,
      requireManagerOverrideRefunds: false,
      requireManagerOverrideDiscounts: true,
      sessionTimeout: "12"
    }, { id: 4, role: "admin", fullName: "Admin User" });

    const ownerRead = await securityService.getSecuritySettings({ id: 1, role: "owner" });
    assert.equal(ownerRead.settings.requireManagerOverrideVoids, true);
    assert.equal(ownerRead.settings.requireManagerOverrideRefunds, false);
    assert.equal(ownerRead.settings.requireManagerOverrideDiscounts, true);
    assert.equal(ownerRead.settings.sessionTimeout, "12");
    assert.equal(await securityService.isSecurityActionRequired("voids", 1), true);
    assert.equal(await securityService.isSecurityActionRequired("refunds", 1), false);
    assert.equal(await securityService.isSecurityActionRequired("discounts", 1), true);

    await securityService.saveSecuritySettings({
      requireManagerOverrideRefunds: true,
      requireManagerOverrideDiscounts: false,
      sessionTimeout: "45"
    }, { id: 1, role: "owner", fullName: "Owner User" });
    const posSettings = await securityService.loadSecuritySettingsForPOS();
    assert.equal(posSettings.sessionTimeout, "45");
    assert.equal(await securityService.isSecurityActionRequired("refunds", 1), true);
    assert.equal(await securityService.isSecurityActionRequired("discounts", 1), false);
  } finally {
    restore();
  }
});

test("notification preferences are per-user and isolate every store settings notification category", async function () {
  const harness = createSettingsFlowHarness();
  const { notificationService, deliveryService, restore } = harness.install();
  try {
    await notificationService.saveUserNotificationModulePreferences({ id: 1, role: "owner" }, {
      lowStockAlerts: false,
      emailNotifications: true,
      inventory: false,
      purchaseOrders: false,
      transfers: false,
      sales: false,
      loyalty: false,
      system: false
    });
    await notificationService.saveUserNotificationModulePreferences({ id: 2, role: "manager" }, {
      lowStockAlerts: true,
      emailNotifications: true,
      inventory: true,
      purchaseOrders: true,
      transfers: true,
      sales: true,
      loyalty: true,
      system: true
    });

    const ownerPrefs = await notificationService.getUserNotificationModulePreferences({ id: 1, role: "owner" });
    const managerPrefs = await notificationService.getUserNotificationModulePreferences({ id: 2, role: "manager" });
    assert.equal(ownerPrefs.sales, false);
    assert.equal(managerPrefs.sales, true);
    assert.equal(ownerPrefs.lowStockAlerts, false);
    assert.equal(managerPrefs.lowStockAlerts, true);

    await notificationService.notifyStockAdjustmentSaved({ id: "ADJ-1", reference: "ADJ-1", items: [{ storeIds: [1] }] }, { id: 4, role: "admin" });
    await notificationService.notifyPurchaseOrderCreated({ id: 701, storeId: 1, orderNumber: "PO-701", status: "created", supplierName: "Supplier" }, { id: 4, role: "admin" });
    await notificationService.notifyTransferOrderSaved({ id: 801, sourceStoreId: 1, destinationStoreId: 1, orderNumber: "TO-801", status: "created" }, { id: 4, role: "admin" });
    await notificationService.notifySaleVoided({ id: 901, storeId: 1, referenceNumber: "SALE-901" }, { id: 4, role: "admin" });
    await notificationService.notifyLoyaltyPointsAdjusted({ id: 1001, storeId: 1, referenceId: "LOY-1001", adjustmentDelta: 10, customer: { fullName: "Customer" } }, { id: 4, role: "admin" });
    await notificationService.notifySystemError(Object.assign(new Error("boom"), { status: 500 }), { method: "GET", originalUrl: "/api/test", user: { id: 4 } });
    await notificationService.syncLowStockNotifications();
    await harness.flushDeliveries(deliveryService);

    assert.deepEqual(harness.recipientsByNotificationType("inventory.stock_adjustment"), [2]);
    assert.deepEqual(harness.recipientsByNotificationType("purchase_order.created"), [2]);
    assert.deepEqual(harness.recipientsByNotificationType("transfer.created"), [2]);
    assert.deepEqual(harness.recipientsByNotificationType("sales.voided"), [2]);
    assert.deepEqual(harness.recipientsByNotificationType("loyalty.points_adjusted"), [2]);
    assert.deepEqual(harness.recipientsByNotificationType("system.error"), [2]);
    assert.deepEqual(harness.recipientsByNotificationType("inventory.low_stock"), [2]);

    const deliveryUsers = harness.state.deliveries.map(function (delivery) { return delivery.user_id; });
    assert.ok(deliveryUsers.length >= 7);
    assert.ok(deliveryUsers.every(function (userId) { return userId === 2; }));
    assert.ok(harness.state.deliveries.every(function (delivery) { return delivery.status === "sent"; }));
    assert.equal(harness.state.sentEmails.length, harness.state.deliveries.length);
  } finally {
    restore();
  }
});

test("low-stock notification threshold uses sellable batch quantity and preserves gross on-hand metadata", async function () {
  const harness = createSettingsFlowHarness();
  const { notificationService, restore } = harness.install();
  try {
    await notificationService.saveUserNotificationModulePreferences({ id: 2, role: "manager" }, {
      inventory: true,
      lowStockAlerts: true
    });
    harness.state.lowStockRows = [{
      product_id: 501,
      store_id: 1,
      in_stock: 12,
      sellable_stock: 3,
      low_stock: 5,
      product_name: "Test Sardines",
      stock_unit: "pcs",
      store_name: "Main Branch"
    }];

    await notificationService.syncLowStockNotifications();

    const notification = harness.state.notifications.find(function (entry) {
      return entry.type === "inventory.low_stock";
    });
    assert.ok(notification);
    assert.match(notification.message, /has 3 pcs of sellable stock/);
    const metadata = JSON.parse(notification.metadata_json);
    assert.equal(metadata.inStock, 3);
    assert.equal(metadata.sellableStock, 3);
    assert.equal(metadata.onHandStock, 12);
  } finally {
    restore();
  }
});

test("zero sellable stock triggers out-of-stock notification despite positive gross stock", async function () {
  const harness = createSettingsFlowHarness();
  const { notificationService, restore } = harness.install();
  try {
    await notificationService.saveUserNotificationModulePreferences({ id: 2, role: "manager" }, {
      inventory: true,
      lowStockAlerts: true
    });
    harness.state.lowStockRows = [{
      product_id: 502,
      store_id: 1,
      in_stock: 12,
      sellable_stock: 0,
      low_stock: 5,
      product_name: "Unsellable Sardines",
      stock_unit: "pcs",
      store_name: "Main Branch"
    }];

    await notificationService.syncLowStockNotifications();

    const notification = harness.state.notifications.find(function (entry) {
      return entry.source_id === "502";
    });
    assert.ok(notification);
    assert.equal(notification.type, "inventory.out_of_stock");
    assert.match(notification.message, /Current sellable stock: 0 pcs/);
    assert.equal(JSON.parse(notification.metadata_json).onHandStock, 12);
  } finally {
    restore();
  }
});

test("notification preferences default off per authenticated user until that user saves them", async function () {
  const harness = createSettingsFlowHarness();
  const { notificationService, restore } = harness.install();
  try {
    const ownerDefaults = await notificationService.getUserNotificationModulePreferences({ id: 1, role: "owner" });
    const managerDefaults = await notificationService.getUserNotificationModulePreferences({ id: 2, role: "manager" });
    [
      "lowStockAlerts",
      "emailNotifications",
      "inventory",
      "purchaseOrders",
      "transfers",
      "sales",
      "loyalty",
      "system"
    ].forEach(function (key) {
      assert.equal(ownerDefaults[key], false);
      assert.equal(managerDefaults[key], false);
    });

    await notificationService.saveUserNotificationModulePreferences({ id: 1, role: "owner" }, {
      lowStockAlerts: "true",
      emailNotifications: "false"
    });

    const ownerPrefs = await notificationService.getUserNotificationModulePreferences({ id: 1, role: "owner" });
    const managerPrefs = await notificationService.getUserNotificationModulePreferences({ id: 2, role: "manager" });
    assert.equal(ownerPrefs.lowStockAlerts, true);
    assert.equal(ownerPrefs.emailNotifications, false);
    assert.equal(managerPrefs.lowStockAlerts, false);
    assert.equal(managerPrefs.emailNotifications, false);
  } finally {
    restore();
  }
});

test("saving Owner A preferences does not modify or reset Owner B existing preferences", async function () {
  const harness = createSettingsFlowHarness();
  const { notificationService, restore } = harness.install();
  try {
    await notificationService.saveUserNotificationModulePreferences({ id: 2, role: "manager" }, {
      lowStockAlerts: true,
      emailNotifications: true,
      inventory: true,
      purchaseOrders: true,
      transfers: true,
      sales: true,
      loyalty: true,
      system: true
    });

    let managerPrefs = await notificationService.getUserNotificationModulePreferences({ id: 2, role: "manager" });
    assert.equal(managerPrefs.lowStockAlerts, true);
    assert.equal(managerPrefs.emailNotifications, true);
    assert.equal(managerPrefs.inventory, true);
    assert.equal(managerPrefs.purchaseOrders, true);
    assert.equal(managerPrefs.transfers, true);
    assert.equal(managerPrefs.sales, true);
    assert.equal(managerPrefs.loyalty, true);
    assert.equal(managerPrefs.system, true);

    await notificationService.saveUserNotificationModulePreferences({ id: 1, role: "owner" }, {
      sales: true
    });

    managerPrefs = await notificationService.getUserNotificationModulePreferences({ id: 2, role: "manager" });
    assert.equal(managerPrefs.lowStockAlerts, true, "Owner B lowStockAlerts should remain true");
    assert.equal(managerPrefs.emailNotifications, true, "Owner B emailNotifications should remain true");
    assert.equal(managerPrefs.inventory, true, "Owner B inventory should remain true");
    assert.equal(managerPrefs.purchaseOrders, true, "Owner B purchaseOrders should remain true");
    assert.equal(managerPrefs.transfers, true, "Owner B transfers should remain true");
    assert.equal(managerPrefs.sales, true, "Owner B sales should remain true");
    assert.equal(managerPrefs.loyalty, true, "Owner B loyalty should remain true");
    assert.equal(managerPrefs.system, true, "Owner B system should remain true");

    const ownerPrefs = await notificationService.getUserNotificationModulePreferences({ id: 1, role: "owner" });
    assert.equal(ownerPrefs.sales, true, "Owner A sales should be true");
    assert.equal(ownerPrefs.lowStockAlerts, false, "Owner A lowStockAlerts should default to false");
    assert.equal(ownerPrefs.emailNotifications, false, "Owner A emailNotifications should default to false");
  } finally {
    restore();
  }
});

test("owner and manager preference pairs remain isolated across partial saves", async function () {
  const harness = createSettingsFlowHarness();
  const { notificationService, restore } = harness.install();
  try {
    const ownerA = { id: 1, role: "owner" };
    const ownerB = { id: 4, role: "owner" };
    const managerA = { id: 2, role: "manager" };
    const managerB = { id: 3, role: "manager" };
    const savedPreferences = {
      lowStockAlerts: true,
      emailNotifications: true,
      inventory: false,
      purchaseOrders: true,
      transfers: false,
      sales: true,
      loyalty: false,
      system: true
    };

    await notificationService.saveUserNotificationModulePreferences(ownerB, savedPreferences);
    await notificationService.saveUserNotificationModulePreferences(managerB, savedPreferences);
    const ownerBefore = await notificationService.getUserNotificationModulePreferences(ownerB);
    const managerBefore = await notificationService.getUserNotificationModulePreferences(managerB);

    await notificationService.saveUserNotificationModulePreferences(ownerA, { sales: false });
    await notificationService.saveUserNotificationModulePreferences(managerA, { loyalty: true });

    assert.deepEqual(await notificationService.getUserNotificationModulePreferences(ownerB), ownerBefore);
    assert.deepEqual(await notificationService.getUserNotificationModulePreferences(managerB), managerBefore);
  } finally {
    restore();
  }
});

test("automatic notification email preference is per-user without suppressing another user's in-app notification", async function () {
  const harness = createSettingsFlowHarness();
  const { notificationService, deliveryService, restore } = harness.install();
  try {
    await notificationService.saveUserNotificationModulePreferences({ id: 1, role: "owner" }, {
      sales: true,
      emailNotifications: false
    });
    await notificationService.saveUserNotificationModulePreferences({ id: 2, role: "manager" }, {
      sales: true,
      emailNotifications: true
    });

    await notificationService.notifySaleVoided({ id: 902, storeId: 1, referenceNumber: "SALE-902" }, { id: 4, role: "admin" });
    await harness.flushDeliveries(deliveryService);

    assert.deepEqual(harness.recipientsByNotificationType("sales.voided"), [1, 2]);
    assert.deepEqual(harness.deliveriesByNotificationType("sales.voided"), [
      { userId: 2, key: "sale_voided", status: "sent" }
    ]);
    assert.equal(harness.state.sentEmails.length, 1);
  } finally {
    restore();
  }
});

test("master email preference blocks every notification category only for that user", async function () {
  const harness = createSettingsFlowHarness();
  const { notificationService, deliveryService, restore } = harness.install();
  try {
    const allCategories = {
      lowStockAlerts: true,
      emailNotifications: false,
      inventory: true,
      purchaseOrders: true,
      transfers: true,
      sales: true,
      loyalty: true,
      system: true
    };
    const emailEnabledCategories = Object.assign({}, allCategories, { emailNotifications: true });

    await notificationService.saveUserNotificationModulePreferences({ id: 1, role: "owner" }, allCategories);
    await notificationService.saveUserNotificationModulePreferences({ id: 2, role: "manager" }, emailEnabledCategories);

    await notificationService.notifyStockAdjustmentSaved({ id: "MASTER-ADJ", reference: "MASTER-ADJ", items: [{ storeIds: [1] }] }, { id: 4, role: "admin" });
    await notificationService.notifyPurchaseOrderCreated({ id: "MASTER-PO", storeId: 1, orderNumber: "MASTER-PO", status: "created", supplierName: "Supplier" }, { id: 4, role: "admin" });
    await notificationService.notifyTransferOrderSaved({ id: "MASTER-TO", sourceStoreId: 1, destinationStoreId: 1, orderNumber: "MASTER-TO", status: "created" }, { id: 4, role: "admin" });
    await notificationService.notifySaleVoided({ id: "MASTER-SALE", storeId: 1, referenceNumber: "MASTER-SALE" }, { id: 4, role: "admin" });
    await notificationService.notifyLoyaltyPointsAdjusted({ id: "MASTER-LOYALTY", storeId: 1, referenceId: "MASTER-LOYALTY", adjustmentDelta: 10, customer: { fullName: "Customer" } }, { id: 4, role: "admin" });
    await notificationService.notifySystemError(Object.assign(new Error("master email test"), { status: 500 }), { method: "GET", originalUrl: "/master-email-test", user: { id: 4 } });
    await notificationService.syncLowStockNotifications();
    await harness.flushDeliveries(deliveryService);

    const categoryTypes = [
      "inventory.stock_adjustment",
      "purchase_order.created",
      "transfer.created",
      "sales.voided",
      "loyalty.points_adjusted",
      "system.error",
      "inventory.low_stock"
    ];
    categoryTypes.forEach(function (type) {
      assert.deepEqual(harness.recipientsByNotificationType(type), [1, 2], type + " should remain an in-system notification for both users");
    });
    const deliveryUsers = harness.state.deliveries.map(function (delivery) { return delivery.user_id; });
    assert.equal(deliveryUsers.length, categoryTypes.length);
    assert.ok(deliveryUsers.every(function (userId) { return userId === 2; }));
    assert.ok(harness.state.deliveries.every(function (delivery) { return delivery.status === "sent"; }));
  } finally {
    restore();
  }
});

test("email frequency preferences are per-user and block only the disabled recipient at delivery selection", async function () {
  const harness = createSettingsFlowHarness();
  const { notificationService, deliveryService, restore } = harness.install();
  try {
    await notificationService.saveUserNotificationModulePreferences({ id: 1, role: "owner" }, { sales: true, emailNotifications: true });
    await notificationService.saveUserNotificationModulePreferences({ id: 2, role: "manager" }, { sales: true, emailNotifications: true });
    await notificationService.saveNotificationEmailPreferences({ id: 1, role: "owner" }, { sale_voided: "disabled" });
    await notificationService.saveNotificationEmailPreferences({ id: 2, role: "manager" }, { sale_voided: "instant" });

    const ownerEmailPrefs = await notificationService.getNotificationEmailPreferences({ id: 1, role: "owner" });
    const managerEmailPrefs = await notificationService.getNotificationEmailPreferences({ id: 2, role: "manager" });
    assert.equal(ownerEmailPrefs.preferences.sale_voided, "disabled");
    assert.equal(managerEmailPrefs.preferences.sale_voided, "instant");

    await notificationService.notifySaleVoided({ id: 903, storeId: 1, referenceNumber: "SALE-903" }, { id: 4, role: "admin" });
    await harness.flushDeliveries(deliveryService);

    assert.deepEqual(harness.recipientsByNotificationType("sales.voided"), [1, 2]);
    assert.deepEqual(harness.deliveriesByNotificationType("sales.voided"), [
      { userId: 2, key: "sale_voided", status: "sent" }
    ]);
  } finally {
    restore();
  }
});
