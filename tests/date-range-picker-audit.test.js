const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("shared report date picker exposes every required preset", function () {
  const source = read("assets/js/report-date-range-picker.js");
  ["today", "yesterday", "thisWeek", "lastWeek", "thisMonth", "lastMonth", "last7", "last30"].forEach(function (preset) {
    assert.match(source, new RegExp('"' + preset + '"'));
  });
  assert.match(source, /yesterdayToday:\s*\[/);
  assert.match(source, /thisWeek:\s*\[toInputDate\(thisWeek\),\s*toInputDate\(today\)\]/);
  assert.match(source, /thisMonth:\s*\[toInputDate\(thisMonth\),\s*toInputDate\(today\)\]/);
  assert.match(source, /\.report-date-range-picker \.date-control \[data-date-label\][\s\S]*?display:inline!important/);
});

test("shared default uses the previous and current local calendar dates across year boundaries", function () {
  const source = read("assets/js/report-date-range-picker.js");
  const NativeDate = Date;

  function pickerAt(localDateTime) {
    class FixedDate extends NativeDate {
      constructor(...args) {
        super(...(args.length ? args : [localDateTime]));
      }
    }
    const window = {};
    vm.runInNewContext(source, { Date: FixedDate, window });
    return window.SakamotoReportDateRangePicker;
  }

  assert.deepEqual(
    Array.from(pickerAt("2026-10-05T12:00:00").getDefaultDateRange()),
    ["2026-10-04", "2026-10-05"]
  );
  assert.deepEqual(
    Array.from(pickerAt("2027-01-01T12:00:00").getDefaultDateRange()),
    ["2026-12-31", "2027-01-01"]
  );
  assert.equal(
    pickerAt("2026-10-05T12:00:00").formatDateRange("2026-10-04", "2026-10-05"),
    "Oct 4, 2026 - Oct 5, 2026"
  );
  const picker = pickerAt("2026-10-05T12:00:00");
  assert.equal(picker.toInputDate("2026-10-04"), "2026-10-04");
  assert.equal(picker.toInputDate("not-a-date"), "");
  assert.equal(picker.formatDate("2026-12-31"), "Dec 31, 2026");
});

test("sales summary and sales by item default to the dynamic trailing seven-day range", function () {
  const summaryScript = read("assets/js/sales-summary-report.js");
  const itemScript = read("assets/js/sales-by-item-report.js");
  const source = read("assets/js/report-date-range-picker.js");
  const NativeDate = Date;

  function pickerAt(localDateTime) {
    class FixedDate extends NativeDate {
      constructor(...args) {
        super(...(args.length ? args : [localDateTime]));
      }
    }
    const window = {};
    vm.runInNewContext(source, { Date: FixedDate, window });
    return window.SakamotoReportDateRangePicker;
  }

  assert.match(summaryScript, /getDateRanges\(\)\.last7/);
  assert.match(itemScript, /startDate:\s*ranges\.last7\[0\],[\s\S]*?endDate:\s*ranges\.last7\[1\]/);
  assert.deepEqual(
    Array.from(pickerAt("2026-10-07T12:00:00").getDateRanges().last7),
    ["2026-10-01", "2026-10-07"]
  );
  assert.deepEqual(
    Array.from(pickerAt("2027-01-01T12:00:00").getDateRanges().last7),
    ["2026-12-26", "2027-01-01"]
  );
});

test("legacy date adapter wires quick presets and restores unapplied edits on cancel", function () {
  const source = read("assets/js/report-date-range-adapter.js");
  assert.match(source, /quickRanges\.innerHTML/);
  assert.match(source, /trigger\.appendChild\(dateLabel\)/);
  assert.match(source, /formatDateRange\(appliedStart, appliedEnd\)/);
  assert.match(source, /applyButton\.click\(\)/);
  assert.match(source, /let appliedStart = inputs\[0\]\.value/);
  assert.match(source, /cancelButton\.addEventListener\("click"/);
  assert.match(source, /inputs\[0\]\.value = appliedStart/);
  assert.match(source, /inputs\[1\]\.value = appliedEnd/);
});

test("cashier receipt range filters reuse the shared preset dates and default", function () {
  const source = read("views/cashier/assets/cashier-receipts.js");
  assert.match(source, /getDefaultDateRange\(\)/);
  assert.match(source, /window\.SakamotoReportDateRangePicker\.getDateRanges\(\)/);
});

test("inventory and sales-summary pages use the shared range and preserve it during reloads", function () {
  const shared = read("assets/js/report-date-range-picker.js");
  const pageScripts = [
    "assets/js/purchase-orders-page.js",
    "assets/js/transfer-orders-list-page.js",
    "assets/js/stock-adjustments-list-page.js"
  ].map(read);

  assert.match(shared, /function getDefaultDateRange\(\)[\s\S]*?yesterdayToday/);
  pageScripts.forEach(function (source) {
    assert.match(source, /getDefaultDateRange\(\)/);
    assert.doesNotMatch(source, /setDefaultDateRange\(/);
  });
  [
    "views/owner/inventory/inventory-history.html",
    "views/manager/inventory-management/Inventory-History.html"
  ].forEach(function (path) {
    const html = read(path);
    assert.match(html, /class="date-picker" data-default-all-dates="true"/);
    assert.match(html, /startDateInput\.value = "";\s*endDateInput\.value = "";/);
    assert.match(html, /: "All dates";/);
    assert.match(html, /!start \|\| rowDate >= start\) && \(!end \|\| rowDate <= end/);
    assert.doesNotMatch(html, /getDefaultDateRange\(\)/);
  });
  [
    "views/owner/inventory/suppliers.html"
  ].forEach(function (path) {
    const html = read(path);
    assert.doesNotMatch(html, /supplier-sort-filter|supplier-date-start|supplier-date-end/);
    assert.doesNotMatch(html, /getDefaultDateRange\(\)/);
  });
  const adapter = read("assets/js/report-date-range-adapter.js");
  assert.match(adapter, /const defaultsToAllDates = picker\.dataset\.defaultAllDates === "true"/);
  assert.match(adapter, /useDefaultRange && !defaultsToAllDates/);
  assert.match(adapter, /!defaultsToAllDates && \(!start \|\| !end\)/);
  [
    "views/owner/reports/sales-summary.html",
    "views/manager/reports/Sales-summary.html",
    "views/manager/reports/Sale-by-item.html"
  ].forEach(function (path) {
    const html = read(path);
    assert.match(html, /report-date-range-picker\.js/);
  });
  [
    "views/owner/reports/sales-summary.html",
    "views/manager/reports/Sales-summary.html"
  ].forEach(function (path) {
    const html = read(path);
    assert.match(html, /defaultRange = (?:getDateRanges\(\)|window\.SakamotoReportDateRangePicker\.getDateRanges\(\))\.last7/);
    assert.match(html, /date-range-default-3/);
  });
});

test("inventory calendar trigger matches the voided-report reference and keeps the full range visible on desktop only", function () {
  const source = read("assets/js/report-date-range-picker.js");

  assert.match(source, /@media\(min-width:961px\)/);
  assert.match(source, /font-family:Arial,Helvetica,sans-serif!important;font-size:\.9rem!important/);
  assert.match(source, /height:42px!important;min-height:42px!important/);
  assert.match(source, /border-radius:8px!important/);
  assert.match(source, /gap:10px!important;padding:0 8px!important/);
  assert.match(source, /flex:0 0 auto!important;width:max-content!important;min-width:max-content!important;max-width:none!important/);
  assert.match(source, /text-overflow:clip!important;white-space:nowrap!important/);
  assert.match(source, /width:18px!important;height:16px!important;flex:0 0 18px!important/);
  assert.match(source, /stroke:#e11d48!important;stroke-width:2px!important/);
  ["po-page", "transfer-orders-page", "adjust-page", "suppliers-page", "history-page"].forEach(function (pageClass) {
    assert.ok(source.includes("." + pageClass), "shared trigger styling should cover " + pageClass);
  });
});

test("voided report reference calendars show the full selected range on desktop only", function () {
  const source = read("assets/js/void-reports.js");

  assert.match(source, /@media \(min-width: 961px\) \{[\s\S]*?width: max-content !important;[\s\S]*?min-width: max-content !important;[\s\S]*?text-overflow: clip !important;[\s\S]*?white-space: nowrap !important;/);
  [".owner-page .void-report-page", ".manager-page .void-report-page"].forEach(function (pageClass) {
    assert.ok(source.includes(pageClass), "desktop full-range sizing should cover " + pageClass);
  });
});

test("manual purchase date picker keeps its position and appears above the history heading", function () {
  const source = read("assets/js/manual-purchases-page.js");

  assert.match(source, /\.manual-purchase-filters-bar:has\(\.report-date-range-picker\.open\)\{z-index:7001!important\}/);
  assert.doesNotMatch(source, /\.report-date-range-picker\.open \.date-popover\{position:static/);
});
