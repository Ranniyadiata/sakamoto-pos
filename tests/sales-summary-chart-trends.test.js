const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const timeSeries = require("../assets/js/report-time-series");

const root = path.join(__dirname, "..");
const source = fs.readFileSync(
  path.join(root, "assets", "js", "sales-summary-report.js"),
  "utf8"
);
const itemSource = fs.readFileSync(
  path.join(root, "assets", "js", "sales-by-item-report.js"),
  "utf8"
);
const summaryPage = fs.readFileSync(
  path.join(root, "views", "manager", "reports", "Sales-summary.html"),
  "utf8"
);
const ownerSummaryPage = fs.readFileSync(
  path.join(root, "views", "owner", "reports", "sales-summary.html"),
  "utf8"
);

function renderChart(rows, metric) {
  const window = { SakamotoReportTimeSeries: timeSeries };
  const document = { addEventListener: function () {} };
  const instrumentedSource = source.replace(
    "  function renderChart(page, state) {",
    "  window.renderChartForTest = function renderChart(page, state) {"
  );
  assert.notEqual(instrumentedSource, source);
  vm.runInNewContext(instrumentedSource, { window, document });

  const target = { innerHTML: "" };
  const title = { textContent: "" };
  const page = {
    querySelector: function (selector) {
      if (selector === "[data-chart]") return target;
      if (selector === "[data-chart-title]") return title;
      if (selector === "[data-chart-type]") return { value: "area" };
      if (selector === "[data-start-date]") return { value: "2026-10-01" };
      if (selector === "[data-end-date]") {
        return { value: "2026-10-" + String(rows.length).padStart(2, "0") };
      }
      throw new Error("Unexpected chart selector: " + selector);
    }
  };
  window.renderChartForTest(page, { metric, series: rows });
  return target.innerHTML;
}

test("Gross Sales chart keeps every line segment and data point green regardless of trend", function () {
  const values = [375, 175, 0, 0, 350, 425, 0];
  const rows = values.map(function (grossSales, index) {
    return {
      date: "2026-10-" + String(index + 1).padStart(2, "0"),
      grossSales
    };
  });

  const markup = renderChart(rows, "grossSales");

  assert.equal((markup.match(/class="chart-line"/g) || []).length, 1);
  assert.equal((markup.match(/class="chart-point"/g) || []).length, values.length);
  assert.doesNotMatch(markup, /trend-(up|down|neutral)|chart-trend-segment/);
  assert.match(markup, /class="chart-area"/);
  assert.match(markup, /summary-dynamic-chart is-gross-sales/);
});

test("Gross Sales chart preserves green styling when all values are equal", function () {
  const values = [12, 12, 12, 12];
  const rows = values.map(function (grossSales, index) {
    return {
      date: "2026-10-0" + (index + 1),
      grossSales
    };
  });

  const markup = renderChart(rows, "grossSales");

  assert.equal((markup.match(/class="chart-line"/g) || []).length, 1);
  assert.equal((markup.match(/class="chart-point"/g) || []).length, values.length);
  assert.doesNotMatch(markup, /trend-(up|down|neutral)|chart-trend-segment/);
});

test("live report chart styles keep line, marker, and area accents green", function () {
  assert.match(source, /\.summary-dynamic-chart\.is-gross-sales \.chart-line,[\s\S]*?stroke:#15803d!important/);
  assert.match(source, /\.summary-dynamic-chart\.is-gross-sales \.chart-point\{fill:#15803d!important\}/);
  assert.match(source, /\.summary-dynamic-chart\.is-gross-sales \.chart-area,[\s\S]*?fill:rgba\(21,128,61,\.12\)!important/);
  assert.match(itemSource, /\.item-sales-chart \.chart-line,[\s\S]*?stroke:#15803d!important/);
  assert.match(itemSource, /\.item-sales-chart \.chart-point\{fill:#15803d!important\}/);
});

test("other Sales Summary metrics retain their existing chart styling", function () {
  const markup = renderChart([
    { date: "2026-10-01", netSales: 10 },
    { date: "2026-10-02", netSales: 20 }
  ], "netSales");

  assert.match(markup, /class="chart-line" d="M/);
  assert.doesNotMatch(markup, /chart-trend-segment|is-gross-sales/);
});

test("Sales Summary uses its existing custom chart dropdown at every viewport", function () {
  assert.match(source, /bindChartTypeDropdown\(page\)/);
  assert.match(source, /class="summary-chart-type-select" data-chart-type/);
  assert.match(source, /className = "sales-summary-mobile-chart-trigger"/);
  assert.match(source, /className = "sales-summary-mobile-chart-menu"/);
  assert.match(source, /className = "sales-summary-mobile-chart-option"/);
  assert.match(source, /select\.dispatchEvent\(new Event\("change", \{ bubbles: true \}\)\)/);
  assert.match(source, /width:76px!important;[\s\S]*?height:40px!important;[\s\S]*?padding:0 28px 0 10px!important;[\s\S]*?background-position:right 18px center!important/);
  assert.doesNotMatch(source, /if \(!mobile\.matches \|\| open\) return/);
  assert.match(source, /\.sales-summary-mobile-chart-menu\{[\s\S]*?\.sales-summary-mobile-chart-option\{/);
  assert.match(source, /select\.classList\.add\("sales-summary-mobile-chart-native"\)/);
  assert.match(source, /trigger\.hidden = false/);
  assert.doesNotMatch(source, /trigger\.hidden = true/);
  assert.match(source, /sales-summary-mobile-chart-option\[aria-selected=\\?"true\\?"\]/);
  assert.match(source, /const spaceBelow = Math\.max\(0, window\.innerHeight - buttonRect\.bottom - 20\);[\s\S]*?fieldsWrapper\.classList\.remove\("mobile-menu-above"\);[\s\S]*?Math\.min\(desiredHeight, spaceBelow\)/);
  assert.doesNotMatch(source, /fields-wrapper\.mobile-menu-above\.open>\.fields-panel\{[\s\S]*?bottom:calc\(100% \+ 8px\)!important/);
  assert.match(source, /\.sales-summary-live-page \.export-actions>\.system-export-wrapper>\.system-select-button::after\{[\s\S]*?background-size:10px 6px!important/);
  assert.match(source, /@media\(max-width:480px\)\{[\s\S]*?\.export-actions>\.system-export-wrapper>\.system-select-button\{[\s\S]*?background-position:right 10px calc\(50% - 1px\)!important;[\s\S]*?background-size:8px 5px!important;[\s\S]*?\.system-select-button::after\{[\s\S]*?content:none!important/);
  assert.match(source, /@media\(max-width:480px\)\{[\s\S]*?\.export-actions>\.system-export-wrapper>\.system-select-button\{[\s\S]*?background-position:right 10px calc\(50% - 1px\)!important/);
  assert.match(source, /@media\(min-width:481px\) and \(max-width:768px\)\{[\s\S]*?\.system-export-wrapper>\.system-select-button::after\{[\s\S]*?top:calc\(50% - 3px\)!important/);
  const tabletChevronStyles = source.slice(
    source.lastIndexOf("@media(min-width:769px) and (max-width:1024px)")
  );
  assert.match(tabletChevronStyles, /\.system-select-button\{[\s\S]*?display:inline-flex!important;[\s\S]*?\.system-select-button::after\{[\s\S]*?position:static!important;[\s\S]*?margin-left:9px!important;[\s\S]*?stroke-width='1\.8'[\s\S]*?background-size:10px 6px!important/);
  assert.match(tabletChevronStyles, /\.fields-wrapper>\.fields-button\{[\s\S]*?height:38px!important;[\s\S]*?padding:0 34px 0 14px!important;[\s\S]*?border-radius:6px!important;[\s\S]*?font-size:\.88rem!important;[\s\S]*?font-weight:700!important/);
  assert.match(tabletChevronStyles, /\.fields-wrapper>\.fields-button>span:first-child\{[\s\S]*?font-size:\.88rem!important/);
  assert.match(tabletChevronStyles, /\.fields-button>\.fields-chevron\{[\s\S]*?width:10px!important;[\s\S]*?height:6px!important;[\s\S]*?stroke-width='1\.8'/);
  assert.match(source, /\.manager-page \.report-page\.sales-summary-live-page \.export-header:has\(\.export-actions\) \.fields-button\{[\s\S]*?border-radius:6px!important;[\s\S]*?font-size:\.74rem!important;[\s\S]*?line-height:1!important/);
  assert.match(source, /\.manager-page \.report-page\.sales-summary-live-page \.export-header:has\(\.export-actions\) \.fields-button>span:first-child\{[\s\S]*?font-size:\.74rem!important;[\s\S]*?line-height:1!important/);
  assert.match(source, /@media\(min-width:320px\) and \(max-width:480px\)\{[\s\S]*?\.manager-page \.report-page\.sales-summary-live-page \.export-header:has\(\.export-actions\) \.fields-button,[\s\S]*?font-size:\.64rem!important/);
  assert.match(source, /@media\(min-width:320px\) and \(max-width:480px\)\{[\s\S]*?\.manager-page \.report-page\.sales-summary-live-page \.export-header:has\(\.export-actions\) \.fields-wrapper,[\s\S]*?width:116px!important;[\s\S]*?overflow:visible!important/);
  assert.match(source, /@media\(max-width:319px\)\{[\s\S]*?\.manager-page \.report-page\.sales-summary-live-page \.export-header:has\(\.export-actions\) \.fields-wrapper,[\s\S]*?width:122px!important;[\s\S]*?overflow:visible!important/);
  assert.match(source, /@media\(min-width:481px\) and \(max-width:768px\)\{[\s\S]*?\.manager-page \.report-page\.sales-summary-live-page \.export-header:has\(\.export-actions\) \.fields-wrapper,[\s\S]*?width:132px!important;[\s\S]*?overflow:visible!important/);
  assert.match(source, /@media\(max-width:768px\)\{[\s\S]*?grid-template-columns:minmax\(0,1fr\) auto!important;[\s\S]*?grid-template-areas:"title controls"!important;[\s\S]*?align-items:center!important;[\s\S]*?\.export-header:has\(\.export-actions\)>\.export-actions\{[\s\S]*?display:flex!important;[\s\S]*?flex-direction:row!important;[\s\S]*?grid-area:controls!important;[\s\S]*?justify-self:end!important;[\s\S]*?gap:10px!important/);
  assert.match(source, /@media\(max-width:359px\)\{[\s\S]*?grid-template-areas:"title title" "\. controls"!important/);
  assert.match(source, /\.export-header:has\(\.export-actions\)>\.export-actions>\.system-export-wrapper\{[\s\S]*?transform:translateX\(3px\)!important/);
  assert.match(source, /@media\(max-width:319px\)\{[\s\S]*?\.export-header:has\(\.export-actions\)>\.export-actions\{[\s\S]*?gap:8px!important/);
  assert.match(source, /@media\(max-width:319px\)\{[\s\S]*?\.export-header:has\(\.export-actions\)>\.export-actions>\.system-export-wrapper,[\s\S]*?flex-basis:66px!important;[\s\S]*?width:66px!important/);
  assert.match(tabletChevronStyles, /\.fields-wrapper\.open>\.fields-panel\{[\s\S]*?top:calc\(100% \+ 8px\)!important;[\s\S]*?bottom:auto!important;[\s\S]*?width:260px!important;[\s\S]*?max-height:min\(480px,calc\(100vh - 32px\)\)!important;[\s\S]*?overflow-y:auto!important;[\s\S]*?background:#fff!important/);
  assert.match(tabletChevronStyles, /\.fields-panel\.title|fields-panel-title[\s\S]*?font-size:\.84rem!important/);
  assert.match(tabletChevronStyles, /\.fields-wrapper\.open>\.fields-panel>\.field-option\{[\s\S]*?min-height:32px!important;[\s\S]*?padding:5px 8px!important;[\s\S]*?background:#fff!important/);
  assert.match(summaryPage, /sales-summary-chevron-alignment-20261024-2/);
  assert.match(ownerSummaryPage, /sales-summary-chevron-alignment-20261024-2/);
  assert.match(source, /<option value="area">Area<\/option><option value="line">Line<\/option><option value="bar">Bar<\/option>/);
});
