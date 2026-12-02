const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { assertCanCreateTransferOrder } = require("../backend/services/transferOrderService");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("transfer list pages load the refreshed mobile table stylesheet", () => {
  const owner = read("views/owner/inventory/transfer-items.html");
  const manager = read("views/manager/inventory-management/transfer-items.html");

  [owner, manager].forEach((html) => {
    assert.match(html, /transfer-orders-list\.css\?v=transfer-calendar-nowrap-1/);
    assert.match(html, /transfer-orders-list-page\.js\?v=branch-filter-fix-20261125-1/);
  });
});

test("Transfer Items keeps Last 30 Days on one line in the shared calendar", () => {
  const css = read("assets/css/transfer-orders-list.css");

  assert.match(css, /\.transfer-orders-page:not\(\.transfer-requests-page\) \.report-date-range-picker \.quick-range/);
  assert.match(css, /font-size:\s*0\.68rem !important/);
  assert.match(css, /white-space:\s*nowrap !important/);
});

test("transfer order statuses use colored badges without coloring full rows", () => {
  const css = read("assets/css/transfer-orders-list.css");
  const script = read("assets/js/transfer-orders-list-page.js");

  [
    "status-completed",
    "status-approved",
    "status-partially-received",
    "status-pending-approval",
    "status-completed-with-issues",
    "status-rejected",
    "status-cancelled"
  ].forEach((statusClass) => {
    assert.match(css, new RegExp("\\.transfer-orders-page \\.status-pill\\." + statusClass));
  });
  assert.match(css, /\.transfer-orders-page \.status-pill\.status-completed[\s\S]*?background:\s*#e8f5ee !important/);
  assert.match(css, /\.transfer-orders-page \.status-pill\.status-approved[\s\S]*?background:\s*#eaf3ff !important/);
  assert.match(css, /\.transfer-orders-page \.status-pill\.status-completed-with-issues[\s\S]*?background:\s*#fff3cd !important/);
  assert.match(css, /\.transfer-orders-page \.status-pill\.status-rejected[\s\S]*?background:\s*#fde8e8 !important/);
  assert.match(css, /\.transfer-orders-page \.status-pill\.status-cancelled[\s\S]*?background:\s*#f1f3f5 !important/);
  assert.match(css, /\.transfer-orders-page:not\(\.transfer-requests-page\) \.transfer-table \.status-pill[\s\S]*?border-radius:\s*2px !important/);
  assert.match(css, /\.transfer-requests-page \.transfer-table \.status-pill[\s\S]*?border-radius:\s*2px !important/);
  assert.match(script, /rowStatusClass = statusClass\(normalizeStatus\(row\.status \|\| "pending_approval"\)\)/);
  assert.match(script, /<tr class="transfer-row"/);
  assert.doesNotMatch(script, /status-row-/);
  assert.doesNotMatch(css, /\.status-row-/);
});

test("Transfer Items desktop width stays inside the workspace without changing responsive layouts", () => {
  const css = read("assets/css/transfer-orders-list.css");
  const desktopGuardIndex = css.lastIndexOf("@media (min-width: 1025px)");
  const desktopGuard = css.slice(desktopGuardIndex);

  assert.ok(desktopGuardIndex >= 0);
  assert.match(desktopGuard, /transfer-orders-page:not\(\.transfer-requests-page\)/);
  assert.match(desktopGuard, /width:\s*100% !important/);
  assert.match(desktopGuard, /max-width:\s*100% !important/);
  assert.doesNotMatch(css, /width:\s*calc\(100% \+ 28px\)/);
});

test("request creation belongs to Transfer Requests and not Transfer Items", () => {
  const transferItems = read("assets/js/transfer-orders-list-page.js");
  const transferRequests = read("assets/js/transfer-requests-page.js");
  const ownerItemsPage = read("views/owner/inventory/transfer-items.html");
  const managerItemsPage = read("views/manager/inventory-management/transfer-items.html");

  assert.doesNotMatch(transferItems, /request-transfer-button/);
  assert.doesNotMatch(transferItems, /request-transfer-items-v3\.html/);
  assert.match(transferRequests, /request-transfer-button/);
  assert.match(transferRequests, /request-transfer-items-v3\.html/);
  assert.match(ownerItemsPage, /transfer-orders-list-page\.js\?v=branch-filter-fix-20261125-1/);
  assert.match(managerItemsPage, /transfer-orders-list-page\.js\?v=branch-filter-fix-20261125-1/);
});

test("transfer order creation visibility is based on accessible branch count", () => {
  const listPage = read("assets/js/transfer-orders-list-page.js");
  const createPage = read("assets/js/add-transfer-order-page.js");

  assert.doesNotMatch(listPage, /<button[^>]*add-transfer-button/);
  assert.match(listPage, /syncTransferOrderCreationAccess\(results\[1\]\.stores \|\| \[\]\)/);
  assert.match(listPage, /if \(branchIds\.size < 2\)/);
  assert.match(listPage, /if \(addTransferButton\) addTransferButton\.remove\(\)/);
  assert.match(listPage, /addTransferButton = document\.createElement\("button"\)/);
  assert.match(listPage, /transferToolbarActions\.insertBefore\(addTransferButton, transferSearchField\)/);
  assert.doesNotMatch(listPage, /request-transfer-button/);

  assert.match(createPage, /verifyTransferOrderCreationAccess\(\)\.then/);
  assert.match(createPage, /return branchIds\.size > 1/);
  assert.match(createPage, /window\.location\.replace\("transfer-items\.html"\)/);
});

test("transfer order creation is forbidden in the service for fewer than two accessible active branches", () => {
  const service = read("backend/services/transferOrderService.js");
  const createStart = service.indexOf("async function createTransferOrder(body, user)");
  const createEnd = service.indexOf("async function createTransferOrderFromRequest", createStart);
  const createFunction = service.slice(createStart, createEnd);

  assert.match(service, /async function accessibleActiveTransferBranchCount\(user, connection\)/);
  assert.match(service, /COUNT\(\*\) AS branch_count/);
  assert.match(service, /stores\.is_active = 1/);
  assert.match(service, /if \(branchCount < 2\)/);
  assert.match(service, /httpError\(403, "Transfer Orders can only be created by users with access to multiple branches\."\)/);
  assert.match(createFunction, /await assertCanCreateTransferOrder\(user, connection\)/);
});

test("transfer creation authorization uses branch access without role names", async () => {
  const connection = {
    query: async function (_sql, params) {
      const branchIds = Array.isArray(params[0]) ? params[0] : [];
      return [[{ branch_count: branchIds.length }]];
    }
  };

  await assert.rejects(
    assertCanCreateTransferOrder({ storeIds: [7] }, connection),
    function (error) {
      return error && error.status === 403;
    }
  );
  await assert.doesNotReject(
    assertCanCreateTransferOrder({ storeIds: [7, 12] }, connection)
  );
});

test("transfer list hydrates manager branch access from active session before loading", () => {
  const script = read("assets/js/transfer-orders-list-page.js");

  assert.match(script, /let currentUser = readCurrentUser\(\)/);
  assert.match(script, /hydrateCurrentUserFromSession\(\)\.finally\(loadTransferOrders\)/);
  assert.match(script, /\/api\/auth\/session-status/);
  assert.match(script, /currentUser = Object\.assign\(\{\}, currentUser, status\.user\)/);
  assert.match(script, /persistCurrentUser\(currentUser\)/);
});

test("transfer list ignores hidden single-branch source and destination filters", () => {
  const script = read("assets/js/transfer-orders-list-page.js");

  assert.match(script, /const selectedSource = isHiddenStoreFilter\(sourceStoreFilter\) \? "" : sourceStoreFilter\.value/);
  assert.match(script, /const selectedDestination = isHiddenStoreFilter\(destinationStoreFilter\) \? "" : destinationStoreFilter\.value/);
  assert.match(script, /function isHiddenStoreFilter\(select\)/);
  assert.match(script, /data-single-branch-hidden/);
});

test("transfer mobile layout keeps the purchase-order style table", () => {
  const css = read("assets/css/transfer-orders-list.css");
  const cardMobileIndex = css.indexOf("@media (max-width: 640px)");
  const narrowMobileIndex = css.indexOf("@media (max-width: 480px)");
  const finalMobileIndex = css.lastIndexOf("@media (max-width: 760px)");
  const finalMobileBlock = css.slice(finalMobileIndex);

  assert.ok(cardMobileIndex >= 0, "legacy stacked mobile table block should still be present");
  assert.ok(narrowMobileIndex >= 0, "narrow mobile block should still be present");
  assert.ok(finalMobileIndex > narrowMobileIndex, "purchase-order-style mobile override should win");
  assert.match(finalMobileBlock, /panel-header h2/);
  assert.match(finalMobileBlock, /align-self:\s*flex-start !important/);
  assert.match(finalMobileBlock, /text-align:\s*left !important/);
  assert.match(finalMobileBlock, /overflow-x:\s*auto !important/);
  assert.match(finalMobileBlock, /display:\s*table !important/);
  assert.match(finalMobileBlock, /display:\s*table-header-group !important/);
  assert.match(finalMobileBlock, /display:\s*table-row !important/);
  assert.match(finalMobileBlock, /display:\s*table-cell !important/);
  assert.match(finalMobileBlock, /min-width:\s*920px !important/);
  assert.match(finalMobileBlock, /content:\s*none !important/);
});

test("Transfer Items uses the reference SVG pagination chevron instead of the native arrow", () => {
  const script = read("assets/js/transfer-orders-list-page.js");
  const styles = read("assets/css/transfer-orders-list.css");

  assert.match(script, /class="transfer-order-rows-select"/);
  assert.match(script, /class="transfer-order-pagination-chevron"/);
  assert.match(script, /<path d="m6 9 6 6 6-6"><\/path>/);
  assert.match(script, /function disableNativePaginationChevron\(select\)/);
  assert.match(script, /select\.style\.setProperty\("appearance", "none", "important"\)/);
  assert.match(script, /select\.style\.setProperty\("background-image", "none", "important"\)/);
  assert.match(styles, /\.transfer-order-pagination-chevron/);
  assert.match(styles, /right:\s*12px !important/);
  assert.match(styles, /stroke-width:\s*2 !important/);
});
