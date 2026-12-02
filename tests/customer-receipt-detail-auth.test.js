const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const servicePath = path.resolve(__dirname, "../backend/services/receiptReportService.js");
const rendererPath = path.resolve(__dirname, "../assets/js/receipt-renderer.js");
const sqlCalls = [];
let storeConfigurationCalls = 0;
const transaction = {
  id: 27,
  reference_number: "POS-261119-000027",
  store_id: 4,
  store_name: "Main branch",
  cashier_id: 3,
  cashier_name: "Cashier",
  customer_user_id: 42,
  status: "Completed",
  payment_method: "Cash",
  loyalty_points_earned: 2,
  amount_received: "50.00",
  amount_paid: "50.00",
  total_amount: "50.00",
  receipt_profile_json: JSON.stringify({
    headerText: "Official Receipt",
    storeName: "Main branch",
    businessName: "Sakamoto Convenience Store",
    address: "Main Branch Address",
    websiteUrl: "https://sakamoto.example",
    qrCodeLabel: "Register for Loyalty Points Program",
    showLoyaltyPoints: true
  }),
  tax_profile_json: JSON.stringify({
    taxType: "Non-VAT",
    taxRate: "0",
    tinNumber: "123-456-789",
    vatRegistrationNumber: "",
    taxStatus: "Registered"
  }),
  created_at: new Date("2026-11-19T14:00:00.000Z")
};
const poolMock = {
  async execute(sql, params) {
    sqlCalls.push({ sql, params });
    if (sql.includes("SELECT cashier_transactions.*")) return [[transaction], []];
    return [[], []];
  }
};

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (parent && parent.filename === servicePath) {
    if (request === "../config/database") return poolMock;
    if (request === "./databaseSchemaService") {
      return { ensureCashierTransactionTables: async function () {} };
    }
    if (request === "./customerLoyaltyService") {
      return { ensureCustomerLoyaltyTables: async function () {} };
    }
    if (request === "./storeConfigurationService") {
      return {
        getStoreConfiguration: async function () {
          storeConfigurationCalls += 1;
          return {
            settings: {
              receiptRetentionMonths: "4",
              storeProfiles: { "4": { taxType: "VAT", taxRate: "12" } }
            }
          };
        },
        receiptRetentionMonths: function (settings) {
          return Number(settings.receiptRetentionMonths);
        }
      };
    }
    if (request === "../utils/storeAccess") {
      return {
        accessibleStoreIds: function () { return [4]; },
        assignedStoreIds: function () { return []; },
        hasAllBranchAccess: function () { return false; },
        noStoreAccess: function () { return true; }
      };
    }
    if (request === "./reportFilterService") return { buildReportDateTimeFilter: function () {} };
    if (request === "./transactionNumberService") {
      return {
        normalizeReceiptNumber: function (value) { return String(value || ""); },
        receiptNumberWithoutNbspSql: function (column) { return "REPLACE(" + column + ", ' ', '')"; }
      };
    }
  }
  return originalLoad.call(this, request, parent, isMain);
};

const { getReceiptDetail } = require(servicePath);
Module._load = originalLoad;

test("customer receipt detail query checks customer ownership and retention", async function () {
  sqlCalls.length = 0;
  storeConfigurationCalls = 0;

  const result = await getReceiptDetail("POS-261119-000027", { id: 42, role: "customer" });
  const detailQuery = sqlCalls[0];

  assert.match(detailQuery.sql, /cashier_transactions\.customer_user_id = \?/);
  assert.match(detailQuery.sql, /receipt_customer\.user_id = \?/);
  assert.match(detailQuery.sql, /status IN \('Completed', 'Paid', 'Partially Refunded', 'Refunded'\)/);
  assert.match(detailQuery.sql, /DATE_ADD\(cashier_transactions\.created_at, INTERVAL \? MONTH\)/);
  assert.deepEqual(detailQuery.params, [
    "POS-261119-000027",
    "POS-261119-000027",
    "POS-261119-000027",
    4,
    42,
    42,
    42
  ]);
  assert.equal(result.receipt.receiptNumber, "POS-261119-000027");
  assert.equal(result.receipt.taxProfile.taxType, "Non-VAT");
  assert.equal(result.receipt.taxProfile.taxRate, "0");
  assert.equal(result.receipt.receiptProfile.headerText, "Official Receipt");
  assert.equal(result.receipt.receiptProfile.address, "Main Branch Address");
  assert.equal(result.receipt.receiptProfile.websiteUrl, "https://sakamoto.example");
  assert.equal(result.receipt.loyaltyPoints, 2);
  assert.equal(storeConfigurationCalls, 1);

  const rendererWindow = {
    SakamotoReceiptQr: {
      normalizeWebsiteUrl: function (value) { return value; },
      receiptSectionMarkup: function () { return '<div class="receipt-loyalty-qr">Loyalty QR</div>'; }
    }
  };
  vm.runInNewContext(fs.readFileSync(rendererPath, "utf8"), {
    window: rendererWindow,
    console: console,
    Intl: Intl,
    URL: URL
  });
  const markup = rendererWindow.SakamotoReceiptRenderer.generateReceiptPreviewMarkup(result.receipt);
  assert.match(markup, /Official Receipt/);
  assert.match(markup, /Main Branch Address/);
  assert.match(markup, /Loyalty QR/);
  assert.match(markup, /Loyalty Points/);
  assert.match(markup, /2 pts/);
  assert.doesNotMatch(markup, /VAT 12/);
});

test("customer role does not rely on cashier branch permissions to access their own receipt", async function () {
  sqlCalls.length = 0;

  await getReceiptDetail("POS-261119-000027", { id: 42, role: "customer" });

  assert.doesNotMatch(sqlCalls[0].sql, /cashier_transactions\.store_id IN/);
});
