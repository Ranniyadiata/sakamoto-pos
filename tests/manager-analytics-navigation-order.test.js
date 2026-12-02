const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("Analytics and Reports keeps navigation order without disabled pages", function () {
  const managerNavigation = read("views/manager/assets/manager-nav.js");
  const ownerNavigation = read("views/owner/assets/owner-nav.js");
  const analyticsReports = managerNavigation.match(/label:\s*"Analytics & Reports"[\s\S]*?children:\s*\[([\s\S]*?)\n\s*\]/);
  const ownerAnalyticsReports = ownerNavigation.match(/label:\s*"Analytics & Reports"[\s\S]*?children:\s*\[([\s\S]*?)\n\s*\]/);
  assert.ok(analyticsReports, "Manager Analytics & Reports navigation group must exist");
  assert.ok(ownerAnalyticsReports, "Owner Analytics & Reports navigation group must exist");

  const links = Array.from(analyticsReports[1].matchAll(/\["([^"]+)",\s*"([^"]+)"\]/g))
    .map(function (match) { return [match[1], match[2]]; });
  assert.deepEqual(links, [
    ["Sales Summary", "reports/Sales-summary.html"],
    ["Sales by Item", "reports/Sale-by-item.html"],
    ["Sales by Category", "reports/Sales-by-category.html"],
    ["Sales by Cashier", "reports/Sales-by-employee.html"],
    ["Receipts & Refunds", "reports/Receipts.html"],
    ["Redeem Items", "reports/Redeem-items.html"],
    ["Discounts", "reports/Discount.html"],
    ["Taxes", "reports/Taxes.html"],
    ["Voided Items", "reports/Voided-items.html"],
    ["Voided Sales", "reports/Voided-sales.html"]
  ]);
  const ownerLinks = Array.from(ownerAnalyticsReports[1].matchAll(/\["([^"]+)",\s*"([^"]+)"\]/g))
    .map(function (match) { return [match[1], match[2]]; });
  assert.deepEqual(ownerLinks.slice(1, 4), [
    ["Sales by Item", "reports/sales-by-item.html"],
    ["Sales by Category", "reports/sales-by-category.html"],
    ["Sales by Cashier", "reports/sales-by-employee.html"]
  ]);
  assert.doesNotMatch(ownerNavigation, /Inventory Reports|Promos & Deals|product\/promos-deals\.html|reports\/inventory-reports\.html/);
  assert.doesNotMatch(managerNavigation, /Inventory Reports|Promos & Deals|product\/promos-deals\.html|reports\/Inventory-reports\.html/);
  const addPromoPage = read("assets/js/add-promo-page.js");
  assert.doesNotMatch(addPromoPage, /promos-deals\.html/);
  assert.match(addPromoPage, /page\.classList\.contains\("manager-page"\) \? "\.\.\/Item-list\.html" : "\.\.\/item-list\.html"/);
  [
    "views/owner/product/promos-deals.html",
    "views/manager/product/promos-deals.html",
    "views/owner/reports/inventory-reports.html",
    "views/manager/reports/Inventory-reports.html"
  ].forEach(function (pagePath) {
    assert.equal(fs.existsSync(path.join(root, pagePath)), false, pagePath + " must be deleted");
  });
  assert.match(ownerNavigation, /\["Receipts & Refunds", "reports\/receipts\.html"\],[\s\S]*\["Redeem Items", "reports\/redeem-items\.html"\]/);
  assert.match(managerNavigation, /Receipts & Refunds/);
  assert.match(read("assets/js/receipts-report.js"), /<h2 class="report-table-heading report-main-heading">Receipts &amp; Refunds<\/h2>/);
});
