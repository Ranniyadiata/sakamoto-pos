const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

test("redeemed-items reuses the Sales by Item filter state and refreshes current data", function () {
  const redeemedReport = read("assets/js/redeemed-items-report.js");
  const salesByItemReport = read("assets/js/sales-by-item-report.js");
  const api = read("assets/js/api.js");
  const backend = read("backend/services/loyaltyReportService.js");
  const salesService = read("backend/services/salesByItemReportService.js");
  const endpoint = read("backend/api/shared/receiptReportApi.js");

  assert.match(redeemedReport, /SakamotoReportFilters\.fromPage\(page\)/);
  assert.match(salesByItemReport, /SakamotoReportFilters\.fromPage\(page\)/);
  assert.match(redeemedReport, /window\.addEventListener\("sakamoto:stores-changed"/);
  assert.match(redeemedReport, /window\.addEventListener\("sakamoto:inventory-updated"/);
  assert.match(redeemedReport, /window\.addEventListener\("sakamoto:employees-changed"/);
  assert.match(redeemedReport, /window\.addEventListener\("sakamoto:redemptions-updated"/);
  assert.match(redeemedReport, /event\.persisted/);
  assert.match(api, /getRedeemedItemsReport\(params\)\s*\{\s*return request\(roleBase \+ "\/reports\/redeemed-items" \+ queryString\(params \|\| \{\}\), \{ cache: "no-store" \}\);/);
  assert.match(api, /notifyRedemptionsUpdated\(\)/);
  assert.match(api, /notifyEmployeeListChanged\(\)/);
  assert.match(backend, /buildReportTransactionFilters\([\s\S]*?timestampExpression: "CONVERT_TZ\(customer_reward_claims_live\.claimed_at, @@session\.time_zone, '\+08:00'\)"/);
  assert.match(backend, /buildStoreOptionsQuery, buildEmployeeOptionsQuery/);
  assert.match(backend, /buildStoreOptionsQuery\(accessIds\)/);
  assert.match(backend, /buildEmployeeOptionsQuery\(/);
  assert.match(salesService, /function buildStoreOptionsQuery\(accessIds\)/);
  assert.match(salesService, /function buildEmployeeOptionsQuery\(accessIds, selectedStoreId\)/);
  assert.match(endpoint, /router\.get\("\/redeemed-items", async \(req, res, next\) => \{[\s\S]*?Cache-Control", "private, no-store, no-cache/);
});

test("owner and manager Redeemed Items pages load the refreshed shared report scripts", function () {
  [
    read("views/owner/reports/redeem-items.html"),
    read("views/manager/reports/Redeem-items.html")
  ].forEach(function (page) {
    assert.match(page, /api\.js\?v=redeemed-items-report-live-3/);
    assert.match(page, /redeemed-items-report\.js\?v=redeemed-items-global-filters-2[^"]*insights-limit-20261007-3[^"]*pdf-direct-download=20261129-1/);
  });
});

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}
