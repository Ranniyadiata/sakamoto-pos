const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  accessibleStoreIds,
  hasAllBranchAccess,
  isRestrictedUser,
  noStoreAccess
} = require("../backend/utils/storeAccess");
const {
  activeBranchForSession,
  applyBranchContext,
  branchById,
  publicBranchList
} = require("../backend/services/branchSessionService");
const { requireCashierActiveBranch } = require("../backend/middleware/authMiddleware");
const { listTransferRequestSourceBranches } = require("../backend/services/storeService");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("request transfer uses the shared API client for product loads and submissions", function () {
  const api = read("assets/js/api.js");
  const page = read("assets/js/request-transfer-items-page-v4.js");

  assert.match(api, /getTransferRequestSourceProducts\(storeId\)\s*\{\s*return request\("\/api\/shared\/products"/);
  assert.match(api, /saveTransferRequest\(transferRequest\)\s*\{\s*return request\(roleBase \+ "\/inventory\/transfer-requests"/);
  assert.match(page, /SakamotoApi\.getTransferRequestSourceProducts\(branchId\)/);
  assert.match(page, /SakamotoApi\.saveTransferRequest\(/);
  assert.doesNotMatch(page, /window\.fetch\("\/api\//);
});

test("cashier data scope includes all authorized branches, not only the active branch", function () {
  const cashier = {
    role: "cashier",
    storeIds: [1, 2, 3],
    activeBranchId: 2,
    availableAllStores: false
  };

  assert.deepEqual(accessibleStoreIds(cashier), [1, 2, 3]);
  assert.equal(noStoreAccess(cashier), false);
});

test("multi-branch cashiers retain their authorized scope while POS still requires an active branch", function () {
  const cashier = {
    role: "cashier",
    storeIds: [1, 2],
    availableAllStores: false,
    branchSelectionRequired: true
  };

  assert.deepEqual(accessibleStoreIds(cashier), [1, 2]);
  assert.equal(hasAllBranchAccess(cashier), false);
  assert.equal(noStoreAccess(cashier), false);
});

test("single-branch cashiers receive an automatic active branch context", function () {
  const branches = [{ id: 7, name: "Main Branch" }];
  const activeBranch = activeBranchForSession({}, branches);
  const user = applyBranchContext({ id: 9, role: "cashier", username: "reham" }, branches, activeBranch);

  assert.equal(user.branchSelectionRequired, false);
  assert.equal(user.activeBranchId, 7);
  assert.equal(user.activeBranchName, "Main Branch");
  assert.deepEqual(accessibleStoreIds(user), [7]);
});

test("all requested roles derive branch scope from explicit authorization data", function () {
  ["owner", "manager", "cashier"].forEach(function (role) {
    const singleBranch = { role, availableAllStores: false, assignedBranches: [{ id: 4, name: "Branch A" }] };
    const multiBranch = { role, availableAllStores: false, assignedBranches: [{ id: 4 }, { id: 8 }] };
    const allBranches = { role, availableAllStores: true, assignedBranches: [{ id: 4 }] };

    assert.deepEqual(accessibleStoreIds(singleBranch), [4]);
    assert.equal(hasAllBranchAccess(singleBranch), false);
    assert.equal(isRestrictedUser(singleBranch), true);
    assert.equal(noStoreAccess(singleBranch), false);
    assert.deepEqual(accessibleStoreIds(multiBranch), [4, 8]);
    assert.equal(hasAllBranchAccess(multiBranch), false);
    assert.equal(isRestrictedUser(multiBranch), true);
    assert.equal(hasAllBranchAccess(allBranches), true);
    assert.equal(isRestrictedUser(allBranches), false);
    assert.deepEqual(accessibleStoreIds(allBranches), []);
  });
});

test("owners without assigned branches or an explicit all-branches grant have no branch access", function () {
  const assignedOwner = {
    role: "owner",
    availableAllStores: false,
    storeIds: [4]
  };
  const unrestrictedOwner = {
    role: "owner"
  };

  assert.equal(hasAllBranchAccess(assignedOwner), false);
  assert.deepEqual(accessibleStoreIds(assignedOwner), [4]);
  assert.equal(hasAllBranchAccess(unrestrictedOwner), false);
  assert.deepEqual(accessibleStoreIds(unrestrictedOwner), []);
  assert.equal(isRestrictedUser(unrestrictedOwner), true);
  assert.equal(noStoreAccess(unrestrictedOwner), true);
});

test("branch access treats string zero as no all-branches grant for every staff role", function () {
  ["owner", "manager", "cashier"].forEach(function (role) {
    const user = { role, available_all_stores: "0", all_branch_access: "false", store_ids: "6" };

    assert.equal(hasAllBranchAccess(user), false);
    assert.deepEqual(accessibleStoreIds(user), [6]);
  });
});

test("transfer source branch discovery requires an authorized requesting branch", async function () {
  await assert.rejects(
    listTransferRequestSourceBranches({ role: "manager", availableAllStores: false, storeIds: [] }),
    { status: 403, message: "A requesting branch assignment is required to request inventory." }
  );
  await assert.rejects(
    listTransferRequestSourceBranches({ role: "cashier", storeIds: [1] }),
    { status: 403, message: "This account cannot request transfer inventory." }
  );
});

test("multi-branch cashiers must select an assigned branch before POS access", function () {
  const branches = [
    { id: 1, name: "Main Branch" },
    { id: 2, name: "Branch 2" }
  ];
  const user = applyBranchContext({ id: 9, role: "cashier", username: "reham" }, branches, null);

  assert.equal(user.branchSelectionRequired, true);
  assert.equal(user.activeBranchId, null);
  assert.deepEqual(publicBranchList(user), branches);
  assert.equal(branchById(publicBranchList(user), 3), null);
});

test("cashier API middleware blocks sessions that still need branch selection", function () {
  const req = { user: { role: "cashier", branchSelectionRequired: true } };
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    }
  };
  let nextCalled = false;

  requireCashierActiveBranch(req, res, function () {
    nextCalled = true;
  });

  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 428);
  assert.equal(res.body.code, "BRANCH_SELECTION_REQUIRED");
});

test("branch status rules are enforced centrally for selectors, login, and writes", function () {
  const branchSession = read("backend/services/branchSessionService.js");
  const storeService = read("backend/services/storeService.js");
  const storesApi = read("backend/api/shared/storesApi.js");
  const authService = read("backend/services/authService.js");
  const branchStatus = read("backend/utils/branchStatus.js");

  assert.match(branchSession, /stores WHERE id IN \(\?\) AND is_active = 1/);
  assert.match(branchSession, /if \(hasAllStores\) \{/);
  assert.match(storeService, /const activeFilter = includeInactive \? "" : " AND stores\.is_active = 1"/);
  assert.match(storeService, /contactNumber: nullableText\(Object\.prototype\.hasOwnProperty\.call\(body, "contactNumber"\) \? body\.contactNumber : body\.contact_number\)/);
  assert.match(storeService, /Branch contact number is required/);
  assert.match(storeService, /if \(!store\.country\) throw httpError\(400, "Country is required\."/);
  assert.match(storeService, /contact_number/);
  assert.match(storeService, /store\.isActive \? 1 : 0/);
  assert.match(storeService, /Only owner users can permanently delete branches/);
  assert.match(storeService, /hasAllBranchAccess\(user\)\) return true/);
  assert.match(storeService, /You do not have permission to manage one or more selected branches/);
  assert.match(storeService, /validateStoresCanBeDeleted/);
  assert.match(storeService, /DELETE FROM stores WHERE id IN \(\?\)/);
  assert.doesNotMatch(storeService, /UPDATE stores SET is_active = 0/);
  assert.match(storesApi, /deleteStores/);
  assert.match(storesApi, /bulk-delete/);
  assert.match(storesApi, /includeInactive/);
  assert.doesNotMatch(storesApi, /unrestricted:/);
  assert.doesNotMatch(storeService, /const unrestricted = settings\.unrestricted/);
  assert.match(authService, /DEACTIVATED_BRANCH_MESSAGE/);
  assert.match(branchStatus, /This branch has been deactivated\. Please contact the system administrator\./);
  assert.match(branchStatus, /async function assertActiveBranch/);
});

test("editing a branch updates the existing store record and refreshes every editable field", function () {
  const storeService = read("backend/services/storeService.js");
  const storesApi = read("backend/api/shared/storesApi.js");
  const sharedRoutes = read("backend/routes/sharedRoutes.js");
  const api = read("assets/js/api.js");
  const branchModule = read("assets/js/owner-store-module.js");
  const ownerBranchPage = read("views/owner/store/branch-management.html");
  const managerBranchPage = read("views/manager/store/branch-management.html");
  const updateSql = storeService.slice(
    storeService.indexOf("async function updateStore"),
    storeService.indexOf("async function deleteStores")
  );
  const submitHandler = branchModule.slice(
    branchModule.indexOf('form.addEventListener("submit"'),
    branchModule.indexOf("var contactInput = form.elements.contactNumber")
  );

  assert.match(sharedRoutes, /router\.use\("\/stores", allowRoles/);
  assert.match(storesApi, /router\.put\("\/:id"/);
  assert.match(storesApi, /updateStore\(req\.params\.id, req\.body/);
  assert.match(api, /updateStore\(id, store\)[\s\S]*?method: "PUT"[\s\S]*?JSON\.stringify\(store\)[\s\S]*?notifyStoreListChanged\(\)/);
  ["name", "address", "city", "province", "postalCode", "contactNumber", "country", "description"].forEach(function (field) {
    assert.match(submitHandler, new RegExp("form\\.elements\\." + field + "\\.value\\.trim\\(\\)"));
  });
  ["name", "address", "city", "province", "postal_code", "contact_number", "country", "description"].forEach(function (column) {
    assert.match(updateSql, new RegExp("\\b" + column + "\\s*="));
  });
  assert.match(updateSql, /WHERE id = \?/);
  assert.match(updateSql, /getStoreRowById\(storeId\)/);
  assert.match(submitHandler, /result\.store/);
  assert.match(submitHandler, /isSavingBranch/);
  assert.match(submitHandler, /saveBranchButton\.textContent = "Saving\.\.\."/);
  assert.match(submitHandler, /Branch Updated Successfully/);
  assert.match(submitHandler, /The branch information has been updated successfully\./);
  assert.match(submitHandler, /Failed to Update Branch/);
  assert.match(submitHandler, /Unable to update the branch information\. Please try again\./);
  assert.doesNotMatch(submitHandler, /window\.alert/);
  assert.match(branchModule, /sakamoto:stores-changed", loadData/);
  assert.match(branchModule, /event\.key === "sakamotoStoresUpdatedAt"\) loadData/);
  assert.match(ownerBranchPage, /owner-store-module\.js\?v=branch-edit-global-update-1/);
  assert.match(managerBranchPage, /owner-store-module\.js\?v=branch-edit-global-update-1/);
});

test("store update service writes all fields against the existing branch ID", async function () {
  const pool = require("../backend/config/database");
  const { updateStore } = require("../backend/services/storeService");
  const originalExecute = pool.execute;
  const previousStore = {
    id: 41,
    name: "Old Branch",
    address: "Old Address",
    city: "Old City",
    province: "Old Province",
    postal_code: "1000",
    contact_number: "09170000000",
    country: "Philippines",
    description: "Old description",
    manager_id: null,
    is_active: 1,
    created_at: "2026-01-01",
    updated_at: "2026-01-01"
  };
  let currentStore = Object.assign({}, previousStore);
  let updateSql = "";
  let updateParams = [];
  pool.execute = async function (sql, params) {
    if (/^ALTER TABLE stores ADD COLUMN/.test(sql)) {
      throw Object.assign(new Error("Column already exists"), { code: "ER_DUP_FIELDNAME" });
    }
    if (/^ALTER TABLE stores ADD INDEX/.test(sql)) {
      throw Object.assign(new Error("Index already exists"), { code: "ER_DUP_KEYNAME" });
    }
    if (/^SELECT 1 FROM information_schema.tables/.test(sql)) return [[{ exists: 1 }], []];
    if (/^SELECT stores\.id, stores\.name/.test(sql)) return [[Object.assign({}, currentStore)], []];
    if (/^UPDATE stores/.test(sql)) {
      updateSql = sql;
      updateParams = params;
      currentStore = Object.assign({}, currentStore, {
        name: params[0],
        address: params[1],
        city: params[2],
        province: params[3],
        postal_code: params[4],
        country: params[5],
        description: params[6],
        contact_number: params[7],
        manager_id: params[8],
        is_active: params[9]
      });
      return [{ affectedRows: 1 }, []];
    }
    return [{ affectedRows: 0 }, []];
  };

  try {
    const result = await updateStore(41, {
      name: "New Branch",
      address: "New Address",
      city: "New City",
      province: "New Province",
      postalCode: "2000",
      contactNumber: "09999999999",
      country: "New Country",
      description: "New description",
      status: "active"
    }, { role: "owner", availableAllStores: true });

    assert.match(updateSql, /WHERE id = \?/);
    assert.deepEqual(updateParams, [
      "New Branch", "New Address", "New City", "New Province", "2000",
      "New Country", "New description", "09999999999", null, 1, 41
    ]);
    assert.equal(result.id, 41);
    assert.equal(result.store.id, 41);
    assert.equal(result.store.name, "New Branch");
    assert.equal(result.store.address, "New Address");
    assert.equal(result.store.city, "New City");
    assert.equal(result.store.province, "New Province");
    assert.equal(result.store.postalCode, "2000");
    assert.equal(result.store.contactNumber, "09999999999");
    assert.equal(result.store.country, "New Country");
    assert.equal(result.store.description, "New description");
  } finally {
    pool.execute = originalExecute;
  }
});

test("request-transfer branch selector loads eligible destinations and excludes the current branch", function () {
  const requestTransferPage = read("assets/js/request-transfer-items-page-v4.js");
  const legacyRequestTransferPage = read("assets/js/request-transfer-items-page.js");
  const storesApi = read("backend/api/shared/storesApi.js");
  const productReadApi = read("backend/api/shared/productReadApi.js");
  const workspace = read("assets/js/role-workspace.js");

  assert.match(requestTransferPage, /SakamotoApi\.getTransferRequestSourceBranches\(\)/);
  assert.match(requestTransferPage, /async function loadRequestSourceBranches\(select, requestingStoreId,/);
  assert.match(requestTransferPage, /Loading available branches\.\.\./);
  assert.doesNotMatch(requestTransferPage, /Loading authorized branches/);
  assert.match(storesApi, /router\.get\("\/transfer-request-sources"/);
  assert.match(storesApi, /listTransferRequestSourceBranches\(req\.user \|\| null\)/);
  const storeService = read("backend/services/storeService.js");
  assert.match(storeService, /async function listTransferRequestSourceBranches\(user\)/);
  assert.match(storeService, /WHERE is_active = 1 AND LOWER\(TRIM\(name\)\) <> 'all stores'/);
  assert.match(storeService, /A requesting branch assignment is required to request inventory/);
  assert.match(requestTransferPage, /loadRequestSourceBranches\([\s\S]*?requestingBranchId/);
  assert.doesNotMatch(requestTransferPage, /SakamotoApi\.getStores\(\{ scope: "transfer-destination" \}\)/);
  assert.doesNotMatch(requestTransferPage, /fetch\("\/api\/shared\/stores\?scope=transfer-destination"/);
  assert.match(legacyRequestTransferPage, /\/api\/shared\/stores\?scope=transfer-destination/);
  assert.match(requestTransferPage, /No other active branches are available to request from\./);
  assert.match(requestTransferPage, /data-available-products-section hidden/);
  assert.match(requestTransferPage, /class="table-footer table-pagination" data-available-products-pagination data-pagination="manual"/);
  assert.match(requestTransferPage, /data-available-products-prev/);
  assert.match(requestTransferPage, /data-available-products-next/);
  assert.match(requestTransferPage, /data-available-products-page-size/);
  assert.match(requestTransferPage, /productSearch\.addEventListener\("input", resetAvailableProductsPage\)/);
  assert.match(requestTransferPage, /Search product or scan barcode/);
  assert.match(requestTransferPage, /productSearch\.addEventListener\("keydown"/);
  assert.match(requestTransferPage, /normalizeProductSearch\(product\.barcode\)/);
  assert.match(requestTransferPage, /product\.barcode, product\.productCode/);
  assert.match(requestTransferPage, /categoryFilter\.addEventListener\("change", resetAvailableProductsPage\)/);
  assert.match(requestTransferPage, /brandFilter\.addEventListener\("change", resetAvailableProductsPage\)/);
  assert.match(requestTransferPage, /const visibleRows = rows\.slice\(start, start \+ availableProductsPageSize\)/);
  assert.match(requestTransferPage, /Please select a branch to view available products\./);
  assert.match(requestTransferPage, /SakamotoApi\.getTransferRequestSourceProducts\(branchId\)/);
  assert.match(requestTransferPage, /SakamotoApi\.saveTransferRequest\(/);
  assert.doesNotMatch(requestTransferPage, /async function requestJson/);
  assert.match(requestTransferPage, /const requestId = \+\+productLoadRequest/);
  assert.match(requestTransferPage, /selectedItems = \[\]/);
  assert.match(requestTransferPage, /if \(!requestFromBranch\.value\) \{\s*hideAvailableProducts\(\)/);
  assert.match(requestTransferPage, /data-preserve-branch-options="true"/);
  assert.match(requestTransferPage, /if \(!page \|\| page\.dataset\.requestTransferReady === "true"\) return/);
  assert.doesNotMatch(requestTransferPage, /restoreRequestBranchVisibility\(existingRequestBranch\)/);
  assert.match(requestTransferPage, /Number\(store && \(store\.id \|\| store\.storeId \|\| store\.store_id\)\) === currentBranchId/);
  assert.match(requestTransferPage, /Number\(branch\.id \|\| branch\.storeId \|\| branch\.store_id\) !== currentRequestingBranchId/);
  assert.match(requestTransferPage, /Select the branch you are requesting from\./);
  assert.doesNotMatch(workspace, /select\.dataset\.preserveBranchOptions === "true"/);
  const sharedRoutes = read("backend/routes/sharedRoutes.js");
  assert.match(sharedRoutes, /const allowStoreReadRoles = allowRoles\("owner", "manager", "admin", "cashier"\)/);
  assert.match(sharedRoutes, /router\.use\("\/stores", \(req, res, next\) =>/);
  assert.match(sharedRoutes, /const allowTransferRequestSourceRoles = allowRoles\("owner", "manager"\)/);
  assert.match(sharedRoutes, /req\.path === "\/transfer-request-sources"[\s\S]*?allowTransferRequestSourceRoles/);
  assert.match(productReadApi, /request-transfer-source/);
  assert.match(productReadApi, /!hasAllBranchAccess\(user\) && !accessibleStoreIds\(user\)\.length/);
  assert.doesNotMatch(productReadApi, /accessibleStoreIds\(user\)\.includes\(storeId\)/);
  assert.match(productReadApi, /assignedStoreIds: \[storeId\]/);
  assert.match(productReadApi, /activeBranchId: storeId/);
  assert.match(productReadApi, /assignedBranches: \[\{ id: storeId \}\]/);
  assert.match(productReadApi, /branchIds: \[storeId\]/);
  assert.match(productReadApi, /A requesting branch assignment is required to request inventory/);
  assert.match(productReadApi, /const scopedProducts = await listProducts\(scopedUser\)/);
});

test("inactive branches are blocked from new branch operations", function () {
  const productService = read("backend/services/productService.js");
  const holdService = read("backend/services/holdTransactionService.js");
  const transferService = read("backend/services/transferOrderService.js");
  const purchaseService = read("backend/services/purchaseOrderService.js");
  const inventoryService = read("backend/services/inventoryService.js");
  const loyaltyService = read("backend/services/customerLoyaltyService.js");
  const storeModule = read("assets/js/owner-store-module.js");

  assert.match(productService, /assertActiveBranch\(saleStoreId/);
  assert.match(productService, /SELECT id FROM stores WHERE is_active = 1 ORDER BY id ASC/);
  assert.match(holdService, /assertActiveBranch\(storeId/);
  assert.match(transferService, /assertActiveBranch\(order\.sourceStoreId/);
  assert.match(transferService, /assertActiveBranch\(order\.destinationStoreId/);
  assert.match(transferService, /assertActiveBranch\(order\.destination_store_id/);
  assert.match(purchaseService, /assertActiveBranch\(purchaseOrder\.storeId/);
  assert.match(purchaseService, /assertActiveBranch\(order\.store_id/);
  assert.match(inventoryService, /SELECT id, name FROM stores WHERE id IN \(\?\) AND is_active = 1/);
  assert.match(loyaltyService, /assertActiveBranch\(storeId/);
  assert.match(storeModule, /Deactivate Branch/);
  assert.match(storeModule, /Historical records will remain available/);
  assert.match(storeModule, /getStores\(\{ includeInactive: true \}\)/);
  assert.match(storeModule, /Deactivated/);
});
