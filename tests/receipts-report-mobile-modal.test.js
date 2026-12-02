const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

function mobileCss(source) {
  const start = source.indexOf("@media(max-width:760px)");
  assert.ok(start > -1, "mobile receipt report styles should exist");
  return source.slice(start);
}

function cssBlock(source, selector) {
  const start = source.indexOf(selector + "{");
  assert.notEqual(start, -1, `${selector} block should exist`);
  const open = source.indexOf("{", start);
  const close = source.indexOf("}", open);
  return source.slice(open + 1, close);
}

test("owner and manager receipt details use centered mobile modal structure", () => {
  const css = mobileCss(read("assets/js/receipts-report.js"));
  const backdropBlock = cssBlock(css, ".owner-page .receipt-detail-modal,.manager-page .receipt-detail-modal");
  const cardBlock = cssBlock(css, ".owner-page .receipt-detail-card,.manager-page .receipt-detail-card");
  const contentBlock = cssBlock(css, ".owner-page .receipt-detail-content,.manager-page .receipt-detail-content");

  assert.match(backdropBlock, /display:flex!important/);
  assert.match(backdropBlock, /align-items:center!important/);
  assert.match(backdropBlock, /justify-content:center!important/);
  assert.match(backdropBlock, /max-height:100dvh!important/);
  assert.match(backdropBlock, /overflow:hidden!important/);
  assert.match(cardBlock, /width:min\(100%,52rem\)!important/);
  assert.match(cardBlock, /max-height:100%!important/);
  assert.match(cardBlock, /display:flex!important/);
  assert.match(cardBlock, /flex-direction:column!important/);
  assert.match(cardBlock, /overflow:hidden!important/);
  assert.match(contentBlock, /overflow-y:auto!important/);
  assert.match(contentBlock, /overflow-x:hidden!important/);
});

test("purchased items stay as a table with their own horizontal scroll", () => {
  const script = read("assets/js/receipts-report.js");
  const css = mobileCss(script);
  const wrapBlock = cssBlock(css, ".owner-page .purchased-items-wrap,.manager-page .purchased-items-wrap");
  const tableBlock = cssBlock(css, ".owner-page .purchased-items-wrap .detail-items,.manager-page .purchased-items-wrap .detail-items");
  const rowBlock = cssBlock(css, ".owner-page .purchased-items-wrap .detail-items tr,.manager-page .purchased-items-wrap .detail-items tr");
  const pseudoBlock = cssBlock(css, ".owner-page .purchased-items-wrap .detail-items td::before,.manager-page .purchased-items-wrap .detail-items td::before");

  assert.match(script, /<table class="detail-items keep-table">/);
  assert.match(wrapBlock, /overflow-x:auto!important/);
  assert.match(wrapBlock, /overflow-y:visible!important/);
  assert.match(tableBlock, /display:table!important/);
  assert.match(tableBlock, /width:max-content!important/);
  assert.match(tableBlock, /min-width:100%!important/);
  assert.match(rowBlock, /display:table-row!important/);
  assert.match(pseudoBlock, /content:none!important/);
});

test("receipt summary boxes use a readable two-column mobile grid", () => {
  const css = mobileCss(read("assets/js/receipts-report.js"));
  const gridBlock = cssBlock(css, ".owner-page .detail-grid,.manager-page .detail-grid");
  const boxBlock = cssBlock(css, ".owner-page .detail-grid div,.manager-page .detail-grid div");
  const labelBlock = cssBlock(css, ".owner-page .detail-grid span,.manager-page .detail-grid span");
  const valueBlock = cssBlock(css, ".owner-page .detail-grid strong,.manager-page .detail-grid strong");

  assert.match(gridBlock, /display:grid!important/);
  assert.match(gridBlock, /grid-template-columns:repeat\(2,minmax\(0,1fr\)\)!important/);
  assert.match(gridBlock, /width:100%!important/);
  assert.match(boxBlock, /min-width:0!important/);
  assert.match(labelBlock, /white-space:normal!important/);
  assert.match(valueBlock, /white-space:normal!important/);
});

test("receipt detail rendering preserves the modal body scroll wrapper", () => {
  const script = read("assets/js/receipts-report.js");

  assert.match(script, /content\.innerHTML = '<div class="detail-scroll-wrap"><div class="detail-loading">Loading receipt\.\.\.<\/div><\/div>'/);
  assert.match(script, /content\.innerHTML =\s*[\r\n\s]*'<div class="detail-scroll-wrap">'/);
  assert.doesNotMatch(script, /querySelector\("\.detail-scroll-wrap"\)\.innerHTML/);
});

test("manager and owner receipt pages load refreshed report script", () => {
  const owner = read("views/owner/reports/receipts.html");
  const manager = read("views/manager/reports/Receipts.html");

  assert.match(owner, /receipts-report\.js\?v=receipts-store-center-1&mobile-fields-size=20261024-1&summary-fields-design=20261024-2&displayed-fields-label-weight=20261024-1&displayed-fields-font-family=20261024-1&pdf-export-no-csv=20261203-1&pdf-row-spacing=20261203-1&pdf-discount-width=20261203-1/);
  assert.match(manager, /receipts-report\.js\?v=receipts-store-center-1&mobile-fields-size=20261024-1&summary-fields-design=20261024-2&displayed-fields-label-weight=20261024-1&displayed-fields-font-family=20261024-1&pdf-export-no-csv=20261203-1&pdf-row-spacing=20261203-1&pdf-discount-width=20261203-1/);
});

test("receipt Displayed Fields matches the compact Sales Summary mobile control", () => {
  const source = read("assets/js/receipts-report.js");
  const mobileStyles = source.slice(source.lastIndexOf("@media (min-width: 320px) and (max-width: 480px)"));

  assert.match(mobileStyles, /\.fields-wrapper > \.fields-button[\s\S]*?width: 116px !important;[\s\S]*?height: 28px !important;[\s\S]*?padding: 0 18px 0 7px !important;[\s\S]*?font-size: 0\.64rem !important;/);
  assert.match(mobileStyles, /\.fields-wrapper > \.fields-button > span:first-child[\s\S]*?font-family: Arial, Helvetica, sans-serif !important;[\s\S]*?font-size: 10\.24px !important;[\s\S]*?font-weight: 750 !important;/);
  assert.match(mobileStyles, /\.fields-wrapper > \.fields-button > \.fields-chevron[\s\S]*?width: 5px !important;[\s\S]*?height: 5px !important;/);
  assert.match(mobileStyles, /\.fields-wrapper > \.fields-button > \.fields-chevron[\s\S]*?transform: translateY\(-78%\) rotate\(45deg\) !important;[\s\S]*?transition: none !important;[\s\S]*?\.fields-wrapper\.open > \.fields-button > \.fields-chevron\s*\{\s*transform: translateY\(-78%\) rotate\(45deg\) !important;/);
  assert.match(mobileStyles, /\.fields-wrapper\.open > \.fields-panel[\s\S]*?width: min\(190px, calc\(100vw - 24px\)\) !important;[\s\S]*?max-height: min\(220px, calc\(100vh - 24px\)\) !important;[\s\S]*?border: 1px solid #d8dde3 !important;[\s\S]*?border-radius: 6px !important;[\s\S]*?box-shadow: 0 8px 24px rgba\(17, 24, 39, 0\.16\) !important;/);
  assert.match(mobileStyles, /\.fields-panel > \.fields-panel-title[\s\S]*?text-transform: none !important;/);
  assert.match(mobileStyles, /\.fields-panel > \.fields-panel-title[\s\S]*?font-weight: 500 !important;/);
  assert.match(mobileStyles, /\.fields-panel > \.field-option[\s\S]*?min-height: 32px !important;[\s\S]*?font-size: 0\.86rem !important;[\s\S]*?font-weight: 700 !important;/);
  assert.match(mobileStyles, /\.field-option > input[\s\S]*?width: 17px !important;[\s\S]*?height: 17px !important;[\s\S]*?accent-color: #20242a !important;/);
});

test("receipt report date picker defaults to yesterday through today", () => {
  const script = read("assets/js/receipts-report.js");

  assert.match(script, /const defaultDateRange = window\.SakamotoReportDateRangePicker\.getDefaultDateRange\(\)/);
  assert.match(script, /startDate: defaultDateRange\[0\]/);
  assert.match(script, /endDate: defaultDateRange\[1\]/);
  assert.match(script, /activePreset: ""/);
  assert.doesNotMatch(script, /emptyLabel: "All dates"/i);
});
