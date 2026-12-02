const pool = require("../config/database");
const {
  createInventoryBadgeNotification,
  ensureNotificationTables,
  getInventoryBadgeCounts,
  markInventoryTabNotificationsRead
} = require("./notificationService");
const {
  ensureInventoryCountTables,
  ensurePurchaseOrderTables,
  ensureTransferOrderTables,
  ensureProductStoreAvailability
} = require("./databaseSchemaService");
const { ensureTransferRequestTables } = require("./transferRequestService");
const { getStoreConfiguration } = require("./storeConfigurationService");
const { listDamageAlerts, listMissingAlerts } = require("./inventoryAlertService");
const { listInventoryExpiryBatches } = require("./inventoryBatchService");
const { createAsyncRefreshGate } = require("../utils/asyncRefreshGate");

const TAB_TYPES = ["purchase_orders", "transfer_requests", "transfer_items", "inventory_counts", "inventory_alerts"];
const INVENTORY_NOTIFICATION_SYNC_TTL_MS = 30000;
let ensureTablePromise = null;
let ensureWorkflowTablesPromise = null;

async function ensureWorkflowTables() {
  if (!ensureWorkflowTablesPromise) {
    ensureWorkflowTablesPromise = (async function () {
      await ensureNotificationTables();
      await ensurePurchaseOrderTables();
      await ensureTransferOrderTables();
      await ensureTransferRequestTables();
      await ensureInventoryCountTables();
      await ensureProductStoreAvailability();
    })().catch(function (error) {
      ensureWorkflowTablesPromise = null;
      throw error;
    });
  }
  return ensureWorkflowTablesPromise;
}

async function ensureInventoryNotificationStateTable() {
  if (ensureTablePromise) return ensureTablePromise;
  ensureTablePromise = pool.execute(
    `CREATE TABLE IF NOT EXISTS inventory_notification_states (
      category VARCHAR(40) NOT NULL,
      reference_id VARCHAR(120) NOT NULL,
      phase_key VARCHAR(80) NOT NULL,
      generation INT UNSIGNED NOT NULL DEFAULT 0,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      notification_id INT UNSIGNED DEFAULT NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (category, reference_id),
      INDEX idx_inventory_notification_states_active (category, is_active)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
  ).then(function () {
    ensureTablePromise = null;
  }).catch(function (error) {
    ensureTablePromise = null;
    throw error;
  });
  return ensureTablePromise;
}

async function eligibleInventoryAlerts() {
  const [inventoryDateRows] = await pool.execute("SELECT DATE_FORMAT(CURRENT_DATE, '%Y-%m-%d') AS today");
  const today = String(inventoryDateRows[0] && inventoryDateRows[0].today || "");
  const settingsResult = await getStoreConfiguration("settings", null);
  const configuredMonths = Number(settingsResult && settingsResult.settings && settingsResult.settings.nearExpiryAlertMonths);
  const alertWindowMonths = Number.isInteger(configuredMonths) && configuredMonths >= 3 && configuredMonths <= 6
    ? configuredMonths
    : 3;
  const cutoffDate = addMonthsClamped(today, alertWindowMonths);
  const inventoryBatches = await listInventoryExpiryBatches(null);
  const activeInventoryAlerts = inventoryBatches.reduce(function (records, row) {
    if (row.stockCondition === "damaged") return records;
    const expirationDate = String(row.expirationDate || "");
    const phase = expirationDate < today || row.stockCondition === "expired"
      ? "expired"
      : expirationDate <= cutoffDate
        ? "near_expiry"
        : "";
    if (!phase) return records;
    const productName = String(row.productName || "Unnamed product");
    const storeName = String(row.storeName || "Branch");
    const message = phase === "expired"
      ? "Expired product " + productName + " at " + storeName + " (expiration date " + expirationDate + "). Remove it from sale and address it."
      : "Near-expiry product " + productName + " at " + storeName + " expires on " + expirationDate + ".";
    records.push({
      id: "batch:" + row.batchId,
      phase,
      stores: [row.storeId],
      message
    });
    return records;
  }, []);
  const damageAlerts = await listDamageAlerts(null);
  damageAlerts.forEach(function (alert) {
    activeInventoryAlerts.push({
      id: alert.id,
      phase: "damage",
      stores: [alert.storeId],
      message: alert.message
    });
  });
  const missingAlerts = await listMissingAlerts(null);
  missingAlerts.forEach(function (alert) {
    const amount = Number(alert.estimatedValue || 0).toFixed(2);
    activeInventoryAlerts.push({
      id: alert.id,
      phase: "missing_report",
      stores: [alert.storeId],
      message: alert.sourceLabel + " " + alert.orderNumber + " reported " + alert.quantity + " " +
        String(alert.stockUnit || "pcs") + " missing for " + alert.productName +
        " at " + alert.storeName + ". " + alert.valueDescription + ": PHP " + amount + "."
    });
  });
  return activeInventoryAlerts;
}

async function eligibleInventoryNotifications() {
  const activeInventoryAlerts = await eligibleInventoryAlerts();
  const [purchaseOrders] = await pool.execute(
    `SELECT purchase_orders.id, purchase_orders.order_number, purchase_orders.store_id,
            purchase_orders.store_name, purchase_orders.status,
            COALESCE(SUM(purchase_order_items.quantity), 0) AS total_quantity,
            COALESCE(SUM(purchase_order_items.received_quantity), 0) AS received_quantity
     FROM purchase_orders
     JOIN purchase_order_items ON purchase_order_items.purchase_order_id = purchase_orders.id
     WHERE purchase_orders.status IN ('created', 'partially_received')
     GROUP BY purchase_orders.id
     HAVING total_quantity > received_quantity`
  );
  const [transferRequests] = await pool.execute(
    `SELECT id, request_number, source_store_id, requesting_store_id
     FROM transfer_requests
     WHERE LOWER(status) = 'pending'`
  );
  const [transferItems] = await pool.execute(
    `SELECT transfer_orders.id, transfer_orders.order_number,
            transfer_orders.source_store_id, transfer_orders.destination_store_id,
            transfer_orders.status,
            COALESCE(SUM(transfer_order_items.quantity), 0) AS total_quantity,
            COALESCE(SUM(transfer_order_items.received_quantity
              + transfer_order_items.damaged_quantity
              + transfer_order_items.missing_quantity), 0) AS accounted_quantity,
            COALESCE(MAX(pending_issues.pending_count), 0) AS pending_issue_count
     FROM transfer_orders
     LEFT JOIN transfer_order_items ON transfer_order_items.transfer_order_id = transfer_orders.id
     LEFT JOIN (
       SELECT transfer_receiving_inspections.transfer_order_id, COUNT(*) AS pending_count
       FROM transfer_receiving_inspections
       JOIN transfer_receiving_inspection_items
         ON transfer_receiving_inspection_items.inspection_id = transfer_receiving_inspections.id
       WHERE transfer_receiving_inspection_items.resolution_status = 'pending'
       GROUP BY transfer_receiving_inspections.transfer_order_id
     ) AS pending_issues ON pending_issues.transfer_order_id = transfer_orders.id
     GROUP BY transfer_orders.id
     HAVING pending_issue_count > 0
       OR transfer_orders.status = 'completed_with_issues'
       OR transfer_orders.status IN ('created', 'pending_approval')
       OR (
         transfer_orders.status IN ('approved', 'partially_received')
         AND total_quantity > accounted_quantity
       )`
  );
  const [inventoryCounts] = await pool.execute(
    `SELECT id, count_number, store_id
     FROM inventory_counts
     WHERE status = 'In Progress'`
  );

  return {
    purchase_orders: purchaseOrders.map(function (row) {
      return {
        id: row.id,
        phase: "pending_receiving",
        stores: [row.store_id],
        message: "Purchase order " + row.order_number + " has items waiting to be received."
      };
    }),
    transfer_requests: transferRequests.map(function (row) {
      return {
        id: row.id,
        phase: "pending_approval",
        stores: [row.source_store_id, row.requesting_store_id],
        message: "Transfer request " + (row.request_number || row.id) + " is pending approval."
      };
    }),
    transfer_items: transferItems.map(function (row) {
      const status = String(row.status || "").toLowerCase();
      const phase = Number(row.pending_issue_count || 0) > 0 || status === "completed_with_issues"
        ? "issue"
        : ["created", "pending_approval"].includes(status)
          ? "pending_dispatch"
          : "pending_receiving";
      const message = phase === "issue"
        ? "Transfer " + row.order_number + " has an unresolved receiving issue."
        : phase === "pending_dispatch"
          ? "Transfer " + row.order_number + " is pending dispatch."
          : "Transfer " + row.order_number + " is awaiting receiving.";
      return {
        id: row.id,
        phase,
        stores: [row.source_store_id, row.destination_store_id],
        message
      };
    }),
    inventory_counts: inventoryCounts.map(function (row) {
      return {
        id: row.id,
        phase: "in_progress",
        stores: [row.store_id],
        message: "Inventory count " + row.count_number + " is in progress."
      };
    }),
    inventory_alerts: activeInventoryAlerts
  };
}

function addMonthsClamped(dateString, months) {
  const parts = dateString.split("-").map(Number);
  const targetMonth = parts[1] - 1 + months;
  const targetYear = parts[0] + Math.floor(targetMonth / 12);
  const normalizedMonth = ((targetMonth % 12) + 12) % 12;
  const lastDayOfMonth = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate();
  const day = Math.min(parts[2], lastDayOfMonth);
  return [
    targetYear,
    String(normalizedMonth + 1).padStart(2, "0"),
    String(day).padStart(2, "0")
  ].join("-");
}

async function syncCategory(category, records) {
  const [stateRows] = await pool.execute(
    "SELECT reference_id, phase_key, generation, is_active FROM inventory_notification_states WHERE category = ?",
    [category]
  );
  const states = new Map(stateRows.map(function (row) {
    return [String(row.reference_id), row];
  }));
  const activeIds = new Set();

  for (const record of records) {
    const referenceId = String(record.id);
    activeIds.add(referenceId);
    const previous = states.get(referenceId);
    if (previous && Number(previous.is_active) === 1 && previous.phase_key === record.phase) continue;

    const generation = Number(previous && previous.generation || 0) + 1;
    const notificationId = await createInventoryBadgeNotification(
      category,
      referenceId,
      record.message,
      record.stores,
      generation
    );
    if (!notificationId) continue;
    await pool.execute(
      `INSERT INTO inventory_notification_states
         (category, reference_id, phase_key, generation, is_active, notification_id)
       VALUES (?, ?, ?, ?, 1, ?)
       ON DUPLICATE KEY UPDATE phase_key = VALUES(phase_key),
         generation = VALUES(generation), is_active = 1, notification_id = VALUES(notification_id)`,
      [category, referenceId, record.phase, generation, notificationId]
    );
  }

  for (const row of stateRows) {
    const referenceId = String(row.reference_id);
    if (Number(row.is_active) === 1 && !activeIds.has(referenceId)) {
      await pool.execute(
        "UPDATE inventory_notification_states SET is_active = 0 WHERE category = ? AND reference_id = ? AND is_active = 1",
        [category, referenceId]
      );
    }
  }
}

async function synchronizeInventoryNotifications() {
  await ensureWorkflowTables();
  await ensureInventoryNotificationStateTable();
  const categories = await eligibleInventoryNotifications();
  for (const type of TAB_TYPES) {
    await syncCategory(type, categories[type]);
  }
}

const refreshInventoryNotifications = createAsyncRefreshGate(
  synchronizeInventoryNotifications,
  INVENTORY_NOTIFICATION_SYNC_TTL_MS
);

async function synchronizeInventoryAlertNotifications() {
  await ensureWorkflowTables();
  await ensureInventoryNotificationStateTable();
  await syncCategory("inventory_alerts", await eligibleInventoryAlerts());
}

const refreshInventoryAlertNotifications = createAsyncRefreshGate(
  synchronizeInventoryAlertNotifications,
  INVENTORY_NOTIFICATION_SYNC_TTL_MS
);

async function getInventoryNotificationCounts(user) {
  refreshInventoryNotifications(false).catch(function (error) {
    console.error("[inventory-notifications] Unable to refresh workflow notifications.", error);
  });
  return { counts: await getInventoryBadgeCounts(user) };
}

async function refreshInventoryNotificationCounts(user) {
  await refreshInventoryNotifications(true);
  return { counts: await getInventoryBadgeCounts(user) };
}

async function markInventoryNotificationsForTabRead(type, user) {
  await refreshInventoryNotificationCounts(user);
  return markInventoryTabNotificationsRead(type, user);
}

module.exports = {
  getInventoryNotificationCounts,
  markInventoryNotificationsForTabRead,
  refreshInventoryAlertNotifications: function () {
    return refreshInventoryAlertNotifications(false);
  },
  refreshInventoryNotificationCounts
};
