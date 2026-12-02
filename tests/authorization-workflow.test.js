const test = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcryptjs");
const fs = require("node:fs");
const path = require("node:path");
const pool = require("../backend/config/database");
const { AUTHORIZATION_ERRORS } = require("../backend/utils/authorizationErrors");

const {
  approverAssignedStoreIds,
  approverCanAccessStore,
  approverHasAllBranchAccess,
  authorizationScopeForApprover,
  evaluateApproverPinAuthorization,
  validateVoidAuditPayload
} = require("../backend/services/authorizationService");

const root = path.join(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

async function withApproverRows(rows, callback) {
  const originalExecute = pool.execute;
  pool.execute = async function (sql, params) {
    if (String(sql).includes("FROM users") && String(sql).includes("authorization_pin_hash")) {
      const identifier = String(params && params[0] || "").trim().toLowerCase();
      const accountRows = typeof rows === "function" ? await rows(sql) : rows;
      const identityFields = [
        ["username", /LOWER\(TRIM\(users\.username\)\)/.test(String(sql))],
        ["email", /LOWER\(TRIM\(users\.email\)\)/.test(String(sql))],
        ["full_name", /LOWER\(TRIM\(users\.full_name\)\)/.test(String(sql))]
      ].filter(function (field) {
        return field[1];
      }).map(function (field) {
        return field[0];
      });
      return [accountRows.filter(function (row) {
        return identityFields.some(function (field) {
          const value = row[field];
          return String(value || "").trim().toLowerCase() === identifier;
        });
      })];
    }
    throw new Error("Unexpected database query in authorization test: " + String(sql).slice(0, 120));
  };
  try {
    await callback();
  } finally {
    pool.execute = originalExecute;
  }
}

test("authorization branch access follows explicit all-store grants and assigned stores", async function () {
  const fullOwner = { id: 1, role: "owner", available_all_stores: 1 };
  const scopedOwner = { id: 2, role: "owner", available_all_stores: 0, storeIds: [3, 4] };
  const unassignedOwner = { id: 3, role: "owner", available_all_stores: 0 };
  const multiBranchManager = { id: 4, role: "manager", available_all_stores: 0, storeIds: [7, 8] };
  const cashier = { id: 5, role: "cashier", available_all_stores: 1, storeIds: [7] };

  assert.equal(approverHasAllBranchAccess(fullOwner), true);
  assert.equal(approverHasAllBranchAccess(scopedOwner), false);
  assert.equal(approverHasAllBranchAccess(unassignedOwner), false);
  assert.equal(await approverCanAccessStore(scopedOwner, 3), true);
  assert.equal(await approverCanAccessStore(scopedOwner, 9), false);
  assert.equal(await approverCanAccessStore(multiBranchManager, 8), true);
  assert.equal(await approverCanAccessStore(multiBranchManager, 9), false);
  assert.equal(await approverCanAccessStore(cashier, 7), false);
});

test("restricted discount authorization accepts a branch-restricted manager in the current branch", async function () {
  const pinHash = await bcrypt.hash("2468", 4);
  await withApproverRows([{
    id: 10,
    username: "manager-a",
    email: "manager-a@example.test",
    full_name: "Manager A",
    authorization_pin_hash: pinHash,
    authorization_pin_must_change: 0,
    is_active: 1,
    is_activated: 1,
    available_all_stores: 0,
    role: "manager",
    store_ids: "7"
  }], async function () {
    const result = await evaluateApproverPinAuthorization({
      pin: "2468",
      username: "manager-a",
      requester: { id: 99, role: "cashier", activeBranchId: 7, storeIds: [7] }
    });

    assert.equal(result.failureReason, null);
    assert.equal(result.approver.id, 10);
  });
});

test("restricted discount authorization denies a branch-restricted manager outside the current branch", async function () {
  const pinHash = await bcrypt.hash("1357", 4);
  await withApproverRows([{
    id: 11,
    username: "manager-a",
    email: "manager-a@example.test",
    full_name: "Manager A",
    authorization_pin_hash: pinHash,
    authorization_pin_must_change: 0,
    is_active: 1,
    is_activated: 1,
    available_all_stores: 0,
    role: "manager",
    store_ids: "7"
  }], async function () {
    const result = await evaluateApproverPinAuthorization({
      pin: "1357",
      username: "manager-a",
      storeId: 8,
      requester: { id: 99, role: "cashier", activeBranchId: 8, storeIds: [8] }
    });

    assert.equal(result.approver, null);
    assert.equal(result.checkedApprover.id, 11);
    assert.equal(result.failureReason, AUTHORIZATION_ERRORS.unauthorizedBranch.message);
    assert.equal(result.failureCode, AUTHORIZATION_ERRORS.unauthorizedBranch.code);
  });
});

test("restricted discount authorization accepts an all-branch manager for any current branch", async function () {
  const pinHash = await bcrypt.hash("9753", 4);
  await withApproverRows([{
    id: 12,
    username: "manager-all",
    email: "manager-all@example.test",
    full_name: "All Branch Manager",
    authorization_pin_hash: pinHash,
    authorization_pin_must_change: 0,
    is_active: 1,
    is_activated: 1,
    available_all_stores: 1,
    role: "manager",
    store_ids: null
  }], async function () {
    const result = await evaluateApproverPinAuthorization({
      pin: "9753",
      username: "manager-all",
      storeId: 8,
      requester: { id: 99, role: "cashier", activeBranchId: 8, storeIds: [8] }
    });

    assert.equal(result.failureReason, null);
    assert.equal(result.approver.id, 12);
  });
});

test("PIN-protected POS authorization reads the latest database hash and rejects the old PIN", async function () {
  const oldHash = await bcrypt.hash("1111", 4);
  const newHash = await bcrypt.hash("2222", 4);
  let currentHash = oldHash;
  let lookupCount = 0;

  await withApproverRows(async function () {
    lookupCount += 1;
    return [{
      id: 14,
      username: "manager-current",
      email: "manager-current@example.test",
      full_name: "Current Manager",
      authorization_pin_hash: currentHash,
      authorization_pin_must_change: 0,
      is_active: 1,
      is_activated: 1,
      available_all_stores: 1,
      role: "manager",
      store_ids: null
    }];
  }, async function () {
    const oldResult = await evaluateApproverPinAuthorization({
      pin: "1111",
      username: "manager-current",
      storeId: 8,
      requester: { id: 99, role: "cashier", activeBranchId: 8, storeIds: [8] }
    });
    assert.equal(oldResult.failureReason, null);
    assert.equal(oldResult.approver.id, 14);

    currentHash = newHash;
    const newResult = await evaluateApproverPinAuthorization({
      pin: "2222",
      username: "manager-current@example.test",
      storeId: 8,
      requester: { id: 99, role: "cashier", activeBranchId: 8, storeIds: [8] }
    });
    assert.equal(newResult.failureReason, null);
    assert.equal(newResult.approver.id, 14);

    const staleResult = await evaluateApproverPinAuthorization({
      pin: "1111",
      username: "manager-current",
      storeId: 8,
      requester: { id: 99, role: "cashier", activeBranchId: 8, storeIds: [8] }
    });
    assert.equal(staleResult.approver, null);
    assert.equal(staleResult.failureReason, AUTHORIZATION_ERRORS.incorrectPin.message);
    assert.equal(staleResult.failureCode, AUTHORIZATION_ERRORS.incorrectPin.code);
    assert.equal(lookupCount, 3);
  });
});

test("multi-branch authorization scope exposes only the approver's permitted branches", function () {
  const managerScope = authorizationScopeForApprover({ role: "manager", storeIds: [11, 12] }, 11);
  assert.equal(managerScope.allStores, false);
  assert.equal(managerScope.canSelectStore, true);
  assert.deepEqual(managerScope.allowedStoreIds, [11, 12]);

  const scopedOwner = authorizationScopeForApprover({ role: "owner", store_ids: "21,22" }, 21);
  assert.equal(scopedOwner.allStores, false);
  assert.equal(scopedOwner.canSelectStore, true);
  assert.deepEqual(scopedOwner.allowedStoreIds, [21, 22]);

  const fullOwner = authorizationScopeForApprover({ role: "owner", availableAllStores: true }, 99);
  assert.equal(fullOwner.allStores, true);
  assert.deepEqual(fullOwner.allowedStoreIds, []);
});

test("PIN authorization resolves usernames and emails before verifying the selected account PIN", async function () {
  const pinHash = await bcrypt.hash("2468", 4);
  const manager = {
    id: 31,
    username: "manager-a",
    email: "manager-a@example.test",
    full_name: "Manager A",
    authorization_pin_hash: pinHash,
    authorization_pin_must_change: 0,
    is_active: 1,
    is_activated: 1,
    available_all_stores: 1,
    role: "manager",
    store_ids: null
  };

  await withApproverRows([manager], async function () {
    const byUsername = await evaluateApproverPinAuthorization({
      pin: "2468",
      username: "MANAGER-A",
      storeId: 7
    });
    assert.equal(byUsername.failureReason, null);
    assert.equal(byUsername.approver.id, 31);

    const byEmail = await evaluateApproverPinAuthorization({
      pin: "2468",
      username: "manager-a@example.test",
      storeId: 7
    });
    assert.equal(byEmail.failureReason, null);
    assert.equal(byEmail.approver.id, 31);
  });
});

test("Aries Arieta can authorize by login username, email, or Profile name", async function () {
  const loginService = read("backend/services/authService.js");
  const schema = read("database/schema.sql");
  assert.match(loginService, /WHERE LOWER\(users\.username\) = \? OR LOWER\(users\.email\) = \?/);
  assert.match(schema, /username VARCHAR\(80\) NOT NULL UNIQUE/);
  assert.match(schema, /full_name VARCHAR\(150\) NOT NULL/);

  const pinHash = await bcrypt.hash("3842", 4);
  const aries = {
    id: 41,
    username: "aries",
    email: "aries@example.test",
    full_name: "Aries Arieta",
    authorization_pin_hash: pinHash,
    authorization_pin_must_change: 0,
    is_active: 1,
    is_activated: 1,
    available_all_stores: 1,
    role: "manager",
    store_ids: null
  };

  await withApproverRows(function (sql) {
    assert.match(sql, /LOWER\(TRIM\(users\.full_name\)\)/);
    return [aries];
  }, async function () {
    for (const identifier of ["aries", "aries@example.test", "Aries Arieta", "  aRiEs ArIeTa  "]) {
      const result = await evaluateApproverPinAuthorization({
        pin: "3842",
        username: identifier,
        storeId: 7
      });
      assert.equal(result.failureReason, null, identifier);
      assert.equal(result.approver.id, 41, identifier);
    }
  });
});

test("duplicate PINs resolve only the account identified by username or email", async function () {
  const pinHash = await bcrypt.hash("2468", 4);
  const firstManager = {
    id: 31,
    username: "manager-a",
    email: "manager-a@example.test",
    full_name: "Manager A",
    authorization_pin_hash: pinHash,
    authorization_pin_must_change: 0,
    is_active: 1,
    is_activated: 1,
    available_all_stores: 1,
    role: "manager",
    store_ids: null
  };
  const secondOwner = Object.assign({}, firstManager, {
    id: 32,
    username: "owner-b",
    email: "owner-b@example.test",
    full_name: "Owner B",
    role: "owner"
  });

  await withApproverRows([firstManager, secondOwner], async function () {
    const incorrectPin = await evaluateApproverPinAuthorization({
      pin: "1111",
      username: "manager-a",
      storeId: 7
    });
    assert.equal(incorrectPin.failureCode, "AUTH_PIN_INCORRECT");
    assert.equal(incorrectPin.failureReason, "Incorrect PIN. Please try again.");

    const selectedManager = await evaluateApproverPinAuthorization({
      pin: "2468",
      username: "manager-a",
      storeId: 7
    });
    assert.equal(selectedManager.approver.id, 31);

    const selectedOwner = await evaluateApproverPinAuthorization({
      pin: "2468",
      username: "owner-b@example.test",
      storeId: 7
    });
    assert.equal(selectedOwner.approver.id, 32);

    const unknownAccount = await evaluateApproverPinAuthorization({
      pin: "2468",
      username: "unknown-manager",
      storeId: 7
    });
    assert.equal(unknownAccount.failureCode, AUTHORIZATION_ERRORS.accountNotFound.code);
    assert.equal(unknownAccount.failureReason, AUTHORIZATION_ERRORS.accountNotFound.message);
  });
});

test("authorization rejects identifiers matching more than one account", async function () {
  const pinHash = await bcrypt.hash("2468", 4);
  const firstManager = {
    id: 51,
    username: "aries",
    email: "aries@example.test",
    full_name: "Aries Arieta",
    authorization_pin_hash: pinHash,
    authorization_pin_must_change: 0,
    is_active: 1,
    is_activated: 1,
    available_all_stores: 1,
    role: "manager",
    store_ids: null
  };
  const secondOwner = Object.assign({}, firstManager, {
    id: 52,
    username: "aries-owner",
    email: "aries-owner@example.test",
    role: "owner"
  });

  await withApproverRows([firstManager, secondOwner], async function () {
    const ambiguousName = await evaluateApproverPinAuthorization({
      pin: "2468",
      username: "Aries Arieta",
      storeId: 7
    });
    assert.equal(ambiguousName.approver, null);
    assert.equal(ambiguousName.failureCode, AUTHORIZATION_ERRORS.accountAmbiguous.code);

  });
});

test("PIN authorization rejects inactive accounts, unauthorized roles, and branch mismatches", async function () {
  const pinHash = await bcrypt.hash("2468", 4);
  const manager = {
    id: 31,
    username: "manager-a",
    email: "manager-a@example.test",
    full_name: "Manager A",
    authorization_pin_hash: pinHash,
    authorization_pin_must_change: 0,
    is_active: 1,
    is_activated: 1,
    available_all_stores: 0,
    role: "manager",
    store_ids: "7"
  };

  await withApproverRows([Object.assign({}, manager, { is_active: 0 })], async function () {
    const inactive = await evaluateApproverPinAuthorization({ pin: "2468", username: "manager-a", storeId: 7 });
    assert.equal(inactive.failureCode, "AUTH_ACCOUNT_INACTIVE");
    assert.equal(inactive.failureReason, "This account is inactive or not yet activated.");
  });

  await withApproverRows([Object.assign({}, manager, { is_activated: 0 })], async function () {
    const notActivated = await evaluateApproverPinAuthorization({ pin: "2468", username: "manager-a", storeId: 7 });
    assert.equal(notActivated.failureCode, "AUTH_ACCOUNT_INACTIVE");
    assert.equal(notActivated.failureReason, "This account is inactive or not yet activated.");
  });

  await withApproverRows([Object.assign({}, manager, { role: "cashier" })], async function () {
    const unauthorizedRole = await evaluateApproverPinAuthorization({ pin: "2468", username: "manager-a", storeId: 7 });
    assert.equal(unauthorizedRole.failureCode, "AUTH_ROLE_UNAUTHORIZED");
    assert.equal(unauthorizedRole.failureReason, "Only an authorized Branch Manager or Owner can approve this action.");
  });

  await withApproverRows([manager], async function () {
    const unauthorizedBranch = await evaluateApproverPinAuthorization({ pin: "2468", username: "manager-a", storeId: 8 });
    assert.equal(unauthorizedBranch.failureCode, AUTHORIZATION_ERRORS.unauthorizedBranch.code);
    assert.equal(unauthorizedBranch.checkedApprover.id, 31);
  });
});

test("missing authorization username or PIN returns the required-details error", async function () {
  const missingUsername = await evaluateApproverPinAuthorization({ pin: "2468", storeId: 7 });
  assert.equal(missingUsername.failureCode, "AUTH_REQUIRED");
  assert.equal(missingUsername.failureReason, "Please enter the required authorization details.");

  const result = await evaluateApproverPinAuthorization({ username: "manager-a", storeId: 7 });
  assert.equal(result.failureCode, "AUTH_REQUIRED");
  assert.equal(result.failureReason, "Please enter the required authorization details.");
});

test("authorization modals require Manager/Owner username or email and PIN", function () {
  const dashboard = read("views/cashier/dashboard.html");
  const receiptsUi = read("views/cashier/assets/cashier-receipts.js");
  const shiftSummary = read("views/cashier/shift-summary.html");

  assert.match(dashboard, /data-manager-authorization-username required/);
  assert.match(dashboard, /data-manager-authorization-pin required/);
  assert.match(dashboard, /managerAuthorizationUsernameInput\.required = true/);
  assert.match(dashboard, /managerAuthorizationUsernameField\.hidden = false/);
  assert.match(receiptsUi, /data-refund-auth-username required/);
  assert.match(receiptsUi, /data-refund-auth-pin required/);
  assert.match(shiftSummary, /data-auth-username required/);
  assert.match(shiftSummary, /data-auth-secret required/);
});

test("authorization code does not use account creation branch as an approval condition", function () {
  const authorizationService = read("backend/services/authorizationService.js");
  const shiftSummaryService = read("backend/services/shiftSummaryService.js");

  assert.doesNotMatch(authorizationService, /created_by|createdBy|creation branch/i);
  assert.match(authorizationService, /user_stores/);
  assert.match(authorizationService, /evaluateApproverPinAuthorization/);
  assert.match(shiftSummaryService, /resolveAuthorizedApproverByPin/);
  assert.doesNotMatch(shiftSummaryService, /role === "owner" \|\| Number\(authorizer/);
});

test("cashier shift summary reports are restricted to the branch approved by the current approver", function () {
  const shiftSummaryService = read("backend/services/shiftSummaryService.js");
  const shiftSummaryPage = read("views/cashier/shift-summary.html");

  assert.match(shiftSummaryService, /authorizedStoreId: branch\.storeId/);
  assert.match(shiftSummaryService, /resolveReportFilters\(context\.query \|\| \{\}, \{/);
  assert.match(shiftSummaryService, /const requestedStoreId = requestedReportStoreId\(query\)/);
  assert.match(shiftSummaryService, /approverAssignedStoreIds\(currentApprover\)\.includes\(storeId\)/);
  assert.match(shiftSummaryService, /users\.is_active = 1/);
  assert.match(shiftSummaryService, /users\.is_activated = 1/);
  assert.match(shiftSummaryService, /stores\.is_active = 1/);
  assert.match(shiftSummaryService, /cashier_transactions\.cashier_id = \?/);
  assert.match(shiftSummaryPage, /const canSelect = stores\.length > 1/);
  assert.match(shiftSummaryPage, /function uniqueStoresById\(stores\)/);
  assert.match(shiftSummaryPage, /function hideStoreFilterControl\(\)/);
  assert.match(shiftSummaryPage, /<option value="">Loading stores\.\.\.<\/option>/);
});

test("cashier refund authorization UI and service require PIN instead of manager password", function () {
  const receiptWorkflow = read("backend/services/receiptWorkflowService.js");
  const receiptsUi = read("views/cashier/assets/cashier-receipts.js");

  assert.match(receiptWorkflow, /authorizationError\("required"\)/);
  assert.match(receiptWorkflow, /evaluateApproverPinAuthorization/);
  assert.doesNotMatch(receiptWorkflow, /findApproverByCredentials/);
  assert.match(receiptsUi, /data-refund-auth-pin/);
  assert.doesNotMatch(receiptsUi, /data-refund-auth-password/);
});

test("cashier authorization modals display backend messages and retain stable error codes", function () {
  const api = read("assets/js/api.js");
  const dashboard = read("views/cashier/dashboard.html");
  const receiptsUi = read("views/cashier/assets/cashier-receipts.js");
  const shiftSummaryUi = read("views/cashier/shift-summary.html");

  assert.match(api, /httpError\.errorCode = data\.errorCode \|\| null/);
  assert.match(dashboard, /api\.js\?v=authorization-errors-1/);
  assert.match(read("views/cashier/receipts.html"), /api\.js\?v=authorization-errors-1/);
  assert.match(shiftSummaryUi, /api\.js\?v=authorization-errors-1/);
  assert.match(dashboard, /managerAuthorizationError\.textContent = error\.message/);
  assert.match(receiptsUi, /errorDetails\.message \|\| "Authorization could not be completed due to a system error\. Please try again\."/);
  assert.match(shiftSummaryUi, /showError\(error\.message \|\| "Authorization could not be completed due to a system error\. Please try again\."\)/);
});

test("reward void authorization accepts zero-value reward audit details", function () {
  const authorizationService = read("backend/services/authorizationService.js");
  const dashboard = read("views/cashier/dashboard.html");

  assert.match(dashboard, /isReward: Boolean\(product\.isReward\)/);
  assert.match(dashboard, /rewardRedemptionCode: product\.rewardRedemptionCode \|\| product\.reward_redemption_code \|\| ""/);
  assert.match(authorizationService, /function isRewardVoidDetail\(detail\)/);
  assert.match(authorizationService, /const isRewardVoid = isRewardVoidDetail\(detail\)/);
  assert.match(authorizationService, /!\isRewardVoid && unitPrice <= 0 && total <= 0/);
  assert.match(authorizationService, /\(!productId && !isRewardVoid\)/);
});

test("assigned store ids normalize arrays and comma-delimited database values", function () {
  assert.deepEqual(approverAssignedStoreIds({ store_ids: "2,4,4,6" }), [2, 4, 6]);
  assert.deepEqual(approverAssignedStoreIds({ storeIds: [3, "5", 0, "x"] }), [3, 5]);
});

test("void item and void sale flows require manager PIN authorization", function () {
  const cashierProductsApi = read("backend/api/cashier/cashierProductsApi.js");
  const productService = read("backend/services/productService.js");
  const dashboard = read("views/cashier/dashboard.html");

  assert.match(cashierProductsApi, /const authorizationResult = await authorizeManagerOverride/);
  assert.match(cashierProductsApi, /actionType: "Void Sale"/);
  assert.match(cashierProductsApi, /storeId,/);
  assert.match(cashierProductsApi, /reasonRequired: true/);
  assert.doesNotMatch(cashierProductsApi, /requiresAuthorization/);
  assert.match(productService, /Manager authorization is required to void this sale\./);
  assert.match(productService, /Manager authorization is not valid for this branch\./);
  assert.match(dashboard, /data-manager-authorization-pin required/);

  const voidSaleStart = dashboard.indexOf("async function voidSale()");
  const voidItemStart = dashboard.indexOf("async function confirmVoidSelectedQuantity(event)");
  const voidSaleFlow = dashboard.slice(voidSaleStart, voidItemStart);
  const voidItemFlow = dashboard.slice(voidItemStart, dashboard.indexOf("function cancelVoidItem()", voidItemStart));
  assert.match(voidSaleFlow, /await requestManagerAuthorization/);
  assert.match(voidSaleFlow, /showUsername: true/);
  assert.match(voidItemFlow, /await requestManagerAuthorization/);
  assert.match(voidItemFlow, /showUsername: true/);
});

test("all POS PIN-protected workflows use the shared database-backed authorization path", function () {
  const authorizationApi = read("backend/api/shared/authorizationApi.js");
  const cashierProductsApi = read("backend/api/cashier/cashierProductsApi.js");
  const receiptWorkflow = read("backend/services/receiptWorkflowService.js");
  const shiftSummaryService = read("backend/services/shiftSummaryService.js");
  const cashierReceiptsApi = read("backend/api/cashier/cashierReceiptsApi.js");
  const apiClient = read("assets/js/api.js");

  assert.match(authorizationApi, /authorizeManagerOverride\(req\.body \|\| \{\}, req\.user \|\| null\)/);
  assert.match(cashierProductsApi, /authorizeManagerOverride\(Object\.assign/);
  assert.match(receiptWorkflow, /evaluateApproverPinAuthorization\(\{/);
  assert.match(shiftSummaryService, /resolveAuthorizedApproverByPin\(\{/);
  assert.match(cashierReceiptsApi, /authorizeReceiptRefund\(req\.params\.identifier, req\.body \|\| \{\}, req\.user \|\| null\)/);
  assert.match(apiClient, /authorizeManagerOverride/);
  assert.match(apiClient, /authorizeReceiptRefund/);
});

test("void sale audit accepts legitimate zero-value and reward lines", function () {
  assert.doesNotThrow(function () {
    validateVoidAuditPayload("Void Sale", {
      items: [
        { productId: 12, name: "Free promotional item", quantity: 1, unitPrice: 0 },
        { productId: "reward-claim-4", isReward: true, name: "Loyalty reward", quantity: 1, unitPrice: 0 }
      ],
      subtotal: 25,
      finalAmount: 25
    }, {});
  });

  assert.throws(function () {
    validateVoidAuditPayload("Void Sale", {
      items: [{ productId: 12, name: "Invalid item", quantity: 1, unitPrice: -1 }],
      subtotal: 25,
      finalAmount: 25
    }, {});
  }, /Please enter the required authorization details/);
});
