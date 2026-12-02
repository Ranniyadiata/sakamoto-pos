const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { BUSINESS_REPORT_TYPES } = require("../backend/services/businessReportEmailService");

const root = path.join(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("phase 3 business report email types default to disabled", function () {
  assert.deepEqual(BUSINESS_REPORT_TYPES.map(function (type) { return type.key; }), [
    "daily_sales_summary",
    "weekly_business_summary",
    "monthly_executive_report"
  ]);

  const service = read("backend/services/businessReportEmailService.js");
  assert.match(service, /defaultEnabled:\s*false/);
  assert.match(service, /preferences\[type\.key\] = false/);
  assert.match(service, /if \(!preferences\[type\.key\]\)/);
});

test("business report email preferences are persisted in schema and runtime bootstrap", function () {
  const schema = read("database/schema.sql");
  const migration = read("database/migrations/20260620_business_report_email_preferences.sql");
  const bootstrap = read("backend/services/databaseSchemaService.js");

  assert.match(schema, /CREATE TABLE IF NOT EXISTS user_business_report_email_preferences/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS user_business_report_email_preferences/);
  assert.match(bootstrap, /CREATE TABLE IF NOT EXISTS user_business_report_email_preferences/);
  assert.match(schema, /enabled TINYINT\(1\) NOT NULL DEFAULT 0/);
});

test("business report emails reuse the existing branded email shell", function () {
  const emailService = read("backend/services/emailService.js");

  assert.match(emailService, /function sendBusinessReportEmail/);
  assert.match(emailService, /sendBusinessReportEmail[\s\S]*brandedEmailHtml/);
  assert.match(emailService, /Sakamoto Convenience Store/);
  assert.match(emailService, /EMAIL_LOGO_URL|emailLogoUrl/);
  assert.match(emailService, /sakamoto\.png/);
});

test("manual report APIs expose preferences and send actions without a scheduler", function () {
  const api = read("backend/api/shared/notificationsApi.js");
  const client = read("assets/js/api.js");
  const service = read("backend/services/businessReportEmailService.js");

  assert.match(api, /router\.get\("\/reports\/email-preferences"/);
  assert.match(api, /router\.put\("\/reports\/email-preferences"/);
  assert.match(api, /router\.post\("\/reports\/:key\/send"/);
  assert.match(client, /getBusinessReportEmailPreferences\(\)/);
  assert.match(client, /saveBusinessReportEmailPreferences\(preferences\)/);
  assert.match(client, /sendBusinessReportEmail\(reportKey, options\)/);
  assert.doesNotMatch(service, /setInterval|cron|schedule/i);
});

test("business report data and delivery are constrained by branch scope", function () {
  const service = read("backend/services/businessReportEmailService.js");

  assert.match(service, /async function resolveReportBranchScope/);
  assert.match(service, /if \(!branchIds\.includes\(requestedStoreId\)\)/);
  assert.match(service, /function scopedUserForBranches/);
  assert.match(service, /function appendBranchFilter/);
  assert.match(service, /cashier_transactions\.store_id/);
  assert.match(service, /product_store_inventory\.store_id/);
  assert.match(service, /cashier_refund_audit_entries\.store_id/);
  assert.match(service, /pos_void_sale_audit_logs\.store_id/);
  assert.match(service, /transfer_orders\.source_store_id IN/);
});

test("notification settings UI includes business report email controls", function () {
  const page = read("assets/js/notification-settings-page.js");

  assert.match(page, /getBusinessReportEmailPreferences/);
  assert.match(page, /saveBusinessReportEmailPreferences/);
  assert.match(page, /sendBusinessReportEmail/);
  assert.match(page, /Business Report Emails/);
  assert.match(page, /Disabled by default/);
  assert.match(page, /name="report:/);
});
