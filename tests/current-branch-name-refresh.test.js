const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("cashier account menu displays the refreshed active branch, not a local name snapshot", function () {
  const page = read("views/cashier/dashboard.html");
  const script = read("views/cashier/assets/cashier.js");
  const api = read("assets/js/api.js");
  const contextStart = script.indexOf("function renderAccountContext");
  const contextEnd = script.indexOf("async function openProfileSettingsModal", contextStart);
  const renderContext = script.slice(contextStart, contextEnd);

  assert.match(page, /cashier\.js\?v=cashier-account-branch-stock-1/);
  assert.match(script, /SakamotoApi\.getCashierBranches\(\)/);
  assert.match(script, /SakamotoApi\.getStores\(\)/);
  assert.match(script, /currentBranchNameRequests = new WeakMap\(\)/);
  assert.match(script, /existingRequest && existingRequest\.storeId === storeId\) return existingRequest\.promise/);
  assert.match(script, /currentRequest && currentRequest\.promise === request/);
  assert.match(script, /currentStore[\s\S]*?Number\(store && \(store\.id \|\| store\.storeId \|\| store\.store_id\)\) === storeId/);
  assert.match(api, /getStores\(params\)[\s\S]*?\{ cache: "no-store" \}/);
  assert.match(script, /window\.addEventListener\("sakamoto:stores-changed", refreshAccountBranchData\)/);
  assert.match(script, /event\.key === "sakamotoStoresUpdatedAt"/);
  assert.match(renderContext, /accountMount\.dataset\.authoritativeBranchName/);
  assert.doesNotMatch(renderContext, /currentUser\.(?:activeBranchName|branchName|storeName|storeNames)/);
  assert.match(script, /Unable to load branch/);
  assert.match(script, /console\.error\("Unable to refresh the current cashier branch\."/);
});

test("transfer request page resolves and refreshes the current branch name from current store data", function () {
  const script = read("assets/js/request-transfer-items-page-v4.js");
  const currentBranchStart = script.indexOf("async function loadCurrentRequestBranchName");
  const currentBranchEnd = script.indexOf("function loadRequestSourceBranches", currentBranchStart);
  const loadCurrentBranch = script.slice(currentBranchStart, currentBranchEnd);
  const loadStart = script.indexOf("function loadRequestSourceBranches");
  const loadEnd = script.indexOf("function requestBranchErrorMessage", loadStart);
  const loadBranches = script.slice(loadStart, loadEnd);

  assert.match(script, /fieldMarkup\("requesting-branch", "Requesting Branch", "Loading current branch\.\.\."/);
  assert.match(script, /requestBranchFieldsMarkup\(branchChoices\)/);
  assert.match(script, /function requestBranchFieldsMarkup\(branches\)/);
  const stylesheet = read("assets/css/add-transfer-order.css");
  assert.match(stylesheet, /\.request-branch-row\s*\{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(stylesheet, /\.owner-page \.request-branch-row,[\s\S]*?grid-template-columns: 1fr !important/);
  assert.match(stylesheet, /\.owner-page \.request-branch-row \.field select,[\s\S]*?background-position: right 14px center !important/);
  assert.match(stylesheet, /\.owner-page \.request-product-toolbar \.field select,[\s\S]*?background-position: right 14px center !important/);
  assert.match(stylesheet, /\.owner-page \.request-selected-table th:nth-child\(2\),[\s\S]*?text-align: center !important/);
  assert.match(stylesheet, /\.owner-page \.request-products-table th:nth-child\(3\),[\s\S]*?text-align: center !important/);
  assert.match(stylesheet, /\.request-stock-status\.in-stock\s*\{[^}]*background:\s*#dcfce7;[^}]*color:\s*#15803d;/);
  assert.match(stylesheet, /\.request-stock-status\.low-stock\s*\{[^}]*background:\s*#ffedd5;[^}]*color:\s*#c2410c;/);
  assert.match(script, /stockStatusClass = "low-stock"/);
  assert.match(script, /request-stock-status ' \+ escapeHtml\(product\.stockStatusClass\)/);
  assert.match(script, /SakamotoApi\.getStores\(\)/);
  assert.match(script, /SakamotoApi\.getTransferRequestSourceBranches\(\)/);
  const api = read("assets/js/api.js");
  assert.match(api, /getTransferRequestSourceBranches\(\)[\s\S]*?window\.setTimeout[\s\S]*?controller\.abort\(\)[\s\S]*?Loading source branches timed out/);
  assert.match(loadCurrentBranch, /stores\.find\(function \(store\)/);
  assert.match(loadCurrentBranch, /Number\(store && \(store\.id \|\| store\.storeId \|\| store\.store_id\)\) === currentBranchId/);
  assert.match(loadCurrentBranch, /onCurrentBranch\("", null, 0, branches\)/);
  assert.match(loadCurrentBranch, /onCurrentBranch\(branchName\(currentStore\), null, currentBranchId, branches\)/);
  assert.match(script, /const requestingStoreId = requestingBranchId/);
  assert.match(script, /Select the branch you are requesting from\./);
  assert.match(script, /function requestBranchErrorMessage\(error\)/);
  assert.doesNotMatch(loadCurrentBranch, /setMessage\(/);
  assert.doesNotMatch(loadBranches, /setMessage\(/);
  assert.match(script, /data-request-toast role="alert" aria-live="assertive"/);
  assert.match(script, /if \(totalRequested > product\.availableStock\)/);
  assert.match(script, /has only " \+ product\.availableStock \+ " available/);
  assert.match(script, /function showRequestToast\(message\)/);
  assert.match(stylesheet, /\.request-transfer-toast\[hidden\]\s*\{\s*display: none !important;/);
  assert.match(loadBranches, /Number\(branch\.id \|\| branch\.storeId \|\| branch\.store_id\) !== currentRequestingBranchId/);
  assert.match(loadBranches, /console\.error\("Unable to load transfer request source branches\."/);
  assert.match(loadBranches, /setDestinationBranchMessage\(requestBranchErrorMessage\(error\)\)/);
  assert.match(script, /window\.addEventListener\("sakamoto:stores-changed", refreshRequestBranches\)/);
  assert.match(script, /event\.key === "sakamotoStoresUpdatedAt"/);
  assert.match(script, /Unable to load current branch/);
  assert.match(loadCurrentBranch, /console\.error\("Unable to refresh transfer request branch data\."/);
  assert.match(script, /requestingBranchResolved/);
});

test("cashier lock branch label resolves from the current store by ID without a hardcoded name", function () {
  const script = read("views/cashier/assets/cashier-lock.js");
  const contextStart = script.indexOf("function renderUserContext");
  const contextEnd = script.indexOf("function updateClock", contextStart);
  const context = script.slice(contextStart, contextEnd);

  assert.doesNotMatch(script, /Sakamoto Convenience Store/);
  assert.match(script, /data-lock-store-name>Branch unavailable/);
  assert.match(context, /refreshLockBranchName\(\)/);
  assert.match(script, /SakamotoApi\.getStores\(\)/);
  assert.match(script, /Number\(candidate && \(candidate\.id \|\| candidate\.storeId \|\| candidate\.store_id\)\) === storeId/);
  assert.match(script, /storeNode\.textContent = "Branch unavailable"/);
  assert.match(script, /event\.key === "sakamotoStoresUpdatedAt"/);
  assert.match(script, /window\.addEventListener\("sakamoto:stores-changed", refreshLockBranchName\)/);
});
