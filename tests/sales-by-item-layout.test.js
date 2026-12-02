const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("Sales by Item uses its accessible custom chart dropdown at every viewport", function () {
  const source = read("assets/js/sales-by-item-report.js");
  const rule = source.match(/\.owner-page\.owner-page \.report-page\.item-sales-live-page \.chart-controls select\[data-chart-type\],[\s\S]*?\{([\s\S]*?)\n\s*\}/);
  const ownerPage = read("views/owner/reports/sales-by-item.html");
  const managerPage = read("views/manager/reports/Sale-by-item.html");

  assert.ok(rule, "Owner and Manager chart type dropdown styles should be defined");
  assert.match(source, /chart-controls select\[data-chart-type\]\s*\{\s*flex: 0 0 76px !important;\s*width: 76px !important;\s*min-width: 76px !important;\s*max-width: 76px !important;/);
  assert.match(rule[1], /height: 40px !important/);
  assert.match(rule[1], /border-radius: 6px !important/);
  assert.match(rule[1], /border: 1px solid #d8dde3 !important/);
  assert.match(rule[1], /color: #20242a !important/);
  assert.match(rule[1], /background-color: #ffffff !important/);
  assert.match(rule[1], /padding: 0 28px 0 10px !important/);
  assert.match(rule[1], /background-position: right 18px center !important/);
  assert.match(rule[1], /stroke='%2320242a' stroke-width='1\.8'/);
  assert.match(rule[1], /font-weight: 700 !important/);
  assert.match(source, /\.item-performance-limit select\[data-item-performance-limit\]/);
  assert.match(source, /item-performance-limit select\[data-item-performance-limit\]\s*\{\s*flex: 0 0 88px !important;\s*width: 88px !important;\s*min-width: 88px !important;\s*max-width: 88px !important;/);
  assert.match(source, /item-performance-limit select\[data-item-performance-limit\] option,[\s\S]*?font-weight: 700 !important/);
  assert.match(source, /\.item-performance-limit select\{font-size:\.78rem!important;line-height:1\.2!important/);
  assert.match(source, /\.item-performance-limit select\{font-size:\.74rem!important;line-height:1\.2!important/);
  assert.doesNotMatch(ownerPage, /\.chart-controls select\s*\{[^}]*\b(?:width|min-width|max-width|height|min-height|padding):/);
  assert.doesNotMatch(managerPage, /\.chart-controls select\s*\{[^}]*\b(?:width|min-width|max-width|height|min-height|padding):/);
  assert.doesNotMatch(source, /chart-controls select\s*\{\s*flex: 0 0 auto !important;\s*width: 112px !important/);
  assert.doesNotMatch(source, /@media \(min-width: 1024px\) \{\s*\.owner-page\.owner-page \.report-page\.item-sales-live-page \.chart-controls select/);
  assert.match(source, /<option value="line">Line<\/option><option value="bar">Bar<\/option>/);
  assert.match(source, /addEventListener\("change", function \(\) \{ renderChart\(page\); \}\)/);
  assert.match(ownerPage, /item-performance-limit-style=20261016-1/);
  assert.match(managerPage, /item-performance-limit-style=20261016-1/);
  assert.match(ownerPage, /mobile-open-menu=20261016-1/);
  assert.match(managerPage, /mobile-open-menu=20261016-1/);
  assert.match(source, /function bindChartDropdowns\(page\)/);
  assert.doesNotMatch(source, /if \(!mobile\.matches \|\| entry\.open\) return/);
  assert.match(source, /entry\.select\.classList\.add\("item-sales-mobile-select-native"\)/);
  assert.match(source, /entry\.trigger\.hidden = false/);
  assert.doesNotMatch(source, /entry\.trigger\.hidden = true/);
  assert.match(source, /role", "combobox"/);
  assert.match(source, /setAttribute\("role", "listbox"\)/);
  assert.match(source, /select\.dispatchEvent\(new Event\("change", \{ bubbles: true \}\)\)/);
  assert.match(source, /\.owner-page\.owner-page \.report-page\.item-sales-live-page \.chart-controls > \.item-sales-mobile-select-trigger,[\s\S]*?width: 76px !important/);
  assert.match(source, /\.item-performance-limit \.item-sales-mobile-select-trigger,[\s\S]*?width: 88px !important/);
  assert.match(source, /menu\.style\.width = width \+ "px"/);
  assert.match(source, /Math\.max\(0, Math\.min\(rect\.left, viewportWidth - width\)\)/);
});

test("Manager Sales by Item Displayed Fields uses the requested tablet font size only", function () {
  const source = read("assets/js/sales-by-item-report.js");
  const tabletStyles = source.slice(
    source.lastIndexOf("@media (min-width: 769px) and (max-width: 1024px)")
  );

  assert.match(
    tabletStyles,
    /\.manager-page\.manager-page \.report-page\.item-sales-live-page \.export-panel > \.export-header \.fields-button \{\s*font-size: 0\.88rem !important;\s*\}/
  );
});

test("Manager Sales by Item export controls match Sales Summary tablet dimensions", function () {
  const source = read("assets/js/sales-by-item-report.js");
  const desktopTabletStyles = source.match(/@media \(min-width: 769px\) and \(max-width: 1024px\) \{([\s\S]*?)\n      \.item-sales-live-page \.item-sales-table/)[1];
  const compactTabletStyles = source.match(/@media \(min-width: 481px\) and \(max-width: 768px\) \{([\s\S]*?)\n      \.item-sales-live-page \.item-sales-table/)[1];
  const managerPage = read("views/manager/reports/Sale-by-item.html");

  assert.match(desktopTabletStyles, /\.export-actions \{\s*gap: 10px !important;/);
  assert.match(desktopTabletStyles, /\.export-actions > \.system-export-wrapper,[\s\S]*?flex: 0 0 108px !important;[\s\S]*?width: 108px !important;[\s\S]*?min-width: 108px !important;[\s\S]*?max-width: 108px !important;/);
  assert.match(desktopTabletStyles, /\.system-export-wrapper > \.export-select,[\s\S]*?width: 108px !important;[\s\S]*?height: 38px !important;[\s\S]*?font-size: 0\.88rem !important;/);
  assert.match(desktopTabletStyles, /\.export-actions > \.fields-wrapper,[\s\S]*?flex: 0 0 180px !important;[\s\S]*?width: 180px !important;[\s\S]*?height: 38px !important;[\s\S]*?font-size: 0\.88rem !important;/);
  assert.match(compactTabletStyles, /\.export-header:has\(\.export-actions\)\s*\{\s*display: grid !important;\s*grid-template-columns: minmax\(0, 1fr\) 78px 132px !important;/);
  assert.match(compactTabletStyles, /\.export-actions > \.system-export-wrapper,[\s\S]*?width: 78px !important;[\s\S]*?transform: none !important;/);
  assert.match(compactTabletStyles, /\.export-actions > \.fields-wrapper,[\s\S]*?width: 132px !important;[\s\S]*?height: 34px !important;[\s\S]*?font-size: 0\.74rem !important;/);
  assert.match(compactTabletStyles, /\.export-actions > \.fields-wrapper \{\s*padding: 0 !important;/);
  assert.match(managerPage, /tablet-export-control-size=20261024-3/);
});

test("Manager Sales by Item Export chevron and Displayed Fields button match tablet styling", function () {
  const source = read("assets/js/sales-by-item-report.js");
  const tabletStyles = source.match(/@media \(min-width: 481px\) and \(max-width: 1024px\) \{([\s\S]*?)\n      \.item-sales-live-page \.item-sales-table/)[1];
  const mobileStyles = source.match(/@media \(max-width: 480px\) \{([\s\S]*?)\n      \.item-sales-live-page \.item-sales-table/)[1];
  const managerPage = read("views/manager/reports/Sale-by-item.html");

  assert.match(tabletStyles, /\.fields-button \{\s*border-radius: 6px !important;/);
  assert.match(tabletStyles, /\.system-export-wrapper > \.system-select-button::after \{\s*content: "" !important;\s*display: block !important;\s*position: absolute !important;\s*top: 50% !important;\s*right: 15px !important;\s*box-sizing: border-box !important;\s*width: 9px !important;\s*height: 9px !important;\s*border-right: 2px solid currentColor !important;\s*border-bottom: 2px solid currentColor !important;[\s\S]*?transform: translateY\(-65%\) rotate\(45deg\) !important;/);
  assert.match(source, /@media \(min-width: 481px\) and \(max-width: 720px\) \{[\s\S]*?system-select-button::after \{\s*right: 8px !important;\s*top: 50% !important;\s*width: 6px !important;\s*height: 6px !important;\s*border-right-width: 1px !important;/);
  assert.match(mobileStyles, /\.system-export-wrapper > \.system-select-button::after \{\s*content: "" !important;\s*display: block !important;\s*position: absolute !important;\s*top: 50% !important;[\s\S]*?right: 9px !important;\s*box-sizing: border-box !important;\s*width: 5px !important;\s*height: 5px !important;\s*border-right: 1px solid #20242a !important;\s*border-bottom: 1px solid #20242a !important;[\s\S]*?transform: translateY\(-78%\) rotate\(45deg\) !important;/);
  assert.match(source, /@media \(max-width: 319px\) \{[\s\S]*?system-select-button::after \{\s*right: 8px !important;\s*width: 6px !important;\s*height: 6px !important;\s*border-right-color: #222 !important;\s*border-bottom-color: #222 !important;\s*transform: translateY\(-65%\) rotate\(45deg\) !important;/);
  assert.match(managerPage, /dropdown-chevron-rounding=20261024-6/);
});

test("live Sales by Item section headings align without changing the reference heading", function () {
  const source = read("assets/js/sales-by-item-report.js");

  assert.match(source, /@media \(max-width: 420px\) \{\s*\.owner-page\.owner-page \.report-page\.item-sales-live-page \.chart-head \{\s*padding-left: 2px !important;\s*\}\s*\.owner-page\.owner-page \.report-page\.item-sales-live-page \.chart-head > \.export-header > h2\.report-main-heading \{\s*margin-left: 0 !important;\s*\}\s*\.owner-page\.owner-page \.report-page\.item-sales-live-page \.item-performance-title-context > \.export-header > h2\.report-main-heading \{\s*margin-left: 14px !important;/);
  assert.match(source, /\.owner-page\.owner-page \.report-page\.item-sales-live-page \.chart-head > \.export-header > h2\.report-main-heading \{ margin-left: -12px !important; \}/);
  assert.match(source, /@media \(min-width: 769px\) \{\s*\.owner-page\.owner-page \.report-page\.item-sales-live-page \.chart-head \{\s*padding-left: 16px !important;\s*\}\s*\.owner-page\.owner-page \.report-page\.item-sales-live-page \.chart-head > \.export-header > h2\.report-main-heading \{\s*margin-left: 0 !important;\s*\}\s*\.owner-page\.owner-page \.report-page\.item-sales-live-page \.item-performance-header \{\s*margin-left: 0 !important;\s*padding-left: 4px !important;\s*padding-right: 16px !important;\s*\}[\s\S]*?\.owner-page\.owner-page \.report-page\.item-sales-live-page \.item-ranking-card h3 \{\s*padding-left: 3px !important;\s*\}\s*\.owner-page\.owner-page \.report-page.item-sales-live-page > \.export-panel > \.export-header \{\s*padding-left: 16px !important;/);
  assert.match(source, /\.item-performance-header\{[^}]*min-width:0!important;box-sizing:border-box!important/);
  assert.match(source, /\.item-performance-title-context\{[^}]*flex-wrap:wrap!important[^}]*min-width:0!important/);
  assert.match(source, /\.item-performance-limit\{[^}]*flex:0 0 auto!important;margin-left:auto!important[^}]*font-weight:600!important/);
  assert.match(source, /\.item-performance-limit span\{font-weight:700!important\}/);
  assert.match(source, /\.item-performance-limit\{[^}]*gap:5px!important/);
  assert.match(source, /\.item-ranking-card h3\{margin:0!important;padding:11px 13px!important/);
  assert.doesNotMatch(source, /@media \(min-width: 769px\) \{[^}]*\.item-ranking-attention > h3/);
  assert.doesNotMatch(source, /@media \(min-width: 769px\) \{[^}]*\.item-sales-live-page > \.export-panel > \.export-header/);
  assert.doesNotMatch(source, /@media \(min-width: 769px\) \{[^}]*item-performance-title-context \{[^}]*left: 4px/);
  assert.doesNotMatch(source, /@media \(min-width: 421px\) and \(max-width: 768px\) \{[^}]*\.item-ranking-attention > h3/);
  assert.match(source, /@media \(max-width: 420px\) \{[\s\S]*?\.owner-page\.owner-page \.report-page\.item-sales-live-page \.item-performance-title-context > \.export-header > h2\.report-main-heading \{\s*margin-left: 14px !important;/);
  assert.doesNotMatch(source, /@media \(?:\(?max-width: (?:420|340)px\)?\)?\s*\{[^}]*\.report-page\.item-sales-live-page[^}]*export-panel[^}]*h2\.report-main-heading[^}]*font-size:/);
});

test("sales by item uses the Item Performance ranking layout", function () {
  const source = read("assets/js/sales-by-item-report.js");
  const service = read("backend/services/salesByItemReportService.js");
  const api = read("backend/api/shared/receiptReportApi.js");
  const clientApi = read("assets/js/api.js");
  const ownerPage = read("views/owner/reports/sales-by-item.html");
  const managerPage = read("views/manager/reports/Sale-by-item.html");
  const chartIndex = source.indexOf('<section class="item-sales-chart-panel"');
  const performanceIndex = source.indexOf('<section class="item-performance"');
  const tableIndex = source.indexOf('<section class="export-panel" aria-label="Sales by item table">');
  const performance = source.slice(performanceIndex, tableIndex);

  assert.ok(chartIndex >= 0 && chartIndex < performanceIndex);
  assert.ok(performanceIndex < tableIndex);
  assert.match(performance, /<h2 class="report-main-heading">Item Performance<\/h2>/);
  assert.doesNotMatch(performance, /item-summary-count|value="10">10 each/);
  assert.match(performance, /<header class="item-performance-header">[\s\S]*?<h2 class="report-main-heading">Item Performance<\/h2>[\s\S]*?<label class="item-performance-limit" for="item-sales-top-count">[\s\S]*?<option value="5" selected>Top 5<\/option>[\s\S]*?<option value="10">Top 10<\/option>/);
  assert.doesNotMatch(performance, /data-top-items-limit|item-ranking-limit/);
  assert.match(performance, /id="item-top-title">Top 5 Items/);
  assert.match(performance, /id="item-attention-title">Needs Attention/);
  assert.match(performance, /Rank[\s\S]*Item[\s\S]*Category[\s\S]*Net Sales[\s\S]*Share of Total/);
  assert.match(performance, /data-top-items-body/);
  assert.match(performance, /data-needs-attention-body/);
  assert.doesNotMatch(performance, /class="top-item-row"|class="top-rank"/);
  assert.match(source, /const query = Object\.assign\(window\.SakamotoReportFilters\.fromPage\(page\), \{/);
  assert.match(source, /const result = await window\.SakamotoApi\.getSalesByItemReport\(query\)/);
  assert.match(source, /\["\[data-store-filter\]", "\[data-employee-filter\]", "\[data-start-hour\]", "\[data-end-hour\]"\][\s\S]*?load\(page\)/);
  assert.match(source, /onApply: function \(\) \{\s*page\._itemSalesPage = 1;\s*load\(page\);/);
  assert.match(source, /loadItemSalesDetails\(page, query, detailsRequestId\);\s*loadItemPerformance\(page, query, performanceLimit, performanceRequestId\);/);
  assert.match(source, /if \(!Array\.isArray\(result\.rows\)\)\s*\{\s*throw new Error\("Item sales data is missing from the report response\."\);/);
  assert.match(source, /const detailsRequestId = \(page\._itemSalesDetailsRequestId \|\| 0\) \+ 1/);
  assert.match(source, /const performanceRequestId = \(page\._itemSalesPerformanceRequestId \|\| 0\) \+ 1/);
  assert.match(source, /if \(storeChanged \|\| employeeChanged\) \{\s*load\(page\);\s*return;/);
  assert.match(source, /return select\.value !== selected/);
  assert.doesNotMatch(source, /data-keep-single-store-filter="true"/);
  assert.match(source, /if \(uniqueStoreIds\.size <= 1\) \{[\s\S]*?control\.hidden = true;[\s\S]*?control\.style\.setProperty\("display", "none", "important"\)/);
  assert.match(managerPage, /single-branch-filter=20261007-6/);
  assert.match(source, /function loadItemSalesDetails\(page, query, requestId\)/);
  assert.match(source, /function loadItemPerformance\(page, query, limit, requestId\)/);
  assert.match(source, /getSalesByItemPerformanceReport\([\s\S]*?Object\.assign\(\{\}, query, \{ includePerformance: true, limit: limit \}\)/);
  assert.match(source, /page\._itemPerformanceRows = buildPerformanceRowsFromSales\(result\.rows\)/);
  assert.match(source, /page\._itemSalesTopItems = topItems/);
  assert.match(source, /page\._itemSalesNeedsAttention = needsAttention/);
  assert.match(source, /function load\(page\)[\s\S]*?loadItemSalesDetails\(page, query, detailsRequestId\);\s*loadItemPerformance\(page, query, performanceLimit, performanceRequestId\);/);
  assert.match(source, /page\.querySelector\("\[data-item-performance-limit\]"\)\.addEventListener\("change",[\s\S]*?loadItemPerformance\(page, page\._itemSalesQuery, selectedItemPerformanceLimit\(page\)\);/);
  assert.doesNotMatch(source, /getSalesByItemReport\([\s\S]{0,100}limit:/);
  assert.match(source, /const topItems = result\.topItems\.slice\(0, limit\)/);
  assert.match(source, /const needsAttention = result\.needsAttention\.slice\(0, limit\)/);
  assert.match(source, /validateItemPerformanceRows\(topItems, limit, "Top Items", false\)/);
  assert.match(source, /validateItemPerformanceRows\(needsAttention, limit, "Needs Attention", true\)/);
  const detailsLoader = source.slice(
    source.indexOf("async function loadItemSalesDetails"),
    source.indexOf("async function loadItemPerformance")
  );
  const performanceLoader = source.slice(
    source.indexOf("async function loadItemPerformance"),
    source.indexOf("function repairFilterVisibility")
  );
  assert.doesNotMatch(detailsLoader, /getSalesByItemPerformanceReport|validateItemPerformanceRows|renderItemPerformance\(page, "Unable/);
  assert.doesNotMatch(performanceLoader, /renderTable\(page\)|renderChart\(page\)|data-report-body/);
  assert.match(api, /router\.get\("\/sales-by-item"[\s\S]*?query\.includePerformance[\s\S]*?listSalesByItemDetailsReport[\s\S]*?listSalesByItemPerformanceReport/);
  assert.match(api, /router\.get\("\/sales-by-item", async \(req, res, next\) => \{\s*try \{\s*res\.setHeader\("Cache-Control", "private, no-store, no-cache, must-revalidate, max-age=0"\)/);
  assert.doesNotMatch(api, /router\.get\("\/sales-by-item\/(?:details|performance)"/);
  assert.match(clientApi, /getSalesByItemReport\(params\) \{\s*return request\(roleBase \+ "\/reports\/sales-by-item" \+ queryString\(params \|\| \{\}\), \{ cache: "no-store" \}\)/);
  assert.match(clientApi, /getSalesByItemPerformanceReport\(params\) \{\s*return request\(roleBase \+ "\/reports\/sales-by-item" \+ queryString\(params \|\| \{\}\), \{ cache: "no-store" \}\)/);
  assert.match(source, /if \(rows\.length > limit\)/);
  assert.match(source, /if \(seenProducts\.has\(identity\)\)/);
  assert.doesNotMatch(source, /rankings do not match the selected result limit/);
  assert.match(source, /function selectedItemPerformanceLimit\(page\) \{\s*return Number\(page\.querySelector\("\[data-item-performance-limit\]"\)\.value\) === 5 \? 5 : 10;/);
  assert.match(service, /const itemPerformanceLimit = normalizeItemPerformanceLimit\(query\.limit\)/);
  assert.match(service, /buildReportTransactionFilters\(query, accessIds\)/);
  assert.match(service, /function buildTransactionFilter\(query, accessIds\)[\s\S]*?commonFilters\.filters[\s\S]*?commonFilters\.params/);
  assert.match(service, /function buildHourRangeCondition\(startHour, endHour\)[\s\S]*?TIME\(cashier_transactions\.created_at\)[\s\S]*?if \(startHour <= endHour\)/);
  assert.match(service, /async function listSalesByItemDetailsReport\(query, user\) \{\s*return buildSalesByItemReport\(query, user, false\)/);
  assert.match(service, /async function listSalesByItemPerformanceReport\(query, user\)/);
  assert.match(service, /result\.topItems = itemPerformanceRankings\.topItems/);
  assert.match(service, /result\.needsAttention = itemPerformanceRankings\.needsAttention/);
  assert.match(service, /needsAttention: selectNeedsAttention\(registeredProducts, salesRows, selectedLimit\)\.slice\(0, selectedLimit\)/);
  assert.match(service, /result\.itemPerformanceLimit = itemPerformanceLimit/);
  assert.match(service, /if \(includePerformance\) \{\s*performanceRows = buildItemPerformanceRows/);
  assert.match(service, /if \(includePerformance\) \{\s*result\.performanceRows = performanceRows/);
  assert.match(source, /page\._itemSalesNeedsAttention = needsAttention/);
  assert.doesNotMatch(source, /filterRankingRowsToSales|selectTopItemsFromSales/);
  assert.match(source, /topBody\.innerHTML = topItems\.map/);
  assert.match(source, /needsAttention\.map\(function \(row, index\)/);
  assert.match(source, /renderItemRankingRow\(row, index \+ 1, topItems\.length, totalNetSales\)/);
  assert.match(source, /renderItemRankingRow\(row, index \+ 1, needsAttention\.length, totalNetSales\)/);
  assert.match(source, /No items need attention\./);
  assert.doesNotMatch(source, /byWeakestSales|attentionBody\.innerHTML = .*performanceRows/);
  assert.doesNotMatch(source, /buildActiveItemCatalogQuery|loadActiveItemCatalog|products\s*=\s*result/);
  assert.match(source, /page\._itemSalesRows = \[\];\s*page\._itemPerformanceRows = \[\];\s*page\._itemSalesSeries = \[\]/);
  assert.match(source, /page\._itemSalesTopItems = \[\];\s*page\._itemSalesNeedsAttention = \[\]/);
  assert.match(source, /netSales \/ totalNetSales \* 100/);
  assert.match(source, /item-ranking-progress-bar" style="width: \$\{barShare\}%/);
  assert.match(source, /\.item-performance-grid\{display:flex!important;flex-direction:column!important;gap:10px!important\}/);
  assert.match(source, /\.item-ranking-table thead th\{background:#fff1f3!important;color:#d7193f!important/);
  assert.match(source, /const height = 250/);
  assert.match(source, /\.item-sales-chart-panel\{[^}]*min-height:0/);
  assert.match(source, /\.item-chart-wrap\{[^}]*min-height:250px/);
  assert.match(source, /\.item-sales-chart\{[^}]*height:250px/);
  assert.match(source, /@media \(min-width: 769px\) \{\s*\.owner-page \.item-sales-live-page \.chart-head,[\s\S]*?\.owner-page \.item-sales-live-page \.chart-controls,[\s\S]*?width: max-content !important;[\s\S]*?max-width: none !important;[\s\S]*?margin-left: auto !important;\s*\}/);
  assert.match(source, /\.item-performance-title-context h2\{margin:0!important;min-width:0!important\}/);
  assert.doesNotMatch(source, /\.chart-head h2\{margin:0;font-size:1rem\}/);
  assert.doesNotMatch(source, /\.chart-head h2\{[^}]*font-size:\.9rem!important/);
  assert.doesNotMatch(source, /font-family: Arial, Helvetica, sans-serif !important;\s*font-size: 1\.15rem !important/);
  assert.match(ownerPage, /api\.js\?v=sales-by-item-live-5/);
  assert.match(ownerPage, /sales-by-item-report\.js\?v=owner-init-diagnostics-1&report-main-heading=20261004-2&date-range-default-1&heading-alignment=20261005-10&item-sales-heading=20261005-1&all-stores-ranking-contract=20261006-1&item-ranking-limit=20261006-9&filters-fresh-1&show-filter-chevron=20261007-1&chart-type-select-chevron-fix=20261016-5&item-performance-limit-style=20261016-1&mobile-open-menu=20261016-1&desktop-open-menu=20261016-1&chart-solid-green=20261007-1&top-count-regular=20261007-1/);
  assert.match(ownerPage, /document\.addEventListener\("legacy-sales-by-item-disabled"/);
  assert.doesNotMatch(ownerPage, /document\.addEventListener\("DOMContentLoaded"/);
  assert.match(managerPage, /api\.js\?v=sales-by-item-live-5/);
  assert.match(managerPage, /sales-by-item-report\.js\?v=shared-export-heading-1&report-main-heading=20261004-2&date-range-default-2&all-stores-ranking-contract=20261006-1&item-ranking-limit=20261006-9&filters-fresh-1&show-filter-chevron=20261007-1&chart-type-select-chevron-fix=20261016-5&item-performance-limit-style=20261016-1&mobile-open-menu=20261016-1&desktop-open-menu=20261016-1&chart-solid-green=20261007-1&top-count-regular=20261007-1/);
});

test("owner report table headings use responsive CSS-only typography", function () {
  const styles = read("assets/css/role-workspace.css");
  const workspace = read("assets/js/role-workspace.js");

  assert.match(styles, /\.owner-page \.report-page \.export-panel \.export-header h2 \{[\s\S]*?font-size: 1\.15rem !important/);
  assert.match(styles, /@media \(max-width: 799px\) \{\s*\.owner-page \.report-page \.export-panel \.export-header h2 \{[\s\S]*?font-size: 0\.72rem !important/);
  assert.doesNotMatch(workspace, /isStandardReportHeadingRoute|ensureReportTableHeadingStyles/);
});

test("owner report filters wrap within the desktop workspace", function () {
  const styles = read("assets/css/role-workspace.css");
  const desktopToolbarIndex = styles.indexOf("@media (min-width: 1101px)");
  const desktopToolbar = desktopToolbarIndex < 0 ? "" : styles.slice(desktopToolbarIndex);
  const filterRowRule = desktopToolbar.match(/\.owner-page \.report-page \.report-toolbar\.owner-profile-toolbar-host > \.filter-row,[\s\S]*?\{([^}]*)\}/);

  assert.ok(filterRowRule, "shared desktop report filters should have a layout rule");
  assert.match(filterRowRule[1], /flex:\s*1 1 auto !important/);
  assert.match(filterRowRule[1], /flex-wrap:\s*wrap !important/);
  assert.match(filterRowRule[1], /max-width:\s*100% !important/);
  assert.match(filterRowRule[1], /min-width:\s*0 !important/);
});

test("affected Owner reports fetch the current CSS-only workspace assets", function () {
  [
    "sales-by-item.html",
    "sales-by-category.html",
    "sales-by-employee.html",
    "receipts.html",
    "receiving-reports.html",
    "redeem-items.html",
    "discounts.html",
    "taxes.html",
    "voided-items.html",
    "voided-sales.html"
  ].forEach(function (filename) {
    const page = read("views/owner/reports/" + filename);

    assert.match(page, /role-workspace\.js\?v=global-store-filter-lifecycle-3/, filename);
    assert.match(page, /report-heading-css-only=20261004-2/, filename);
    assert.doesNotMatch(page, /role-workspace\.js\?v=report-table-heading-1/, filename);
  });
});
