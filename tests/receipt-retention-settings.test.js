const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");

const servicePath = path.resolve(__dirname, "../backend/services/storeConfigurationService.js");
let savedSettings = null;
let writes = 0;
const poolMock = {
  async execute(sql, params) {
    if (sql.includes("INSERT INTO store_configuration")) {
      writes += 1;
      savedSettings = JSON.parse(params[1]);
      return [{ affectedRows: 1 }, []];
    }
    if (sql.includes("SELECT section_key, settings_json, updated_by, updated_at FROM store_configuration")) {
      return savedSettings
        ? [[{ section_key: "settings", settings_json: JSON.stringify(savedSettings), updated_by: params[1] || "Owner" }], []]
        : [[], []];
    }
    throw new Error("Unexpected SQL in receipt retention test: " + sql);
  }
};

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (parent && parent.filename === servicePath) {
    if (request === "../config/database") return poolMock;
    if (request === "./databaseSchemaService") {
      return { ensureStoreConfigurationTable: async function () {} };
    }
  }
  return originalLoad.call(this, request, parent, isMain);
};
const storeConfigurationService = require(servicePath);
Module._load = originalLoad;

test("owner receipt-retention setting is validated and persisted in existing store settings", async function () {
  savedSettings = null;
  writes = 0;

  const result = await storeConfigurationService.saveStoreConfiguration(
    "settings",
    { nearExpiryAlertMonths: "4", receiptRetentionMonths: "3" },
    { id: 1, role: "owner", fullName: "Owner User" }
  );

  assert.equal(savedSettings.receiptRetentionMonths, "3");
  assert.equal(savedSettings.nearExpiryAlertMonths, "4");
  assert.equal(result.settings.receiptRetentionMonths, "3");
  assert.equal(writes, 1);
  assert.equal(storeConfigurationService.receiptRetentionMonths(result.settings), 3);

  await assert.rejects(
    storeConfigurationService.saveStoreConfiguration(
      "settings",
      { receiptRetentionMonths: "12" },
      { id: 1, role: "owner" }
    ),
    { status: 400 }
  );
  assert.equal(writes, 1);
  assert.equal(storeConfigurationService.receiptRetentionMonths({}), 6);
});

test("owner settings and customer receipt page expose the retention choice dynamically", function () {
  const ownerModule = fs.readFileSync(path.resolve(__dirname, "../assets/js/owner-store-module.js"), "utf8");
  const customerPage = fs.readFileSync(path.resolve(__dirname, "../views/customer/my-e-receipts.html"), "utf8");
  const inventorySection = ownerModule.indexOf('settingsCard("Inventory Alert Preferences"');
  const retentionSection = ownerModule.indexOf('settingsCard("E-Receipt Display & Expiration Settings"');
  const notificationSection = ownerModule.indexOf('settingsCard("Notification Preferences"');
  const retentionMarkup = ownerModule.slice(retentionSection, notificationSection);

  assert.ok(retentionSection > inventorySection);
  assert.ok(notificationSection > retentionSection);
  assert.match(retentionMarkup, /Choose how long customers can access their electronic receipts/);
  assert.match(retentionMarkup, /customer&#39;s receipt history/);
  assert.match(ownerModule, /const RECEIPT_RETENTION_MONTHS = \["3", "4", "5", "6"\]/);
  assert.match(retentionMarkup, /name="receiptRetentionMonths"/);
  assert.match(retentionMarkup, /\+ months \+ " Months<\/option>"/);
  assert.match(customerPage, /data-receipt-retention-policy/);
  assert.match(customerPage, /result\.retentionMonths/);
  assert.match(customerPage, /from the transaction date/);
});
