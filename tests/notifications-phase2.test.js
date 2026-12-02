const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
  listNotificationModules,
  notificationEnabledForStore,
  notificationModuleSettings
} = require("../backend/services/notificationService");

const root = path.join(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("notification module preferences support global, branch, and legacy low-stock settings", function () {
  assert.equal(notificationEnabledForStore({ notificationModules: { sales: false } }, 1, "sales"), false);
  assert.equal(notificationEnabledForStore({ notificationModules: { sales: false } }, 1, "inventory"), true);
  assert.equal(notificationEnabledForStore({ branchSettings: { 5: { notificationModules: { transfers: false } } } }, 5, "transfers"), false);
  assert.equal(notificationEnabledForStore({ branchSettings: { 5: { lowStockAlerts: false } } }, 5, "inventory", "lowStockAlerts"), false);
  assert.equal(notificationEnabledForStore({ lowStockAlerts: false, notificationModules: { inventory: true } }, 1, "inventory", "lowStockAlerts"), false);
  assert.equal(notificationEnabledForStore({ lowStockAlerts: true, notificationModules: { inventory: false } }, 1, "inventory", "lowStockAlerts"), true);
  assert.equal(notificationEnabledForStore({ branchSettings: { 5: { lowStockAlerts: false, notificationModules: { inventory: true } } } }, 5, "inventory", "lowStockAlerts"), false);
  assert.deepEqual(notificationModuleSettings({ notification_modules: { purchase_orders: false } }).purchaseOrders, false);
});

test("notification API exposes module metadata and filtered history query support", function () {
  const api = read("backend/api/shared/notificationsApi.js");
  const service = read("backend/services/notificationService.js");
  const client = read("assets/js/api.js");

  assert.match(api, /router\.get\("\/modules"/);
  assert.match(service, /function listNotificationModules/);
  assert.match(service, /notifications\.module = \?/);
  assert.match(service, /notification_recipients\.read_at IS NULL/);
  assert.match(client, /getNotificationModules\(\)/);
  assert.ok(listNotificationModules().modules.some(function (module) {
    return module.key === "purchase_orders" && module.preferenceKey === "purchaseOrders";
  }));
  assert.ok(listNotificationModules().modules.some(function (module) {
    return module.key === "system" && module.preferenceKey === "system";
  }));
});

test("notification unread counts tolerate MySQL prepared statement reprepares", function () {
  const schemaService = read("backend/services/databaseSchemaService.js");

  assert.match(schemaService, /async function executeSchemaStatement\(sql, params\)/);
  assert.match(schemaService, /error\.code !== "ER_NEED_REPREPARE"/);
  assert.match(schemaService, /return pool\.query\(sql, params\)/);
  assert.match(schemaService, /await executeSchemaStatement\(\s*`UPDATE products[\s\S]*WHERE barcode_source IS NULL`/);
});

test("notification history is reachable from the bell dropdown without sidebar clutter", function () {
  const ownerNav = read("views/owner/assets/owner-nav.js");
  const managerNav = read("views/manager/assets/manager-nav.js");
  const workspace = read("assets/js/role-workspace.js");
  const historyPage = read("assets/js/notifications-page.js");

  assert.doesNotMatch(ownerNav, /label:\s*"Notifications"[\s\S]*?href:\s*"notifications\.html"/);
  assert.doesNotMatch(managerNav, /label:\s*"Notifications"[\s\S]*?href:\s*"notifications\.html"/);
  assert.match(read("views/owner/notifications.html"), /data-notification-history/);
  assert.match(read("views/manager/notifications.html"), /data-notification-history/);
  assert.match(workspace, /notification-view-all/);
  assert.match(historyPage, /data-notification-history-filters/);
  assert.match(historyPage, /markNotificationRead/);
  assert.match(historyPage, /markAllNotificationsRead/);
});

test("notification history uses the shared table pagination controls", function () {
  const historyPage = read("assets/js/notifications-page.js");

  assert.match(historyPage, /class="table-pagination notification-history-pagination" data-notification-history-pagination/);
  assert.match(historyPage, /class="table-pagination-pager"/);
  assert.match(historyPage, /data-notification-history-prev>Previous<\/button>/);
  assert.match(historyPage, /data-notification-history-next>Next<\/button>/);
  assert.match(historyPage, /class="small-input"[^>]*data-notification-history-page/);
  assert.match(historyPage, /class="rows-select"[^>]*data-notification-history-page-size/);
  assert.match(historyPage, /notifications\.slice\(start, start \+ state\.pageSize\)/);
  assert.match(historyPage, /Math\.max\(1, Math\.ceil\(notifications\.length \/ state\.pageSize\)\)/);
});

test("notification history filter labels use store terminology and clean defaults", function () {
  const historyPage = read("assets/js/notifications-page.js");

  assert.match(historyPage, /<select name="status"[^>]*><option value="">All Statuses<\/option>/);
  assert.match(historyPage, /<select name="module"[^>]*><option value="">All Modules<\/option>/);
  assert.match(historyPage, /<select name="storeId" aria-label="Notification store"><option value="">All Stores<\/option>/);
  assert.match(historyPage, /class="date-picker notification-history-date-picker" data-notification-date-picker/);
  assert.match(historyPage, /data-notification-date-label>' \+ escapeHtml\(defaultLabel\) \+ '<\/span>/);
  assert.match(historyPage, /data-notification-range="today">Today<\/button>/);
  assert.match(historyPage, /data-notification-range="last30">Last 30 Days<\/button>/);
  assert.doesNotMatch(historyPage, /quick-range active/);
  assert.match(historyPage, /id="notification-start-date" type="date" value="' \+ escapeHtml\(defaultStart\) \+ '" placeholder="mm\/dd\/yyyy" data-notification-start-date/);
  assert.match(historyPage, /id="notification-end-date" type="date" value="' \+ escapeHtml\(defaultEnd\) \+ '" placeholder="mm\/dd\/yyyy" data-notification-end-date/);
  assert.match(historyPage, /name="dateFrom" type="hidden" value="' \+ escapeHtml\(defaultStart\) \+ '" data-notification-date-from/);
  assert.match(historyPage, /name="dateTo" type="hidden" value="' \+ escapeHtml\(defaultEnd\) \+ '" data-notification-date-to/);
  assert.doesNotMatch(historyPage, /data-notification-history-reset/);
  assert.doesNotMatch(historyPage, /<button class="secondary-button" type="submit">Apply<\/button>/);
  assert.doesNotMatch(historyPage, /All branches|Notification branch|<span>Branch<\/span>|<span>Status<\/span>|<span>Module<\/span>|<span>Store<\/span>/);
});

test("notification date picker keeps existing date filter fields", function () {
  const historyPage = read("assets/js/notifications-page.js");
  const style = read("assets/css/role-workspace.css");

  assert.match(historyPage, /initializeDefaultDateRange\(page, state\)/);
  assert.match(historyPage, /const range = getDateRanges\(\)\.thisWeek/);
  assert.match(historyPage, /clearActiveDateRange\(form\)/);
  assert.match(historyPage, /form\.elements\.dateFrom\.value = range\[0\]/);
  assert.match(historyPage, /form\.elements\.dateTo\.value = range\[1\]/);
  assert.match(historyPage, /dateFrom: form\.elements\.dateFrom \? form\.elements\.dateFrom\.value : ""/);
  assert.match(historyPage, /dateTo: form\.elements\.dateTo \? form\.elements\.dateTo\.value : ""/);
  assert.match(style, /\.notification-history-date-picker\.open \.notification-history-date-popover/);
  assert.match(style, /\.notification-history-date-popover \.quick-ranges/);
  assert.match(style, /\.notification-history-date-popover \.date-actions \.apply-date/);
  assert.match(style, /grid-template-columns: 200px 260px !important/);
  assert.match(style, /width: min\(460px, calc\(100vw - 56px\)\) !important/);
  assert.match(style, /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\) !important/);
});

test("notification history typography follows item list row sizing", function () {
  const style = read("assets/css/role-workspace.css");

  assert.match(style, /\.notification-history-title-row h3[\s\S]*font-size: 0\.94rem !important/);
  assert.match(style, /\.notification-history-body p[\s\S]*font-size: 0\.92rem !important/);
  assert.match(style, /\.notification-history-title-row span[\s\S]*font-size: 0\.78rem !important/);
  assert.match(style, /\.notification-history-meta span[\s\S]*font-size: 0\.78rem !important/);
});

test("phase 2 notification producers are hooked into operational services", function () {
  assert.match(read("backend/services/inventoryService.js"), /notifyStockAdjustmentSaved/);
  assert.match(read("backend/services/purchaseOrderService.js"), /notifyPurchaseOrderCreated/);
  assert.match(read("backend/services/purchaseOrderService.js"), /notifyPurchaseOrderReceived/);
  assert.match(read("backend/services/transferOrderService.js"), /notifyTransferOrderSaved/);
  assert.match(read("backend/services/transferOrderService.js"), /notifyTransferOrderStatusChanged/);
  assert.match(read("backend/services/productService.js"), /notifySaleCompleted/);
  assert.match(read("backend/services/productService.js"), /notifySaleVoided/);
  assert.match(read("backend/services/productService.js"), /notifySaleReturned/);
  assert.match(read("backend/services/receiptWorkflowService.js"), /notifySaleReturned/);
  assert.match(read("backend/services/receiptWorkflowService.js"), /syncLowStockNotifications/);
  assert.match(read("backend/services/customerLoyaltyService.js"), /notifyLoyaltyRewardRedeemed/);
  assert.match(read("backend/services/customerLoyaltyService.js"), /notifyLoyaltyPointsAdjusted/);
});
