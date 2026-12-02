const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const source = fs.readFileSync(path.resolve(__dirname, "../views/cashier/shift-summary.html"), "utf8");

test("cashier shift summary stacks report filters on mobile", function () {
  assert.match(source, /@media \(max-width: 720px\) \{\s*\.shift-summary-owner-main \.sales-summary-toolbar \{/);
  assert.match(source, /grid-template-columns: 1fr !important/);
  assert.match(source, /align-items: stretch !important/);
  assert.match(source, /\.sales-summary-toolbar > \.date-picker,\s*\.shift-summary-owner-main \.sales-summary-toolbar > \.filter-row/);
  assert.match(source, /\.sales-summary-toolbar > \.filter-row,\s*\.shift-summary-owner-main \.sales-summary-toolbar \.time-filter \{\s*display: grid/);
  assert.match(source, /\.sales-summary-toolbar \.system-select-button \{[\s\S]*?width: 100% !important/);
  assert.match(source, /\.sales-summary-toolbar \.filter-select \{[\s\S]*?width: 100% !important/);
  assert.match(source, /\.sales-summary-toolbar \.custom-time-controls\.visible \{[\s\S]*?position: static !important/);
  assert.match(source, /\.sales-summary-toolbar \.custom-time-controls\.visible::before \{[\s\S]*?content: none !important/);
});

test("cashier shift summary truncates long dates without displacing All Day", function () {
  assert.match(source, /\.sales-summary-toolbar \.date-control \{[\s\S]*?min-width: 0/);
  assert.match(source, /\.sales-summary-toolbar \.date-control \[data-date-label\] \{[\s\S]*?text-overflow: ellipsis/);
  assert.match(source, /<option value="allDay">All Day<\/option>/);
  assert.match(source, /<option value="custom">Custom Period<\/option>/);
  assert.doesNotMatch(source, /Hourly View/);
  assert.match(source, /data-time-filter-button>All Day<\/button>/);
  assert.match(source, /data-custom-time-controls hidden/);
  assert.match(source, /class="custom-time-separator">to<\/span>/);
  assert.match(source, /Mirror the owner Custom Period time popover/);
  assert.match(source, /width: 286px !important/);
  assert.match(source, /top: calc\(100% \+ 8px\) !important/);
  assert.match(source, /<select class="time-select" aria-label="Start time" data-start-time><\/select>/);
  assert.match(source, /<select class="time-select" aria-label="End time" data-end-time><\/select>/);
  assert.doesNotMatch(source, /initializeCompactTimeSelect/);
  assert.match(source, /flex-wrap: nowrap !important/);
  assert.match(source, /white-space: nowrap !important/);
  assert.match(source, /\.sales-summary-toolbar \.custom-time-controls \.time-select \{[\s\S]*?width: auto !important/);
});

test("cashier shift summary uses the compact Sales Summary date picker on larger screens", function () {
  assert.match(source, /Mirror the compact Sales Summary date picker/);
  assert.match(source, /width: min\(414px, calc\(100vw - 32px\)\) !important/);
  assert.match(source, /grid-template-columns: 180px minmax\(0, 234px\) !important/);
  assert.match(source, /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\) !important/);
  assert.match(source, /border: 1px solid #d1d5db !important/);
  assert.match(source, /white-space: nowrap !important/);
  assert.match(source, /height: 34px !important/);
  assert.match(source, /@media \(max-width: 420px\) \{/);
});
