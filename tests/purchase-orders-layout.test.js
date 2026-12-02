const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("purchase order list title is left aligned on mobile only", () => {
  const html = read("views/owner/inventory/purchase-orders.html");
  const mobileStart = html.indexOf("@media (max-width: 760px)");
  const mobileEnd = html.indexOf("</style>", mobileStart);
  const mobileBlock = mobileStart >= 0 && mobileEnd > mobileStart
    ? html.slice(mobileStart, mobileEnd)
    : "";

  assert.ok(mobileBlock, "owner purchase orders page should keep mobile-specific CSS");
  assert.match(mobileBlock, /\.owner-page \.po-page \.panel-header h2/);
  assert.match(mobileBlock, /align-self:\s*flex-start !important/);
  assert.match(mobileBlock, /justify-self:\s*start !important/);
  assert.match(mobileBlock, /text-align:\s*left !important/);
  assert.match(mobileBlock, /width:\s*100% !important/);
});

test("owner purchase orders uses the shared desktop profile toolbar placement", () => {
  const html = read("views/owner/inventory/purchase-orders.html");
  const workspace = read("assets/js/role-workspace.js");
  const tabletToolbar = read("assets/js/workspace-tablet-toolbar-layout.js");
  const historyFiltersIndex = workspace.indexOf('".history-filters"');
  const pageToolbarIndex = workspace.indexOf('".page-toolbar"');

  assert.ok(historyFiltersIndex >= 0, "shared workspace should recognize the filter toolbar");
  assert.ok(pageToolbarIndex > historyFiltersIndex, "filter toolbar should take priority over the page toolbar");
  assert.match(html, /data-owner-layout data-profile-toolbar-desktop-device="true"/);
  assert.match(workspace, /profileToolbarDesktopDevice/);
  assert.match(workspace, /isDesktopDeviceToolbarLayout/);
  assert.match(workspace, /physicalViewportWidth/);
  assert.match(tabletToolbar, /usesOwnerDesktopProfileToolbar/);
  assert.match(tabletToolbar, /sakamoto-owner-desktop-profile-toolbar/);
  assert.match(tabletToolbar, /clearTabletToolbarHost/);
  assert.doesNotMatch(html, /alignDesktopProfileControls/);
  assert.match(html, /\.owner-page \.po-page \.history-filters/);
  assert.doesNotMatch(html, /placeOwnerPurchaseOrderHeaderControls/);
  assert.doesNotMatch(html, /physicalScreenWidth/);
});

test("purchase order calendar keeps Last 30 Days on one line", () => {
  const picker = read("assets/js/report-date-range-picker.js");

  assert.match(picker, /\.owner-page \.po-page \.report-date-range-picker \.quick-range,[\s\S]*?\.manager-page \.po-page \.report-date-range-picker \.quick-range\{[\s\S]*?font-size:\.68rem!important;white-space:nowrap!important/);
  [
    "views/owner/inventory/purchase-orders.html",
    "views/manager/inventory-management/purchase-order.html"
  ].forEach((relativePath) => {
    assert.match(read(relativePath), /report-date-range-picker\.js\?v=local-calendar-date-10/);
  });
});

test("owner inventory and product list pages opt into desktop profile toolbar placement", () => {
  [
    "views/owner/inventory/transfer-items.html",
    "views/owner/inventory/stock-adjustments.html",
    "views/owner/inventory/inventory-counts.html",
    "views/owner/inventory/suppliers.html",
    "views/owner/inventory/inventory-history.html",
    "views/owner/inventory/inventory-valuation.html",
    "views/owner/product/item-list.html",
    "views/owner/product/categories.html",
    "views/owner/product/discount.html",
    "views/owner/product/redeemable-items.html"
  ].forEach((relativePath) => {
    const html = read(relativePath);
    assert.match(html, /data-owner-layout data-profile-toolbar-desktop-device="true"/, relativePath);
    assert.match(html, /workspace-tablet-toolbar-layout\.js\?v=owner-desktop-toolbar-1/, relativePath);
  });
});

test("owner barcode page loads the desktop profile toolbar cache-bust", () => {
  const html = read("views/owner/product/barcode.html");

  assert.match(html, /data-owner-layout data-profile-toolbar-desktop-device="true"/);
  assert.match(html, /barcode-management-page\.js\?v=desktop-profile-right-1/);
  assert.match(html, /workspace-tablet-toolbar-layout\.js\?v=owner-desktop-toolbar-1/);
});

test("owner discounts page uses barcode-style full-width desktop table container", () => {
  const html = read("views/owner/product/discount.html");
  const script = read("assets/js/discount-page.js");
  const desktopLayout = read("assets/js/owner-desktop-layout.js");

  assert.match(html, /discount-page\.js\?v=desktop-wide-table-2/);
  assert.match(html, /owner-desktop-layout\.js\?v=owner-wide-layout-3/);
  assert.match(desktopLayout, /\.owner-main,\s*[\s\S]*?\.owner-page[\s\S]*?width:\s*100% !important/);
  assert.match(script, /<section class="panel table-panel" aria-label="Discount table">/);
  assert.match(script, /function syncDesktopDiscountWidth\(\)/);
  assert.match(script, /workspaceRect\.right - pageRect\.left/);
  assert.match(script, /discountPage\.style\.setProperty\("width", width, "important"\)/);
  assert.match(script, /@media\(min-width:901px\)[\s\S]*?\.discount-page>\.table-panel[\s\S]*?width:100%!important/);
  assert.match(script, /@media\(min-width:761px\) and \(max-width:900px\)/);
  assert.match(script, /\.discount-page \.discount-table[\s\S]*?min-width:100%!important/);
});

test("owner inventory counts matches supplier desktop toolbar top spacing only on desktop", () => {
  const html = read("views/owner/inventory/inventory-counts.html");

  assert.match(html, /@media \(min-width: 961px\)[\s\S]*?\.counts-page > \.page-toolbar[\s\S]*?margin-top:\s*8px !important/);
  assert.match(html, /function syncDesktopCountsTopSpacing\(\)/);
  assert.match(html, /countsToolbar\.style\.setProperty\("margin-top", "8px", "important"\)/);
  assert.match(html, /@media \(max-width: 760px\)[\s\S]*?\.counts-page/);
});

test("barcode desktop toolbar keeps profile controls on the right", () => {
  const script = read("assets/js/barcode-management-page.js");

  assert.match(script, /@media \(min-width:961px\)/);
  assert.match(script, /barcode-filters-bar\.owner-profile-toolbar-host>\.filter-group[\s\S]*?\{[^}]*order:0!important/);
  assert.match(script, /barcode-filters-bar\.owner-profile-toolbar-host>\.owner-notification-shell[\s\S]*?\{[^}]*margin-left:auto!important[^}]*order:1!important/);
  assert.match(script, /barcode-filters-bar\.owner-profile-toolbar-host>\.owner-user-card[\s\S]*?\{[^}]*margin-left:0!important[^}]*order:2!important/);
});

test("owner redeemable items keeps desktop profile controls in its page toolbar", () => {
  const html = read("views/owner/product/redeemable-items.html");
  const script = read("assets/js/redeemable-items-page.js");

  assert.match(html, /role-workspace\.js\?v=owner-po-profile-7/);
  assert.match(html, /redeemable-items-page\.js\?v=owner-desktop-toolbar-2/);
  assert.match(script, /alignDesktopProfileToolbar/);
  assert.match(script, /redeemable-page > \.page-toolbar/);
  assert.match(script, /sakamoto-owner-desktop-profile-toolbar/);
});

test("owner employee customer and store pages opt into desktop profile toolbar placement", () => {
  [
    "views/owner/employees/employess.html",
    "views/owner/customers/customer.html",
    "views/owner/store/tax-information.html",
    "views/owner/store/branch-management.html",
    "views/owner/store/loyalty-settings.html",
    "views/owner/store/settings.html"
  ].forEach((relativePath) => {
    const html = read(relativePath);
    assert.match(html, /data-owner-layout data-profile-toolbar-desktop-device="true"/, relativePath);
    assert.match(html, /role-workspace\.js\?v=owner-po-profile-7/, relativePath);
    assert.match(html, /workspace-tablet-toolbar-layout\.js\?v=owner-desktop-toolbar-1/, relativePath);
  });

  assert.match(read("views/owner/employees/employess.html"), /sakamoto-owner-desktop-profile-toolbar/);
  assert.match(read("assets/js/owner-store-module.js"), /sakamoto-owner-desktop-profile-toolbar/);
});

test("owner discounts report keeps filter controls grouped on desktop toolbar", () => {
  const html = read("views/owner/reports/discounts.html");
  const reportScript = read("assets/js/discounts-report.js");
  const workspaceCss = read("assets/css/role-workspace.css");

  assert.match(html, /discounts-report\.js\?v=report-toolbar-spacing-1/);
  assert.match(reportScript, /discounts-toolbar\.owner-profile-toolbar-host>\.filter-control[^}]*margin-right:0!important/);
  assert.match(workspaceCss, /\.report-toolbar\.owner-profile-toolbar-host > \.filter-control[\s\S]*?margin-right:\s*0 !important/);
});

test("owner taxes report keeps filter controls grouped on desktop toolbar", () => {
  const html = read("views/owner/reports/taxes.html");
  const reportScript = read("assets/js/taxes-report.js");

  assert.match(html, /role-workspace\.css\?[^"]*v=reports-desktop-toolbar-4/);
  assert.match(html, /taxes-report\.js\?v=tax-filters-global-refresh-2/);
  assert.match(html, /SakamotoTaxesReportLive\) return/);
  assert.match(reportScript, /taxes-toolbar\.owner-profile-toolbar-host>\.filter-control[^}]*margin-right:0!important/);
});
