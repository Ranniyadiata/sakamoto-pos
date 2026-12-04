const assert = require("node:assert/strict");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");

const servicePath = path.resolve(__dirname, "../backend/services/customerReceiptService.js");
const sqlCalls = [];
let ensureTransactionTablesCalls = 0;
let ensureLoyaltyTablesCalls = 0;
const receiptConfiguration = {
  receiptProfile: { headerText: "Current branch receipt" },
  taxProfile: { taxType: "Non-VAT", taxRate: "0" }
};
const poolMock = {
  async execute(sql, params) {
    sqlCalls.push({ sql, params });
    if (sql.includes("COUNT(*)")) return [[{ total: 1 }], []];
    return [[{
      id: 27,
      reference_number: "POS-261119-000027",
      store_id: 4,
      branch_name: "Main branch",
      total_amount: "50.00",
      status: "Completed",
      created_at: new Date("2026-11-19T14:00:00.000Z"),
      expires_at: new Date("2027-02-19T14:00:00.000Z")
    }], []];
  }
};

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (parent && parent.filename === servicePath) {
    if (request === "../config/database") return poolMock;
    if (request === "./databaseSchemaService") {
      return {
        ensureCashierTransactionTables: async function () {
          ensureTransactionTablesCalls += 1;
        }
      };
    }
    if (request === "./customerLoyaltyService") {
      return {
        ensureCustomerLoyaltyTables: async function () {
          ensureLoyaltyTablesCalls += 1;
        }
      };
    }
    if (request === "./storeConfigurationService") {
      return {
        getStoreConfiguration: async function () {
          return { settings: { receiptRetentionMonths: "3" } };
        },
        receiptRetentionMonths: function (settings) {
          return Number(settings.receiptRetentionMonths);
        }
      };
    }
    if (request === "./receiptReportService") {
      return {
        getReceiptDetail: async function (identifier, user) {
          return {
            receipt: {
              receiptNumber: identifier,
              storeId: 4,
              customerEmail: "private@example.test",
              reprints: [{ userName: "Cashier" }],
              requestedForUser: user.id
            }
          };
        }
      };
    }
    if (request === "./productService") {
      return {
        cashierReceiptConfiguration: async function (storeId) {
          assert.equal(Number(storeId), 4);
          return receiptConfiguration;
        }
      };
    }
  }
  return originalLoad.call(this, request, parent, isMain);
};

const { getCustomerReceiptDetail, listCustomerReceipts } = require(servicePath);
Module._load = originalLoad;

test("customer receipts list includes new completed transactions for the authenticated customer", async function () {
  sqlCalls.length = 0;
  ensureTransactionTablesCalls = 0;
  ensureLoyaltyTablesCalls = 0;

  const result = await listCustomerReceipts({ id: 42, role: "customer" }, { page: "1", limit: "10" });

  assert.equal(ensureTransactionTablesCalls, 1);
  assert.equal(ensureLoyaltyTablesCalls, 1);
  assert.equal(sqlCalls.length, 2);
  assert.match(sqlCalls[1].sql, /cashier_transactions\.customer_user_id = \?/);
  assert.match(sqlCalls[1].sql, /status IN \('Completed', 'Paid', 'Partially Refunded', 'Refunded'\)/);
  assert.match(sqlCalls[1].sql, /DATE_ADD\(cashier_transactions\.created_at, INTERVAL \? MONTH\)/);
  assert.match(sqlCalls[1].sql, /ORDER BY cashier_transactions\.created_at DESC, cashier_transactions\.id DESC/);
  assert.match(sqlCalls[1].sql, /LIMIT 10 OFFSET 0$/);
  assert.doesNotMatch(sqlCalls[1].sql, /LIMIT \? OFFSET \?/);
  assert.deepEqual(sqlCalls[0].params, [42, 42, 42, 3]);
  assert.deepEqual(sqlCalls[1].params, [3, 42, 42, 42, 3]);
  assert.equal(result.receipts[0].receiptNumber, "POS-261119-000027");
  assert.equal(result.receipts[0].branch, "Main branch");
  assert.equal(result.receipts[0].totalAmount, 50);
  assert.equal(result.receipts[0].status, "Completed");
  assert.equal(result.receipts[0].expiresAt.toISOString(), "2027-02-19T14:00:00.000Z");
  assert.equal(result.retentionMonths, 3);
});

test("customer receipt list never queries without an authenticated user", async function () {
  sqlCalls.length = 0;
  await assert.rejects(listCustomerReceipts(null), { status: 401 });
  assert.equal(sqlCalls.length, 0);
});

test("customer receipt detail is scoped to the signed-in customer and omits internal details", async function () {
  const result = await getCustomerReceiptDetail(
    { id: 42, role: "customer", assignedStoreIds: [999] },
    "POS-261119-000027"
  );

  assert.equal(result.receipt.requestedForUser, 42);
  assert.equal(result.receipt.customerEmail, undefined);
  assert.equal(result.receipt.reprints, undefined);
  assert.deepEqual(result.receiptConfiguration, receiptConfiguration);
});
