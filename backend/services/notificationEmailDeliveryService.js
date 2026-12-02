const crypto = require("crypto");
const pool = require("../config/database");
const env = require("../config/env");
const { ensureNotificationTables } = require("./databaseSchemaService");
const { sendNotificationEmail } = require("./emailService");

const DELIVERY_STATUSES = new Set(["pending", "processing", "retry_scheduled", "sent", "failed"]);
const workerInstanceId = [process.pid, crypto.randomBytes(6).toString("hex")].join("-");
let workerTimer = null;
let initialWorkerTimer = null;
let workerRunning = false;
let workerRunPromise = null;

function positiveInteger(value, fallback) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : fallback;
}

function deliveryConfiguration() {
  const settings = env.notificationEmailDelivery || {};
  const baseDelayMs = positiveInteger(settings.baseDelayMs, 30000);
  return {
    maxAttempts: Math.min(8, positiveInteger(settings.maxAttempts, 8)),
    baseDelayMs,
    maxDelayMs: Math.max(baseDelayMs, positiveInteger(settings.maxDelayMs, 3600000)),
    workerIntervalMs: positiveInteger(settings.workerIntervalMs, 15000),
    batchSize: Math.min(1000, positiveInteger(settings.batchSize, 100)),
    concurrency: Math.min(50, positiveInteger(settings.concurrency, 5)),
    lockTimeoutMs: positiveInteger(settings.lockTimeoutMs, 300000)
  };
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

function retryDelayMs(attemptCount, settings) {
  const config = settings || deliveryConfiguration();
  const attempt = Math.max(1, positiveInteger(attemptCount, 1));
  return Math.min(config.maxDelayMs, config.baseDelayMs * Math.pow(2, attempt - 1));
}

function stableMessageId(notificationId, userId, notificationKey) {
  const safeKey = String(notificationKey || "notification").replace(/[^a-z0-9_.-]+/gi, "-").slice(0, 60);
  return "<notification-" + Number(notificationId) + "-user-" + Number(userId) + "-" + safeKey + "@notifications.sakamotoconvenience.me>";
}

function parseJsonObject(value) {
  if (!value) return {};
  if (typeof value === "object" && !Buffer.isBuffer(value) && !Array.isArray(value)) return value;
  const text = Buffer.isBuffer(value) ? value.toString("utf8") : String(value);
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch (_) {
    return {};
  }
}

function cleanErrorMessage(error) {
  return String(error && error.message || "Notification email delivery failed.").slice(0, 2000);
}

function cleanErrorCode(error) {
  return String(error && error.code || "EMAIL_DELIVERY_FAILED").slice(0, 100);
}

function modulePreferenceKeysForEmail(notificationKey) {
  const key = String(notificationKey || "").trim();
  const moduleKeys = {
    low_stock: ["inventory", "lowStockAlerts"],
    out_of_stock: ["inventory", "lowStockAlerts"],
    sale_voided: ["sales"],
    sale_refunded: ["sales"],
    transfer_rejected: ["transfers"],
    transfer_created: ["transfers"],
    transfer_completed: ["transfers"],
    system_error: ["system"],
    purchase_order_created: ["purchaseOrders"],
    purchase_order_received: ["purchaseOrders"],
    stock_adjustment: ["inventory"],
    loyalty_reward_redeemed: ["loyalty"],
    loyalty_points_adjusted: ["loyalty"]
  };
  return moduleKeys[key] || [];
}

async function emailDeliveryPreferencesEnabled(userId, notificationKey) {
  const id = positiveInteger(userId, 0);
  if (!id) return false;
  const [rows] = await pool.execute(
    `SELECT module_key, enabled
     FROM user_notification_module_preferences
     WHERE user_id = ?`,
    [id]
  );
  const enabled = rows.reduce(function (result, row) {
    result[String(row.module_key || "")] = Number(row.enabled) === 1;
    return result;
  }, {});
  return enabled.emailNotifications === true && modulePreferenceKeysForEmail(notificationKey).every(function (key) {
    return enabled[key] === true;
  });
}

async function runWithConcurrency(values, limit, task, onError) {
  const source = Array.isArray(values) ? values : [];
  if (!source.length) return [];
  const results = new Array(source.length);
  let cursor = 0;
  const workerCount = Math.min(source.length, Math.max(1, positiveInteger(limit, 1)));
  async function consume() {
    while (cursor < source.length) {
      const index = cursor;
      cursor += 1;
      try {
        results[index] = await task(source[index], index);
      } catch (error) {
        results[index] = null;
        if (typeof onError === "function") await onError(error, source[index], index);
      }
    }
  }
  await Promise.all(Array.from({ length: workerCount }, consume));
  return results;
}

function logDelivery(event, details) {
  if (process.env.NODE_ENV === "test") return;
  console.log("[notification-email-delivery] " + event, details || {});
}

async function enqueueNotificationEmailDeliveries(input) {
  const source = input || {};
  const notificationId = positiveInteger(source.notificationId, 0);
  const notificationKey = String(source.notificationKey || "").trim();
  const recipientMap = new Map();
  (Array.isArray(source.recipients) ? source.recipients : []).forEach(function (recipient) {
    const userId = positiveInteger(recipient && recipient.id, 0);
    const email = String(recipient && recipient.email || "").trim();
    if (!userId || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return;
    recipientMap.set(userId, Object.assign({}, recipient, { id: userId, email }));
  });
  const recipients = Array.from(recipientMap.values());
  if (!notificationId || !notificationKey || !recipients.length) return [];

  await ensureNotificationTables();
  const config = deliveryConfiguration();
  const userIds = recipients.map(function (recipient) { return recipient.id; });
  if (!userIds.length) return [];

  const existingUserIds = new Set();
  for (const userIdChunk of chunks(userIds, 500)) {
    const [existingRows] = await pool.query(
      `SELECT user_id FROM notification_email_deliveries
       WHERE notification_id = ? AND notification_key = ? AND user_id IN (?)`,
      [notificationId, notificationKey, userIdChunk]
    );
    existingRows.forEach(function (row) { existingUserIds.add(Number(row.user_id)); });
  }

  const profileJson = JSON.stringify(source.emailProfile || {});
  const actorJson = source.actor ? JSON.stringify(source.actor) : null;
  for (const recipientChunk of chunks(recipients, 500)) {
    const values = recipientChunk.map(function (recipient) {
      return [
        notificationId,
        recipient.id,
        notificationKey,
        recipient.email,
        String(recipient.name || "").trim() || null,
        String(recipient.role || "").trim() || null,
        profileJson,
        actorJson,
        stableMessageId(notificationId, recipient.id, notificationKey),
        "pending",
        0,
        config.maxAttempts,
        new Date()
      ];
    });
    await pool.query(
      `INSERT IGNORE INTO notification_email_deliveries
         (notification_id, user_id, notification_key, recipient_email, recipient_name, recipient_role,
          email_profile_json, actor_json, message_id, status, attempt_count, max_attempts, next_attempt_at)
       VALUES ?`,
      [values]
    );
  }

  if (source.resetFailed) {
    await pool.query(
      `UPDATE notification_email_deliveries
       SET status = 'pending', attempt_count = 0, max_attempts = ?, next_attempt_at = CURRENT_TIMESTAMP,
           last_error_code = NULL, last_error_message = NULL, locked_at = NULL, locked_by = NULL
       WHERE notification_id = ? AND notification_key = ? AND user_id IN (?) AND status = 'failed'`,
      [config.maxAttempts, notificationId, notificationKey, userIds]
    );
  }

  const rows = [];
  for (const userIdChunk of chunks(userIds, 500)) {
    const [chunkRows] = await pool.query(
      `SELECT * FROM notification_email_deliveries
       WHERE notification_id = ? AND notification_key = ? AND user_id IN (?)
       ORDER BY id ASC`,
      [notificationId, notificationKey, userIdChunk]
    );
    rows.push(...chunkRows);
  }
  rows.sort(function (left, right) { return Number(left.id) - Number(right.id); });
  rows.forEach(function (row) {
    if (existingUserIds.has(Number(row.user_id)) && !source.resetFailed) return;
    logDelivery("pending", {
      deliveryId: Number(row.id),
      notificationId,
      userId: Number(row.user_id),
      status: row.status,
      attemptCount: Number(row.attempt_count || 0),
      maxAttempts: Number(row.max_attempts || config.maxAttempts)
    });
  });
  return rows;
}

async function claimDelivery(deliveryId, claimedBy) {
  const id = positiveInteger(deliveryId, 0);
  if (!id) return null;
  const [result] = await pool.execute(
    `UPDATE notification_email_deliveries
     SET status = 'processing', attempt_count = attempt_count + 1,
         last_attempt_at = CURRENT_TIMESTAMP, locked_at = CURRENT_TIMESTAMP, locked_by = ?
     WHERE id = ?
       AND status IN ('pending', 'retry_scheduled')
       AND next_attempt_at <= CURRENT_TIMESTAMP`,
    [claimedBy, id]
  );
  if (!Number(result && result.affectedRows || 0)) return null;
  const [rows] = await pool.execute(
    "SELECT * FROM notification_email_deliveries WHERE id = ? AND status = 'processing' AND locked_by = ? LIMIT 1",
    [id, claimedBy]
  );
  return rows[0] || null;
}

async function processNotificationEmailDelivery(deliveryId, options) {
  const source = options && options.source || "worker";
  const claimedBy = workerInstanceId + ":" + source + ":" + crypto.randomBytes(3).toString("hex");
  const row = await claimDelivery(deliveryId, claimedBy);
  if (!row) return null;

  const id = Number(row.id);
  const notificationId = Number(row.notification_id);
  const userId = Number(row.user_id);
  const attemptCount = Number(row.attempt_count || 0);
  const maxAttempts = positiveInteger(row.max_attempts, deliveryConfiguration().maxAttempts);
  logDelivery("sending", { deliveryId: id, notificationId, userId, attemptCount, maxAttempts, source });

  try {
    if (!await emailDeliveryPreferencesEnabled(userId, row.notification_key)) {
      await pool.execute(
        `UPDATE notification_email_deliveries
         SET status = 'failed', last_error_code = ?, last_error_message = ?, locked_at = NULL, locked_by = NULL
         WHERE id = ? AND status = 'processing' AND locked_by = ?`,
        ["NOTIFICATION_PREFERENCE_DISABLED", "Recipient notification preferences disabled this email.", id, claimedBy]
      );
      logDelivery("skipped_preference", {
        deliveryId: id,
        notificationId,
        userId,
        notificationKey: row.notification_key
      });
      return { id, status: "failed", attemptCount, reason: "notification_preference_disabled" };
    }
    const emailProfile = Object.assign(parseJsonObject(row.email_profile_json), {
      deliveryMessageId: row.message_id
    });
    const recipient = [{
      id: userId,
      email: row.recipient_email,
      name: row.recipient_name || row.recipient_email,
      role: row.recipient_role || ""
    }];
    const delivery = await sendNotificationEmail(emailProfile, recipient, parseJsonObject(row.actor_json));
    if (!delivery || delivery.ok === false) {
      const skippedError = new Error("Notification email provider did not accept the delivery.");
      skippedError.code = "EMAIL_DELIVERY_NOT_ACCEPTED";
      throw skippedError;
    }
    const [result] = await pool.execute(
      `UPDATE notification_email_deliveries
       SET status = 'sent', sent_at = CURRENT_TIMESTAMP, provider_message_id = ?,
           last_error_code = NULL, last_error_message = NULL, locked_at = NULL, locked_by = NULL
       WHERE id = ? AND status = 'processing' AND locked_by = ?`,
      [String(delivery.id || "").slice(0, 255) || null, id, claimedBy]
    );
    if (Number(result && result.affectedRows || 0)) {
      logDelivery("sent", {
        deliveryId: id,
        notificationId,
        userId,
        attemptCount,
        providerMessageId: delivery.id || ""
      });
      return { id, status: "sent", attemptCount, providerMessageId: delivery.id || "" };
    }
    return null;
  } catch (error) {
    const finalFailure = attemptCount >= maxAttempts;
    const status = finalFailure ? "failed" : "retry_scheduled";
    const delayMs = finalFailure ? 0 : retryDelayMs(attemptCount);
    const nextAttemptAt = finalFailure ? new Date() : new Date(Date.now() + delayMs);
    await pool.execute(
      `UPDATE notification_email_deliveries
       SET status = ?, next_attempt_at = ?, last_error_code = ?, last_error_message = ?,
           locked_at = NULL, locked_by = NULL
       WHERE id = ? AND status = 'processing' AND locked_by = ?`,
      [status, nextAttemptAt, cleanErrorCode(error), cleanErrorMessage(error), id, claimedBy]
    );
    logDelivery("failed", {
      deliveryId: id,
      notificationId,
      userId,
      attemptCount,
      maxAttempts,
      nextAttemptAt: finalFailure ? null : nextAttemptAt.toISOString(),
      errorCode: cleanErrorCode(error),
      error: cleanErrorMessage(error)
    });
    logDelivery(finalFailure ? "permanently_failed" : "retry_scheduled", {
      deliveryId: id,
      notificationId,
      userId,
      attemptCount,
      maxAttempts,
      nextAttemptAt: finalFailure ? null : nextAttemptAt.toISOString(),
      errorCode: cleanErrorCode(error)
    });
    return { id, status, attemptCount, maxAttempts, nextAttemptAt: finalFailure ? null : nextAttemptAt };
  }
}

async function processNotificationEmailDeliveries(deliveryIds, options) {
  const ids = Array.from(new Set((deliveryIds || []).map(Number).filter(function (id) {
    return Number.isInteger(id) && id > 0;
  })));
  const results = await runWithConcurrency(
    ids,
    deliveryConfiguration().concurrency,
    function (id) { return processNotificationEmailDelivery(id, options); },
    function (error, id) {
      logDelivery("recipient_processing_failed", {
        deliveryId: Number(id),
        errorCode: cleanErrorCode(error),
        error: cleanErrorMessage(error)
      });
    }
  );
  return results.filter(Boolean);
}

async function recoverStaleDeliveryClaims() {
  await ensureNotificationTables();
  const lockSeconds = Math.max(1, Math.ceil(deliveryConfiguration().lockTimeoutMs / 1000));
  const [result] = await pool.execute(
    `UPDATE notification_email_deliveries
     SET status = 'retry_scheduled', next_attempt_at = CURRENT_TIMESTAMP, locked_at = NULL, locked_by = NULL,
         last_error_code = COALESCE(last_error_code, 'STALE_DELIVERY_LOCK'),
         last_error_message = COALESCE(last_error_message, 'Recovered an interrupted email delivery attempt after application restart.')
     WHERE status = 'processing'
       AND locked_at < DATE_SUB(CURRENT_TIMESTAMP, INTERVAL ${lockSeconds} SECOND)`
  );
  const recovered = Number(result && result.affectedRows || 0);
  if (recovered) logDelivery("stale_claims_recovered", { count: recovered });
  return recovered;
}

async function processDueNotificationEmailDeliveries() {
  await recoverStaleDeliveryClaims();
  const batchSize = deliveryConfiguration().batchSize;
  const [rows] = await pool.query(
    `SELECT id FROM notification_email_deliveries
     WHERE status IN ('pending', 'retry_scheduled') AND next_attempt_at <= CURRENT_TIMESTAMP
     ORDER BY next_attempt_at ASC, id ASC
     LIMIT ${batchSize}`
  );
  return processNotificationEmailDeliveries(rows.map(function (row) { return Number(row.id); }), { source: "worker" });
}

function summarizeNotificationEmailDeliveries(rows) {
  const jobs = Array.isArray(rows) ? rows : [];
  if (!jobs.length) return { status: "not_queued", deliveryCount: 0, sentCount: 0 };
  const statuses = jobs.map(function (row) {
    const status = String(row.status || "");
    return DELIVERY_STATUSES.has(status) ? status : "pending";
  });
  const sentCount = statuses.filter(function (status) { return status === "sent"; }).length;
  const failedCount = statuses.filter(function (status) { return status === "failed"; }).length;
  let status = "queued";
  if (sentCount === jobs.length) status = "sent";
  else if (failedCount === jobs.length) status = "failed";
  else if (statuses.some(function (entry) { return entry === "processing"; })) status = "processing";
  else if (statuses.some(function (entry) { return entry === "retry_scheduled"; })) status = "retry_scheduled";
  return { status, deliveryCount: jobs.length, sentCount, failedCount };
}

async function loadNotificationEmailDeliveries(deliveryIds) {
  const ids = Array.from(new Set((deliveryIds || []).map(Number).filter(function (id) {
    return Number.isInteger(id) && id > 0;
  })));
  if (!ids.length) return [];
  const rows = [];
  for (const idChunk of chunks(ids, 500)) {
    const [chunkRows] = await pool.query("SELECT * FROM notification_email_deliveries WHERE id IN (?) ORDER BY id ASC", [idChunk]);
    rows.push(...chunkRows);
  }
  rows.sort(function (left, right) { return Number(left.id) - Number(right.id); });
  return rows;
}

async function enqueueAndAttemptNotificationEmails(input) {
  const rows = await enqueueNotificationEmailDeliveries(input);
  const unsentIds = rows.filter(function (row) {
    return ["pending", "retry_scheduled"].includes(String(row.status || "")) && new Date(row.next_attempt_at).getTime() <= Date.now();
  }).map(function (row) { return Number(row.id); });
  if (unsentIds.length) {
    await processNotificationEmailDeliveries(unsentIds, { source: input && input.source || "immediate" });
  }
  const currentRows = await loadNotificationEmailDeliveries(rows.map(function (row) { return Number(row.id); }));
  return Object.assign(summarizeNotificationEmailDeliveries(currentRows), {
    deliveries: currentRows.map(function (row) {
      return {
        id: Number(row.id),
        userId: Number(row.user_id),
        status: row.status,
        attemptCount: Number(row.attempt_count || 0),
        maxAttempts: Number(row.max_attempts || 0),
        nextAttemptAt: row.next_attempt_at,
        sentAt: row.sent_at,
        providerMessageId: row.provider_message_id || ""
      };
    })
  });
}

function startNotificationEmailDeliveryWorker() {
  if (workerTimer) return workerTimer;
  const intervalMs = deliveryConfiguration().workerIntervalMs;
  function run() {
    if (workerRunning) return workerRunPromise;
    workerRunning = true;
    workerRunPromise = (async function () {
      try {
        await processDueNotificationEmailDeliveries();
      } catch (error) {
        console.error("[notification-email-delivery] worker_failed", error && error.message || error);
      } finally {
        workerRunning = false;
        workerRunPromise = null;
      }
    })();
    return workerRunPromise;
  }
  initialWorkerTimer = setTimeout(run, Math.min(3000, intervalMs));
  if (typeof initialWorkerTimer.unref === "function") initialWorkerTimer.unref();
  workerTimer = setInterval(run, intervalMs);
  if (typeof workerTimer.unref === "function") workerTimer.unref();
  logDelivery("worker_started", {
    intervalMs,
    batchSize: deliveryConfiguration().batchSize,
    concurrency: deliveryConfiguration().concurrency,
    workerInstanceId
  });
  return workerTimer;
}

function stopNotificationEmailDeliveryWorker() {
  if (initialWorkerTimer) clearTimeout(initialWorkerTimer);
  if (workerTimer) clearInterval(workerTimer);
  initialWorkerTimer = null;
  workerTimer = null;
  return workerRunPromise || Promise.resolve();
}

module.exports = {
  deliveryConfiguration,
  enqueueAndAttemptNotificationEmails,
  enqueueNotificationEmailDeliveries,
  loadNotificationEmailDeliveries,
  processDueNotificationEmailDeliveries,
  processNotificationEmailDeliveries,
  recoverStaleDeliveryClaims,
  retryDelayMs,
  runWithConcurrency,
  stableMessageId,
  startNotificationEmailDeliveryWorker,
  stopNotificationEmailDeliveryWorker,
  summarizeNotificationEmailDeliveries
};
