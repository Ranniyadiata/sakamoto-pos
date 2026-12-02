const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

function exists(relativePath) {
  return fs.existsSync(path.join(root, relativePath));
}

test("phase 4 business intelligence service exposes weekly and monthly reports", function () {
  const service = read("backend/services/businessIntelligenceService.js");

  assert.match(service, /async function getWeeklyBusinessIntelligence/);
  assert.match(service, /async function getMonthlyBusinessIntelligence/);
  assert.match(service, /Weekly|weekly/);
  assert.match(service, /monthlyRevenue/);
  assert.match(service, /revenueGrowthPercentage/);
  assert.match(service, /topCategories/);
  assert.match(service, /slowMovingProducts/);
  assert.match(service, /inventoryMovementSummary/);
});

test("business intelligence service exposes summarized forecasting fields", function () {
  const service = read("backend/services/businessIntelligenceService.js");

  assert.match(service, /async function buildBusinessForecast/);
  assert.match(service, /actualHistoricalData/);
  assert.match(service, /aiGeneratedForecasts/);
  assert.match(service, /forecastTarget/);
  assert.match(service, /dailyAverageSales/);
  assert.match(service, /movingAverage7DaySales/);
  assert.match(service, /salesGrowthRate/);
  assert.match(service, /weekdayAverages/);
  assert.match(service, /inventoryDemand/);
  assert.match(service, /reorderNextWeek/);
  assert.match(service, /likelyStockouts/);
  assert.match(service, /possibleSlowMoving/);
  assert.match(service, /confidence/);
  assert.match(service, /keyFactors/);
  assert.match(service, /assumptions/);
  assert.match(service, /recommendedActions/);
});

test("forecast implementation audits and excludes target-period data from history", function () {
  const service = read("backend/services/businessIntelligenceService.js");
  assert.match(service, /listSalesSummaryReport/);
  assert.match(service, /sourceOfTruth:\s*"salesSummaryReportService\.listSalesSummaryReport\.summary\.netSales"/);
  assert.match(service, /function salesSummaryRevenueSeries/);
  assert.match(service, /function queryForecastBranchRevenue/);
  assert.match(service, /function excludeForecastTargetFromHistory/);
  assert.match(service, /periodsOverlap/);
  assert.match(service, /adjustedToExcludeTarget/);
  assert.match(service, /excludedFromHistoricalQueries:\s*true/);
  assert.match(service, /function validateForecast/);
  assert.match(service, /forecast_above_reasonable_bound/);
  assert.match(service, /confidenceExplanation/);
  assert.match(service, /forecastAlgorithm/);
  assert.match(service, /executionTimeMs/);
});

test("business intelligence queries use explicit authorized branch filters", function () {
  const service = read("backend/services/businessIntelligenceService.js");

  assert.match(service, /async function resolveBusinessIntelligenceScope/);
  assert.match(service, /role === "admin" \? await activeBranches\(\) : await authorizedBranches\(user\)/);
  assert.match(service, /async function authorizedStoreIds/);
  assert.doesNotMatch(service, /role === "owner" \? await activeBranches\(\)/);
  assert.match(service, /function branchCondition/);
  assert.match(service, /cashier_transactions\.store_id/);
  assert.match(service, /product_store_inventory\.store_id/);
  assert.match(service, /cashier_refund_audit_entries\.store_id/);
  assert.match(service, /pos_void_sale_audit_logs\.store_id/);
  assert.match(service, /customer_loyalty_ledger_live\.store_id/);
  assert.match(service, /inventory_history\.store_id/);
  assert.match(service, /transfer_orders\.source_store_id IN/);
  assert.match(service, /transfer_orders\.destination_store_id IN/);
});

test("business intelligence transfer activity avoids aggregate alias expressions in order by", function () {
  const service = read("backend/services/businessIntelligenceService.js");

  assert.doesNotMatch(service, /ORDER BY incoming \+ outgoing/);
  assert.match(service, /transfer_activity_by_branch/);
  assert.match(service, /ORDER BY activity_total DESC, branch_name ASC/);
});

test("business intelligence product and category revenue uses refund-aware net sales math", function () {
  const service = read("backend/services/businessIntelligenceService.js");

  assert.match(service, /LEAST\(cashier_transaction_items\.quantity, cashier_transaction_items\.returned_quantity\)/);
  assert.match(service, /COALESCE\(cashier_transactions\.discount_amount, 0\)/);
  assert.doesNotMatch(service, /GREATEST\(cashier_transaction_items\.quantity - cashier_transaction_items\.returned_quantity, 0\) \* cashier_transaction_items\.unit_price\), 0\) AS revenue/);
});

test("single branch managers do not receive branch rankings or comparison sections", function () {
  const service = read("backend/services/businessIntelligenceService.js");

  assert.match(service, /presentation[\s\S]*single_branch_manager/);
  assert.match(service, /branchPerformance:\s*showBranchComparisons \? branchRankings : \[\]/);
  assert.match(service, /branchRankings:\s*showBranchComparisons \? branchRankings : \[\]/);
});

test("business intelligence page APIs and exports are not exposed", function () {
  const api = read("backend/api/shared/receiptReportApi.js");
  const client = read("assets/js/api.js");

  assert.doesNotMatch(api, /business-intelligence/);
  assert.doesNotMatch(api, /getWeeklyBusinessIntelligence/);
  assert.doesNotMatch(api, /getMonthlyBusinessIntelligence/);
  assert.doesNotMatch(client, /getWeeklyBusinessIntelligence/);
  assert.doesNotMatch(client, /getMonthlyBusinessIntelligence/);
});

test("weekly and monthly business report emails reuse business intelligence scope", function () {
  const emailService = read("backend/services/businessReportEmailService.js");
  const brandedEmail = read("backend/services/emailService.js");

  assert.match(emailService, /getWeeklyBusinessIntelligence/);
  assert.match(emailService, /getMonthlyBusinessIntelligence/);
  assert.match(emailService, /businessReportFromIntelligence/);
  assert.match(brandedEmail, /Branch Rankings/);
  assert.match(brandedEmail, /Inventory Movement/);
});

test("business intelligence pages are removed from owner and manager workspaces", function () {
  assert.equal(exists("views/owner/reports/business-intelligence.html"), false);
  assert.equal(exists("views/manager/reports/Business-intelligence.html"), false);
  assert.equal(exists("assets/js/business-intelligence-report.js"), false);
  assert.doesNotMatch(read("views/owner/assets/owner-nav.js"), /Business Intelligence|business-intelligence/);
  assert.doesNotMatch(read("views/manager/assets/manager-nav.js"), /Business Intelligence|business-intelligence/);
});
