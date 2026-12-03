const pool = require("../config/database");
const {
  ensureNotificationTables,
  ensureProductStoreAvailability,
  ensureStoreConfigurationTable
} = require("./databaseSchemaService");
const { ensureInventoryBatches } = require("./inventoryBatchService");
const {
  enqueueAndAttemptNotificationEmails,
  enqueueNotificationEmailDeliveries,
  loadNotificationEmailDeliveries,
  processNotificationEmailDeliveries,
  summarizeNotificationEmailDeliveries
} = require("./notificationEmailDeliveryService");
const { httpError } = require("../utils/httpError");
const { accessibleStoreIds, hasAllBranchAccess, isRestrictedUser, noStoreAccess } = require("../utils/storeAccess");
const { createAsyncRefreshGate } = require("../utils/asyncRefreshGate");

const LOW_STOCK_TYPE = "inventory.low_stock";
const OUT_OF_STOCK_TYPE = "inventory.out_of_stock";
const SYSTEM_ERROR_TYPE = "system.error";
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;
const LOW_STOCK_NOTIFICATION_SYNC_TTL_MS = 30000;
const NOTIFICATION_MODULES = [
  { key: "inventory", label: "Inventory" },
  { key: "purchase_orders", preferenceKey: "purchaseOrders", label: "Purchase Orders" },
  { key: "transfers", label: "Transfers" },
  { key: "sales", label: "Sales" },
  { key: "loyalty", label: "Loyalty" },
  { key: "system", label: "System" }
];
const EMAIL_FREQUENCIES = ["instant", "daily", "weekly", "disabled"];
const PHASE1_INSTANT_EMAIL_KEYS = new Set([
  "low_stock",
  "out_of_stock",
  "sale_voided",
  "sale_refunded",
  "transfer_rejected",
  "system_error",
  "purchase_order_created",
  "purchase_order_received",
  "transfer_created",
  "transfer_completed",
  "stock_adjustment",
  "loyalty_reward_redeemed",
  "loyalty_points_adjusted"
]);
const EMAIL_NOTIFICATION_TYPES = [
  { key: "low_stock", label: "Low Stock Alert", module: "inventory", type: LOW_STOCK_TYPE },
  { key: "out_of_stock", label: "Out of Stock Alert", module: "inventory", type: OUT_OF_STOCK_TYPE },
  { key: "sale_voided", label: "Sale Voided", module: "sales", type: "sales.voided" },
  { key: "sale_refunded", label: "Sale Refunded", module: "sales", type: "sales.returned" },
  { key: "transfer_rejected", label: "Transfer Rejected", module: "transfers", type: "transfer.status_changed" },
  { key: "system_error", label: "System Error", module: "system", type: SYSTEM_ERROR_TYPE },
  { key: "purchase_order_created", label: "Purchase Order Created", module: "purchase_orders", type: "purchase_order.created" },
  { key: "purchase_order_received", label: "Purchase Order Received", module: "purchase_orders", type: "purchase_order.received" },
  { key: "transfer_created", label: "Transfer Created", module: "transfers", type: "transfer.created" },
  { key: "transfer_completed", label: "Transfer Completed", module: "transfers", type: "transfer.status_changed" },
  { key: "stock_adjustment", label: "Stock Adjustment", module: "inventory", type: "inventory.stock_adjustment" },
  { key: "loyalty_reward_redeemed", label: "Loyalty Reward Redeemed", module: "loyalty", type: "loyalty.reward_redeemed" },
  { key: "loyalty_points_adjusted", label: "Loyalty Points Adjusted", module: "loyalty", type: "loyalty.points_adjusted" }
];
const EMAIL_NOTIFICATION_TYPE_BY_KEY = EMAIL_NOTIFICATION_TYPES.reduce(function (result, type) {
  result[type.key] = type;
  return result;
}, {});
const TRANSFER_EMAIL_KEYS = new Set([
  "transfer_created",
  "transfer_completed",
  "transfer_rejected"
]);
const MODULE_PREFERENCE_KEYS = NOTIFICATION_MODULES.reduce(function (result, module) {
  result[module.key] = module.preferenceKey || module.key;
  return result;
}, {});
const DEFAULT_NOTIFICATION_MODULE_SETTINGS = NOTIFICATION_MODULES.reduce(function (result, module) {
  result[module.preferenceKey || module.key] = true;
  return result;
}, {});
const EXTRA_NOTIFICATION_PREFERENCES = {
  lowStockAlerts: true,
  emailNotifications: true
};
const USER_NOTIFICATION_PREFERENCE_KEYS = new Set(Object.keys(DEFAULT_NOTIFICATION_MODULE_SETTINGS).concat(Object.keys(EXTRA_NOTIFICATION_PREFERENCES)));
const DEFAULT_USER_NOTIFICATION_PREFERENCES = Array.from(USER_NOTIFICATION_PREFERENCE_KEYS).reduce(function (result, key) {
  result[key] = false;
  return result;
}, {});
const notificationSubscribers = new Map();

function positiveInteger(value, fallback) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : fallback;
}

function chunks(values, size) {
  const source = Array.isArray(values) ? values : [];
  const chunkSize = positiveInteger(size, 500);
  const result = [];
  for (let index = 0; index < source.length; index += chunkSize) {
    result.push(source.slice(index, index + chunkSize));
  }
  return result;
}

function clampLimit(value) {
  return Math.min(MAX_LIMIT, positiveInteger(value, DEFAULT_LIMIT));
}

function parseJsonObject(value) {
  if (!value) return {};
  if (typeof value === "object" && !Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(String(value || "{}"));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch (_) {
    return {};
  }
}

function hasOwn(object, key) {
  return Boolean(object && Object.prototype.hasOwnProperty.call(object, key));
}

function cleanBooleanPreference(value) {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value === 1;
  const normalized = String(value == null ? "" : value).trim().toLowerCase();
  if (["1", "true", "yes", "on", "enabled"].includes(normalized)) return true;
  if (["0", "false", "no", "off", "disabled", ""].includes(normalized)) return false;
  return Boolean(value);
}

function modulePreferenceKey(moduleName) {
  const key = String(moduleName || "").trim();
  return MODULE_PREFERENCE_KEYS[key] || key;
}

function defaultUserNotificationPreference(key) {
  return hasOwn(DEFAULT_USER_NOTIFICATION_PREFERENCES, key)
    ? DEFAULT_USER_NOTIFICATION_PREFERENCES[key]
    : true;
}

function assertNotificationPreferenceUser(user) {
  const id = userId(user);
  if (!id) throw httpError(400, "Valid user is required.");
  const role = String(user && user.role || "").toLowerCase();
  if (!["owner", "admin", "manager"].includes(role)) throw httpError(403, "Notification preferences are not available for this role.");
  return id;
}

function notificationModuleSettings(source, fallback) {
  const profile = source && typeof source === "object" && !Array.isArray(source) ? source : {};
  const base = Object.assign({}, DEFAULT_NOTIFICATION_MODULE_SETTINGS, fallback || {});
  const modules = profile.notificationModules || profile.notification_modules || {};
  Object.keys(modules && typeof modules === "object" && !Array.isArray(modules) ? modules : {}).forEach(function (key) {
    const normalizedKey = modulePreferenceKey(key);
    if (normalizedKey) base[normalizedKey] = Boolean(modules[key]);
  });
  return base;
}

function notificationModuleEnabled(profile, moduleName) {
  const source = profile && typeof profile === "object" && !Array.isArray(profile) ? profile : {};
  const modules = source.notificationModules || source.notification_modules || {};
  const preferenceKey = modulePreferenceKey(moduleName);
  if (modules && typeof modules === "object" && !Array.isArray(modules)) {
    if (hasOwn(modules, preferenceKey)) return Boolean(modules[preferenceKey]);
    if (hasOwn(modules, moduleName)) return Boolean(modules[moduleName]);
  }
  return null;
}

function cleanSeverity(value) {
  const severity = String(value || "").trim().toLowerCase();
  return ["info", "success", "warning", "danger"].includes(severity) ? severity : "info";
}

function cleanText(value, fallback) {
  const text = String(value || "").trim();
  return text || fallback || "";
}

function mapNotificationRow(row) {
  const metadata = parseJsonObject(row.metadata_json);
  return {
    id: Number(row.id),
    type: row.type || "",
    severity: row.severity || "info",
    module: row.module || "",
    title: row.title || "Notification",
    message: row.message || "",
    sourceType: row.source_type || "",
    sourceId: row.source_id || "",
    storeId: row.store_id === null || row.store_id === undefined ? null : Number(row.store_id),
    storeName: row.store_name || "",
    metadata,
    emailDeliveryStatus: row.email_delivery_status || "",
    emailDeliveryAttemptCount: Number(row.email_delivery_attempt_count || 0),
    emailDeliveryMaxAttempts: Number(row.email_delivery_max_attempts || 0),
    emailDeliveryNextAttemptAt: row.email_delivery_next_attempt_at || null,
    emailSentAt: row.email_sent_at || null,
    readAt: row.read_at || null,
    isRead: Boolean(row.read_at),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function userId(user) {
  const id = Number(user && (user.id || user.user_id) || 0);
  return Number.isInteger(id) && id > 0 ? id : 0;
}

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function formatStock(value, unit) {
  const number = Number(value || 0);
  const text = Number.isInteger(number) ? String(number) : number.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
  const suffix = String(unit || "").trim();
  return suffix ? text + " " + suffix : text;
}

async function notificationRecipientsForStore(storeId) {
  const id = Number(storeId || 0);
  if (!Number.isInteger(id) || id <= 0) return [];
  const [rows] = await pool.execute(
    `SELECT DISTINCT users.id
     FROM users
     JOIN roles ON roles.id = users.role_id
     LEFT JOIN user_stores ON user_stores.user_id = users.id
     LEFT JOIN stores AS managed_store ON managed_store.manager_id = users.id AND managed_store.id = ?
     WHERE users.is_active = 1
       AND users.is_activated = 1
       AND LOWER(roles.name) IN ('owner', 'admin', 'manager')
       AND (
         LOWER(roles.name) IN ('owner', 'admin')
         OR users.available_all_stores = 1
         OR user_stores.store_id = ?
         OR managed_store.id IS NOT NULL
       )`,
    [id, id]
  );
  return rows.map(function (row) { return Number(row.id); }).filter(Boolean);
}

async function notificationRecipientsForSystem() {
  const [rows] = await pool.execute(
    `SELECT DISTINCT users.id
     FROM users
     JOIN roles ON roles.id = users.role_id
     WHERE users.is_active = 1
       AND users.is_activated = 1
       AND (
         LOWER(roles.name) IN ('owner', 'admin')
         OR (LOWER(roles.name) = 'manager' AND users.available_all_stores = 1)
       )`
  );
  return rows.map(function (row) { return Number(row.id); }).filter(Boolean);
}

async function filterRecipientsByPreferenceKey(recipientIds, preferenceKey) {
  const ids = Array.from(new Set((recipientIds || []).map(Number).filter(function (id) {
    return Number.isInteger(id) && id > 0;
  })));
  if (!ids.length) return [];
  const key = String(preferenceKey || "").trim();
  if (!key) return ids;
  const rows = [];
  for (const idChunk of chunks(ids, 500)) {
    const [chunkRows] = await pool.query(
      `SELECT user_id, enabled
       FROM user_notification_module_preferences
       WHERE user_id IN (?) AND module_key = ?`,
      [idChunk, key]
    );
    rows.push(...chunkRows);
  }
  const enabledMap = rows.reduce(function (map, row) {
    map[Number(row.user_id)] = cleanBooleanPreference(row.enabled);
    return map;
  }, {});
  return ids.filter(function (id) {
    return hasOwn(enabledMap, id) ? enabledMap[id] !== false : defaultUserNotificationPreference(key);
  });
}

async function filterRecipientsByModulePreference(recipientIds, moduleName) {
  return filterRecipientsByPreferenceKey(recipientIds, modulePreferenceKey(moduleName));
}

function notificationEmailPreferenceKeys(notification) {
  const source = notification && typeof notification === "object" ? notification : {};
  const keys = [];
  const moduleKey = modulePreferenceKey(source.module);
  if (moduleKey) keys.push(moduleKey);
  if ([LOW_STOCK_TYPE, OUT_OF_STOCK_TYPE].includes(String(source.type || ""))) {
    keys.push("lowStockAlerts");
  }
  return Array.from(new Set(keys));
}

async function emailEligibleRecipientIds(recipientIds, notification) {
  let ids = await filterRecipientsByPreferenceKey(recipientIds, "emailNotifications");
  for (const preferenceKey of notificationEmailPreferenceKeys(notification)) {
    ids = await filterRecipientsByPreferenceKey(ids, preferenceKey);
    if (!ids.length) break;
  }
  return ids;
}

async function notificationRecipientEmails(recipientIds, notification, notificationKey) {
  const ids = Array.from(new Set((recipientIds || []).map(Number).filter(function (id) {
    return Number.isInteger(id) && id > 0;
  })));
  if (!ids.length) return [];
  const rows = [];
  for (const idChunk of chunks(ids, 500)) {
    const [chunkRows] = await pool.query(
      `SELECT users.id,
            users.email,
            users.full_name,
            users.username,
            users.available_all_stores,
            roles.name AS role,
            GROUP_CONCAT(DISTINCT user_stores.store_id ORDER BY user_stores.store_id) AS assigned_store_ids,
            GROUP_CONCAT(DISTINCT managed_stores.id ORDER BY managed_stores.id) AS managed_store_ids
     FROM users
     JOIN roles ON roles.id = users.role_id
     LEFT JOIN user_stores ON user_stores.user_id = users.id
     LEFT JOIN stores AS managed_stores ON managed_stores.manager_id = users.id AND managed_stores.is_active = 1
       WHERE users.id IN (?)
       AND users.is_active = 1
       AND users.is_activated = 1
       AND users.email IS NOT NULL
       AND users.email <> ''
       AND LOWER(roles.name) IN ('owner', 'admin', 'manager')
       GROUP BY users.id, roles.name`,
      [idChunk]
    );
    rows.push(...chunkRows);
  }
  const preferences = await emailPreferenceProfilesForUsers(rows.map(function (row) {
    return Number(row.id);
  }), notificationKey);
  const decisions = rows.map(function (row) {
    const user = notificationUserFromRow(row);
    const recipient = {
      id: Number(row.id),
      email: row.email,
      name: firstText(row.full_name, row.username, row.email),
      role: row.role || ""
    };
    const preference = preferences[recipient.id] || {
      frequency: defaultEmailFrequency(notificationKey),
      explicit: false
    };
    const decision = recipientEmailDecision(user, recipient, notification, notificationKey, preference);
    return Object.assign({
      recipient,
      user,
      preference
    }, decision);
  });

  if (isTransferEmailKey(notificationKey)) {
    logTransferEmailRecipientAudit(notification, notificationKey, decisions);
  }

  return decisions.filter(function (decision) {
    return decision.included;
  }).map(function (decision) {
    return decision.recipient;
  });
}

async function insertNotification(payload, recipientIds) {
  const recipients = Array.from(new Set((recipientIds || []).map(Number).filter(function (id) {
    return Number.isInteger(id) && id > 0;
  })));
  if (!recipients.length) return null;

  await ensureNotificationTables();
  const type = cleanText(payload.type, "system.info");
  const severity = cleanSeverity(payload.severity);
  const moduleName = cleanText(payload.module, "");
  const title = cleanText(payload.title, "Notification");
  const message = cleanText(payload.message, title);
  const sourceType = cleanText(payload.sourceType || payload.source_type, "");
  const sourceId = cleanText(payload.sourceId || payload.source_id, "");
  const storeId = payload.storeId || payload.store_id ? Number(payload.storeId || payload.store_id) : null;
  const storeName = cleanText(payload.storeName || payload.store_name, "");
  const dedupeKey = cleanText(payload.dedupeKey || payload.dedupe_key, "") || null;
  const metadata = payload.metadata && typeof payload.metadata === "object" && !Array.isArray(payload.metadata) ? payload.metadata : {};

  const [result] = await pool.execute(
    `INSERT IGNORE INTO notifications
       (type, severity, module, title, message, source_type, source_id, store_id, store_name, metadata_json, dedupe_key)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      type,
      severity,
      moduleName || null,
      title,
      message,
      sourceType || null,
      sourceId || null,
      Number.isInteger(storeId) && storeId > 0 ? storeId : null,
      storeName || null,
      JSON.stringify(metadata),
      dedupeKey
    ]
  );

  let notificationId = Number(result.insertId || 0);
  if (!notificationId && dedupeKey) {
    const [rows] = await pool.execute("SELECT id FROM notifications WHERE dedupe_key = ? LIMIT 1", [dedupeKey]);
    notificationId = Number(rows[0] && rows[0].id || 0);
  }
  if (!notificationId) return null;

  const existingRecipients = new Set();
  for (const recipientChunk of chunks(recipients, 500)) {
    const [existingRows] = await pool.query(
      "SELECT user_id FROM notification_recipients WHERE notification_id = ? AND user_id IN (?)",
      [notificationId, recipientChunk]
    );
    existingRows.forEach(function (row) { existingRecipients.add(Number(row.user_id)); });
    await pool.query(
      "INSERT IGNORE INTO notification_recipients (notification_id, user_id) VALUES ?",
      [recipientChunk.map(function (recipientId) { return [notificationId, recipientId]; })]
    );
  }

  const insertedRecipients = recipients.filter(function (recipientId) {
    return !existingRecipients.has(recipientId);
  });
  if (insertedRecipients.length) {
    emitNotificationCreated(notificationId, insertedRecipients).catch(function (error) {
      if (process.env.NODE_ENV !== "test") {
        console.warn("[notifications] " + (error && error.message || "Realtime notification dispatch failed."));
      }
    });
    try {
      await queueCriticalNotificationEmail(notificationId, insertedRecipients);
    } catch (error) {
      if (process.env.NODE_ENV !== "test") {
        console.warn("[notifications] " + (error && error.message || "Notification email could not be persisted for delivery."));
      }
    }
  }

  return notificationId;
}

const INVENTORY_BADGE_TYPES = new Set([
  "purchase_orders",
  "transfer_requests",
  "transfer_items",
  "inventory_counts",
  "inventory_alerts"
]);

async function createInventoryBadgeNotification(type, referenceId, message, storeIds, generation) {
  if (!INVENTORY_BADGE_TYPES.has(type)) throw httpError(400, "Invalid inventory notification type.");
  const stores = Array.from(new Set((storeIds || []).map(Number).filter(function (id) {
    return Number.isInteger(id) && id > 0;
  })));
  const recipients = stores.length
    ? await notificationRecipientsForStores(stores)
    : await notificationRecipientsForSystem();
  return insertNotification({
    type: "inventory_badge." + type,
    severity: "warning",
    module: type === "purchase_orders" ? "purchase_orders" : type === "transfer_requests" || type === "transfer_items" ? "transfers" : "inventory",
    title: type === "inventory_alerts" ? "New inventory alert" : "Inventory workflow needs attention",
    message,
    sourceType: "inventory_badge:" + type,
    sourceId: referenceId,
    storeId: stores.length === 1 ? stores[0] : null,
    dedupeKey: "inventory_badge:" + type + ":" + referenceId + ":" + generation,
    metadata: { inventoryTab: type, storeIds: stores }
  }, recipients);
}

async function getInventoryBadgeCounts(user) {
  const id = userId(user);
  const counts = {
    purchase_orders: 0,
    transfer_requests: 0,
    transfer_items: 0,
    inventory_counts: 0,
    inventory_alerts: 0
  };
  if (!id || noStoreAccess(user)) return counts;
  const [rows] = await pool.execute(
    `SELECT notifications.*, notification_recipients.read_at
     FROM notification_recipients
     JOIN notifications ON notifications.id = notification_recipients.notification_id
     WHERE notification_recipients.user_id = ?
       AND notification_recipients.read_at IS NULL
       AND notifications.type IN (
         'inventory_badge.purchase_orders',
         'inventory_badge.transfer_requests',
         'inventory_badge.transfer_items',
         'inventory_badge.inventory_counts',
         'inventory_badge.inventory_alerts'
       )`,
    [id]
  );
  rows.map(mapNotificationRow).forEach(function (notification) {
    const type = notification.type.replace("inventory_badge.", "");
    if (Object.prototype.hasOwnProperty.call(counts, type) && notificationAccessibleToUser(user, notification)) {
      counts[type] += 1;
    }
  });
  return counts;
}

async function markInventoryTabNotificationsRead(type, user) {
  if (!INVENTORY_BADGE_TYPES.has(type)) throw httpError(400, "Invalid inventory notification type.");
  const id = userId(user);
  if (!id) throw httpError(400, "Valid user is required.");
  await ensureNotificationTables();
  const [rows] = await pool.execute(
    `SELECT notifications.*, notification_recipients.read_at
     FROM notification_recipients
     JOIN notifications ON notifications.id = notification_recipients.notification_id
     WHERE notification_recipients.user_id = ?
       AND notification_recipients.read_at IS NULL
       AND notifications.type = ?`,
    [id, "inventory_badge." + type]
  );
  const notificationIds = rows.map(mapNotificationRow)
    .filter(function (notification) { return notificationAccessibleToUser(user, notification); })
    .map(function (notification) { return notification.id; });
  if (notificationIds.length) {
    await pool.query(
      `UPDATE notification_recipients
       SET read_at = COALESCE(read_at, CURRENT_TIMESTAMP)
       WHERE user_id = ? AND notification_id IN (?) AND read_at IS NULL`,
      [id, notificationIds]
    );
  }
  emitUnreadCount(user, await getUnreadNotificationCount(user, { skipSync: true }));
  return {
    message: "Inventory tab notifications marked as read.",
    counts: await getInventoryBadgeCounts(user)
  };
}

async function loadNotificationSettings() {
  await ensureStoreConfigurationTable();
  const [rows] = await pool.execute("SELECT settings_json FROM store_configuration WHERE section_key = 'settings' LIMIT 1");
  return parseJsonObject(rows[0] && rows[0].settings_json);
}

function notificationEnabledForStore(settings, storeId, moduleName, legacyField) {
  const source = settings && typeof settings === "object" && !Array.isArray(settings) ? settings : {};
  const branchSettings = source.branchSettings || source.storeSettings || {};
  const branchProfile = branchSettings && branchSettings[String(storeId)];
  if (legacyField && branchProfile && hasOwn(branchProfile, legacyField)) {
    return Boolean(branchProfile[legacyField]);
  }
  const branchModuleEnabled = notificationModuleEnabled(branchProfile, moduleName);
  if (branchModuleEnabled !== null) return branchModuleEnabled;
  if (legacyField && hasOwn(source, legacyField)) return Boolean(source[legacyField]);
  const globalModuleEnabled = notificationModuleEnabled(source, moduleName);
  if (globalModuleEnabled !== null) return globalModuleEnabled;
  return true;
}

function lowStockEnabledForStore(settings, storeId) {
  return notificationEnabledForStore(settings, storeId, "inventory", "lowStockAlerts");
}

async function notificationRecipientsForStores(storeIds, moduleName, legacyField) {
  const ids = Array.from(new Set((storeIds || []).map(Number).filter(function (id) {
    return Number.isInteger(id) && id > 0;
  })));
  if (!ids.length) return [];
  const recipients = [];
  for (const storeId of ids) {
    recipients.push(...await notificationRecipientsForStore(storeId));
  }
  return Array.from(new Set(recipients.map(Number).filter(Boolean)));
}

function queueNotification(task) {
  Promise.resolve()
    .then(task)
    .catch(function (error) {
      if (process.env.NODE_ENV !== "test") {
        console.warn("[notifications] " + (error && error.message || "Notification dispatch failed."));
      }
    });
}

async function queueCriticalNotificationEmail(notificationId, recipientIds) {
  return sendCriticalNotificationEmail(notificationId, recipientIds);
}

function logNotificationEmail(event, details) {
  if (process.env.NODE_ENV === "test") return;
  console.log("[notifications-email] " + event, details || {});
}

async function sendCriticalNotificationEmail(notificationId, recipientIds) {
  const ids = Array.from(new Set((recipientIds || []).map(Number).filter(function (id) {
    return Number.isInteger(id) && id > 0;
  })));
  const notification = await notificationById(notificationId);
  if (!notification) {
    logNotificationEmail("skipped", { notificationId, reason: "notification_not_found" });
    return null;
  }
  const notificationKey = notificationEmailPreferenceKey(notification);
  if (!notificationKey) {
    logNotificationEmail("skipped", { notificationId, type: notification.type, reason: "no_email_mapping" });
    return null;
  }
  const emailProfile = notificationEmailProfile(notification, notificationKey);
  if (!emailProfile) {
    logNotificationEmail("skipped", { notificationId, notificationKey, reason: "profile_not_available" });
    return null;
  }
  const emailEnabledIds = await emailEligibleRecipientIds(ids, notification);
  if (!emailEnabledIds.length) {
    logNotificationEmail("skipped", { notificationId, notificationKey, candidateRecipientCount: ids.length, reason: "email_notifications_disabled" });
    return null;
  }
  const recipients = await notificationRecipientEmails(emailEnabledIds, notification, notificationKey);
  if (!recipients.length) {
    logNotificationEmail("skipped", {
      notificationId,
      notificationKey,
      candidateRecipientCount: ids.length,
      reason: "no_instant_email_recipients"
    });
    return null;
  }
  const rows = await enqueueNotificationEmailDeliveries({
    notificationId: Number(notification.id || notificationId),
    notificationKey,
    emailProfile,
    recipients,
    actor: await notificationActor(notification)
  });
  const dueIds = rows.filter(function (row) {
    return ["pending", "retry_scheduled"].includes(String(row.status || "")) && new Date(row.next_attempt_at).getTime() <= Date.now();
  }).map(function (row) { return Number(row.id); });
  if (dueIds.length) {
    processNotificationEmailDeliveries(dueIds, { source: "immediate" }).then(async function () {
      const currentRows = await loadNotificationEmailDeliveries(rows.map(function (row) { return Number(row.id); }));
      logNotificationEmail("automatic_delivery_result", Object.assign({
        notificationId,
        notificationKey
      }, summarizeNotificationEmailDeliveries(currentRows)));
    }).catch(function (error) {
      if (process.env.NODE_ENV !== "test") {
        console.warn("[notifications] " + (error && error.message || "Immediate notification email processing failed; the worker will retry it."));
      }
    });
  }
  const summary = summarizeNotificationEmailDeliveries(rows);
  logNotificationEmail("queued", {
    notificationId,
    notificationKey,
    recipientCount: recipients.length,
    deliveryCount: summary.deliveryCount,
    status: summary.status
  });
  return summary;
}

async function retryExistingNotificationEmailDelivery(notificationId) {
  const notification = await notificationById(notificationId);
  if (!notification) throw httpError(404, "Notification not found.");
  const notificationKey = notificationEmailPreferenceKey(notification);
  if (!notificationKey) throw httpError(400, "This notification type does not support email delivery.");
  const emailProfile = notificationEmailProfile(notification, notificationKey);
  if (!emailProfile) throw httpError(400, "This notification cannot be sent by email.");
  const [recipientRows] = await pool.execute(
    "SELECT user_id FROM notification_recipients WHERE notification_id = ? ORDER BY user_id ASC",
    [Number(notification.id)]
  );
  const emailEnabledIds = await emailEligibleRecipientIds(recipientRows.map(function (row) {
    return Number(row.user_id);
  }), notification);
  if (!emailEnabledIds.length) return { status: "not_queued", reason: "email_notifications_disabled" };
  const recipients = await notificationRecipientEmails(emailEnabledIds, notification, notificationKey);
  if (!recipients.length) return { status: "not_queued", reason: "no_instant_email_recipients" };
  return enqueueAndAttemptNotificationEmails({
    notificationId: Number(notification.id),
    notificationKey,
    emailProfile,
    recipients,
    actor: await notificationActor(notification),
    source: "recovery"
  });
}

async function sendNotificationEmailNow(notificationId, user) {
  const id = userId(user);
  if (!id) throw httpError(400, "Valid user is required.");
  const role = String(user && user.role || "").toLowerCase();
  if (!["owner", "admin", "manager"].includes(role)) throw httpError(403, "Notification email is not available for this role.");

  const notification = await notificationById(notificationId);
  if (!notification || !notificationAccessibleToUser(user, notification)) throw httpError(404, "Notification not found.");
  const notificationKey = notificationEmailPreferenceKey(notification);
  if (!notificationKey) throw httpError(400, "This notification type does not support email delivery.");
  const emailProfile = notificationEmailProfile(notification, notificationKey);
  if (!emailProfile) throw httpError(400, "This notification cannot be sent by email.");
  const emailEligibleIds = await emailEligibleRecipientIds([id], notification);
  if (!emailEligibleIds.includes(id)) {
    throw httpError(403, "Notification email is disabled for your saved preferences.");
  }
  const recipientEmail = firstText(user.email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) throw httpError(400, "Your account does not have a valid email address.");

  const recipient = [{
    id,
    email: recipientEmail,
    name: firstText(user.fullName, user.full_name, user.name, user.username, recipientEmail),
    role
  }];
  const delivery = await enqueueAndAttemptNotificationEmails({
    notificationId: Number(notification.id || notificationId),
    notificationKey,
    emailProfile,
    recipients: recipient,
    actor: user,
    resetFailed: true,
    source: "manual"
  });
  logNotificationEmail("manual_delivery_result", {
    notificationId: Number(notification.id || notificationId),
    notificationKey,
    requestedBy: id,
    status: delivery.status,
    sentCount: delivery.sentCount,
    deliveryCount: delivery.deliveryCount
  });
  const sent = delivery.status === "sent";
  const providerMessageId = delivery.deliveries && delivery.deliveries[0] && delivery.deliveries[0].providerMessageId || "";
  return {
    message: sent
      ? "Notification email sent to " + recipientEmail + "."
      : "Notification email is queued and will retry automatically until delivered or the retry limit is reached.",
    email: recipientEmail,
    deliveryId: providerMessageId,
    deliveryStatus: delivery.status,
    delivery: delivery.deliveries && delivery.deliveries[0] || null
  };
}

function notificationEmailProfile(notification, notificationKey) {
  const metadata = notification.metadata || {};
  const type = String(notification.type || "");
  const branch = notificationBranchName(notification);
  const registry = EMAIL_NOTIFICATION_TYPE_BY_KEY[notificationKey] || {};
  const base = {
    title: notification.title || "Notification",
    message: notification.message || "",
    branch,
    storeName: branch,
    occurredAt: notification.createdAt,
    priority: PHASE1_INSTANT_EMAIL_KEYS.has(notificationKey) ? (type === SYSTEM_ERROR_TYPE || type === OUT_OF_STOCK_TYPE ? "Critical" : "High") : "Normal"
  };

  if (notificationKey === "low_stock") {
    return Object.assign({}, base, {
      alertName: "Low Stock Alert",
      subject: "Sakamoto POS Low Stock Alert - " + branch,
      details: [
        ["Item", firstText(metadata.productName, notification.title.replace(/^Low stock:\s*/i, ""))],
        ["Current Stock", formatStock(metadata.inStock, metadata.stockUnit)],
        ["Low Stock Threshold", formatStock(metadata.lowStock, metadata.stockUnit)]
      ]
    });
  }

  if (notificationKey === "out_of_stock") {
    return Object.assign({}, base, {
      alertName: "Out of Stock Alert",
      subject: "Sakamoto POS Out of Stock Alert - " + branch,
      details: [
        ["Item", firstText(metadata.productName, notification.title.replace(/^Out of stock:\s*/i, ""))],
        ["Current Stock", formatStock(metadata.inStock, metadata.stockUnit)],
        ["Low Stock Threshold", formatStock(metadata.lowStock, metadata.stockUnit)]
      ]
    });
  }

  if (notificationKey === "sale_voided") {
    return Object.assign({}, base, {
      alertName: "Sale Voided",
      subject: "Sakamoto POS Sale Voided - " + branch,
      details: [
        ["Receipt", firstText(metadata.referenceNumber, notification.sourceId)],
        ["Sale ID", firstText(metadata.saleId, notification.sourceId)]
      ]
    });
  }

  if (notificationKey === "sale_refunded") {
    return Object.assign({}, base, {
      alertName: "Sale Refunded",
      subject: "Sakamoto POS Sale Refunded - " + branch,
      details: [
        ["Receipt", firstText(metadata.referenceNumber, notification.sourceId)],
        ["Refund Reference", firstText(metadata.refundReference, "")],
        ["Refund Amount", firstText(metadata.refundAmount, "")],
        ["Refund Status", firstText(metadata.status, "Refunded")]
      ].filter(function (detail) { return detail[1] !== ""; })
    });
  }

  if (notificationKey === "transfer_rejected") {
    return Object.assign({}, base, {
      alertName: "Transfer Rejected",
      subject: "Sakamoto POS Transfer Rejected - " + branch,
      details: [
        ["Transfer Order", firstText(metadata.orderNumber, notification.sourceId)],
        ["Status", firstText(metadata.statusLabel, metadata.status, "Rejected")],
        ["Source Branch ID", firstText(metadata.sourceStoreId, "")],
        ["Destination Branch ID", firstText(metadata.destinationStoreId, "")]
      ]
    });
  }

  if (notificationKey === "system_error") {
    return Object.assign({}, base, {
      alertName: "System Error",
      subject: "Sakamoto POS System Error",
      details: [
        ["Method", firstText(metadata.method, "")],
        ["Path", firstText(metadata.path, "")],
        ["Status", firstText(metadata.status, "500")],
        ["Error", firstText(metadata.errorName, "Server Error")]
      ]
    });
  }

  return Object.assign({}, base, {
    alertName: registry.label || notification.title || "Notification",
    subject: "Sakamoto POS " + (registry.label || "Notification") + " - " + branch,
    details: notificationDefaultEmailDetails(notification, notificationKey)
  });
}

function notificationBranchName(notification) {
  const metadata = notification.metadata || {};
  return firstText(
    notification.storeName,
    metadata.storeName,
    metadata.branchName,
    metadata.destinationStoreName,
    metadata.destinationStore,
    "System-wide"
  );
}

function notificationEmailPreferenceKey(notification) {
  const metadata = notification && notification.metadata || {};
  const type = String(notification && notification.type || "");
  if (type === LOW_STOCK_TYPE) return "low_stock";
  if (type === OUT_OF_STOCK_TYPE) return "out_of_stock";
  if (type === "sales.voided") return "sale_voided";
  if (type === "sales.returned") return "sale_refunded";
  if (type === "transfer.status_changed") {
    const status = String(metadata.status || "").toLowerCase();
    if (status === "rejected") return "transfer_rejected";
    if (status === "completed" || status === "received") return "transfer_completed";
    return "";
  }
  if (type === SYSTEM_ERROR_TYPE) return "system_error";
  if (type === "purchase_order.created") return "purchase_order_created";
  if (type === "purchase_order.received") return "purchase_order_received";
  if (type === "transfer.created") return "transfer_created";
  if (type === "inventory.stock_adjustment") return "stock_adjustment";
  if (type === "loyalty.reward_redeemed") return "loyalty_reward_redeemed";
  if (type === "loyalty.points_adjusted") return "loyalty_points_adjusted";
  return "";
}

function notificationDefaultEmailDetails(notification, notificationKey) {
  const metadata = notification.metadata || {};
  if (notificationKey === "purchase_order_created") {
    return [
      ["Purchase Order", firstText(metadata.orderNumber, notification.sourceId)],
      ["Supplier", firstText(metadata.supplierName, "supplier")],
      ["Created By", firstText(metadata.createdByName, "Unknown")],
      ["Role", firstText(metadata.createdByRole, "")],
      ["Branch", firstText(metadata.createdByBranchName, notification.storeName, "")],
      ["Contact Email", firstText(metadata.createdByEmail, "")],
      ["Status", firstText(metadata.status, "created")]
    ].filter(function (detail) { return detail[1] !== ""; });
  }
  if (notificationKey === "purchase_order_received") {
    return [
      ["Purchase Order", firstText(metadata.orderNumber, notification.sourceId)],
      ["Received", firstText(metadata.totalReceived, "0") + " of " + firstText(metadata.totalQuantity, "0")],
      ["Status", firstText(metadata.status, "received")]
    ];
  }
  if (notificationKey === "transfer_created") {
    return [
      ["Transfer Order", firstText(metadata.orderNumber, notification.sourceId)],
      ["Source Branch ID", firstText(metadata.sourceStoreId, "")],
      ["Destination Branch ID", firstText(metadata.destinationStoreId, "")],
      ["Status", firstText(metadata.status, "created")]
    ];
  }
  if (notificationKey === "transfer_completed") {
    return [
      ["Transfer Order", firstText(metadata.orderNumber, notification.sourceId)],
      ["Status", firstText(metadata.statusLabel, metadata.status, "Completed")],
      ["Received Quantity", firstText(metadata.receivedQuantity, "0")],
      ["Total Quantity", firstText(metadata.totalQuantity, "0")]
    ];
  }
  if (notificationKey === "stock_adjustment") {
    return [
      ["Reference", firstText(metadata.reference, notification.sourceId)],
      ["Items", firstText(metadata.itemCount, "0")],
      ["Branches", Array.isArray(metadata.storeIds) ? metadata.storeIds.join(", ") : firstText(metadata.storeId, "")]
    ];
  }
  if (notificationKey === "loyalty_reward_redeemed") {
    return [
      ["Reference", firstText(metadata.referenceId, notification.sourceId)],
      ["Points Used", firstText(metadata.pointsUsed, "0")]
    ];
  }
  if (notificationKey === "loyalty_points_adjusted") {
    return [
      ["Reference", firstText(metadata.referenceId, notification.sourceId)],
      ["Adjustment", firstText(metadata.adjustmentDelta, "0")],
      ["Reason", firstText(metadata.reason, "")]
    ];
  }
  return [
    ["Reference", firstText(notification.sourceId, "")],
    ["Module", firstText(notification.module, "system")]
  ];
}

function notificationStoreIds(notification) {
  const metadata = notification.metadata || {};
  const ids = [notification.storeId, metadata.storeId, metadata.branchId, metadata.sourceStoreId, metadata.destinationStoreId];
  if (Array.isArray(metadata.storeIds)) ids.push(...metadata.storeIds);
  return Array.from(new Set(ids.map(Number).filter(function (id) {
    return Number.isInteger(id) && id > 0;
  })));
}

function notificationMatchesStoreFilter(notification, storeId) {
  const id = Number(storeId || 0);
  if (!Number.isInteger(id) || id <= 0) return true;
  return notificationStoreIds(notification).includes(id);
}

function notificationUserFromRow(row) {
  const assignedIds = String(row && row.assigned_store_ids || "").split(",").map(Number).filter(function (id) {
    return Number.isInteger(id) && id > 0;
  });
  const managedIds = String(row && row.managed_store_ids || "").split(",").map(Number).filter(function (id) {
    return Number.isInteger(id) && id > 0;
  });
  const storeIds = Array.from(new Set(assignedIds.concat(managedIds)));
  return {
    id: Number(row && row.id || 0),
    role: row && row.role || "",
    availableAllStores: Boolean(row && Number(row.available_all_stores)),
    available_all_stores: Boolean(row && Number(row.available_all_stores)),
    allBranchAccess: Boolean(row && Number(row.available_all_stores)),
    all_branch_access: Boolean(row && Number(row.available_all_stores)),
    storeIds,
    store_ids: storeIds,
    accessibleBranches: storeIds,
    accessible_branches: storeIds
  };
}

function notificationAccessibleToUser(user, notification) {
  const role = String(user && user.role || "").toLowerCase();
  if (!["owner", "admin", "manager"].includes(role)) return false;
  const storeIds = notificationStoreIds(notification);
  if (role === "admin") return true;
  if (!storeIds.length) return role === "owner" || hasAllBranchAccess(user);
  if (hasAllBranchAccess(user)) return true;
  const allowed = accessibleStoreIds(user);
  if (!allowed.length) return false;
  return storeIds.some(function (storeId) {
    return allowed.includes(Number(storeId));
  });
}

function recipientEmailDecision(user, recipient, notification, notificationKey, preference) {
  if (isTransferEmailKey(notificationKey)) {
    return transferRecipientEmailDecision(user, recipient, notification, preference);
  }
  if (!notificationAccessibleToUser(user, notification)) {
    return { included: false, reason: "notification_not_accessible" };
  }
  if (preference.frequency !== "instant") {
    return { included: false, reason: "preference_not_instant" };
  }
  return { included: true, reason: "included" };
}

function transferRecipientEmailDecision(user, recipient, notification, preference) {
  const role = String(user && user.role || "").toLowerCase();
  const branchIds = notificationStoreIds(notification);
  const assignedBranchIds = accessibleStoreIds(user);
  const hasAllAccess = hasAllBranchAccess(user);
  const hasValidEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(recipient && recipient.email || ""));

  if (!hasValidEmail) return { included: false, reason: "invalid_email" };
  if (preference && preference.explicit && preference.frequency === "disabled") {
    return { included: false, reason: "preference_disabled" };
  }
  if (!["owner", "admin", "manager"].includes(role)) return { included: false, reason: "role_not_allowed" };
  if (role === "admin") return { included: true, reason: "owner_or_admin" };
  if (hasAllAccess) {
    return {
      included: true,
      reason: role === "manager" ? "manager_all_branch_access" : "owner_all_branch_access"
    };
  }
  const matchedBranches = branchIds.filter(function (branchId) {
    return assignedBranchIds.includes(Number(branchId));
  });
  if (matchedBranches.length) {
    return {
      included: true,
      reason: role + "_assigned_transfer_branch",
      matchedBranches
    };
  }
  return {
    included: false,
    reason: role === "owner" || role === "manager" ? "unrelated_branch" : "role_not_allowed"
  };
}

function isTransferEmailKey(notificationKey) {
  return TRANSFER_EMAIL_KEYS.has(String(notificationKey || ""));
}

function logTransferEmailRecipientAudit(notification, notificationKey, decisions) {
  const metadata = notification && notification.metadata || {};
  const transferId = firstText(metadata.orderId, notification && notification.sourceId);
  const sourceBranch = firstText(metadata.sourceStoreId, metadata.sourceBranchId, "");
  const destinationBranch = firstText(metadata.destinationStoreId, metadata.destinationBranchId, notification && notification.storeId);
  const finalRecipients = decisions.filter(function (decision) {
    return decision.included;
  }).map(function (decision) {
    return {
      id: decision.recipient.id,
      email: decision.recipient.email,
      role: decision.recipient.role,
      reason: decision.reason
    };
  });

  logNotificationEmail("transfer_recipient_audit", {
    notificationId: notification && notification.id,
    notificationKey,
    transferId,
    sourceBranch,
    destinationBranch,
    currentUser: firstText(metadata.actorId, ""),
    candidateRecipientCount: decisions.length,
    finalRecipientCount: finalRecipients.length,
    candidates: decisions.map(function (decision) {
      return {
        id: decision.recipient.id,
        email: decision.recipient.email,
        role: decision.recipient.role,
        assignedBranches: accessibleStoreIds(decision.user),
        allBranchAccess: hasAllBranchAccess(decision.user),
        preference: decision.preference && decision.preference.frequency,
        preferenceExplicit: Boolean(decision.preference && decision.preference.explicit),
        included: decision.included,
        reason: decision.reason,
        matchedBranches: decision.matchedBranches || []
      };
    }),
    finalRecipients
  });
}

function emailNotificationsEnabledForNotification(settings, notification) {
  const storeIds = notificationStoreIds(notification);
  if (!storeIds.length) return globalEmailNotificationsEnabled(settings);
  return storeIds.some(function (storeId) {
    return emailNotificationsEnabledForStore(settings, storeId);
  });
}

function globalEmailNotificationsEnabled(settings) {
  const source = settings && typeof settings === "object" && !Array.isArray(settings) ? settings : {};
  if (hasOwn(source, "emailNotifications")) return Boolean(source.emailNotifications);
  if (hasOwn(source, "email_notifications")) return Boolean(source.email_notifications);
  return true;
}

function emailNotificationsEnabledForStore(settings, storeId) {
  const source = settings && typeof settings === "object" && !Array.isArray(settings) ? settings : {};
  const branchSettings = source.branchSettings || source.storeSettings || {};
  const branchProfile = branchSettings && branchSettings[String(storeId)];
  if (branchProfile && hasOwn(branchProfile, "emailNotifications")) return Boolean(branchProfile.emailNotifications);
  if (branchProfile && hasOwn(branchProfile, "email_notifications")) return Boolean(branchProfile.email_notifications);
  return globalEmailNotificationsEnabled(settings);
}

function defaultEmailFrequency(notificationKey) {
  return PHASE1_INSTANT_EMAIL_KEYS.has(notificationKey) ? "instant" : "disabled";
}

function cleanEmailFrequency(value, fallback) {
  const frequency = String(value || "").trim().toLowerCase();
  return EMAIL_FREQUENCIES.includes(frequency) ? frequency : (fallback || "disabled");
}

function emailNotificationTypesResponse() {
  return EMAIL_NOTIFICATION_TYPES.map(function (type) {
    return {
      key: type.key,
      label: type.label,
      module: type.module,
      defaultFrequency: defaultEmailFrequency(type.key),
      phase: PHASE1_INSTANT_EMAIL_KEYS.has(type.key) ? 1 : 2
    };
  });
}

async function emailPreferenceFrequenciesForUsers(userIds, notificationKey) {
  const profiles = await emailPreferenceProfilesForUsers(userIds, notificationKey);
  return Object.keys(profiles).reduce(function (result, id) {
    result[id] = profiles[id].frequency;
    return result;
  }, {});
}

async function emailPreferenceProfilesForUsers(userIds, notificationKey) {
  const key = String(notificationKey || "").trim();
  const ids = Array.from(new Set((userIds || []).map(Number).filter(function (id) {
    return Number.isInteger(id) && id > 0;
  })));
  if (!key || !ids.length) return {};
  await ensureNotificationTables();
  const result = ids.reduce(function (map, id) {
    map[id] = {
      frequency: defaultEmailFrequency(key),
      explicit: false
    };
    return map;
  }, {});
  const rows = [];
  for (const idChunk of chunks(ids, 500)) {
    const [chunkRows] = await pool.query(
      `SELECT user_id, frequency
       FROM user_notification_email_preferences
       WHERE user_id IN (?) AND notification_key = ?`,
      [idChunk, key]
    );
    rows.push(...chunkRows);
  }
  rows.forEach(function (row) {
    const id = Number(row.user_id);
    if (result[id]) {
      result[id] = {
        frequency: cleanEmailFrequency(row.frequency, result[id].frequency),
        explicit: true
      };
    }
  });
  return result;
}

async function getUserEmailPreferenceMap(user) {
  const id = userId(user);
  if (!id) return {};
  await ensureNotificationTables();
  const preferences = EMAIL_NOTIFICATION_TYPES.reduce(function (result, type) {
    result[type.key] = defaultEmailFrequency(type.key);
    return result;
  }, {});
  const [rows] = await pool.execute(
    `SELECT notification_key, frequency
     FROM user_notification_email_preferences
     WHERE user_id = ?`,
    [id]
  );
  rows.forEach(function (row) {
    if (EMAIL_NOTIFICATION_TYPE_BY_KEY[row.notification_key]) {
      preferences[row.notification_key] = cleanEmailFrequency(row.frequency, preferences[row.notification_key]);
    }
  });
  return preferences;
}

async function getUserNotificationModulePreferences(user) {
  const id = assertNotificationPreferenceUser(user);
  await ensureNotificationTables();
  const [rows] = await pool.execute(
    `SELECT id, user_id, module_key, enabled
     FROM user_notification_module_preferences
     WHERE user_id = ?`,
    [id]
  );
  const preferences = Object.assign({}, DEFAULT_USER_NOTIFICATION_PREFERENCES);
  console.info("[notifications:preferences]", {
    event: "get-module-start",
    authenticatedUserId: id,
    rowCount: rows.length,
    rowIds: rows.map(function (row) { return Number(row.id || 0); })
  });
  rows.forEach(function (row) {
    const key = String(row.module_key || "").trim();
    if (USER_NOTIFICATION_PREFERENCE_KEYS.has(key)) preferences[key] = cleanBooleanPreference(row.enabled);
  });
  return preferences;
}

async function saveUserNotificationModulePreferences(user, body) {
  const id = assertNotificationPreferenceUser(user);
  const source = body && typeof body === "object" && !Array.isArray(body) ? body : {};
  const submitted = source.preferences && typeof source.preferences === "object" && !Array.isArray(source.preferences)
    ? source.preferences
    : source;
  await ensureNotificationTables();
  const modules = Object.keys(submitted).filter(function (key) {
    return USER_NOTIFICATION_PREFERENCE_KEYS.has(key);
  });
  console.info("[notifications:preferences]", {
    event: "save-module-target",
    authenticatedUserId: id,
    preferenceKeys: modules
  });
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    if (modules.length) {
      const values = modules.map(function (key) {
        return [id, key, cleanBooleanPreference(submitted[key]) ? 1 : 0];
      });
      const [writeResult] = await connection.query(
        `INSERT INTO user_notification_module_preferences (user_id, module_key, enabled) VALUES ?
         ON DUPLICATE KEY UPDATE enabled = VALUES(enabled)`,
        [values]
      );
      console.info("[notifications:preferences]", {
        event: "save-module-write",
        authenticatedUserId: id,
        databaseUserId: id,
        preferenceKeys: modules,
        affectedRows: Number(writeResult && writeResult.affectedRows || 0),
        targetRows: values.map(function (row) { return { userId: row[0], moduleKey: row[1], enabled: row[2] }; })
      });
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
  return getUserNotificationModulePreferences(user);
}

async function notificationPreferenceBranches(user) {
  if (!userId(user)) return [];
  if (hasAllBranchAccess(user)) {
    const [rows] = await pool.execute("SELECT id, name FROM stores WHERE is_active = 1 ORDER BY name ASC, id ASC");
    return rows.map(function (row) {
      return { id: Number(row.id), name: row.name || "Branch " + row.id };
    });
  }
  const ids = accessibleStoreIds(user);
  if (!ids.length) return [];
  const [rows] = await pool.query("SELECT id, name FROM stores WHERE id IN (?) AND is_active = 1 ORDER BY name ASC, id ASC", [ids]);
  return rows.map(function (row) {
    return { id: Number(row.id), name: row.name || "Branch " + row.id };
  });
}

async function getNotificationEmailPreferences(user) {
  const id = userId(user);
  if (!id) throw httpError(400, "Valid user is required.");
  const role = String(user && user.role || "").toLowerCase();
  if (!["owner", "admin", "manager"].includes(role)) throw httpError(403, "Notification email preferences are not available for this role.");
  return {
    frequencies: EMAIL_FREQUENCIES.slice(),
    notificationTypes: emailNotificationTypesResponse(),
    preferences: await getUserEmailPreferenceMap(user),
    branches: await notificationPreferenceBranches(user)
  };
}

async function saveNotificationEmailPreferences(user, body) {
  const id = userId(user);
  if (!id) throw httpError(400, "Valid user is required.");
  const role = String(user && user.role || "").toLowerCase();
  if (!["owner", "admin", "manager"].includes(role)) throw httpError(403, "Notification email preferences are not available for this role.");
  const source = body && typeof body === "object" && !Array.isArray(body) ? body : {};
  const submitted = source.preferences && typeof source.preferences === "object" && !Array.isArray(source.preferences)
    ? source.preferences
    : source;
  await ensureNotificationTables();
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const values = [];
    for (const type of EMAIL_NOTIFICATION_TYPES) {
      if (!hasOwn(submitted, type.key)) continue;
      const frequency = cleanEmailFrequency(submitted[type.key], defaultEmailFrequency(type.key));
      values.push([id, type.key, frequency]);
    }
    if (values.length) {
      await connection.query(
        `INSERT INTO user_notification_email_preferences (user_id, notification_key, frequency) VALUES ?
         ON DUPLICATE KEY UPDATE frequency = VALUES(frequency)`,
        [values]
      );
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
  return getNotificationEmailPreferences(user);
}

function subscribeToNotificationEvents(user, listener) {
  const id = userId(user);
  if (!id || !listener || typeof listener !== "object") {
    return function () {};
  }
  let listeners = notificationSubscribers.get(id);
  if (!listeners) {
    listeners = new Set();
    notificationSubscribers.set(id, listeners);
  }
  listeners.add(listener);
  return function unsubscribeNotificationEvents() {
    const current = notificationSubscribers.get(id);
    if (!current) return;
    current.delete(listener);
    if (!current.size) notificationSubscribers.delete(id);
  };
}

function activeSubscriberIds(recipientIds) {
  return Array.from(new Set((recipientIds || []).map(Number).filter(function (id) {
    return Number.isInteger(id) && id > 0 && notificationSubscribers.has(id);
  })));
}

function emitToUser(userIdValue, eventName, payload) {
  const listeners = notificationSubscribers.get(Number(userIdValue || 0));
  if (!listeners || !listeners.size) return;
  listeners.forEach(function (listener) {
    try {
      if (typeof listener.emit === "function") listener.emit(eventName, payload);
    } catch (error) {
      if (typeof listener.close === "function") listener.close(error);
    }
  });
}

function placeholders(values) {
  return values.map(function () { return "?"; }).join(",");
}

async function unreadCountsForUsers(userIds) {
  const ids = Array.from(new Set((userIds || []).map(Number).filter(function (id) {
    return Number.isInteger(id) && id > 0;
  })));
  if (!ids.length) return {};
  const [rows] = await pool.execute(
    `SELECT user_id, COUNT(*) AS unread_count
     FROM notification_recipients
     WHERE user_id IN (${placeholders(ids)}) AND read_at IS NULL
     GROUP BY user_id`,
    ids
  );
  return rows.reduce(function (result, row) {
    result[Number(row.user_id)] = Number(row.unread_count || 0);
    return result;
  }, {});
}

async function notificationById(notificationId) {
  const id = Number(notificationId || 0);
  if (!Number.isInteger(id) || id <= 0) return null;
  const [rows] = await pool.execute(
    "SELECT notifications.*, NULL AS read_at FROM notifications WHERE id = ? LIMIT 1",
    [id]
  );
  return rows[0] ? mapNotificationRow(rows[0]) : null;
}

async function notificationActor(notification) {
  const metadata = notification && notification.metadata || {};
  const id = Number(metadata.actorId || metadata.actor_id || 0);
  if (!Number.isInteger(id) || id <= 0) return null;
  const [rows] = await pool.execute(
    `SELECT users.id,
            users.email,
            users.full_name,
            users.username,
            roles.name AS role,
            GROUP_CONCAT(stores.name ORDER BY stores.name SEPARATOR ', ') AS branch_name
     FROM users
     JOIN roles ON roles.id = users.role_id
     LEFT JOIN user_stores ON user_stores.user_id = users.id
     LEFT JOIN stores ON stores.id = user_stores.store_id
     WHERE users.id = ?
     GROUP BY users.id, roles.name
     LIMIT 1`,
    [id]
  );
  const row = rows[0];
  if (!row) return { id };
  return {
    id: row.id,
    fullName: row.full_name || row.username || "",
    full_name: row.full_name || row.username || "",
    email: row.email || "",
    role: row.role || "",
    branchName: row.branch_name || "",
    branch_name: row.branch_name || ""
  };
}

async function emitNotificationCreated(notificationId, recipientIds) {
  const ids = activeSubscriberIds(recipientIds);
  if (!ids.length) return;
  const notification = await notificationById(notificationId);
  if (!notification) return;
  const unreadCounts = await unreadCountsForUsers(ids);
  ids.forEach(function (id) {
    emitToUser(id, "notification", {
      notification,
      unreadCount: unreadCounts[id] || 0
    });
  });
}

function emitUnreadCount(user, unreadCount) {
  const id = userId(user);
  if (!id) return;
  emitToUser(id, "unread-count", {
    unreadCount: Math.max(0, Number(unreadCount || 0))
  });
}

async function performLowStockNotificationSync() {
  await ensureNotificationTables();
  await ensureProductStoreAvailability();
  await ensureInventoryBatches();
  const [rows] = await pool.execute(
    `SELECT product_store_inventory.product_id,
            product_store_inventory.store_id,
            product_store_inventory.in_stock,
            product_store_inventory.low_stock,
            COALESCE(batch_stock.sellable_stock, 0) AS sellable_stock,
            products.name AS product_name,
            products.stock_unit,
            stores.name AS store_name
     FROM product_store_inventory
     JOIN products ON products.id = product_store_inventory.product_id
     JOIN stores ON stores.id = product_store_inventory.store_id
     LEFT JOIN (
       SELECT product_id, store_id,
              SUM(CASE WHEN stock_condition = 'sellable'
                    AND (expiration_date IS NULL OR expiration_date >= CURRENT_DATE)
                THEN quantity_remaining ELSE 0 END) AS sellable_stock
       FROM inventory_batches
       WHERE quantity_remaining > 0
       GROUP BY product_id, store_id
     ) AS batch_stock
       ON batch_stock.product_id = product_store_inventory.product_id
      AND batch_stock.store_id = product_store_inventory.store_id
     WHERE products.track_stock = 1
       AND products.is_available = 1
       AND stores.is_active = 1
       AND (
         COALESCE(batch_stock.sellable_stock, 0) <= 0
         OR (
           product_store_inventory.low_stock > 0
           AND COALESCE(batch_stock.sellable_stock, 0) <= product_store_inventory.low_stock
         )
       )
     ORDER BY COALESCE(batch_stock.sellable_stock, 0) ASC, products.name ASC
     LIMIT 250`
  );

  const dateKey = todayKey();
  for (const row of rows) {
    const storeId = Number(row.store_id || 0);
    let recipients = await notificationRecipientsForStore(storeId);
    if (!recipients.length) continue;
    recipients = await filterRecipientsByModulePreference(recipients, "inventory");
    recipients = await filterRecipientsByPreferenceKey(recipients, "lowStockAlerts");
    if (!recipients.length) continue;
    const productName = row.product_name || "Item";
    const unit = row.stock_unit || "";
    const onHandStock = Number(row.in_stock || 0);
    const inStock = Number(row.sellable_stock || 0);
    const lowStock = Number(row.low_stock || 0);
    const isOutOfStock = inStock <= 0;
    await insertNotification({
      type: isOutOfStock ? OUT_OF_STOCK_TYPE : LOW_STOCK_TYPE,
      severity: isOutOfStock ? "danger" : "warning",
      module: "inventory",
      title: (isOutOfStock ? "Out of stock: " : "Low stock: ") + productName,
      message: isOutOfStock
        ? productName + " is out of stock in " + (row.store_name || "this branch") + ". Current sellable stock: " + formatStock(inStock, unit) + "."
        : productName + " has " + formatStock(inStock, unit) + " of sellable stock in " + (row.store_name || "this branch") + ", at or below the " + formatStock(lowStock, unit) + " threshold.",
      sourceType: "product",
      sourceId: String(row.product_id),
      storeId,
      storeName: row.store_name || "",
      dedupeKey: [isOutOfStock ? OUT_OF_STOCK_TYPE : LOW_STOCK_TYPE, storeId, row.product_id, dateKey].join(":"),
      metadata: {
        productId: Number(row.product_id),
        productName,
        inStock,
        onHandStock,
        sellableStock: inStock,
        lowStock,
        stockUnit: unit,
        storeId,
        storeName: row.store_name || ""
      }
    }, recipients);
  }
}

const refreshLowStockNotifications = createAsyncRefreshGate(
  performLowStockNotificationSync,
  LOW_STOCK_NOTIFICATION_SYNC_TTL_MS
);

function syncLowStockNotifications() {
  return refreshLowStockNotifications(false);
}

function notificationModuleFilter(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const normalized = raw.replace(/[A-Z]/g, function (letter) {
    return "_" + letter.toLowerCase();
  }).replace(/[\s-]+/g, "_").replace(/^_+|_+$/g, "").toLowerCase();
  if (normalized === "purchaseorders") return "purchase_orders";
  if (normalized === "purchase_orders") return "purchase_orders";
  return normalized;
}

function notificationStatusFilter(value) {
  const status = String(value || "").trim().toLowerCase();
  return ["read", "unread"].includes(status) ? status : "";
}

function sqlDate(value) {
  const text = String(value || "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : "";
}

async function listNotifications(user, options) {
  const id = userId(user);
  if (!id) return { notifications: [], unreadCount: 0 };
  syncLowStockNotifications().catch(function (error) {
    console.error("[notifications] Unable to refresh low-stock notifications.", error && error.message || error);
  });
  const limit = clampLimit(options && options.limit);
  if (noStoreAccess(user)) return { notifications: [], unreadCount: 0 };
  const filters = ["notification_recipients.user_id = ?"];
  const params = [id];
  const moduleName = notificationModuleFilter(options && options.module);
  const type = cleanText(options && options.type, "");
  const status = notificationStatusFilter(options && (options.status || options.readStatus || options.read_status));
  const storeId = Number(options && (options.storeId || options.store_id || options.branchId || options.branch_id) || 0);
  const dateFrom = sqlDate(options && (options.dateFrom || options.date_from || options.startDate || options.start_date));
  const dateTo = sqlDate(options && (options.dateTo || options.date_to || options.endDate || options.end_date));
  if (moduleName) {
    filters.push("notifications.module = ?");
    params.push(moduleName);
  }
  if (type) {
    filters.push("notifications.type = ?");
    params.push(type);
  }
  if (status === "read") filters.push("notification_recipients.read_at IS NOT NULL");
  if (status === "unread") filters.push("notification_recipients.read_at IS NULL");
  if (dateFrom) {
    filters.push("DATE(notifications.created_at) >= ?");
    params.push(dateFrom);
  }
  if (dateTo) {
    filters.push("DATE(notifications.created_at) <= ?");
    params.push(dateTo);
  }
  const queryLimit = isRestrictedUser(user) ? Math.min(500, Math.max(limit * 10, limit)) : limit;
  params.push(queryLimit);
  const [rows] = await pool.execute(
    `SELECT notifications.*,
            notification_recipients.read_at,
            notification_email_deliveries.status AS email_delivery_status,
            notification_email_deliveries.attempt_count AS email_delivery_attempt_count,
            notification_email_deliveries.max_attempts AS email_delivery_max_attempts,
            notification_email_deliveries.next_attempt_at AS email_delivery_next_attempt_at,
            notification_email_deliveries.sent_at AS email_sent_at
     FROM notification_recipients
     JOIN notifications ON notifications.id = notification_recipients.notification_id
     LEFT JOIN notification_email_deliveries
       ON notification_email_deliveries.notification_id = notifications.id
      AND notification_email_deliveries.user_id = notification_recipients.user_id
     WHERE ${filters.join(" AND ")}
     ORDER BY notifications.created_at DESC, notifications.id DESC
     LIMIT ?`,
    params
  );
  const notifications = rows.map(mapNotificationRow).filter(function (notification) {
    return notificationAccessibleToUser(user, notification) && notificationMatchesStoreFilter(notification, storeId);
  }).slice(0, limit);
  return {
    notifications,
    unreadCount: await getUnreadNotificationCount(user, { skipSync: true })
  };
}

function listNotificationModules() {
  return {
    modules: NOTIFICATION_MODULES.map(function (module) {
      return {
        key: module.key,
        preferenceKey: module.preferenceKey || module.key,
        label: module.label
      };
    })
  };
}

function firstText() {
  for (let index = 0; index < arguments.length; index += 1) {
    const text = String(arguments[index] || "").trim();
    if (text) return text;
  }
  return "";
}

function countLabel(count, singular, plural) {
  const number = Number(count || 0);
  return number + " " + (number === 1 ? singular : plural);
}

function titleRole(value) {
  const role = firstText(value).toLowerCase();
  return role ? role.charAt(0).toUpperCase() + role.slice(1) : "";
}

function currencyLabel(value) {
  const number = Number(value || 0);
  return "PHP " + number.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

async function insertStoreNotification(payload, storeIds, moduleName, legacyField) {
  const recipients = await notificationRecipientsForStores(storeIds, moduleName, legacyField);
  if (!recipients.length) return null;
  const filteredRecipients = await filterRecipientsByModulePreference(recipients, moduleName);
  if (!filteredRecipients.length) return null;
  return insertNotification(Object.assign({ module: moduleName }, payload || {}), filteredRecipients);
}

async function notifyStockAdjustmentSaved(result, user) {
  const items = Array.isArray(result && result.items) ? result.items : [];
  const storeIds = Array.from(new Set(items.reduce(function (ids, item) {
    return ids.concat(item && item.storeIds || []);
  }, []).map(Number).filter(function (id) {
    return Number.isInteger(id) && id > 0;
  })));
  const reference = firstText(result && result.reference, result && result.id);
  if (!reference || !storeIds.length) return null;
  return insertStoreNotification({
    type: "inventory.stock_adjustment",
    severity: "info",
    title: "Stock adjustment saved",
    message: reference + " updated " + countLabel(items.length, "item", "items") + " across " + countLabel(storeIds.length, "branch", "branches") + ".",
    sourceType: "stock_adjustment",
    sourceId: reference,
    storeId: storeIds.length === 1 ? storeIds[0] : null,
    dedupeKey: "inventory.stock_adjustment:" + reference,
    metadata: {
      reference,
      itemCount: items.length,
      storeIds,
      actorId: userId(user)
    }
  }, storeIds, "inventory");
}

async function notifyPurchaseOrderCreated(order, user) {
  const storeId = Number(order && (order.storeId || order.store_id) || 0);
  const orderNumber = firstText(order && order.orderNumber, order && order.order_number, order && order.id);
  if (!storeId || !orderNumber) return null;
  const status = String(order.status || "").toLowerCase();
  return insertStoreNotification({
    type: "purchase_order.created",
    severity: status === "draft" ? "info" : "success",
    title: status === "draft" ? "Purchase order draft saved" : "Purchase order created",
    message: orderNumber + " for " + firstText(order && order.supplierName, "supplier") + " was " + (status === "draft" ? "saved as draft" : "created") + ".",
    sourceType: "purchase_order",
    sourceId: String(order.id || orderNumber),
    storeId,
    storeName: firstText(order && order.storeName, order && order.store_name),
    dedupeKey: "purchase_order.created:" + String(order.id || orderNumber),
    metadata: {
      orderId: Number(order.id || 0) || null,
      orderNumber,
      supplierName: firstText(order && order.supplierName),
      status,
      totalAmount: Number(order && order.totalAmount || 0),
      itemCount: Number(order && order.itemCount || 0),
      createdByUserId: Number(order && order.createdByUserId || userId(user) || 0) || null,
      createdByName: firstText(order && order.createdByName, user && (user.fullName || user.full_name || user.name || user.username), "Unknown"),
      createdByRole: firstText(order && order.createdByRole, titleRole(user && user.role)),
      createdByEmail: firstText(order && order.createdByEmail, user && user.email),
      createdByBranchId: Number(order && order.createdByBranchId || user && (user.activeBranchId || user.active_branch_id || user.branchId || user.branch_id || user.storeId || user.store_id) || storeId || 0) || null,
      createdByBranchName: firstText(order && order.createdByBranchName, user && (user.activeBranchName || user.active_branch_name || user.branchName || user.branch_name || user.storeName || user.store_name), order && (order.storeName || order.store_name)),
      actorId: userId(user)
    }
  }, [storeId], "purchase_orders");
}

async function notifyPurchaseOrderReceived(order, user) {
  const storeId = Number(order && (order.storeId || order.store_id) || 0);
  const orderNumber = firstText(order && order.orderNumber, order && order.order_number, order && order.id);
  if (!storeId || !orderNumber) return null;
  const totalReceived = Number(order && order.totalReceived || 0);
  const totalQuantity = Number(order && order.totalQuantity || 0);
  const status = firstText(order && order.status);
  return insertStoreNotification({
    type: "purchase_order.received",
    severity: status === "received" ? "success" : "info",
    title: status === "received" ? "Purchase order received" : "Purchase order partially received",
    message: orderNumber + " received " + totalReceived + " of " + totalQuantity + " items.",
    sourceType: "purchase_order",
    sourceId: String(order.id || orderNumber),
    storeId,
    storeName: firstText(order && order.storeName, order && order.store_name),
    dedupeKey: ["purchase_order.received", order.id || orderNumber, totalReceived, status].join(":"),
    metadata: {
      orderId: Number(order.id || 0) || null,
      orderNumber,
      status,
      totalReceived,
      totalQuantity,
      actorId: userId(user)
    }
  }, [storeId], "purchase_orders");
}

async function notifyTransferOrderSaved(result, user) {
  const order = result && (result.transferOrder || result.transfer_order) || result || {};
  const sourceStoreId = Number(order.sourceStoreId || order.source_store_id || 0);
  const destinationStoreId = Number(order.destinationStoreId || order.destination_store_id || 0);
  const orderNumber = firstText(order.orderNumber, order.order_number, order.id);
  if (!orderNumber || !sourceStoreId || !destinationStoreId) return null;
  const status = firstText(order.status);
  return insertStoreNotification({
    type: "transfer.created",
    severity: status === "draft" ? "info" : "success",
    title: status === "draft" ? "Transfer draft saved" : "Transfer created",
    message: orderNumber + " from " + firstText(order.sourceStore, "source branch") + " to " + firstText(order.destinationStore, "destination branch") + ".",
    sourceType: "transfer_order",
    sourceId: String(order.id || orderNumber),
    storeId: destinationStoreId,
    storeName: firstText(order.destinationStore),
    dedupeKey: "transfer.created:" + String(order.id || orderNumber),
    metadata: {
      orderId: Number(order.id || 0) || null,
      orderNumber,
      status,
      sourceStoreId,
      destinationStoreId,
      itemCount: Array.isArray(order.items) ? order.items.length : 0,
      actorId: userId(user)
    }
  }, [sourceStoreId, destinationStoreId], "transfers");
}

async function notifyTransferOrderStatusChanged(order, user) {
  const sourceStoreId = Number(order && (order.sourceStoreId || order.source_store_id) || 0);
  const destinationStoreId = Number(order && (order.destinationStoreId || order.destination_store_id) || 0);
  const orderNumber = firstText(order && order.orderNumber, order && order.order_number, order && order.id);
  const status = firstText(order && order.status);
  if (!orderNumber || !status || !sourceStoreId || !destinationStoreId) return null;
  const statusText = firstText(order.statusLabel, order.status_label, status);
  return insertStoreNotification({
    type: "transfer.status_changed",
    severity: ["completed", "received", "resolved"].includes(status)
      ? "success"
      : (["cancelled", "rejected", "completed_with_issues"].includes(status) ? "warning" : "info"),
    title: "Transfer " + statusText,
    message: orderNumber + " is now " + statusText + ".",
    sourceType: "transfer_order",
    sourceId: String(order.id || orderNumber),
    storeId: destinationStoreId,
    storeName: firstText(order.destinationStore, order.destination_store_name),
    dedupeKey: [
      "transfer.status_changed",
      order.id || orderNumber,
      status,
      order.receivedQuantity || order.received_quantity || "",
      order.damagedQuantity || order.damaged_quantity || "",
      order.missingQuantity || order.missing_quantity || ""
    ].join(":"),
    metadata: {
      orderId: Number(order.id || 0) || null,
      orderNumber,
      status,
      statusLabel: statusText,
      sourceStoreId,
      destinationStoreId,
      receivedNow: Number(order.receivedNow || order.received_now || 0),
      receivedQuantity: Number(order.receivedQuantity || order.received_quantity || 0),
      damagedQuantity: Number(order.damagedQuantity || order.damaged_quantity || 0),
      missingQuantity: Number(order.missingQuantity || order.missing_quantity || 0),
      totalQuantity: Number(order.totalQuantity || order.total_quantity || 0),
      actorId: userId(user)
    }
  }, [sourceStoreId, destinationStoreId], "transfers");
}

async function notifySaleCompleted(result, user) {
  const sale = result && result.sale || result || {};
  const storeId = Number(sale.storeId || sale.store_id || sale.branchId || sale.branch_id || 0);
  const reference = firstText(sale.referenceNumber, sale.reference_number, sale.id);
  if (!storeId || !reference) return null;
  return insertStoreNotification({
    type: "sales.completed",
    severity: "success",
    title: "Sale completed",
    message: reference + " completed for " + currencyLabel(sale.totalAmount || sale.total_amount) + ".",
    sourceType: "cashier_transaction",
    sourceId: String(sale.id || reference),
    storeId,
    storeName: firstText(sale.storeName, sale.store_name, sale.branchName, sale.branch_name),
    dedupeKey: "sales.completed:" + String(sale.id || reference),
    metadata: {
      saleId: Number(sale.id || 0) || null,
      referenceNumber: reference,
      totalAmount: Number(sale.totalAmount || sale.total_amount || 0),
      paymentMethod: firstText(sale.paymentMethod, sale.payment_method),
      actorId: userId(user)
    }
  }, [storeId], "sales");
}

async function notifySaleVoided(result, user) {
  const sale = result && result.sale || result || {};
  const storeId = Number(sale.storeId || sale.store_id || sale.branchId || sale.branch_id || 0);
  const reference = firstText(sale.referenceNumber, sale.reference_number, sale.id);
  if (!storeId || !reference) return null;
  return insertStoreNotification({
    type: "sales.voided",
    severity: "warning",
    title: "Sale voided",
    message: reference + " was voided and inventory was restored.",
    sourceType: "cashier_transaction",
    sourceId: String(sale.id || reference),
    storeId,
    storeName: firstText(sale.storeName, sale.store_name, sale.branchName, sale.branch_name),
    dedupeKey: "sales.voided:" + String(sale.id || reference),
    metadata: {
      saleId: Number(sale.id || 0) || null,
      referenceNumber: reference,
      actorId: userId(user)
    }
  }, [storeId], "sales");
}

async function notifySaleReturned(result, user) {
  const sale = result && result.sale || result || {};
  const storeId = Number(sale.storeId || sale.store_id || sale.branchId || sale.branch_id || 0);
  const reference = firstText(sale.referenceNumber, sale.reference_number, sale.id);
  const status = firstText(sale.status);
  const refundReference = firstText(sale.refundReference, sale.refund_reference);
  const refundAmount = Number(sale.refundAmount || sale.refund_amount || 0);
  if (!storeId || !reference) return null;
  return insertStoreNotification({
    type: "sales.returned",
    severity: "info",
    title: status === "Refunded" ? "Sale refunded" : "Sale partially refunded",
    message: reference + " status changed to " + (status || "refunded") + ".",
    sourceType: "cashier_transaction",
    sourceId: String(sale.id || reference),
    storeId,
    storeName: firstText(sale.storeName, sale.store_name, sale.branchName, sale.branch_name),
    dedupeKey: ["sales.returned", sale.id || reference, refundReference || status].join(":"),
    metadata: {
      saleId: Number(sale.id || 0) || null,
      referenceNumber: reference,
      status,
      refundReference: refundReference || null,
      refundAmount: Number.isFinite(refundAmount) && refundAmount > 0 ? refundAmount : null,
      actorId: userId(user)
    }
  }, [storeId], "sales");
}

async function notifyLoyaltyRewardRedeemed(result, user) {
  const storeId = Number(result && (result.storeId || result.store_id || result.branchId || result.branch_id) || 0);
  const reference = firstText(result && result.referenceId, result && result.reference_id, result && result.redeemedItem && result.redeemedItem.id);
  if (!storeId || !reference) return null;
  const item = result.redeemedItem || result.redeemed_item || {};
  return insertStoreNotification({
    type: "loyalty.reward_redeemed",
    severity: "info",
    title: "Reward redeemed",
    message: firstText(item.itemName, item.item_name, "Reward") + " was redeemed for " + Number(result.pointsUsed || result.points_used || 0) + " points.",
    sourceType: "redeem_item",
    sourceId: String(reference),
    storeId,
    storeName: firstText(result.storeName, result.store_name, result.branchName, result.branch_name),
    dedupeKey: ["loyalty.reward_redeemed", reference, userId(user), Date.now()].join(":"),
    metadata: {
      referenceId: reference,
      pointsUsed: Number(result.pointsUsed || result.points_used || 0),
      customerUserId: userId(user)
    }
  }, [storeId], "loyalty");
}

async function notifyLoyaltyPointsAdjusted(result, user) {
  const adjustment = result && result.adjustment || result || {};
  const storeId = Number(adjustment.storeId || adjustment.store_id || adjustment.branchId || adjustment.branch_id || 0);
  const reference = firstText(adjustment.referenceId, adjustment.reference_id, adjustment.id);
  if (!storeId || !reference) return null;
  const delta = Number(adjustment.adjustmentDelta || adjustment.adjustment_delta || 0);
  const customer = adjustment.customer || {};
  return insertStoreNotification({
    type: "loyalty.points_adjusted",
    severity: delta < 0 ? "warning" : "info",
    title: "Loyalty points adjusted",
    message: firstText(customer.fullName, customer.full_name, customer.customerId, customer.customer_id, "Customer") + " had " + Math.abs(delta) + " points " + (delta < 0 ? "deducted" : "added") + ".",
    sourceType: "loyalty_adjustment",
    sourceId: String(reference),
    storeId,
    storeName: firstText(adjustment.storeName, adjustment.store_name, adjustment.branchName, adjustment.branch_name),
    dedupeKey: "loyalty.points_adjusted:" + String(reference),
    metadata: {
      adjustmentId: Number(adjustment.id || 0) || null,
      referenceId: reference,
      adjustmentDelta: delta,
      reason: firstText(adjustment.reason),
      actorId: userId(user)
    }
  }, [storeId], "loyalty");
}

async function notifySystemError(error, req) {
  const status = Number(error && error.status || 500);
  if (status < 500) return null;
  let recipients = await notificationRecipientsForSystem();
  recipients = await filterRecipientsByModulePreference(recipients, "system");
  if (!recipients.length) return null;
  const method = firstText(req && req.method, "REQUEST").toUpperCase();
  const path = firstText(req && (req.originalUrl || req.url), "unknown route");
  const errorName = firstText(error && error.name, "Server Error");
  const errorMessage = firstText(error && (error.publicMessage || error.message), "Server error.");
  return insertNotification({
    type: SYSTEM_ERROR_TYPE,
    severity: "danger",
    module: "system",
    title: "System error",
    message: "A system error occurred while processing " + method + " " + path + ".",
    sourceType: "system_error",
    sourceId: new Date().toISOString(),
    metadata: {
      method,
      path,
      status,
      errorName,
      errorMessage,
      actorId: userId(req && req.user)
    }
  }, recipients);
}

async function getUnreadNotificationCount(user, options) {
  const id = userId(user);
  if (!id) return 0;
  if (!options || !options.skipSync) {
    try { await syncLowStockNotifications(); } catch (_) {}
  }
  if (noStoreAccess(user)) return 0;
  const [rows] = await pool.execute(
    `SELECT notifications.*, notification_recipients.read_at
     FROM notification_recipients
     JOIN notifications ON notifications.id = notification_recipients.notification_id
     WHERE notification_recipients.user_id = ? AND notification_recipients.read_at IS NULL`,
    [id]
  );
  return rows.map(mapNotificationRow).filter(function (notification) {
    return notificationAccessibleToUser(user, notification);
  }).length;
}

async function markNotificationRead(notificationId, user) {
  const id = userId(user);
  const notification = Number(notificationId || 0);
  if (!id || !Number.isInteger(notification) || notification <= 0) throw httpError(400, "Valid notification is required.");
  await ensureNotificationTables();
  const [notificationRows] = await pool.execute(
    `SELECT notifications.*, notification_recipients.read_at
     FROM notification_recipients
     JOIN notifications ON notifications.id = notification_recipients.notification_id
     WHERE notification_recipients.notification_id = ? AND notification_recipients.user_id = ?
     LIMIT 1`,
    [notification, id]
  );
  if (!notificationRows[0]) throw httpError(404, "Notification not found.");
  if (!notificationAccessibleToUser(user, mapNotificationRow(notificationRows[0]))) throw httpError(404, "Notification not found.");
  const [result] = await pool.execute(
    `UPDATE notification_recipients
     SET read_at = COALESCE(read_at, CURRENT_TIMESTAMP)
     WHERE notification_id = ? AND user_id = ?`,
    [notification, id]
  );
  if (!result.affectedRows) throw httpError(404, "Notification not found.");
  const unreadCount = await getUnreadNotificationCount(user, { skipSync: true });
  emitUnreadCount(user, unreadCount);
  return { message: "Notification marked as read.", unreadCount };
}

async function markAllNotificationsRead(user) {
  const id = userId(user);
  if (!id) throw httpError(400, "Valid user is required.");
  await ensureNotificationTables();
  if (noStoreAccess(user)) {
    emitUnreadCount(user, 0);
    return { message: "Notifications marked as read.", unreadCount: 0 };
  }
  if (isRestrictedUser(user)) {
    const [rows] = await pool.execute(
      `SELECT notifications.*, notification_recipients.read_at
       FROM notification_recipients
       JOIN notifications ON notifications.id = notification_recipients.notification_id
       WHERE notification_recipients.user_id = ? AND notification_recipients.read_at IS NULL`,
      [id]
    );
    const ids = rows.map(mapNotificationRow).filter(function (notification) {
      return notificationAccessibleToUser(user, notification);
    }).map(function (notification) {
      return notification.id;
    });
    if (ids.length) {
      await pool.query(
        `UPDATE notification_recipients
         SET read_at = COALESCE(read_at, CURRENT_TIMESTAMP)
         WHERE user_id = ? AND notification_id IN (?) AND read_at IS NULL`,
        [id, ids]
      );
    }
    emitUnreadCount(user, 0);
    return { message: "Notifications marked as read.", unreadCount: 0 };
  }
  await pool.execute(
    `UPDATE notification_recipients
     SET read_at = COALESCE(read_at, CURRENT_TIMESTAMP)
     WHERE user_id = ? AND read_at IS NULL`,
    [id]
  );
  emitUnreadCount(user, 0);
  return { message: "Notifications marked as read.", unreadCount: 0 };
}

module.exports = {
  DEFAULT_NOTIFICATION_MODULE_SETTINGS,
  EMAIL_NOTIFICATION_TYPES,
  createInventoryBadgeNotification,
  ensureNotificationTables,
  getInventoryBadgeCounts,
  getUnreadNotificationCount,
  getNotificationEmailPreferences,
  getUserNotificationModulePreferences,
  insertNotification,
  listNotificationModules,
  listNotifications,
  markAllNotificationsRead,
  markInventoryTabNotificationsRead,
  markNotificationRead,
  notificationEnabledForStore,
  notificationModuleSettings,
  notifyLoyaltyPointsAdjusted,
  notifyLoyaltyRewardRedeemed,
  notifyPurchaseOrderCreated,
  notifyPurchaseOrderReceived,
  notifySaleCompleted,
  notifySaleReturned,
  notifySaleVoided,
  notifyStockAdjustmentSaved,
  notifySystemError,
  notifyTransferOrderSaved,
  notifyTransferOrderStatusChanged,
  queueNotification,
  retryExistingNotificationEmailDelivery,
  saveNotificationEmailPreferences,
  saveUserNotificationModulePreferences,
  sendNotificationEmailNow,
  subscribeToNotificationEvents,
  syncLowStockNotifications
};
