const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("Owner and Manager Transfer Requests load the shared pagination component", function () {
  const owner = read("views/owner/inventory/transfer-requests.html");
  const manager = read("views/manager/inventory-management/transfer-requests.html");

  [owner, manager].forEach(function (page) {
    assert.match(page, /table-pagination\.js\?v=pagination-actions-6/);
    assert.match(page, /transfer-requests-page\.js\?v=transfer-request-calendar-2/);
    assert.match(page, /transfer-orders-list\.css\?v=transfer-request-modal-scroll-1/);
  });
});

test("desktop Transfer Requests details modal scrolls all request details vertically", function () {
  const styles = read("assets/css/transfer-orders-list.css");
  const desktopStart = styles.indexOf("@media (min-width: 961px)");
  const desktopEnd = styles.indexOf("@media (max-width: 960px)", desktopStart);
  const desktopModal = styles.slice(desktopStart, desktopEnd);

  assert.ok(desktopStart >= 0);
  assert.match(desktopModal, /\.owner-page \.transfer-requests-page \.transfer-details-modal \.transfer-details-body,[\s\S]*?overflow-y: auto !important/);
  assert.match(desktopModal, /\.manager-page \.transfer-requests-page \.transfer-details-modal \.transfer-details-body/);
  assert.match(desktopModal, /\.transfer-requests-page \.transfer-details-modal \.transfer-detail-items/);
  assert.match(desktopModal, /overflow: visible !important/);
});

test("Transfer Requests paginates filtered rows with the standard table footer", function () {
  const page = read("assets/js/transfer-requests-page.js");
  const sharedPagination = read("assets/js/table-pagination.js");

  assert.match(page, /class="table-pagination transfer-request-pagination" data-transfer-request-pagination/);
  assert.match(page, /window\.SakamotoTablePagination/);
  assert.match(page, /initialRowsPerPage:\s*10/);
  assert.match(page, /rowsPerPageOptions:\s*\[10,\s*25,\s*50,\s*100\]/);
  assert.match(page, /renderRow:\s*requestRow/);
  assert.match(page, /requestPagination\.setRows\(filtered,\s*\{\s*emptyMessage:\s*emptyMessage\s*\}\)/);
  assert.match(sharedPagination, /class="pager table-pagination-pager"/);
  assert.match(sharedPagination, /data-pagination-prev>Previous/);
  assert.match(sharedPagination, /data-pagination-next>Next/);
  assert.match(sharedPagination, /data-pagination-page/);
  assert.match(sharedPagination, /Rows per page:/);
  assert.match(sharedPagination, /state\.rows\.slice\(start,\s*start \+ state\.rowsPerPage\)/);
});

test("Transfer Requests pagination matches the compact Stock Adjustments footer", function () {
  const styles = read("assets/css/transfer-orders-list.css");
  const compactFooterStart = styles.indexOf("/* Transfer Requests pagination mirrors the compact Stock Adjustments footer. */");
  const compactFooter = styles.slice(compactFooterStart, styles.indexOf(".owner-page .transfer-orders-page svg", compactFooterStart));

  assert.ok(compactFooterStart >= 0);
  assert.match(compactFooter, /@media \(min-width:\s*769px\)/);
  assert.match(compactFooter, /min-height:\s*48px !important/);
  assert.match(compactFooter, /padding:\s*8px 16px !important/);
  assert.match(compactFooter, /justify-content:\s*space-between !important/);
  assert.match(compactFooter, /min-width:\s*60px !important/);
  assert.match(compactFooter, /height:\s*28px !important/);
  assert.match(compactFooter, /width:\s*50px !important/);
  assert.match(compactFooter, /width:\s*92px !important/);
  assert.match(compactFooter, /background-image:\s*url\("data:image\/svg\+xml/);
  assert.match(compactFooter, /background-position:\s*right 12px center !important/);
  assert.doesNotMatch(compactFooter, /linear-gradient\(45deg/);
});

test("Transfer Requests replaces the native select arrow with the reference SVG chevron", function () {
  const page = read("assets/js/transfer-requests-page.js");
  const styles = read("assets/css/transfer-orders-list.css");

  assert.match(page, /function installRequestPaginationChevron\(\)/);
  assert.match(page, /class="transfer-request-pagination-chevron"/);
  assert.match(page, /<path d="m6 9 6 6 6-6"><\/path>/);
  assert.match(page, /select\.style\.setProperty\("appearance", "none", "important"\)/);
  assert.match(page, /select\.style\.setProperty\("background-image", "none", "important"\)/);
  assert.match(styles, /\.transfer-request-pagination-chevron/);
  assert.match(styles, /right:\s*12px !important/);
  assert.match(styles, /stroke-width:\s*2 !important/);
});

test("Transfer Request workflow statuses use the correct badge colors", function () {
  const styles = read("assets/css/transfer-orders-list.css");

  assert.match(styles, /\.transfer-requests-page \.status-pill\.status-approved[\s\S]*?background:\s*#e8f5ee !important/);
  assert.match(styles, /\.transfer-requests-page \.status-pill\.status-pending[\s\S]*?background:\s*#fff3cd !important/);
  assert.match(styles, /\.transfer-requests-page \.status-pill\.status-in-transit[\s\S]*?background:\s*#eaf3ff !important/);
  assert.match(styles, /\.transfer-requests-page \.status-pill\.status-rejected[\s\S]*?background:\s*#fde8e8 !important/);
  assert.match(styles, /\.transfer-requests-page \.status-pill\.status-cancelled[\s\S]*?background:\s*#f1f3f5 !important/);
});

test("Transfer Requests uses the reference quick-range calendar with applied date state", function () {
  const page = read("assets/js/transfer-requests-page.js");
  const styles = read("assets/css/transfer-orders-list.css");

  [
    ["today", "Today"],
    ["yesterday", "Yesterday"],
    ["thisWeek", "This Week"],
    ["lastWeek", "Last Week"],
    ["thisMonth", "This Month"],
    ["lastMonth", "Last Month"],
    ["last7", "Last 7 Days"],
    ["last30", "Last 30 Days"]
  ].forEach(function (range) {
    assert.match(page, new RegExp('data-request-range="' + range[0] + '">' + range[1]));
  });

  assert.match(page, /class="manual-range"/);
  assert.match(page, /class="manual-grid"/);
  assert.match(page, /let appliedStartDate = ""/);
  assert.match(page, /setDateDraft\(appliedStartDate, appliedEndDate, appliedDatePreset\)/);
  assert.match(page, /const from = parseDate\(appliedStartDate\)/);
  assert.match(page, /timeZone: "Asia\/Manila"/);
  assert.match(styles, /\.transfer-request-date-popover[\s\S]*?width:\s*min\(414px, calc\(100vw - 32px\)\) !important/);
  assert.match(styles, /grid-template-columns:\s*180px minmax\(0, 1fr\) !important/);
  assert.match(styles, /\.transfer-request-date-popover \.quick-ranges/);
  assert.match(styles, /grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\) !important/);
  assert.match(styles, /white-space:\s*nowrap !important/);
});

test("Transfer Requests mobile details modal scrolls without clipping item fields", function () {
  const styles = read("assets/css/transfer-orders-list.css");
  const mobileModalStart = styles.lastIndexOf("/* Mobile Transfer Requests details: keep chrome visible and scroll full content. */");
  const mobileModal = styles.slice(mobileModalStart);

  assert.ok(mobileModalStart >= 0);
  assert.match(mobileModal, /@media \(max-width:\s*640px\)/);
  assert.match(mobileModal, /height:\s*calc\(100dvh - 16px\) !important/);
  assert.match(mobileModal, /\.transfer-details-body\.transfer-details-body/);
  assert.match(mobileModal, /display:\s*block !important/);
  assert.match(mobileModal, /overflow-y:\s*auto !important/);
  assert.match(mobileModal, /\.transfer-detail-items\.transfer-detail-items/);
  assert.match(mobileModal, /height:\s*auto !important/);
  assert.match(mobileModal, /\.transfer-items-table-wrap\.transfer-items-table-wrap/);
  assert.match(mobileModal, /overflow:\s*visible !important/);
  assert.match(mobileModal, /overflow-wrap:\s*anywhere !important/);
});
