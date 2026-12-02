const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const workspace = fs.readFileSync(path.join(root, "assets/js/role-workspace.js"), "utf8");
const api = fs.readFileSync(path.join(root, "assets/js/api.js"), "utf8");

test("accessible branch records are deduplicated and single-branch checks use the resolved store list", function () {
  const uniqueStoresStart = workspace.indexOf("function uniqueStoresById(stores)");
  const uniqueStoresEnd = workspace.indexOf("function observePageBranchFilter()", uniqueStoresStart);
  const uniqueStores = workspace.slice(uniqueStoresStart, uniqueStoresEnd);
  const singleBranchStart = workspace.indexOf("function removeSingleBranchAllStoresControls");
  const singleBranchEnd = workspace.indexOf("function restoreBranchSelectionVisibility", singleBranchStart);
  const singleBranch = workspace.slice(singleBranchStart, singleBranchEnd);

  assert.match(uniqueStores, /Number\(store && store\.id\)/);
  assert.match(uniqueStores, /String\(store && store\.name \|\| ""\)/);
  assert.doesNotMatch(uniqueStores, /\bbranch\.(id|name)\b/);
  assert.match(singleBranch, /if \(stores\.length > 1\)/);
  assert.doesNotMatch(singleBranch, /\bbranches\.length\b/);
  assert.match(singleBranch, /scope\.querySelectorAll\("\[data-store-dropdown\], \.store-dropdown"\)/);
  assert.doesNotMatch(singleBranch, /\[data-store-selection-card\]/);
});

test("shared store selectors load current accessible stores through a retryable lifecycle", function () {
  assert.match(workspace, /requestJson\("\/api\/shared\/stores", \{ cache: "no-store" \}\)/);
  assert.match(workspace, /accessibleStoresCacheTtl = 30000/);
  assert.match(workspace, /accessibleStoresRetryAt = Date\.now\(\) \+ 5000/);
  assert.match(workspace, /select\[data-store-filter\]:not\(\[data-page-managed-store-filter='true'\]\)/);
  assert.match(workspace, /Loading stores\.\.\./);
  assert.match(workspace, /Unable to load stores/);
  assert.match(workspace, /populateAccessibleStoreSelect\(item, stores\)/);
  assert.match(workspace, /select\.options\)\.some\(function \(option\) \{ return option\.value === previousValue; \}\)\) \{\s*select\.value = previousValue;/);
  assert.match(workspace, /new MutationObserver\(function \(\) \{\s*if \(pending\) return;/);
  assert.match(workspace, /hydrateCurrentUserFromSession\(\)\.finally\(retryPageStoreFilters\)/);
  assert.doesNotMatch(workspace, /setTimeout\(initPageStoreFilter,\s*\d+\)/);
});

test("successful branch writes invalidate store selectors across tabs and pages", function () {
  assert.match(api, /function notifyStoreListChanged\(\)/);
  assert.match(api, /sakamotoStoresUpdatedAt/);
  assert.match(api, /sakamoto:stores-changed/);
  assert.match(api, /saveStore\(store\)[\s\S]*?notifyStoreListChanged\(\)/);
  assert.match(api, /updateStore\(id, store\)[\s\S]*?notifyStoreListChanged\(\)/);
  assert.match(api, /deleteStore\(id\)[\s\S]*?notifyStoreListChanged\(\)/);
  assert.match(api, /deleteStores\(ids\)[\s\S]*?notifyStoreListChanged\(\)/);
  assert.match(workspace, /window\.addEventListener\("sakamoto:stores-changed", refreshPageStoreFilter\)/);
  assert.match(workspace, /event\.key === "sakamotoStoresUpdatedAt"/);
});

test("single-branch selectors are hidden while multi-branch selectors remain dynamic", function () {
  const storesApi = fs.readFileSync(path.join(root, "backend/api/shared/storesApi.js"), "utf8");
  const sharedRoutes = fs.readFileSync(path.join(root, "backend/routes/sharedRoutes.js"), "utf8");
  const isStoreSelectStart = workspace.indexOf("function isStoreSelect");
  const isStoreSelectEnd = workspace.indexOf("function ensureSingleStoreOption", isStoreSelectStart);
  const isStoreSelect = workspace.slice(isStoreSelectStart, isStoreSelectEnd);
  const singleBranchFlow = workspace.slice(
    workspace.indexOf("function removeSingleBranchAllStoresControls"),
    workspace.indexOf("function hideStoreSelectionContainer")
  );

  assert.match(isStoreSelect, /select\.hasAttribute\("data-preserve-branch-options"\)/);
  assert.match(singleBranchFlow, /if \(stores\.length > 1\)\s*\{\s*restoreStoreSelectionVisibility\(scope\)/);
  assert.match(singleBranchFlow, /ensureSingleStoreOption\(select, onlyStore\)/);
  assert.match(singleBranchFlow, /hideStoreSelectionContainer\(select\)/);
  assert.doesNotMatch(singleBranchFlow, /keepSingleStoreFilter|preserveReportStoreOptions/);
  assert.match(workspace, /function canShowAllStoresOption\(stores\)\s*\{\s*return uniqueStoresById\(stores \|\| \[\]\)\.length >= 2;/);
  assert.match(storesApi, /listStores\(req\.user \|\| null, \{ includeInactive \}\)/);
  assert.match(sharedRoutes, /router\.get\("\/stores", allowRoles\("owner", "manager", "admin", "cashier"\)/);
});

test("page-managed branch selectors preserve their authorized option IDs", function () {
  const isStoreSelectStart = workspace.indexOf("function isStoreSelect");
  const isStoreSelectEnd = workspace.indexOf("function ensureSingleStoreOption", isStoreSelectStart);
  const isStoreSelect = workspace.slice(isStoreSelectStart, isStoreSelectEnd);
  const requestPage = fs.readFileSync(path.join(root, "assets/js/request-transfer-items-page-v4.js"), "utf8");

  assert.match(isStoreSelect, /select\.hasAttribute\("data-preserve-branch-options"\)/);
  assert.match(requestPage, /data-preserve-branch-options="true"/);
});

test("all shared workspace script references bypass stale branch-selector caches", function () {
  const viewsRoot = path.join(root, "views");
  const htmlFiles = [];
  function collectHtmlFiles(directory) {
    fs.readdirSync(directory, { withFileTypes: true }).forEach(function (entry) {
      const entryPath = path.join(directory, entry.name);
      if (entry.isDirectory()) collectHtmlFiles(entryPath);
      else if (entry.isFile() && entry.name.endsWith(".html")) htmlFiles.push(entryPath);
    });
  }
  collectHtmlFiles(viewsRoot);

  const workspaceViews = htmlFiles.filter(function (file) {
    return /role-workspace\.js/.test(fs.readFileSync(file, "utf8"));
  });
  assert.ok(workspaceViews.length > 0);
  workspaceViews.forEach(function (file) {
    const html = fs.readFileSync(file, "utf8");
    if (/global-store-filter-lifecycle-\d+/.test(html)) {
      assert.match(html, /role-workspace\.js\?v=global-store-filter-lifecycle-(?:3|4)/, path.relative(root, file));
    }
    assert.doesNotMatch(html, /role-workspace\.js\?v=global-store-filter-lifecycle-1/, path.relative(root, file));
  });

  ["views/owner/product/add-items/add-items.html", "views/manager/product/add-items/add-items.html"].forEach(function (file) {
    assert.match(fs.readFileSync(path.join(root, file), "utf8"), /role-workspace\.js\?v=global-store-filter-lifecycle-4/, file);
  });

  ["views/owner/inventory/request-transfer-items-v3.html", "views/manager/inventory-management/request-transfer-items-v3.html"].forEach(function (file) {
    assert.match(fs.readFileSync(path.join(root, file), "utf8"), /role-workspace\.js\?v=global-store-filter-lifecycle-3/, file);
  });

  ["views/owner/assets/owner-nav.js", "views/manager/assets/manager-nav.js"].forEach(function (file) {
    assert.match(fs.readFileSync(path.join(root, file), "utf8"), /role-workspace\.js\?v=global-store-filter-lifecycle-3/, file);
  });
});

test("cashier branch controls are shown only when multiple assigned branches are available", function () {
  const cashierDashboard = fs.readFileSync(path.join(root, "views/cashier/dashboard.html"), "utf8");
  const cashierShiftSummary = fs.readFileSync(path.join(root, "views/cashier/shift-summary.html"), "utf8");

  assert.match(cashierDashboard, /function assignedBranches\(user\)/);
  assert.match(cashierDashboard, /changeBranchButton\.hidden = branches\.length <= 1/);
  assert.match(cashierShiftSummary, /const canSelect = stores\.length > 1/);
  assert.match(cashierShiftSummary, /if \(!canSelect\) \{[\s\S]*?hideStoreFilterControl\(\)/);
  assert.match(cashierShiftSummary, /'<option value="">All Stores<\/option>' \+ stores\.map/);
});
