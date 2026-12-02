const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const deliveryService = require("../backend/services/notificationEmailDeliveryService");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("notification email retry delay uses bounded exponential backoff", function () {
  const settings = { baseDelayMs: 1000, maxDelayMs: 10000 };
  assert.equal(deliveryService.retryDelayMs(1, settings), 1000);
  assert.equal(deliveryService.retryDelayMs(2, settings), 2000);
  assert.equal(deliveryService.retryDelayMs(4, settings), 8000);
  assert.equal(deliveryService.retryDelayMs(8, settings), 10000);
});

test("notification email deliveries use deterministic per-recipient message IDs", function () {
  const first = deliveryService.stableMessageId(42, 7, "low_stock");
  assert.equal(first, deliveryService.stableMessageId(42, 7, "low_stock"));
  assert.notEqual(first, deliveryService.stableMessageId(42, 8, "low_stock"));
  assert.match(first, /^<notification-42-user-7-low_stock@/);
});

test("notification delivery summaries report queued, retry, sent, and terminal failure states", function () {
  assert.equal(deliveryService.summarizeNotificationEmailDeliveries([]).status, "not_queued");
  assert.equal(deliveryService.summarizeNotificationEmailDeliveries([{ status: "pending" }]).status, "queued");
  assert.equal(deliveryService.summarizeNotificationEmailDeliveries([{ status: "retry_scheduled" }]).status, "retry_scheduled");
  assert.equal(deliveryService.summarizeNotificationEmailDeliveries([{ status: "sent" }]).status, "sent");
  assert.equal(deliveryService.summarizeNotificationEmailDeliveries([{ status: "failed" }]).status, "failed");
});

test("concurrency pool isolates recipient failures and never exceeds its limit", async function () {
  const recipients = Array.from({ length: 100 }, function (_, index) { return index + 1; });
  const attempted = [];
  const errors = [];
  let active = 0;
  let maxActive = 0;
  const results = await deliveryService.runWithConcurrency(recipients, 7, async function (recipientId) {
    attempted.push(recipientId);
    active += 1;
    maxActive = Math.max(maxActive, active);
    await new Promise(function (resolve) { setTimeout(resolve, 1); });
    active -= 1;
    if (recipientId % 10 === 0) throw new Error("recipient failure " + recipientId);
    return recipientId;
  }, function (error, recipientId) {
    errors.push({ error: error.message, recipientId });
  });

  assert.equal(attempted.length, 100);
  assert.ok(maxActive <= 7);
  assert.equal(errors.length, 10);
  assert.equal(results.filter(Boolean).length, 90);
});

test("persistent queue schema prevents duplicate recipient deliveries and tracks retry state", function () {
  const schema = read("database/schema.sql");
  const migration = read("database/migrations/20260805_notification_email_delivery_queue.sql");
  const bootstrap = read("backend/services/databaseSchemaService.js");

  [schema, migration, bootstrap].forEach(function (source) {
    assert.match(source, /CREATE TABLE IF NOT EXISTS notification_email_deliveries/);
    assert.match(source, /UNIQUE KEY idx_notification_email_delivery_unique \(notification_id, user_id, notification_key\)/);
    assert.match(source, /status ENUM\('pending', 'processing', 'retry_scheduled', 'sent', 'failed'\)/);
    assert.match(source, /attempt_count INT UNSIGNED NOT NULL DEFAULT 0/);
    assert.match(source, /next_attempt_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP/);
    assert.match(source, /locked_at DATETIME DEFAULT NULL/);
    assert.match(source, /provider_message_id VARCHAR\(255\)/);
  });
});

test("worker atomically claims due rows, recovers restarts, and only retries unsent statuses", function () {
  const service = read("backend/services/notificationEmailDeliveryService.js");
  const workers = read("backend/workers.js");

  assert.match(service, /SET status = 'processing', attempt_count = attempt_count \+ 1/);
  assert.match(service, /status IN \('pending', 'retry_scheduled'\)/);
  assert.match(service, /WHERE id = \? AND status = 'processing' AND locked_by = \?/);
  assert.match(service, /stale_claims_recovered/);
  assert.match(service, /Recovered an interrupted email delivery attempt after application restart/);
  assert.match(service, /permanently_failed/);
  assert.match(service, /retry_scheduled/);
  assert.match(service, /runWithConcurrency/);
  assert.match(service, /workerTimer\.unref/);
  assert.match(workers, /startNotificationEmailDeliveryWorker\(\)/);
});

test("notification paths persist before immediate processing and expose delivery status", function () {
  const notifications = read("backend/services/notificationService.js");
  const email = read("backend/services/emailService.js");
  const frontend = read("assets/js/notifications-page.js");

  assert.match(notifications, /await queueCriticalNotificationEmail\(notificationId, insertedRecipients\)/);
  assert.match(notifications, /enqueueNotificationEmailDeliveries/);
  assert.match(notifications, /enqueueAndAttemptNotificationEmails/);
  assert.match(notifications, /INSERT IGNORE INTO notification_recipients \(notification_id, user_id\) VALUES \?/);
  assert.match(read("backend/services/notificationEmailDeliveryService.js"), /INSERT IGNORE INTO notification_email_deliveries[\s\S]*VALUES \?/);
  assert.match(notifications, /function retryExistingNotificationEmailDelivery/);
  assert.match(notifications, /notification_email_deliveries\.status AS email_delivery_status/);
  assert.match(email, /messageId: notification\.deliveryMessageId/);
  assert.match(email, /messageId: emailPayload\.messageId/);
  assert.match(frontend, /Email queued/);
  assert.match(frontend, /Retry scheduled/);
  assert.match(frontend, /Email sent/);
});

test("retry behavior is configurable through deployment environment variables", function () {
  const env = read("backend/config/env.js");
  const example = read(".env.example");
  const names = [
    "NOTIFICATION_EMAIL_RETRY_MAX_ATTEMPTS",
    "NOTIFICATION_EMAIL_RETRY_BASE_DELAY_MS",
    "NOTIFICATION_EMAIL_RETRY_MAX_DELAY_MS",
    "NOTIFICATION_EMAIL_WORKER_INTERVAL_MS",
    "NOTIFICATION_EMAIL_WORKER_BATCH_SIZE",
    "NOTIFICATION_EMAIL_WORKER_CONCURRENCY",
    "NOTIFICATION_EMAIL_LOCK_TIMEOUT_MS"
  ];
  names.forEach(function (name) {
    assert.match(env, new RegExp(name));
    assert.match(example, new RegExp(name + "="));
  });
});
