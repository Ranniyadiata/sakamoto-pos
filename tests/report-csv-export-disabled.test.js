const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("Analytics and report pages no longer offer or implement CSV exports", function () {
  const reportScripts = [
    "assets/js/sales-summary-report.js",
    "assets/js/sales-by-item-report.js",
    "assets/js/sales-by-category-report.js",
    "assets/js/sales-by-employee-report.js",
    "assets/js/receipts-report.js",
    "assets/js/redeemed-items-report.js",
    "assets/js/discounts-report.js",
    "assets/js/taxes-report.js",
    "assets/js/void-reports.js"
  ];
  const staticPages = [
    "views/owner/reports/sales-summary.html",
    "views/owner/reports/sales-by-item.html",
    "views/owner/reports/sales-by-category.html",
    "views/manager/reports/Sales-summary.html",
    "views/manager/reports/Sale-by-item.html",
    "views/manager/reports/Sales-by-category.html",
    "views/manager/reports/Discount.html",
    "views/manager/reports/Receipts.html"
  ];

  reportScripts.concat(staticPages).forEach(function (relativePath) {
    const source = read(relativePath);
    assert.doesNotMatch(source, /<option value=["']csv["']/i, relativePath);
    assert.doesNotMatch(source, /exportCsv|exportItemsCsv|csvCell|csvRow|text\/csv/i, relativePath);
  });
});
