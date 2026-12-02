const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("manager inventory navigation places Transfer Requests before Transfer Items", function () {
  const navigation = read("views/manager/assets/manager-nav.js");
  const transferRequests = navigation.indexOf('"Transfer Requests", "inventory-management/transfer-requests.html"');
  const transferItems = navigation.indexOf('"Transfer Items", "inventory-management/transfer-items.html"');

  assert.ok(transferRequests >= 0);
  assert.ok(transferItems > transferRequests);
});

test("Transfer Requests destination uses the standard manager workspace", function () {
  const page = read("views/manager/inventory-management/transfer-requests.html");
  const purchaseOrderPage = read("views/manager/inventory-management/purchase-order.html");

  assert.match(page, /data-manager-layout data-profile-toolbar-desktop-device="true"/);
  assert.match(page, /role-workspace\.css/);
  assert.match(page, /manager-nav\.js/);
  assert.match(page, /workspace-tablet-toolbar-layout\.js\?v=manager-desktop-toolbar-2/);
  assert.match(purchaseOrderPage, /data-manager-layout data-profile-toolbar-desktop-device="true"/);
  assert.match(purchaseOrderPage, /workspace-tablet-toolbar-layout\.js\?v=manager-desktop-toolbar-2/);
});

test("owner inventory navigation places Transfer Requests before Transfer Items", function () {
  const navigation = read("views/owner/assets/owner-nav.js");
  const transferRequests = navigation.indexOf('"Transfer Requests", "inventory/transfer-requests.html"');
  const transferItems = navigation.indexOf('"Transfer Items", "inventory/transfer-items.html"');

  assert.ok(transferRequests >= 0);
  assert.ok(transferItems > transferRequests);
});

test("Request Transfer Items routes activate Transfer Requests instead of Transfer Items", function () {
  const managerNavigation = read("views/manager/assets/manager-nav.js");
  const ownerNavigation = read("views/owner/assets/owner-nav.js");
  const managerRequestPage = read("views/manager/inventory-management/request-transfer-items-v3.html");
  const ownerRequestPage = read("views/owner/inventory/request-transfer-items-v3.html");

  assert.match(managerNavigation, /"inventory-management\/transfer-requests\.html": \["inventory-management\/request-transfer-items\.html", "inventory-management\/request-transfer-items-v2\.html", "inventory-management\/request-transfer-items-v3\.html"\]/);
  assert.match(managerNavigation, /"inventory-management\/transfer-items\.html": \["inventory-management\/add-transfer-order\.html", "inventory-management\/transfer-receiving\.html"\]/);
  assert.match(ownerNavigation, /"inventory\/transfer-requests\.html": \["inventory\/request-transfer-items\.html", "inventory\/request-transfer-items-v2\.html", "inventory\/request-transfer-items-v3\.html"\]/);
  assert.match(ownerNavigation, /"inventory\/transfer-items\.html": \["inventory\/add-transfer-order\.html", "inventory\/transfer-receiving\.html"\]/);
  assert.match(managerRequestPage, /manager-nav\.js\?v=branch-access-system-20261007-1/);
  assert.match(ownerRequestPage, /owner-nav\.js\?v=branch-access-system-20261007-1/);
  assert.match(managerRequestPage, /assets\/js\/api\.js\?v=transfer-request-api-base-4/);
  assert.match(ownerRequestPage, /assets\/js\/api\.js\?v=transfer-request-api-base-4/);
  assert.match(managerRequestPage, /add-transfer-order\.css\?v=request-filter-chevron-inset-1/);
  assert.match(ownerRequestPage, /add-transfer-order\.css\?v=request-filter-chevron-inset-1/);
});

test("owner Transfer Requests destination uses the standard owner workspace", function () {
  const page = read("views/owner/inventory/transfer-requests.html");
  const purchaseOrdersPage = read("views/owner/inventory/purchase-orders.html");

  assert.match(page, /data-owner-layout data-profile-toolbar-desktop-device="true"/);
  assert.match(page, /role-workspace\.css/);
  assert.match(page, /owner-nav\.js/);
  assert.match(page, /workspace-tablet-toolbar-layout\.js\?v=owner-desktop-toolbar-1/);
  assert.match(page, /owner-desktop-layout\.js\?v=owner-wide-layout-2/);
  assert.match(purchaseOrdersPage, /data-owner-layout data-profile-toolbar-desktop-device="true"/);
  assert.match(purchaseOrdersPage, /workspace-tablet-toolbar-layout\.js\?v=owner-desktop-toolbar-1/);
  assert.match(purchaseOrdersPage, /owner-desktop-layout\.js\?v=owner-wide-layout-2/);
});

test("Transfer Requests reuses inventory filter components with the required controls", function () {
  const script = read("assets/js/transfer-requests-page.js");
  const managerPage = read("views/manager/inventory-management/transfer-requests.html");
  const ownerPage = read("views/owner/inventory/transfer-requests.html");

  assert.match(script, /transfer-topbar history-filters po-filters-bar/);
  assert.match(script, /transfer-filters filter-group po-filters/);
  assert.match(script, /class="date-range-button"/);
  assert.match(script, /\["", "All Status"\]/);
  ["Pending", "Approved", "Rejected", "In Transit", "Partially Completed", "Completed", "Cancelled"].forEach(function (status) {
    assert.match(script, new RegExp('"' + status + '"'));
  });
  assert.match(script, /transfer-request-created-by-filter/);
  assert.match(script, /creatorFilter\.addEventListener\("change", render\)/);
  assert.match(script, /class="primary-button system-add-button request-transfer-button"/);
  assert.match(script, /id="transfer-request-search"/);
  assert.match(script, /searchInput\.addEventListener\("input", render\)/);
  assert.match(script, /window\.location\.href = "request-transfer-items-v3\.html"/);
  assert.match(script, /searchableValues\.some/);
  assert.match(managerPage, /transfer-orders-list\.css/);
  assert.match(managerPage, /transfer-requests-page\.js\?v=transfer-request-calendar-2/);
  assert.match(ownerPage, /transfer-orders-list\.css/);
  assert.match(ownerPage, /transfer-requests-page\.js\?v=transfer-request-calendar-2/);
});

test("Transfer Request rows open the reused Transfer Items details modal", function () {
  const script = read("assets/js/transfer-requests-page.js");
  const styles = read("assets/css/transfer-orders-list.css");

  assert.match(script, /class="transfer-details-backdrop"/);
  assert.match(script, /class="transfer-details-modal"/);
  assert.match(script, /class="transfer-details-header"/);
  assert.match(script, /class="transfer-details-body"/);
  assert.match(script, /class="transfer-row" data-request-key=/);
  assert.match(script, /SakamotoApi\.getTransferRequest\(request\.id\)/);
  assert.match(script, /renderRequestItems\(items\)/);
  assert.match(script, /event\.target\.closest\("input, button, label, select, textarea"\)/);
  assert.match(styles, /\.transfer-requests-page \.transfer-details-modal \.transfer-items-detail-table th:nth-child\(n \+ 2\),[\s\S]*?text-align: center/);
  assert.match(styles, /\.transfer-requests-page \.transfer-details-modal \.transfer-items-detail-table td:nth-child\(n \+ 2\)/);
});

test("Transfer Request review actions are permission-gated and use shared confirmation UI", function () {
  const script = read("assets/js/transfer-requests-page.js");

  assert.match(script, /request\.canUpdateStatus === true/);
  assert.match(script, /pending: \["approved", "rejected"\]/);
  assert.doesNotMatch(script, /approved: \["in_transit"\]/);
  assert.doesNotMatch(script, /in_transit: \["partially_completed", "completed"\]/);
  assert.match(script, /class="transfer-action-footer"/);
  assert.match(script, /class="transfer-action-card"/);
  assert.match(script, /class="field transfer-rejection-field"/);
  assert.match(script, /data-request-status-note/);
  assert.match(script, /Enter a rejection reason before confirming\./);
  assert.match(script, /updateTransferRequestStatus\(activeDetailsRequest\.id, status, \{ note \}\)/);
  const styles = read("assets/css/transfer-orders-list.css");
  assert.match(styles, /\.transfer-requests-page \.transfer-rejection-field\s*\{[^}]*display:\s*grid !important;[\s\S]*?grid-template-columns:\s*minmax\(0, 1fr\) !important/);
  assert.match(styles, /\.transfer-requests-page \.transfer-rejection-field textarea\s*\{[^}]*width:\s*100% !important;[\s\S]*?min-height:\s*96px !important/);
});

test("Transfer Items and Transfer Requests both stay within the desktop workspace", function () {
  const stylesheet = read("assets/css/transfer-orders-list.css");
  const managerPage = read("views/manager/inventory-management/transfer-requests.html");
  const ownerPage = read("views/owner/inventory/transfer-requests.html");

  assert.match(stylesheet, /\.transfer-orders-page:not\(\.transfer-requests-page\)[^{]*\{[\s\S]*?width:\s*100% !important[\s\S]*?max-width:\s*100% !important/);
  assert.doesNotMatch(stylesheet, /width:\s*calc\(100% \+ 28px\)/);
  assert.doesNotMatch(stylesheet, /\.manager-page\.manager-page > \.transfer-orders-page,\s*\n/);
  assert.match(managerPage, /transfer-orders-list\.css\?v=transfer-request-modal-scroll-1/);
  assert.match(ownerPage, /transfer-orders-list\.css\?v=transfer-request-modal-scroll-1/);
});
