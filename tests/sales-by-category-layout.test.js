const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("tablet category summary aligns with the Sales by Category content inset", function () {
  const source = read("assets/js/sales-by-category-report.js");
  const page = read("views/owner/reports/sales-by-category.html");
  const managerPage = read("views/manager/reports/Sales-by-category.html");

  assert.match(source, /@media \(min-width: 641px\) and \(max-width: 768px\) \{\s*\.owner-page \.category-sales-live-page \.top-categories-header,\s*\.manager-page \.category-sales-live-page \.top-categories-header \{\s*padding-left: 0 !important;\s*\}\s*\.category-sales-live-page \.top-categories-table th:first-child,\s*\.category-sales-live-page \.top-categories-table td:first-child \{\s*padding-left: 16px !important;/);
  assert.match(page, /sales-by-category-report\.js\?v=store-filter-category-time-20261006-3&report-main-heading=20261004-2&date-range-default-1&tablet-content-grid=20261005-1&top-count-20261007-1&mobile-limit-dropdown=20261016-2&cashier-filter=20261022-1&load-recovery=20261022-1&navigation-lifecycle=20261022-1&export-mobile-size=20261024-1/);
  assert.match(managerPage, /sales-by-category-report\.js\?v=store-filter-live-20261006-1&report-main-heading=20261004-2&date-range-default-1&top-count-20261007-1&mobile-limit-dropdown=20261016-2&cashier-filter=20261022-1&load-recovery=20261022-1&manager-render-race=20261022-1&navigation-lifecycle=20261022-1&export-mobile-size=20261024-1/);
  assert.match(source, /@media \(max-width: 640px\) \{\s*\.category-sales-live-page \.top-categories-header \{[\s\S]*?padding: 9px 12px !important;/);
});

test("desktop category top-count selector stays compact and tablet/mobile sizing remains separate", function () {
  const source = read("assets/js/sales-by-category-report.js");

  assert.match(source, /@media \(min-width: 1024px\) \{\s*\.owner-page \.category-sales-live-page \.top-categories-limit select,\s*\.manager-page \.category-sales-live-page \.top-categories-limit select \{\s*width: 82px !important;\s*min-width: 0 !important;\s*max-width: 82px !important;\s*padding: 0 24px 0 8px !important;[\s\S]*?background-position: right 10px center !important;/);
  assert.match(source, /@media \(max-width: 640px\)[\s\S]*?\.category-sales-live-page \.category-sales-mobile-limit-trigger \{[\s\S]*?width: 56px !important;[\s\S]*?height: 28px !important;[\s\S]*?padding: 0 17px 0 7px !important;[\s\S]*?border-radius: 6px !important;[\s\S]*?background-position: right 9px center !important;/);
  assert.match(source, /@media \(max-width: 640px\)[\s\S]*?\.category-sales-mobile-limit-option \{[\s\S]*?min-height: 26px !important;[\s\S]*?font-weight: 700 !important;/);
  assert.match(source, /@media \(max-width: 640px\) \{\s*\.owner-page\.owner-page \.report-page\.category-sales-live-page \.export-panel > \.export-header:has\(\.export-actions\) \.export-actions > \.system-export-wrapper,[\s\S]*?width: 62px !important;[\s\S]*?\.system-export-wrapper > \.system-select-button,[\s\S]*?height: 28px !important;[\s\S]*?font-size: 0\.64rem !important;/);
  assert.match(source, /\.system-export-wrapper > \.system-select-menu,[\s\S]*?width: 62px !important;[\s\S]*?padding: 2px 0 !important;[\s\S]*?\.system-select-menu > \.system-select-option,[\s\S]*?height: 26px !important;[\s\S]*?padding: 0 5px !important;[\s\S]*?font-size: 0\.64rem !important;/);
  assert.match(source, /window\.matchMedia\("\(max-width: 640px\)"\)/);
  assert.match(source, /select\.dispatchEvent\(new Event\("change", \{ bubbles: true \}\)\)/);
  assert.match(source, /menu\.style\.width = width \+ "px"/);
  assert.match(source, /Math\.max\(0, Math\.min\(rect\.left, viewportWidth - width\)\)/);
  assert.match(source, /@media \(max-width: 640px\)[\s\S]*?category-sales-mobile-limit-native/);
  assert.doesNotMatch(source, /data-chart-type|chart-controls/);
});

test("sales by category uses a wide searchable report toolbar", function () {
  const source = read("assets/js/sales-by-category-report.js");
  const picker = read("assets/js/report-date-range-picker.js");
  const api = read("assets/js/api.js");
  const backend = read("backend/services/salesByCategoryReportService.js");
  const route = read("backend/api/shared/receiptReportApi.js");
  const page = read("views/owner/reports/sales-by-category.html");

  assert.match(source, /<h2[^>]*>Sales by Category<\/h2>[\s\S]*?data-category-search[\s\S]*?data-export/);
  assert.match(source, /placeholder="Search category\.\.\."/);
  assert.match(source, /page\._categoryCurrentPage = 1;[\s\S]*?applySearch\(page\);[\s\S]*?renderTable\(page\);/);
  assert.match(source, /String\(row\.category \|\| ""\)\.toLowerCase\(\)\.includes\(query\)/);
  assert.match(source, /SakamotoReportFilters\.fromPage\(page\)/);
  assert.match(source, /markup\("category-sales", \{ includeTimeFilter: true \}\)/);
  assert.match(picker, /settings\.includeTimeFilter/);
  assert.match(picker, /data-time-filter/);
  assert.match(picker, /data-start-hour/);
  assert.match(picker, /data-end-hour/);
  assert.match(source, /data-employee-filter/);
  assert.match(source, /getSalesByCategoryReport\(params\)[\s\S]*?populateEmployeeOptions/);
  assert.match(source, /if \(document\.readyState === "loading"\)\s*\{\s*document\.addEventListener\("DOMContentLoaded", function \(\) \{\s*observePageLifecycle\(\);\s*initializeReport\(\);/);
  assert.match(source, /pageObserver\.observe\(document\.documentElement, \{ childList: true, subtree: true \}\)/);
  assert.match(picker, /destroy: function \(\) \{\s*document\.removeEventListener\("click", handleDocumentClick\)/);
  assert.match(source, /function withTimeout\(/);
  assert.match(source, /Sales by Category request timed out/);
  assert.match(source, /Unable to load Sales by Category[\s\S]*?Unable to load top categories/);
  assert.doesNotMatch(source + page, /data-cashier-filter|manager-main|manager-second/);
  assert.match(source, /syncTimeFilterState\(page, \{ resetAllDayRange: false \}\)/);
  assert.match(source, /getAccessibleStores\(true\)/);
  assert.match(source, /page\._categoryCurrentPage = 1;\s*requestLoad\(page\);\s*\} catch/);
  assert.match(source, /canShowAllStoresOption\(rows\)/);
  assert.match(api, /getSalesByCategoryReport\(params\)[\s\S]*?cache: "no-store"/);
  assert.match(backend, /buildReportTransactionFilters\(query, accessIds\)/);
  assert.match(backend, /JOIN cashier_transaction_items[\s\S]*?LEFT JOIN products/);
  assert.match(backend, /SELECT stores\.id, stores\.name FROM stores \$\{where\}/);
  assert.match(route, /router\.get\("\/sales-by-category"[\s\S]*?Cache-Control[\s\S]*?listSalesByCategoryReport\(req\.query/);
  assert.doesNotMatch(backend, /store_id\s*=\s*\d+|category\s*=\s*['"][^'"]+['"]/);
  assert.match(source, /renderTopCategories\(page\);[\s\S]*?applySearch\(page\);[\s\S]*?renderTable\(page\);/);
  assert.match(source, /\.category-sales-live-page \.export-actions[\s\S]*?justify-content: flex-end !important/);
  assert.match(source, /\.category-sales-live-page \.category-sales-table[\s\S]*?width: 100% !important/);
  assert.match(source, /@media \(max-width: 640px\)[\s\S]*?grid-template-columns: minmax\(0, 1fr\) !important/);
  assert.doesNotMatch(source, /data-total-pages|data-record-info|Showing \$\{startIndex/);
});

test("sales by category refreshes authorized stores when the Store filter opens", function () {
  const source = read("assets/js/sales-by-category-report.js");
  const workspace = read("assets/js/role-workspace.js");

  assert.match(source, /getAccessibleStores\(true\)/);
  assert.match(source, /addEventListener\("click", function \(event\)[\s\S]*?refreshStoreOptions\(page\)/);
  assert.match(source, /Loading branches\.\.\./);
  assert.match(source, /showAll \? '<option value="">All Stores<\/option>' : ""/);
  assert.match(source, /SakamotoReportFilters\.fromPage\(page\)/);
  assert.match(workspace, /function getAccessibleStores\(forceRefresh\)/);
  assert.match(workspace, /requestJson\("\/api\/shared\/stores", \{ cache: "no-store" \}/);
  assert.match(workspace, /applySingleBranchFilterVisibility: removeSingleBranchAllStoresControls/);
  assert.match(workspace, /select\[data-store-filter\]:not\(\[data-page-managed-store-filter='true'\]\)/);
  assert.match(workspace, /function removeSingleBranchAllStoresControls\(root, storeList\)/);
  assert.match(workspace, /option\.disabled \? " disabled" : ""/);
});

test("sales by category shows ranked summaries from the active report data", function () {
  const source = read("assets/js/sales-by-category-report.js");

  const managerPage = read("views/manager/reports/Sales-by-category.html");
  assert.match(managerPage, /if \(!page \|\| page\.querySelector\("\.category-sales-live-page"\)\) return;/);
  assert.match(source, /window\.SakamotoSalesByCategoryReportLoaded/);
  assert.match(source, /new MutationObserver\(initializeReport\)/);
  assert.match(source, /window\.addEventListener\("pageshow", initializeReport\)/);
  assert.match(source, /window\.addEventListener\("popstate", initializeReport\)/);
  assert.match(source, /page\._categorySalesReady && hasReportMarkup/);
  assert.match(source, /function disposePage\(page\)/);
  assert.match(source, /async function bootstrapStoreFilterAndLoad\(page\)/);
  assert.match(source, /storeAccess\.getAccessibleStores\(\)/);
  assert.match(source, /page\._categoryStoreBootstrapPending = true/);
  assert.match(source, /function requestLoad\(page\)/);
  assert.match(source, /registerCleanup\(page, bindMobileTopCount\(page\)\)/);
  assert.match(source, /dateRangePicker\.destroy/);
  assert.match(source, /page\._categoryLoadedAuthorizedStoreId === storeFilter\.value/);
  assert.match(source, /<tbody data-top-categories-body>/);
  assert.match(source, /<tbody data-report-body>/);
  assert.match(source, /<section class="top-categories-panel"[\s\S]*?<div class="export-header top-categories-title-context">\s*<h2[^>]*data-top-categories-title>Top 5 Categories<\/h2>\s*<div class="export-actions">[\s\S]*?<option value="5" selected>Top 5<\/option>[\s\S]*?<option value="10">Top 10<\/option>[\s\S]*?<section class="export-panel">/);
  assert.match(source, /\.top-categories-header > \.top-categories-title-context\s*\{\s*display:\s*contents !important;/);
  assert.match(source, /\.owner-page \.category-sales-live-page \.top-categories-title-context,[\s\S]*?\.manager-page \.category-sales-live-page \.top-categories-title-context\s*\{\s*background:\s*transparent !important;/);
  assert.match(source, /\.category-sales-live-page \.export-header h2\s*\{/);
  assert.match(source, /@media \(max-width: 640px\)[\s\S]*?\.export-panel > \.export-header h2\s*\{[^}]*font-size:/s);
  assert.doesNotMatch(source, /top-categories-title-context[^}]*font-size:|top-categories-header h2\s*\{[^}]*font-size:/s);
  assert.match(source, /<table class="top-categories-table keep-table">/);
  assert.match(source, /\.top-categories-table-wrap[\s\S]*?overflow-x: auto !important/);
  assert.match(source, /@media \(max-width: 1024px\)[\s\S]*?\.top-categories-table[\s\S]*?min-width: 820px !important/);
  assert.match(source, /page\._categoryTopCount = Number\(event\.target\.value\);[\s\S]*?renderTopCategories\(page\);/);
  assert.match(source, /const categories = new Map\(\);[\s\S]*?current\.netSales \+= Number\.isFinite\(netSales\) \? netSales : 0;/);
  assert.match(source, /return b\.netSales - a\.netSales \|\| a\.category\.localeCompare\(b\.category\)/);
  assert.match(source, /row\.netSales \/ totalNetSales \* 100/);
  assert.match(source, /rankedCategories\.slice\(0, limit\)/);
  assert.match(source, /style="width: \$\{share\}%"/);
  assert.match(source, /const rankTone = rank <= 2 \? "green"[\s\S]*rank <= 4 \? "light-green"[\s\S]*rank <= 6 \? "amber"[\s\S]*rank <= 8 \? "orange"[\s\S]*"red"/);
  assert.match(source, /<tr class="rank-tone-\$\{rankTone\}">[\s\S]*top-categories-rank/);
  ["green", "light-green", "amber", "orange", "red"].forEach(function (tone) {
    assert.match(source, new RegExp("\\.top-categories-table tr\\.rank-tone-" + tone + " \\.top-categories-progress-bar"));
    assert.doesNotMatch(source, new RegExp("\\.top-categories-table tr\\.rank-tone-" + tone + " \\.top-categories-rank"));
  });

  assert.match(source, /\.owner-page\.owner-page\.owner-page \.category-sales-live-page \.top-categories-table tbody td \.top-categories-rank,[\s\S]*?font-size:\s*\.75rem !important[^}]*font-weight:\s*800 !important/s);
  assert.match(source, /\.owner-page\.owner-page\.owner-page \.category-sales-live-page \.top-categories-table tbody td,[\s\S]*?padding-top:\s*13px !important[^}]*padding-bottom:\s*13px !important[^}]*font-size:\s*\.875rem !important[^}]*line-height:\s*1\.45 !important/s);
  assert.match(source, /renderTopCategories\(page\);[\s\S]*?applySearch\(page\);[\s\S]*?renderTable\(page\);/);
});

test("owner and manager pages load the mobile-only category dropdown behavior", function () {
  const ownerPage = read("views/owner/reports/sales-by-category.html");
  const managerPage = read("views/manager/reports/Sales-by-category.html");

  assert.match(ownerPage, /mobile-limit-dropdown=20261016-2/);
  assert.match(managerPage, /mobile-limit-dropdown=20261016-2/);
});

test("sales by category PDF export downloads all currently filtered rows", function () {
  const source = read("assets/js/sales-by-category-report.js");

  assert.match(source, /<option value="pdf">PDF<\/option>/);
  assert.match(source, /if \(event\.target\.value === "pdf"\) exportPdf\(page, rows\)/);
  assert.match(source, /const rows = page\._categoryFilteredRows \|\| \[\]/);
  assert.match(source, /const pdfRows = rows\.map\(function \(row\)/);
  assert.match(source, /download\("sales-by-category\.pdf", categoryMinimalPdf\(pages, pageWidth, pageHeight\), "application\/pdf"\)/);
  assert.doesNotMatch(source, /printWindow\.print\(\)/);
});

test("sales by category PDF wraps full category names and uses 10pt table text", function () {
  const source = read("assets/js/sales-by-category-report.js");

  assert.match(source, /categoryPdfWrap\(row\[categoryColumnIndex\], pdfColumns\[categoryColumnIndex\], 10\)/);
  assert.match(source, /categoryPdfCell\(commands, column\[1\], pdfColumns\[columnIndex\], pageHeight - 102, 10, "F2"\)/);
  assert.match(source, /categoryPdfText\(commands, line, pdfColumns\[columnIndex\]\.x, y - lineIndex \* 12, 10, "F1"\)/);
  assert.match(source, /"Page " \+ \(pageIndex \+ 1\) \+ " of " \+ rowPages\.length/);
  assert.doesNotMatch(source, /printWindow\.print\(\)/);
});

test("sales by category PDF wraps long category names without ellipses", function () {
  const source = read("assets/js/sales-by-category-report.js");
  const start = source.indexOf("  function categoryPdfWrap(");
  const end = source.indexOf("\n  function categoryPdfCell(", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const definition = source.slice(start, end).trim();
  const wrap = new Function(definition + "\nreturn categoryPdfWrap;")();
  const categoryName = "Instant Noodles and Cup Meals";
  const lines = wrap(categoryName, { width: 52 }, 10);

  assert.ok(lines.length > 1);
  assert.equal(lines.join(" "), categoryName);
  assert.ok(lines.every(function (line) { return !line.includes("..."); }));
});

test("sales by category PDF serializer creates a valid paginated PDF", function () {
  const source = read("assets/js/sales-by-category-report.js");
  const start = source.indexOf("  function categoryMinimalPdf(");
  const end = source.indexOf("\n  function download(", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const definition = source.slice(start, end).trim();
  const createPdf = new Function(definition + "\nreturn categoryMinimalPdf;")();
  const pdf = createPdf([
    "(Sales by Category) Tj\n(Page 1 of 2) Tj",
    "(Sales by Category) Tj\n(Page 2 of 2) Tj"
  ], 1191, 842);

  assert.ok(pdf.startsWith("%PDF-1.4\n"));
  assert.ok(pdf.endsWith("%%EOF"));
  assert.match(pdf, /\/Count 2/);

  const xrefOffset = Number(pdf.match(/startxref\n(\d+)/)[1]);
  assert.equal(pdf.slice(xrefOffset, xrefOffset + 4), "xref");
  const xref = pdf.slice(xrefOffset).split("\n");
  const objectOffsets = xref.slice(3, 3 + Number(xref[1].split(" ")[1]) - 1);
  objectOffsets.forEach(function (entry, index) {
    const objectOffset = Number(entry.slice(0, 10));
    assert.ok(pdf.slice(objectOffset).startsWith((index + 1) + " 0 obj\n"));
  });
});

test("owner and manager category pages load the direct PDF download script revision", function () {
  for (const relativePath of [
    "views/owner/reports/sales-by-category.html",
    "views/manager/reports/Sales-by-category.html"
  ]) {
    const page = read(relativePath);
    assert.match(page, /pdf-direct-download=20261129-1/);
  }
});
