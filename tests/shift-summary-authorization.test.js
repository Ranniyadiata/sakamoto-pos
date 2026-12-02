const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const bcrypt = require("bcryptjs");
const express = require("express");
const pool = require("../backend/config/database");

const databaseSchemaService = require("../backend/services/databaseSchemaService");
databaseSchemaService.ensureCashierTransactionTables = async function () {};
databaseSchemaService.ensureEmployeeTables = async function () {};
require("../backend/services/customerLoyaltyService").ensureCustomerLoyaltyTables = async function () {};
require("../backend/services/storeConfigurationService").getStoreConfiguration = async function () {
  return { settings: {} };
};

const shiftSummaryService = require("../backend/services/shiftSummaryService");
const { authorizeManagerOverride } = require("../backend/services/authorizationService");
const { authorizeReceiptRefund } = require("../backend/services/receiptWorkflowService");
const cashierRoutesPath = require.resolve("../backend/routes/cashierRoutes");
const authMiddlewarePath = require.resolve("../backend/middleware/authMiddleware");
const authMiddlewareCache = require.cache[authMiddlewarePath];
const activityAuditMiddlewarePath = require.resolve("../backend/middleware/activityAuditMiddleware");
const activityAuditMiddlewareCache = require.cache[activityAuditMiddlewarePath];

const cashierAccounts = new Map([
  [99, { id: 99, role: "cashier", available_all_stores: 0, store_ids: "7,8,9", is_active: true, is_activated: true }],
  [100, { id: 100, role: "cashier", available_all_stores: 0, store_ids: "7,8,9", is_active: true, is_activated: true }]
]);
const approverAccounts = [
  { id: 11, username: "owner-all", email: "owner-all@example.test", full_name: "Owner All", role: "owner", available_all_stores: 1, store_ids: "", is_active: true, is_activated: true, pin: "4612" },
  { id: 12, username: "owner-one", email: "owner-one@example.test", full_name: "Owner One", role: "owner", available_all_stores: 0, store_ids: "7", is_active: true, is_activated: true, pin: "5723" },
  { id: 13, username: "manager-all", email: "manager-all@example.test", full_name: "Manager All", role: "manager", available_all_stores: 1, store_ids: "", is_active: true, is_activated: true, pin: "6834" },
  { id: 14, username: "manager-one", email: "manager-one@example.test", full_name: "Manager One", role: "manager", available_all_stores: 0, store_ids: "7", is_active: true, is_activated: true, pin: "7945" }
];
const branches = new Map([
  [7, { id: 7, name: "Branch A", is_active: true }],
  [8, { id: 8, name: "Branch B", is_active: true }],
  [9, { id: 9, name: "Branch C", is_active: true }]
]);
let server;
let baseUrl;
let originalExecute;

function accountRow(account) {
  if (!account || !account.is_active || !account.is_activated) return null;
  return {
    id: account.id,
    role: account.role,
    available_all_stores: account.available_all_stores,
    store_ids: account.store_ids
  };
}

async function request(path, options) {
  const response = await fetch(baseUrl + path, options);
  return { status: response.status, body: await response.json() };
}

async function postApproval(pin, branchId, body) {
  const approver = approverAccounts.find(function (account) { return account.pin === pin; });
  return request("/api/cashier/shift-summary/authorize", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-test-cashier": "99",
      "x-test-branch": String(branchId)
    },
    body: JSON.stringify(body || { pin, username: approver && approver.username })
  });
}

async function getReport(token, branchId, cashierId) {
  const query = new URLSearchParams({ accessToken: token });
  if (branchId !== undefined) query.set("storeId", String(branchId));
  return request("/api/cashier/shift-summary/report?" + query.toString(), {
    headers: {
      "x-test-cashier": String(cashierId || 99),
      "x-test-branch": String(branchId || 7)
    }
  });
}

test("shift summary approval tokens are branch-bound and revalidated through the cashier API", async function (t) {
  const hashes = await Promise.all(approverAccounts.map(async function (account) {
    account.authorization_pin_hash = await bcrypt.hash(account.pin, 4);
    return account;
  }));
  const accountsById = new Map(hashes.map(function (account) { return [account.id, account]; }));
  let auditId = 100;
  const auditRecords = [];
  originalExecute = pool.execute;
  pool.execute = async function (sql, params) {
    const statement = String(sql);
    if (statement.includes("authorization_pin_hash")) {
      const identifier = String(params && params[0] || "").toLowerCase();
      return [hashes.filter(function (account) {
        return account.username.toLowerCase() === identifier ||
          account.email.toLowerCase() === identifier;
      })];
    }
    if (statement.includes("GROUP_CONCAT(DISTINCT stores.id ORDER BY stores.id)")) {
      const id = Number(params[0]);
      return [[accountRow(accountsById.get(id) || cashierAccounts.get(id))].filter(Boolean)];
    }
    if (statement.includes("SELECT id FROM stores WHERE id = ? AND is_active = 1")) {
      const branch = branches.get(Number(params[0]));
      return [[branch && branch.is_active ? { id: branch.id } : null].filter(Boolean)];
    }
    if (statement.includes("INSERT INTO pos_authorization_audit_logs")) {
      auditId += 1;
      auditRecords.push({
        actionType: params[0],
        approverId: params[1],
        requesterId: params[4],
        storeId: params[6]
      });
      return [{ insertId: auditId }, []];
    }
    if (statement.includes("SELECT id, name FROM stores WHERE id IN")) {
      return [[{ id: Number(params[0]), name: branches.get(Number(params[0]))?.name }]];
    }
    return [[]];
  };

  require.cache[authMiddlewarePath] = {
    id: authMiddlewarePath,
    filename: authMiddlewarePath,
    loaded: true,
    exports: {
      requireAuth: function (req, res, next) {
        const id = Number(req.get("x-test-cashier"));
        const account = cashierAccounts.get(id);
        if (!account || !account.is_active || !account.is_activated) {
          return res.status(401).json({ message: "Authentication required." });
        }
        req.user = Object.assign({}, account, {
          activeBranchId: Number(req.get("x-test-branch")) || 7,
          activeBranchName: branches.get(Number(req.get("x-test-branch")) || 7)?.name
        });
        next();
      },
      requireCashierActiveBranch: function (req, res, next) {
        if (!branches.get(Number(req.user.activeBranchId))?.is_active) {
          return res.status(403).json({ message: "The selected branch is no longer active." });
        }
        next();
      }
    }
  };
  require.cache[activityAuditMiddlewarePath] = {
    id: activityAuditMiddlewarePath,
    filename: activityAuditMiddlewarePath,
    loaded: true,
    exports: {
      activityAuditMiddleware: function (req, res, next) { next(); }
    }
  };

  const cashierRoutes = require(cashierRoutesPath);
  const app = express();
  app.use(express.json());
  app.use("/api/cashier", cashierRoutes);
  app.use(function (error, req, res, next) {
    res.status(error.status || 500).json({
      message: error.publicMessage || error.message,
      ...(error.errorCode ? { errorCode: error.errorCode } : {})
    });
  });
  server = http.createServer(app);
  await new Promise(function (resolve) { server.listen(0, "127.0.0.1", resolve); });
  baseUrl = "http://127.0.0.1:" + server.address().port;
  t.after(async function () {
    await new Promise(function (resolve) { server.close(resolve); });
    pool.execute = originalExecute;
    if (authMiddlewareCache) require.cache[authMiddlewarePath] = authMiddlewareCache;
    else delete require.cache[authMiddlewarePath];
    if (activityAuditMiddlewareCache) require.cache[activityAuditMiddlewarePath] = activityAuditMiddlewareCache;
    else delete require.cache[activityAuditMiddlewarePath];
    delete require.cache[cashierRoutesPath];
  });

  await t.test("all-branch Owners and Managers approve Branches A, B, and C, but a token cannot cross branches", async function () {
    for (const pin of ["4612", "6834"]) {
      for (const branchId of [7, 8, 9]) {
        const approval = await postApproval(pin, branchId);
        assert.equal(approval.status, 200);
        const approver = hashes.find(function (account) { return account.pin === pin; });
        assert.equal(approval.body.authorization.authorizedBy, approver.full_name);
        assert.equal(approval.body.authorization.authorizerRole, approver.role === "owner" ? "Owner" : "Manager");
        assert.equal(approval.body.authorization.authorizerId, approver.id);
        assert.equal(approval.body.authorization.cashierId, 99);
        assert.equal(approval.body.authorization.cashierName, "Cashier #99");
        assert.equal(approval.body.authorization.branchId, branchId);
        assert.equal(approval.body.authorization.branchName, branches.get(branchId).name);
        assert.ok(approval.body.authorization.shiftStartTime);
        assert.ok(approval.body.authorization.shiftEndTime);
        assert.deepEqual(auditRecords[auditRecords.length - 1], {
          actionType: "View Shift Summary",
          approverId: approver.id,
          requesterId: 99,
          storeId: branchId
        });
        const report = await getReport(approval.body.accessToken, branchId);
        assert.equal(report.status, 200);
        assert.equal(report.body.filters.selectedStoreId, branchId);

        if (branchId === 7) {
          const crossBranch = await getReport(approval.body.accessToken, 8);
          assert.equal(crossBranch.status, 403);
          assert.equal(crossBranch.body.errorCode, "AUTH_TOKEN_INVALID");
          assert.equal(crossBranch.body.message, "Authorization has expired or is invalid. Please request approval again.");

          const switchedCashierBranch = await request(
            "/api/cashier/shift-summary/report?" +
            new URLSearchParams({ accessToken: approval.body.accessToken, storeId: "7" }).toString(),
            { headers: { "x-test-cashier": "99", "x-test-branch": "8" } }
          );
          assert.equal(switchedCashierBranch.status, 403);
          assert.equal(switchedCashierBranch.body.errorCode, "AUTH_TOKEN_INVALID");
        }
      }
    }
  });

  await t.test("single-branch Owners and Managers approve only Branch A, not Branches B or C", async function () {
    for (const pin of ["5723", "7945"]) {
      const approval = await postApproval(pin, 7);
      assert.equal(approval.status, 200);
      const report = await getReport(approval.body.accessToken, 8);
      assert.equal(report.status, 403);
      assert.equal(report.body.errorCode, "AUTH_TOKEN_INVALID");

      for (const branchId of [8, 9]) {
        const deniedApproval = await postApproval(pin, branchId);
        assert.equal(deniedApproval.status, 403);
        assert.equal(deniedApproval.body.errorCode, "AUTH_BRANCH_UNAUTHORIZED");
        assert.equal(deniedApproval.body.message, "This Manager or Owner is not authorized to approve actions for the selected branch.");
      }
    }

    const forgedBranch = await postApproval("7945", 8, {
      pin: "7945",
      username: "manager-one",
      storeId: 7,
      branchId: 7
    });
    assert.equal(forgedBranch.status, 403);
    assert.equal(forgedBranch.body.errorCode, "AUTH_BRANCH_UNAUTHORIZED");
  });

  await t.test("shared override binds branch-limited approval to the authenticated cashier branch", async function () {
    await assert.rejects(
      authorizeManagerOverride({
        actionType: "Manager Override",
        pin: "7945",
        username: "manager-one",
        storeId: 7,
        storeName: "Branch A"
      }, Object.assign({}, cashierAccounts.get(99), {
        activeBranchId: 8,
        activeBranchName: "Branch B"
      })),
      function (error) {
        assert.equal(error.status, 403);
        assert.equal(error.errorCode, "AUTH_BRANCH_UNAUTHORIZED");
        return true;
      }
    );
    assert.equal(auditRecords[auditRecords.length - 1].storeId, 8);
  });

  await t.test("shared override retains all-branch approval at the authenticated branch", async function () {
    const result = await authorizeManagerOverride({
      actionType: "Manager Override",
      pin: "6834",
      username: "manager-all",
      storeId: 7,
      storeName: "Branch A"
    }, Object.assign({}, cashierAccounts.get(99), {
      activeBranchId: 9,
      activeBranchName: "Branch C"
    }));

    assert.equal(result.authorization.approvedById, 13);
    assert.equal(result.authorization.approvedBy, "Manager All");
    assert.equal(result.authorization.approvedRole, "Manager");
    assert.equal(result.authorization.branchId, 9);
    assert.equal(auditRecords[auditRecords.length - 1].approverId, 13);
    assert.equal(auditRecords[auditRecords.length - 1].storeId, 9);
  });

  await t.test("missing, invalid, expired, mismatched, and revoked approvals are rejected", async function () {
    const unauthenticated = await request("/api/cashier/shift-summary/report");
    assert.equal(unauthenticated.status, 401);

    const missing = await request("/api/cashier/shift-summary/report", {
      headers: { "x-test-cashier": "99", "x-test-branch": "7" }
    });
    assert.equal(missing.status, 403);
    assert.equal(missing.body.errorCode, "AUTH_TOKEN_INVALID");
    const invalidToken = await getReport("invalid-token", 7);
    assert.equal(invalidToken.status, 403);
    assert.equal(invalidToken.body.errorCode, "AUTH_TOKEN_INVALID");

    const missingPin = await postApproval("", 7);
    assert.equal(missingPin.status, 400);
    assert.equal(missingPin.body.errorCode, "AUTH_REQUIRED");
    assert.equal(missingPin.body.message, "Please enter the required authorization details.");

    const missingUsername = await postApproval("5723", 7, { pin: "5723" });
    assert.equal(missingUsername.status, 400);
    assert.equal(missingUsername.body.errorCode, "AUTH_REQUIRED");

    const usernameMismatch = await postApproval("5723", 7, {
      pin: "5723",
      username: "not-the-pin-owner"
    });
    assert.equal(usernameMismatch.status, 403);
    assert.equal(usernameMismatch.body.errorCode, "AUTH_ACCOUNT_NOT_FOUND");
    assert.equal(usernameMismatch.body.message, "No account was found for that username, email, or name.");

    const mismatchedPin = await postApproval("5723", 7, {
      pin: "4612",
      username: "owner-one"
    });
    assert.equal(mismatchedPin.status, 403);
    assert.equal(mismatchedPin.body.errorCode, "AUTH_PIN_INCORRECT");
    assert.equal(mismatchedPin.body.message, "Incorrect PIN. Please try again.");

    const invalidPin = await postApproval("0000", 7, {
      pin: "0000",
      username: "owner-one"
    });
    assert.equal(invalidPin.status, 403);
    assert.equal(invalidPin.body.errorCode, "AUTH_PIN_INCORRECT");
    assert.equal(invalidPin.body.message, "Incorrect PIN. Please try again.");

    const validApproval = await postApproval("5723", 7);
    assert.equal(validApproval.status, 200);
    const otherCashier = await getReport(validApproval.body.accessToken, 7, 100);
    assert.equal(otherCashier.status, 403);

    const originalNow = Date.now;
    Date.now = function () { return originalNow() + (31 * 60 * 1000); };
    try {
      const expired = await getReport(validApproval.body.accessToken, 7);
      assert.equal(expired.status, 403);
      assert.equal(expired.body.errorCode, "AUTH_TOKEN_INVALID");
      assert.equal(expired.body.message, "Authorization has expired or is invalid. Please request approval again.");
    } finally {
      Date.now = originalNow;
    }

    const revokedApproval = await postApproval("5723", 7);
    assert.equal(revokedApproval.status, 200);
    accountsById.get(12).is_active = false;
    const revoked = await getReport(revokedApproval.body.accessToken, 7);
    accountsById.get(12).is_active = true;
    assert.equal(revoked.status, 403);
    assert.equal(revoked.body.errorCode, "AUTH_ACCOUNT_INACTIVE");
    assert.equal(revoked.body.message, "This account is inactive or not yet activated.");

    const unassignedApproval = await postApproval("5723", 7);
    assert.equal(unassignedApproval.status, 200);
    accountsById.get(12).store_ids = "";
    const unassigned = await getReport(unassignedApproval.body.accessToken, 7);
    accountsById.get(12).store_ids = "7";
    assert.equal(unassigned.status, 403);
    assert.equal(unassigned.body.errorCode, "AUTH_BRANCH_UNAUTHORIZED");
    assert.equal(unassigned.body.message, "This Manager or Owner is not authorized to approve actions for the selected branch.");

    const roleChangedApproval = await postApproval("5723", 7);
    assert.equal(roleChangedApproval.status, 200);
    accountsById.get(12).role = "cashier";
    const roleChanged = await getReport(roleChangedApproval.body.accessToken, 7);
    accountsById.get(12).role = "owner";
    assert.equal(roleChanged.status, 403);
    assert.equal(roleChanged.body.errorCode, "AUTH_ROLE_UNAUTHORIZED");
    assert.equal(roleChanged.body.message, "Only an authorized Branch Manager or Owner can approve this action.");

    const cashierApproval = await postApproval("5723", 7);
    assert.equal(cashierApproval.status, 200);
    cashierAccounts.get(99).store_ids = "8";
    const unassignedCashier = await getReport(cashierApproval.body.accessToken, 7);
    cashierAccounts.get(99).store_ids = "7,8";
    assert.equal(unassignedCashier.status, 403);
    assert.match(unassignedCashier.body.message, /cashier/i);

    const inactiveBranchApproval = await postApproval("5723", 7);
    assert.equal(inactiveBranchApproval.status, 200);
    branches.get(7).is_active = false;
    const inactiveBranch = await getReport(inactiveBranchApproval.body.accessToken, 7);
    branches.get(7).is_active = true;
    assert.equal(inactiveBranch.status, 403);
    assert.match(inactiveBranch.body.message, /branch/i);

    const inactiveCashierApproval = await postApproval("5723", 7);
    assert.equal(inactiveCashierApproval.status, 200);
    cashierAccounts.get(99).is_active = false;
    const inactiveCashier = await getReport(inactiveCashierApproval.body.accessToken, 7);
    cashierAccounts.get(99).is_active = true;
    assert.equal(inactiveCashier.status, 401);
    assert.match(inactiveCashier.body.message, /authentication/i);
  });

  await t.test("the same cashier may reuse an approval for same-branch report filters during its TTL", async function () {
    const approval = await postApproval("4612", 7);
    assert.equal(approval.status, 200);
    const firstReport = await getReport(approval.body.accessToken, 7);
    const filteredReport = await request(
      "/api/cashier/shift-summary/report?" +
      new URLSearchParams({ accessToken: approval.body.accessToken, storeId: "7", chartInterval: "hour" }).toString(),
      { headers: { "x-test-cashier": "99", "x-test-branch": "7" } }
    );
    assert.equal(firstReport.status, 200);
    assert.equal(filteredReport.status, 200);
  });
});

test("valid Owner PIN approvals remain available for voids, discounts, and receipt refunds", async function () {
  const pinHash = await bcrypt.hash("4612", 4);
  const originalExecute = pool.execute;
  let auditId = 300;
  const auditRecords = [];
  const voidItemAuditRecords = [];
  pool.execute = async function (sql, params) {
    const statement = String(sql);
    if (statement.includes("authorization_pin_hash")) {
      return [[{
        id: 11,
        username: "owner-one",
        email: "owner-one@example.test",
        full_name: "Owner One",
        authorization_pin_hash: pinHash,
        authorization_pin_must_change: 0,
        is_active: 1,
        is_activated: 1,
        available_all_stores: 0,
        role: "owner",
        store_ids: "7"
      }]];
    }
    if (statement.includes("SELECT * FROM cashier_transactions")) {
      return [[{
        id: 81,
        reference_number: "RCPT-81",
        status: "Completed",
        store_id: 7,
        store_name: "Branch A"
      }]];
    }
    if (statement.includes("INSERT INTO pos_void_item_audit_logs")) {
      voidItemAuditRecords.push({
        cashierId: params[13],
        cashierName: params[14],
        authorizedById: params[15],
        authorizedByName: params[16],
        authorizedRole: params[17]
      });
    }
    if (statement.includes("INSERT INTO")) {
      auditId += 1;
      if (statement.includes("pos_authorization_audit_logs")) {
        auditRecords.push({
          actionType: params[0],
          approverId: params[1],
          approverName: params[2],
          approverRole: params[3],
          requesterId: params[4],
          storeId: params[6]
        });
      }
      return [{ insertId: auditId, affectedRows: 1 }, []];
    }
    return [[]];
  };

  const requester = {
    id: 99,
    role: "cashier",
    fullName: "Test Cashier",
    activeBranchId: 7,
    activeBranchName: "Branch A",
    storeIds: [7]
  };
  const common = {
    pin: "4612",
    username: "owner-one@example.test",
    approverId: 999,
    approverName: "Untrusted Client Name",
    approvedById: 999,
    approvedBy: "Untrusted Client Name",
    approvedRole: "Cashier",
    storeId: 7,
    transactionReference: "RCPT-81",
    reason: "Test approval"
  };
  try {
    const voidSale = await authorizeManagerOverride(Object.assign({}, common, {
      actionType: "Void Sale",
      skipVoidSaleLog: true,
      detail: {
        items: [{ productId: 3, name: "Test item", quantity: 1, unitPrice: 10 }],
        originalTotal: 10,
        finalAmount: 10
      }
    }), requester);
    assert.equal(voidSale.authorization.actionType, "Void Sale");
    assert.equal(voidSale.authorization.approvedById, 11);

    const voidItem = await authorizeManagerOverride(Object.assign({}, common, {
      actionType: "Void Item",
      detail: {
        productId: 3,
        itemName: "Test item",
        category: "Test category",
        quantityVoided: 1,
        unitPrice: 10,
        totalAmountVoided: 10,
        cashierId: 777,
        cashierName: "Untrusted Client Cashier"
      }
    }), requester);
    assert.equal(voidItem.authorization.actionType, "Void Item");
    assert.equal(voidItem.authorization.approvedById, 11);

    const discount = await authorizeManagerOverride(Object.assign({}, common, {
      actionType: "Apply Restricted Discount",
      reason: "Promotional exception"
    }), requester);
    assert.equal(discount.authorization.actionType, "Apply Restricted Discount");
    assert.equal(discount.authorization.approvedById, 11);

    const refund = await authorizeReceiptRefund(81, { pin: "4612", username: "owner-one@example.test" }, requester);
    assert.equal(refund.authorization.actionType, "Refund Transaction");
    assert.equal(refund.authorization.approvedById, 11);
    assert.equal(refund.authorization.branchId, 7);
    assert.deepEqual(auditRecords.map(function (record) {
      return [record.actionType, record.approverId, record.requesterId, record.storeId];
    }), [
      ["Void Sale", 11, 99, 7],
      ["Void Item", 11, 99, 7],
      ["Apply Restricted Discount", 11, 99, 7],
      ["Refund Transaction", 11, 99, 7]
    ]);
    assert.deepEqual(voidItemAuditRecords, [{
      cashierId: 99,
      cashierName: "Test Cashier",
      authorizedById: 11,
      authorizedByName: "Owner One",
      authorizedRole: "Owner"
    }]);
    assert.ok(auditRecords.every(function (record) {
      return record.approverName === "Owner One" && record.approverRole === "Owner";
    }));
  } finally {
    pool.execute = originalExecute;
  }
});
