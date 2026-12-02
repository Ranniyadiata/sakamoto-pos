const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { EMAIL_NOTIFICATION_TYPES } = require("../backend/services/notificationService");

const root = path.join(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("notification emails reuse the existing branded email shell", function () {
  const emailService = read("backend/services/emailService.js");

  assert.match(emailService, /function brandedEmailHtml/);
  assert.match(emailService, /sendEmployeeInvitationEmail[\s\S]*brandedEmailHtml/);
  assert.match(emailService, /sendCustomerOtpEmail[\s\S]*brandedEmailHtml/);
  assert.match(emailService, /function sendNotificationEmail/);
  assert.match(emailService, /sendNotificationEmail[\s\S]*brandedEmailHtml/);
  assert.match(emailService, /Sakamoto Convenience Store/);
  assert.match(emailService, /EMAIL_LOGO_URL|emailLogoUrl/);
  assert.match(emailService, /sakamoto\.png/);
});

test("default system emails center primary action elements", function () {
  const emailService = read("backend/services/emailService.js");
  const purchaseOrderService = read("backend/services/purchaseOrderService.js");

  assert.match(emailService, /function centeredButtonHtml\(label, href\)/);
  assert.match(emailService, /function centeredCodeHtml\(label, code, note\)/);
  assert.match(emailService, /<td align="center" style="text-align:center;padding:0">/);
  assert.match(emailService, /<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;margin:30px 0;border-collapse:collapse">/);
  assert.match(emailService, /<table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center" style="margin:0 auto;border-collapse:collapse">/);
  assert.match(emailService, /display:inline-block;background:#ffc107;color:#000;padding:12px 24px/);
  assert.match(emailService, /sendEmployeeInvitationEmail[\s\S]*centeredCodeHtml\("Authorization PIN"[\s\S]*centeredButtonHtml\("Activate Account", activationLink\)/);
  assert.match(emailService, /sendCustomerOtpEmail[\s\S]*centeredCodeHtml\("One-Time Password", otp\)/);
  assert.match(emailService, /sendPasswordResetEmail[\s\S]*centeredCodeHtml\("Verification Code", otp/);
  assert.match(emailService, /sendAuthorizationPinResetEmail[\s\S]*centeredCodeHtml\("Temporary Authorization PIN", authorizationPin\)/);
  assert.doesNotMatch(purchaseOrderService, /centeredButtonHtml|centeredCodeHtml/);
});

test("phase 1 critical notification emails are wired to notification creation", function () {
  const service = read("backend/services/notificationService.js");

  assert.match(service, /const OUT_OF_STOCK_TYPE = "inventory\.out_of_stock"/);
  assert.match(service, /const SYSTEM_ERROR_TYPE = "system\.error"/);
  assert.match(service, /queueCriticalNotificationEmail\(notificationId, insertedRecipients\)/);
  assert.match(service, /function notificationEmailProfile/);
  assert.match(service, /Low Stock Alert/);
  assert.match(service, /Out of Stock Alert/);
  assert.match(service, /Sale Voided/);
  assert.match(service, /Sale Refunded/);
  assert.match(service, /Transfer Rejected/);
  assert.match(service, /System Error/);
  assert.match(service, /emailNotificationsEnabledForNotification/);
});

test("system errors enqueue notification email alerts from the error middleware", function () {
  const middleware = read("backend/middleware/errorMiddleware.js");

  assert.match(middleware, /notifySystemError/);
  assert.match(middleware, /queueNotification/);
  assert.match(middleware, /status >= 500/);
  assert.match(middleware, /!err\.skipSystemNotification/);
});

test("store settings expose a general notification email toggle", function () {
  const storeModule = read("assets/js/owner-store-module.js");

  assert.match(storeModule, /emailNotifications:\s*true/);
  assert.match(storeModule, /Send automatic notification emails/);
});

test("store settings notification preferences are saved and applied per user", function () {
  const storeModule = read("assets/js/owner-store-module.js");
  const service = read("backend/services/notificationService.js");
  const schema = read("database/schema.sql");
  const migration = read("database/migrations/20260920_user_notification_module_preferences.sql");
  const bootstrap = read("backend/services/databaseSchemaService.js");

  assert.match(storeModule, /toggle\("lowStockAlerts", "Enable low stock notifications"/);
  assert.match(storeModule, /toggle\("emailNotifications", "Send automatic notification emails"/);
  assert.match(storeModule, /notificationModuleToggle\("inventory", "Inventory activity"/);
  assert.match(storeModule, /notificationModuleToggle\("purchaseOrders", "Purchase order activity"/);
  assert.match(storeModule, /notificationModuleToggle\("transfers", "Transfer activity"/);
  assert.match(storeModule, /notificationModuleToggle\("sales", "Sales activity"/);
  assert.match(storeModule, /notificationModuleToggle\("loyalty", "Loyalty activity"/);
  assert.match(storeModule, /notificationModuleToggle\("system", "System alerts"/);
  assert.doesNotMatch(storeModule, /if \(!isManager\)[\s\S]*System alerts/);

  assert.match(service, /EXTRA_NOTIFICATION_PREFERENCES[\s\S]*lowStockAlerts:\s*true[\s\S]*emailNotifications:\s*true/);
  assert.match(service, /USER_NOTIFICATION_PREFERENCE_KEYS/);
  assert.match(service, /return USER_NOTIFICATION_PREFERENCE_KEYS\.has\(key\)/);
  assert.match(service, /INSERT INTO user_notification_module_preferences \(user_id, module_key, enabled\)/);
  assert.match(service, /WHERE user_id = \?/);
  [schema, migration, bootstrap].forEach(function (source) {
    assert.match(source, /CREATE TABLE IF NOT EXISTS user_notification_module_preferences/);
    assert.match(source, /UNIQUE KEY idx_user_notification_module_pref_unique \(user_id, module_key\)/);
    assert.match(source, /CONSTRAINT fk_user_notification_module_pref_user FOREIGN KEY \(user_id\) REFERENCES users\(id\) ON DELETE CASCADE/);
  });
});

test("store settings notification checkboxes are populated only from fresh per-user preference responses", function () {
  const storeModule = read("assets/js/owner-store-module.js");
  const api = read("assets/js/api.js");
  const ownerPage = read("views/owner/store/settings.html");
  const managerPage = read("views/manager/store/settings.html");
  const worker = read("pwa/service-worker.js");

  assert.match(storeModule, /function notificationPreferencesFromApi/);
  assert.match(storeModule, /preferences\[key\] = notificationPreferenceEnabled\(source\[key\]\)/);
  assert.match(storeModule, /modules\.sales === true/);
  assert.match(storeModule, /input\.checked = userNotificationModules\[key\] === true/);
  assert.match(storeModule, /window\.SakamotoApi\.getNotificationModulePreferences\(\)/);
  assert.doesNotMatch(storeModule, /window\.SakamotoApi\.request\("\/api\/shared\/notifications\/module-preferences/);
  assert.doesNotMatch(storeModule, /userNotificationModules\[key\] !== false/);
  assert.match(api, /getNotificationModulePreferences\(\)[\s\S]*cache: "no-store"/);
  assert.match(worker, /\/api\/shared\/notifications\/module-preferences/);
  assert.match(ownerPage, /owner-store-module\.js\?v=user-notification-preferences-2/);
  assert.match(managerPage, /owner-store-module\.js\?v=user-notification-preferences-2/);
});

test("notification producers and email delivery use per-user preferences", function () {
  const service = read("backend/services/notificationService.js");
  const deliveryService = read("backend/services/notificationEmailDeliveryService.js");
  const emailService = read("backend/services/emailService.js");

  assert.match(service, /async function filterRecipientsByPreferenceKey\(recipientIds, preferenceKey\)/);
  assert.match(service, /WHERE user_id IN \(\?\) AND module_key = \?/);
  assert.match(service, /filterRecipientsByModulePreference\(recipients, "inventory"\)/);
  assert.match(service, /filterRecipientsByPreferenceKey\(recipients, "lowStockAlerts"\)/);
  assert.match(service, /filterRecipientsByModulePreference\(recipients, "system"\)/);
  assert.match(service, /filterRecipientsByModulePreference\(recipients, moduleName\)/);
  assert.match(service, /async function emailEligibleRecipientIds\(recipientIds, notification\)/);
  assert.match(service, /const emailEnabledIds = await emailEligibleRecipientIds\(ids, notification\)/);
  assert.match(service, /const emailEnabledIds = await emailEligibleRecipientIds\(recipientRows\.map[\s\S]*notification\)/);
  assert.match(service, /const emailEligibleIds = await emailEligibleRecipientIds\(\[id\], notification\)/);
  assert.match(service, /filterRecipientsByPreferenceKey\(recipientIds, "emailNotifications"\)/);
  assert.match(service, /notificationEmailPreferenceKeys\(notification\)/);
  assert.match(service, /keys\.push\("lowStockAlerts"\)/);
  assert.match(service, /reason: "email_notifications_disabled"/);
  assert.match(deliveryService, /emailDeliveryPreferencesEnabled\(userId, row\.notification_key\)/);
  assert.doesNotMatch(emailService, /emailNotifications/);
  assert.match(emailService, /function sendCustomerOtpEmail/);
  assert.match(emailService, /function sendPasswordResetEmail/);
  assert.doesNotMatch(service, /store_email_notifications_disabled/);
});

test("phase 2 notification email preference types and defaults are registered", function () {
  const keys = EMAIL_NOTIFICATION_TYPES.map(function (type) { return type.key; });

  assert.deepEqual(keys, [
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

  const service = read("backend/services/notificationService.js");
  assert.match(service, /PHASE1_INSTANT_EMAIL_KEYS[\s\S]*"low_stock"[\s\S]*"system_error"/);
  assert.match(service, /PHASE1_INSTANT_EMAIL_KEYS[\s\S]*"transfer_created"[\s\S]*"transfer_completed"/);
  assert.match(service, /return PHASE1_INSTANT_EMAIL_KEYS\.has\(notificationKey\) \? "instant" : "disabled"/);
});

test("notification email preferences expose API helpers and endpoints", function () {
  const service = read("backend/services/notificationService.js");
  const api = read("backend/api/shared/notificationsApi.js");
  const client = read("assets/js/api.js");

  assert.match(service, /async function getNotificationEmailPreferences/);
  assert.match(service, /async function saveNotificationEmailPreferences/);
  assert.match(api, /router\.get\("\/email-preferences"/);
  assert.match(api, /router\.put\("\/email-preferences"/);
  assert.match(client, /getNotificationEmailPreferences\(\)/);
  assert.match(client, /saveNotificationEmailPreferences\(preferences\)/);
});

test("notification history can manually send an existing notification email", function () {
  const service = read("backend/services/notificationService.js");
  const api = read("backend/api/shared/notificationsApi.js");
  const client = read("assets/js/api.js");
  const page = read("assets/js/notifications-page.js");

  assert.match(service, /async function sendNotificationEmailNow/);
  assert.match(api, /router\.post\("\/:id\/send-email"/);
  assert.match(client, /sendNotificationEmail\(id\)/);
  assert.match(page, /data-notification-history-email/);
  assert.match(page, /Send email/);
});

test("sale refund notifications include refund-specific metadata", function () {
  const service = read("backend/services/notificationService.js");

  assert.match(service, /const refundReference = firstText\(sale\.refundReference, sale\.refund_reference\)/);
  assert.match(service, /dedupeKey: \["sales\.returned", sale\.id \|\| reference, refundReference \|\| status\]\.join\(":"\)/);
  assert.match(service, /refundReference: refundReference \|\| null/);
  assert.match(service, /\["Refund Reference", firstText\(metadata\.refundReference, ""\)\]/);
  assert.match(service, /\["Refund Amount", firstText\(metadata\.refundAmount, ""\)\]/);
});

test("notification access filtering is applied to history, unread counts, read actions, and email delivery", function () {
  const service = read("backend/services/notificationService.js");

  assert.match(service, /function notificationAccessibleToUser/);
  assert.match(service, /notificationAccessibleToUser\(user, notification\)/);
  assert.match(service, /notificationAccessibleToUser\(user, mapNotificationRow\(notificationRows\[0\]\)\)/);
  assert.match(service, /function recipientEmailDecision/);
  assert.match(service, /notificationAccessibleToUser\(user, notification\)[\s\S]*preference\.frequency !== "instant"/);
  assert.match(service, /LOWER\(roles\.name\) IN \('owner', 'admin'\)[\s\S]*users\.available_all_stores = 1/);
});

test("transfer email recipient rules include owners and branch-matched managers", function () {
  const service = read("backend/services/notificationService.js");

  assert.match(service, /const TRANSFER_EMAIL_KEYS = new Set/);
  assert.match(service, /function transferRecipientEmailDecision/);
  assert.match(service, /if \(role === "admin"\) return \{ included: true, reason: "owner_or_admin" \}/);
  assert.match(service, /if \(hasAllAccess\)/);
  assert.match(service, /assignedBranchIds\.includes\(Number\(branchId\)\)/);
  const transferDecision = service.slice(
    service.indexOf("function transferRecipientEmailDecision"),
    service.indexOf("function isTransferEmailKey")
  );
  assert.doesNotMatch(transferDecision, /role === "owner" \|\| role === "admin"/);
  assert.match(service, /reason: role === "manager" \? "manager_all_branch_access" : "owner_all_branch_access"/);
  assert.match(service, /reason: role \+ "_assigned_transfer_branch"/);
  assert.match(service, /unrelated_branch/);
  assert.match(service, /preference_disabled/);
  assert.match(service, /function logTransferEmailRecipientAudit/);
  assert.match(service, /transfer_recipient_audit/);
  assert.match(service, /finalRecipientCount/);
});

test("notification settings entry pages are not linked from notification history", function () {
  const page = read("assets/js/notification-settings-page.js");
  const history = read("assets/js/notifications-page.js");

  assert.match(page, /getNotificationEmailPreferences/);
  assert.match(page, /saveNotificationEmailPreferences/);
  assert.match(page, /Assigned Branches/);
  assert.match(page, /Daily Summary/);
  assert.match(page, /Weekly Summary/);
  assert.doesNotMatch(history, /notification-settings\.html/);
});
