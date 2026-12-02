const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("employee report headings use the category report desktop content inset", function () {
  const source = read("assets/js/sales-by-employee-report.js");
  const page = read("views/owner/reports/sales-by-employee.html");

  assert.match(source, /@media \(max-width: 420px\) \{\s*\.owner-page\.owner-page \.employee-sales-live-page \.employee-performance-header,\s*\.manager-page\.manager-page \.employee-sales-live-page \.employee-performance-header \{\s*padding-left: 14px !important;/);
  assert.match(source, /@media \(min-width: 761px\) \{\s*\.owner-page\.owner-page \.employee-sales-live-page \.employee-performance-header,\s*\.manager-page\.manager-page \.employee-sales-live-page \.employee-performance-header \{\s*margin-left: -12px !important;\s*padding-left: 16px !important;\s*\}\s*\.owner-page\.owner-page \.employee-sales-live-page \.employee-ranking-card h3,\s*\.manager-page\.manager-page \.employee-sales-live-page \.employee-ranking-card h3 \{\s*padding-left: 3px !important;\s*\}\s*\.owner-page\.owner-page \.employee-sales-live-page > \.export-panel > \.employee-sales-table-header,\s*\.manager-page\.manager-page \.employee-sales-live-page > \.export-panel > \.employee-sales-table-header \{\s*padding-left: 16px !important;/);
  assert.match(page, /sales-by-employee-report\.js\?v=report-ranking-type-scale-2&report-main-heading=20261004-2&date-range-default-1&content-grid=20261005-2&cashier-ranking-split=20261006-4&owner-cashier-filter=20261006-1&summary-count=20261007-3&mobile-summary-dropdown=20261016-1&mobile-control-size=20261024-1&export-chevron=20261024-1&pdf-export=20261128-1&pdf-direct-download=20261129-1&pdf-empty-modal=20261129-1/);
});

test("sales by employee has searchable toolbar and compact pagination", function () {
  const source = read("assets/js/sales-by-employee-report.js");
  const page = read("views/owner/reports/sales-by-employee.html");
  const managerPage = read("views/manager/reports/Sales-by-employee.html");

  assert.match(page, /sales-by-employee-report\.js\?v=report-ranking-type-scale-2&[\s\S]*?mobile-control-size=20261024-1&export-chevron=20261024-1&pdf-export=20261128-1&pdf-direct-download=20261129-1&pdf-empty-modal=20261129-1/);
  assert.match(page, /&summary-count=20261007-3/);
  assert.match(managerPage, /sales-by-employee-report\.js\?v=report-ranking-type-scale-2&report-main-heading=20261004-2&date-range-default-1&cashier-ranking-split=20261006-4&summary-count=20261007-3&mobile-summary-dropdown=20261016-1&mobile-control-size=20261024-1&export-chevron=20261024-1&pdf-export=20261128-1&pdf-direct-download=20261129-1&pdf-empty-modal=20261129-1/);
  assert.match(source, /SakamotoReportDateRangePicker\.markup\("employee-sales"\)/);
  assert.match(source, /SakamotoReportFilters\.fromPage\(page\)/);
  assert.match(source, /getSalesByEmployeeReport\(/);
  assert.match(source, /data-store-filter/);
  assert.match(source, /data-keep-single-store-filter="true"/);
  assert.match(source, /select\.innerHTML = '<option value="">All Stores<\/option>' \+ rows\.map/);
  assert.match(source, /const storeFilterId = ownerPage \? "store-filter" : "employee-sales-store-filter"/);
  assert.match(source, /<label class="filter-control" for="employee-filter">[\s\S]*?<select class="filter-select" id="employee-filter" data-employee-filter[\s\S]*?<option value="">All Cashiers<\/option>/);
  assert.match(source, /<option value="">All Cashiers<\/option>/);
  assert.match(source, /employeeFilter\.addEventListener\("change"/);
  assert.match(source, /populateEmployeeOptions\(employeeFilter, result\.filters && result\.filters\.employees\)/);
  assert.match(source, /select\.innerHTML = '<option value="">All Cashiers<\/option>' \+ rows\.map/);
  assert.match(source, /populateStoreOptions\(page\.querySelector\("\[data-store-filter\]"\), result\.filters && result\.filters\.stores\);[\s\S]*?populateEmployeeOptions\(employeeFilter, result\.filters && result\.filters\.employees\);[\s\S]*?SakamotoResizeFilterSelects\(page\)/);
  assert.doesNotMatch(source, /applySingleBranchFilterVisibility/);
  assert.match(source, /if \(employeeFilter\) \{[\s\S]*?loadReport\(page\);[\s\S]*?\}/);
  [page, managerPage].forEach(function (reportPage) {
    assert.doesNotMatch(reportPage, /id="employee-filter"|id="time-filter"|All cashiers|All employees/);
    assert.match(reportPage, /report-date-range-picker\.js\?v=shared-report-filters-1/);
  });
  assert.match(source, /<h2 class="report-table-heading report-main-heading">Sales by Cashier<\/h2>[\s\S]*?data-employee-search[\s\S]*?data-export/);
  assert.match(source, /placeholder="Search cashier\.\.\."/);
  assert.match(source, /String\(row\.employeeName \|\| ""\)\.toLowerCase\(\)\.includes\(query\)/);
  assert.match(source, /String\(row\.employeeId \|\| ""\)\.toLowerCase\(\)\.includes\(query\)/);
  assert.match(source, /SakamotoReportFilters\.fromPage\(page\)/);
  assert.match(source, /page\._employeeCurrentPage = 1;[\s\S]*?applySearch\(page\);[\s\S]*?renderTable\(page\);/);
  assert.match(source, /\.employee-sales-live-page \.export-actions[\s\S]*?justify-content: flex-end !important/);
  assert.doesNotMatch(source, /data-total-pages|data-record-info|Showing \$\{startIndex/);
});

test("sales by employee PDF export downloads all filtered rows", function () {
  const source = read("assets/js/sales-by-employee-report.js");

  assert.match(source, /<option value="pdf">PDF<\/option>/);
  assert.match(source, /if \(event\.target\.value === "pdf"\) exportPdf\(page, rows\)/);
  assert.match(source, /const rows = page\._employeeFilteredRows \|\| \[\]/);
  assert.match(source, /const pdfRows = rows\.map\(function \(row\)/);
  assert.match(source, /download\("sales-by-employee\.pdf", employeeMinimalPdf\(pages, pageWidth, pageHeight\), "application\/pdf"\)/);
  assert.doesNotMatch(source, /printWindow\.print\(\)/);
  assert.match(source, /employeePdfCell\(commands, column\[1\], pdfColumns\[columnIndex\], pageHeight - 102, 10, "F2"\)/);
  assert.match(source, /employeePdfCell\(commands, value, pdfColumns\[columnIndex\], y, 10, "F1"\)/);
  assert.match(source, /employeePdfWrap\(row\[index\], pdfColumns\[index\], 10\)/);
});

test("sales by employee PDF wraps full cashier and branch names", function () {
  const source = read("assets/js/sales-by-employee-report.js");
  const start = source.indexOf("  function employeePdfWrap(");
  const end = source.indexOf("\n  function employeePdfCell(", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const definition = source.slice(start, end).trim();
  const wrap = new Function(definition + "\nreturn employeePdfWrap;")();
  const name = "Very Long Cashier Full Name";
  const lines = wrap(name, { width: 52 }, 10);

  assert.ok(lines.length > 1);
  assert.equal(lines.join(" "), name);
  assert.ok(lines.every(function (line) { return !line.includes("..."); }));
});

test("sales by employee PDF serializer creates a valid paginated PDF", function () {
  const source = read("assets/js/sales-by-employee-report.js");
  const start = source.indexOf("  function employeeMinimalPdf(");
  const end = source.indexOf("\n  function download(", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const definition = source.slice(start, end).trim();
  const createPdf = new Function(definition + "\nreturn employeeMinimalPdf;")();
  const pdf = createPdf([
    "(Sales by Cashier) Tj\n(Page 1 of 2) Tj",
    "(Sales by Cashier) Tj\n(Page 2 of 2) Tj"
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

test("employee performance keeps the compact seller and attention rankings", function () {
  const source = read("assets/js/sales-by-employee-report.js");
  const summaryStart = source.indexOf('<section class="employee-performance"');
  const summaryEnd = source.indexOf('<section class="export-panel">', summaryStart);
  const summary = source.slice(summaryStart, summaryEnd);

  assert.match(summary, /<div id="employee-performance-title-context" class="export-header employee-performance-title-context">\s*<h2 class="report-main-heading">Cashier Performance<\/h2>\s*<div class="export-actions">[\s\S]*?employee-summary-count/);
  assert.match(summary, /<option value="5" selected>Top 5<\/option>/);
  assert.match(summary, /<option value="10">Top 10<\/option>/);
  assert.match(summary, /<h3 id="employee-top-title">Top 5 Cashiers<\/h3>/);
  assert.match(summary, /Top 5 Cashiers/);
  assert.match(summary, /Needs Attention/);
  assert.match(summary, /Rank[\s\S]*Cashier[\s\S]*Net Sales[\s\S]*Share of Total/);
  assert.match(summary, /class="employee-ranking-table keep-table"/);
  assert.doesNotMatch(summary, /Highest and lowest sellers|Highest net sales for this period|Lowest net sales, starting from the weakest|Sort by|Branch/);
  assert.match(source, /\.employee-performance-grid\s*\{[^}]*flex-direction:\s*column !important/s);
  assert.match(source, /\.employee-ranking-table-wrap\s*\{[^}]*overflow-x:\s*auto !important[^}]*-webkit-overflow-scrolling:\s*touch !important/s);
  assert.match(source, /\.employee-ranking-table\s*\{[^}]*min-width:\s*760px !important/s);
  assert.match(source, /\.employee-performance-limit select\s*\{[^}]*border-radius:\s*6px !important/s);
  assert.match(source, /\.employee-performance-limit select\s*\{[^}]*width:\s*82px !important[^}]*min-width:\s*0 !important[^}]*max-width:\s*82px !important[^}]*padding:\s*0 24px 0 8px !important/s);
  assert.match(source, /\.employee-performance-limit select\s*\{[^}]*font:\s*inherit !important[^}]*font-size:\s*0\.88rem !important[^}]*font-weight:\s*600 !important/s);
  assert.match(source, /@media \(max-width: 768px\) \{\s*\.owner-page \.employee-sales-live-page \.employee-performance-limit select,\s*\.manager-page \.employee-sales-live-page \.employee-performance-limit select \{\s*font-size: 0\.58rem !important;\s*font-weight: 750 !important;/);
  assert.match(source, /#employee-performance-title-context\s*\{\s*display:\s*contents !important;/);
  const dropdownBinding = source.slice(source.indexOf("function bindMobileSummaryCount"), source.indexOf("function injectEmployeeSalesStyles"));
  assert.match(dropdownBinding, /mobile\.matches/);
  assert.match(source, /employee-mobile-summary-native/);
  assert.match(source, /select\.dispatchEvent\(new Event\("change", \{ bubbles: true \}\)\)/);
  assert.match(source, /menu\.style\.width = width \+ "px"/);
  assert.match(source, /Math\.max\(0, Math\.min\(rect\.left, viewportWidth - width\)\)/);
  assert.match(source, /@media \(max-width: 720px\) \{[\s\S]*?employee-mobile-summary-trigger[\s\S]*?width: 88px !important;[\s\S]*?height: 40px !important;[\s\S]*?padding: 0 28px 0 10px !important;[\s\S]*?border-radius: 6px !important;[\s\S]*?background-position: right 18px center !important;/);
  assert.match(source, /employee-mobile-summary-option \{[\s\S]*?min-height: 38px !important;[\s\S]*?font-weight: 700 !important;/);
  assert.match(source, /@media \(max-width: 640px\) \{\s*\.owner-page\.owner-page \.report-page\.employee-sales-live-page \.employee-performance-limit \.employee-mobile-summary-trigger,[\s\S]*?width: 56px !important;[\s\S]*?height: 28px !important;[\s\S]*?font-size: 0\.64rem !important;[\s\S]*?\.employee-mobile-summary-option,[\s\S]*?min-height: 26px !important;[\s\S]*?\.system-export-wrapper > \.system-select-button,[\s\S]*?width: 62px !important;[\s\S]*?height: 28px !important;[\s\S]*?background-size: 8px 5px !important;[\s\S]*?background-image: url\("data:image\/svg\+xml,[\s\S]*?\.system-export-wrapper > \.system-select-button::after,[\s\S]*?display: none !important;[\s\S]*?\.system-export-wrapper > \.system-select-menu,[\s\S]*?width: 62px !important;[\s\S]*?\.system-select-menu > \.system-select-option,[\s\S]*?height: 26px !important;/);
  assert.doesNotMatch(source, /data-chart-type|chart-controls/);
  assert.doesNotMatch(source, /\.employee-performance-header h2\s*\{[^}]*font-size:/s);
  assert.match(source, /\.employee-sales-table-header h2\s*\{[^}]*font-size:\s*0\.86rem !important/s);
  assert.match(source, /\.employee-ranking-attention h3\s*\{[^}]*background:\s*#fff !important/s);
  assert.match(source, /\.employee-no-sales\s*\{[^}]*background:\s*#fff !important/s);
  assert.match(source, /renderEmployeePerformance\(page, getReportRankings\(result, page\._employeeSummaryCount\)\)/);
  assert.match(source, /Number\(rankings\.totalCashiers\) === cashierCount/);
  assert.match(source, /return cashier\.netSales > 0/);
  assert.match(source, /return cashier\.netSales === 0 && !topIds\.has\(cashier\.employeeId\)/);
  assert.match(source, /const topIds = new Set\(top\.map/);
  assert.match(source, /\{ rankingLimit: page\._employeeSummaryCount \}/);
  assert.match(source, /#employee-summary-count"\)\.addEventListener\("change"[\s\S]*?page\._employeeSummaryCount = Number\(event\.target\.value\) \|\| 5;[\s\S]*?loadReport\(page\)/);
  assert.match(source, /const requestId = \+\+page\._employeeRequestId;[\s\S]*?if \(requestId !== page\._employeeRequestId\) return;/);
  assert.match(source, /No cashiers outside the top ranking/);
  assert.doesNotMatch(source, /byWeakestSales|\.slice\(\)\.reverse\(\)/);
  assert.match(source, /netSales \/ totalNetSales \* 100/);
  assert.match(source, /employee-ranking-progress-bar" style="width: \$\{barShare\}%/);
  assert.match(source, /const rankTone = row\.rank <= 2 \? "green"[\s\S]*row\.rank <= 4 \? "light-green"[\s\S]*row\.rank <= 6 \? "amber"[\s\S]*row\.rank <= 8 \? "orange"[\s\S]*"red"/);
  assert.match(source, /<tr class="rank-tone-\$\{rankTone\}">[\s\S]*employee-ranking-rank/);
  assert.match(source, /style="width: \$\{barShare\}%/);
  ["green", "light-green", "amber", "orange", "red"].forEach(function (tone) {
    assert.match(source, new RegExp("\\.employee-ranking-table tr\\.rank-tone-" + tone + " \\.employee-ranking-progress-bar"));
  });
  assert.match(source, /\.employee-ranking-rank\s*\{[^}]*width:\s*22px !important[^}]*height:\s*22px !important[^}]*border-radius:\s*50% !important[^}]*background:\s*#eef1f4 !important[^}]*color:\s*#222 !important[^}]*font-size:\s*\.75rem !important[^}]*font-weight:\s*800 !important/s);
  assert.match(source, /\.employee-ranking-table tbody td\s*\{[^}]*padding-top:\s*13px !important[^}]*padding-bottom:\s*13px !important/s);
  assert.match(source, /\.owner-page\.owner-page\.owner-page \.employee-sales-live-page \.employee-ranking-table tbody td,[\s\S]*?font-size:\s*\.875rem !important[^}]*line-height:\s*1\.45 !important/s);
  assert.match(source, /\.owner-page\.owner-page\.owner-page \.employee-sales-live-page \.employee-ranking-table tbody td \.employee-ranking-rank,[\s\S]*?font-size:\s*\.75rem !important[^}]*font-weight:\s*800 !important/s);
  assert.doesNotMatch(source, /\.rank-tone-(?:green|light-green|amber|orange|red) \.employee-ranking-rank/);
  assert.match(source, /renderEmployeePerformance\(page, getReportRankings\(result, page\._employeeSummaryCount\)\);[\s\S]*?applySearch\(page\);[\s\S]*?renderTable\(page\);/);
});
