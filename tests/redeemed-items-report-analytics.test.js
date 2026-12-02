const test = require("node:test");
const assert = require("node:assert/strict");

function cacheEntry(filename, exports) {
  return { id: filename, filename, loaded: true, exports, children: [], paths: [] };
}

function loadService(pool) {
  const databasePath = require.resolve("../backend/config/database");
  const loyaltyPath = require.resolve("../backend/services/customerLoyaltyService");
  const servicePath = require.resolve("../backend/services/loyaltyReportService");
  const previousDatabase = require.cache[databasePath];
  const previousLoyalty = require.cache[loyaltyPath];

  require.cache[databasePath] = cacheEntry(databasePath, pool);
  require.cache[loyaltyPath] = cacheEntry(loyaltyPath, {
    ensureCustomerLoyaltyTables: async function () {},
    expireAllCustomerPoints: async function () {}
  });
  delete require.cache[servicePath];

  return {
    service: require(servicePath),
    restore() {
      delete require.cache[servicePath];
      if (previousDatabase) require.cache[databasePath] = previousDatabase;
      else delete require.cache[databasePath];
      if (previousLoyalty) require.cache[loyaltyPath] = previousLoyalty;
      else delete require.cache[loyaltyPath];
    }
  };
}

test("redeemed-items analytics aggregate the active report filters across all records", async function () {
  const calls = [];
  const pool = {
    async execute(sql, params) {
      calls.push({ sql, params });
      if (/SELECT customer_reward_claims_live\.id,/i.test(sql)) {
        return [[{
          id: 91,
          customer_account_id: 1,
          redeem_item_id: 4,
          reward_name: "Tea",
          points_used: 5,
          redemption_code: "R-91",
          claimed_by_user_id: 7,
          claimed_by_name: "Kai",
          claimed_store_id: 2,
          claimed_store_name: "Main",
          claimed_at: "2026-09-01 10:00:00",
          customer_name: "Ana"
        }]];
      }
      if (/SELECT COUNT\(\*\) AS total_redemptions/i.test(sql)) {
        return [[{ total_redemptions: "7", unique_customers: "2", points_used: "35" }]];
      }
      if (/SELECT customer_reward_claims_live\.reward_name,/i.test(sql)) {
        return [[
          { reward_name: "Tea", customer_account_id: 1, customer_name: "Ana", redemptions: "3" },
          { reward_name: "Tea", customer_account_id: 2, customer_name: "Bea", redemptions: "2" },
          { reward_name: "Chips", customer_account_id: 2, customer_name: "Bea", redemptions: "2" }
        ]];
      }
      if (/SELECT customer_reward_claims_live\.customer_account_id,/i.test(sql)) {
        return [[
          { customer_account_id: 1, customer_name: "Ana", reward_name: "Tea", redemptions: "3" },
          { customer_account_id: 2, customer_name: "Bea", reward_name: "Tea", redemptions: "2" },
          { customer_account_id: 2, customer_name: "Bea", reward_name: "Chips", redemptions: "2" }
        ]];
      }
      if (/AS cashier_id/i.test(sql)) {
        return [[
          { cashier_id: 7, cashier_name: "Kai", redemptions: "5" },
          { cashier_id: 8, cashier_name: "Mina", redemptions: "2" }
        ]];
      }
      if (/SELECT stores\.id, stores\.name/i.test(sql)) return [[{ id: 2, name: "Main" }]];
      if (/SELECT DISTINCT users\.id/i.test(sql)) return [[{ id: 7, name: "Kai" }]];
      throw new Error("Unexpected redeemed-items report query: " + sql);
    }
  };
  const loaded = loadService(pool);

  try {
    const report = await loaded.service.listRedeemedItemsReport({
      startDate: "2026-09-01",
      endDate: "2026-09-30",
      storeId: "2",
      employeeId: "7",
      startHour: "8",
      endHour: "17",
      search: "Tea"
    }, { role: "owner" });

    assert.equal(report.rows.length, 1);
    assert.equal(report.summary.totalRedemptions, 7);
    assert.equal(report.summary.uniqueCustomers, 2);
    assert.equal(report.summary.pointsUsed, 35);
    assert.deepEqual(report.analytics.topItems[0], {
      itemName: "Tea",
      redemptions: 5,
      topCustomers: ["Ana"]
    });
    assert.deepEqual(report.analytics.frequentCustomers[0], {
      customerName: "Bea",
      redemptions: 4,
      mostRedeemedItem: "Chips"
    });
    assert.deepEqual(report.analytics.activeCashiers[0], {
      cashierId: 7,
      cashierName: "Kai",
      redemptions: 5
    });

    const aggregateCalls = calls.filter(call => /GROUP BY|COUNT\(\*\) AS total_redemptions/i.test(call.sql));
    assert.equal(aggregateCalls.length, 4);
    aggregateCalls.forEach(function (call) {
      assert.match(call.sql, /claimed_store_id = \?/);
      assert.match(call.sql, /claimed_by_user_id = \?/);
      assert.match(call.sql, /DATE\(CONVERT_TZ\(customer_reward_claims_live\.claimed_at, @@session\.time_zone, '\+08:00'\)\) >= \?/);
      assert.match(call.sql, /DATE\(CONVERT_TZ\(customer_reward_claims_live\.claimed_at, @@session\.time_zone, '\+08:00'\)\) <= \?/);
      assert.match(call.sql, /TIME\(CONVERT_TZ\(customer_reward_claims_live\.claimed_at, @@session\.time_zone, '\+08:00'\)\) BETWEEN \? AND \?/);
      assert.match(call.sql, /customer_reward_claims_live\.reward_name LIKE \?/);
      assert.deepEqual(call.params, [2, 2, 7, "2026-09-01", "2026-09-30", "08:00:00", "17:00:00", "%Tea%", "%Tea%", "%Tea%", "%Tea%", "%Tea%", "%Tea%"]);
    });
  } finally {
    loaded.restore();
  }
});

test("overnight filters constrain the redeemed table, totals, and every summary query identically", async function () {
  const calls = [];
  const pool = {
    async execute(sql, params) {
      calls.push({ sql, params });
      if (/SELECT customer_reward_claims_live\.id,/i.test(sql)) return [[]];
      if (/SELECT COUNT\(\*\) AS total_redemptions/i.test(sql)) {
        return [[{ total_redemptions: "6", unique_customers: "2", points_used: "35" }]];
      }
      if (/SELECT customer_reward_claims_live\.reward_name,/i.test(sql)) return [[]];
      if (/SELECT customer_reward_claims_live\.customer_account_id,/i.test(sql)) return [[]];
      if (/AS cashier_id/i.test(sql)) return [[]];
      if (/SELECT stores\.id, stores\.name/i.test(sql)) return [[{ id: 2, name: "Main" }]];
      if (/SELECT DISTINCT users\.id/i.test(sql)) return [[{ id: 7, name: "Kai" }]];
      throw new Error("Unexpected redeemed-items report query: " + sql);
    }
  };
  const loaded = loadService(pool);

  try {
    const report = await loaded.service.listRedeemedItemsReport({
      startDate: "2026-09-07",
      endDate: "2026-10-06",
      startHour: "20",
      endHour: "8"
    }, { role: "owner" });

    assert.equal(report.summary.totalRedemptions, 6);
    assert.deepEqual(report.filters.stores, [{ id: 2, name: "Main" }]);
    assert.deepEqual(report.filters.employees, [{ id: 7, name: "Kai" }]);
    const reportCalls = calls.filter(function (call) {
      return /SELECT customer_reward_claims_live\.id,|COUNT\(\*\) AS total_redemptions|SELECT customer_reward_claims_live\.reward_name,|SELECT customer_reward_claims_live\.customer_account_id,|AS cashier_id/i.test(call.sql);
    });
    assert.equal(reportCalls.length, 5);
    reportCalls.forEach(function (call) {
      assert.match(call.sql, /CONVERT_TZ\(customer_reward_claims_live\.claimed_at, @@session\.time_zone, '\+08:00'\) BETWEEN \? AND \?/);
      assert.deepEqual(call.params, [2, "2026-09-07 20:00:00", "2026-10-06 08:00:00"]);
    });
  } finally {
    loaded.restore();
  }
});

test("fresh requests refresh active branch and cashier options independently of redemption history", async function () {
  const calls = [];
  let activeStores = [{ id: 2, name: "Main" }];
  let activeCashiers = [{ id: 7, name: "Kai" }];
  const pool = {
    async execute(sql, params) {
      calls.push({ sql, params });
      if (/SELECT stores\.id, stores\.name/i.test(sql)) {
        assert.match(sql, /stores\.is_active = 1/);
        return [activeStores.map(function (row) { return Object.assign({}, row); })];
      }
      if (/SELECT DISTINCT users\.id/i.test(sql)) {
        assert.match(sql, /users\.is_active = 1/);
        assert.match(sql, /roles\.name = 'cashier'/);
        return [activeCashiers.map(function (row) { return Object.assign({}, row); })];
      }
      if (/SELECT customer_reward_claims_live\.id,/i.test(sql)) return [[]];
      if (/COUNT\(\*\) AS total_redemptions/i.test(sql)) return [[{}]];
      if (/SELECT customer_reward_claims_live\.reward_name,/i.test(sql)) return [[]];
      if (/SELECT customer_reward_claims_live\.customer_account_id,/i.test(sql)) return [[]];
      if (/AS cashier_id/i.test(sql)) return [[]];
      throw new Error("Unexpected redeemed-items report query: " + sql);
    }
  };
  const loaded = loadService(pool);

  try {
    const initial = await loaded.service.listRedeemedItemsReport({}, { role: "owner" });
    assert.deepEqual(initial.filters.stores, [{ id: 2, name: "Main" }]);
    assert.deepEqual(initial.filters.employees, [{ id: 7, name: "Kai" }]);

    activeStores = [{ id: 2, name: "Main" }, { id: 3, name: "New Branch" }];
    activeCashiers = [{ id: 7, name: "Kai" }, { id: 8, name: "New Cashier" }];
    calls.length = 0;
    const refreshed = await loaded.service.listRedeemedItemsReport({ storeId: "3" }, { role: "owner" });
    assert.deepEqual(refreshed.filters.stores, activeStores);
    assert.deepEqual(refreshed.filters.employees, activeCashiers);
    const reportQuery = calls.find(function (call) {
      return /SELECT customer_reward_claims_live\.id,/i.test(call.sql);
    });
    assert.match(reportQuery.sql, /customer_reward_claims_live\.claimed_store_id IN \(\?,\?\)/);
    assert.match(reportQuery.sql, /customer_reward_claims_live\.claimed_store_id = \?/);
    assert.deepEqual(reportQuery.params, [2, 3, 3]);
    const cashierQuery = calls.find(function (call) {
      return /SELECT DISTINCT users\.id/i.test(call.sql);
    });
    assert.match(cashierQuery.sql, /user_stores\.store_id IN \(\?\)/);
    assert.deepEqual(cashierQuery.params, [3]);
  } finally {
    loaded.restore();
  }
});

test("redeemed-items report returns empty analytics for users without store access", async function () {
  const pool = {
    async execute() {
      throw new Error("No database query expected without store access");
    }
  };
  const loaded = loadService(pool);

  try {
    const report = await loaded.service.listRedeemedItemsReport({}, { role: "manager", accessibleBranches: [] });
    assert.equal(report.summary.totalRedemptions, 0);
    assert.equal(report.summary.uniqueCustomers, 0);
    assert.deepEqual(report.analytics, { topItems: [], frequentCustomers: [], activeCashiers: [] });
  } finally {
    loaded.restore();
  }
});

test("redeemed-items page adds filtered analytics ahead of the unchanged transaction table", function () {
  const fs = require("node:fs");
  const source = fs.readFileSync(require.resolve("../assets/js/redeemed-items-report.js"), "utf8");

  assert.ok(source.indexOf('aria-label="Redemption analytics"') < source.indexOf('aria-label="Redeemed items table"'));
  assert.match(source, /data-item-limit/);
  assert.match(source, /result\.analytics/);
  assert.match(source, /function deriveAnalytics\(rows\)/);
  assert.doesNotMatch(source, /Most redeemed by:|Favorite:|Redemptions processed/);
  assert.doesNotMatch(source, /\["Unique Customers",/);
  assert.match(source, /grid-template-columns:repeat\(4,minmax\(0,1fr\)\);gap:10px/);
  assert.doesNotMatch(source, /<small>' \+ escapeHtml\(kpi\[2\]\)/);
  assert.match(source, /<div class="redemption-insights-heading">[\s\S]*?data-item-limit[\s\S]*?<h2(?: class="report-main-heading")?>Top Redemption Insights<\/h2>/);
  assert.match(source, /SakamotoReportFilters\.fromPage\(page\)/);
  assert.match(source, /data-frequent-customers/);
  assert.match(source, /data-active-cashiers/);
  assert.match(source, /count \/ maxCount \* 100/);
  assert.match(source, /rank <= 2 \? "green"[\s\S]*rank <= 4 \? "light-green"[\s\S]*rank <= 6 \? "amber"[\s\S]*rank <= 8 \? "orange"[\s\S]*"red"/);
  ["green", "light-green", "amber", "orange", "red"].forEach(function (tone) {
    assert.doesNotMatch(source, new RegExp("\\.rank-tone-" + tone + " \\.redemption-rank"));
    assert.match(source, new RegExp("\\.rank-tone-" + tone + " \\.redemption-bar>span"));
  });
  assert.match(source, /\.redemption-rank\{[^}]*width:22px;height:22px;border-radius:50%;background:#eef1f4;color:#222;font-family:inherit;font-size:\.75rem;font-weight:800/);
  assert.match(source, /\.redemption-ranking-row\{[^}]*padding:13px 0;border-bottom:1px solid #edf0f3/);
  assert.match(source, /\.redemption-ranking-copy strong\{[^}]*font-size:inherit;font-weight:700;line-height:1\.45/);
});

test("redemption insights limit uses compact desktop sizing without changing mobile styles", function () {
  const fs = require("node:fs");
  const source = fs.readFileSync(require.resolve("../assets/js/redeemed-items-report.js"), "utf8");

  assert.match(source, /@media\(min-width:1024px\)\{[\s\S]*?\.owner-page\.owner-page \.redeemed-items-report \.redemption-limit select\[data-item-limit\],[\s\S]*?\.manager-page\.manager-page \.redeemed-items-report \.redemption-limit select\[data-item-limit\]\{[\s\S]*?width:82px!important;min-width:82px!important;max-width:82px!important;[\s\S]*?background-position:right 10px center!important/);
  assert.match(source, /\.redeemed-items-report \.redemption-limit select\{height:30px;padding:0 7px/);
});

test("redemption insights match the redeemed-items heading on tablet and mobile only", function () {
  const fs = require("node:fs");
  const source = fs.readFileSync(require.resolve("../assets/js/redeemed-items-report.js"), "utf8");
  const page = fs.readFileSync(require.resolve("../views/owner/reports/redeem-items.html"), "utf8");

  assert.match(source, /@media\(max-width:768px\)\{[\s\S]*?\.redemption-insights-heading h2,[\s\S]*?font-size:\.72rem!important;[\s\S]*?font-weight:700!important;[\s\S]*?letter-spacing:normal!important;[\s\S]*?line-height:1\.2!important;[\s\S]*?padding-left:12px!important;/);
  assert.match(source, /@media\(max-width:420px\)\{[\s\S]*?\.redemption-insights-heading\{[\s\S]*?padding-left:26px!important;/);
  assert.match(page, /redeemed-items-report\.js\?[^"]*responsive-heading=20261005-1/);
});
