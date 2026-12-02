const test = require("node:test");
const assert = require("node:assert/strict");

function cacheEntry(filename, exports) {
  return { id: filename, filename, loaded: true, exports, children: [], paths: [] };
}

function loadService(pool) {
  const databasePath = require.resolve("../backend/config/database");
  const schemaPath = require.resolve("../backend/services/databaseSchemaService");
  const servicePath = require.resolve("../backend/services/voidReportService");
  const previousDatabase = require.cache[databasePath];
  const previousSchema = require.cache[schemaPath];

  require.cache[databasePath] = cacheEntry(databasePath, pool);
  require.cache[schemaPath] = cacheEntry(schemaPath, {
    ensureCashierTransactionTables: async function () {},
    ensureEmployeeTables: async function () {}
  });
  delete require.cache[servicePath];

  return {
    service: require(servicePath),
    restore() {
      delete require.cache[servicePath];
      if (previousDatabase) require.cache[databasePath] = previousDatabase;
      else delete require.cache[databasePath];
      if (previousSchema) require.cache[schemaPath] = previousSchema;
      else delete require.cache[schemaPath];
    }
  };
}

test("void activity analytics use filtered void-item and authorization records", async function () {
  const calls = [];
  const pool = {
    async execute(sql, params) {
      calls.push({ sql, params });
      if (/AS total_voided_items/i.test(sql)) {
        return [[{ total_voided_items: "12.5", total_void_transactions: "4" }]];
      }
      if (/GROUP BY pos_void_item_audit_logs\.product_id/i.test(sql)) {
        return [[{ name: "Tea", void_count: "6.5" }]];
      }
      if (/COUNT\(DISTINCT CONCAT\(pos_void_item_audit_logs\.store_id/i.test(sql)) {
        return [[{ cashier_id: 7, name: "Kai", void_count: "3" }]];
      }
      if (/SUM\(pos_void_item_audit_logs\.quantity_voided\) AS void_count/i.test(sql)) {
        return [[{ cashier_id: 7, name: "Kai", void_count: "8" }]];
      }
      if (/INNER JOIN pos_void_item_audit_logs/i.test(sql)) {
        return [[{ approver_id: 9, name: "Mina", approval_count: "5" }]];
      }
      throw new Error("Unexpected void analytics query: " + sql);
    }
  };
  const loaded = loadService(pool);

  try {
    const analytics = await loaded.service.getVoidedItemsAnalytics({
      startDate: "2026-09-01",
      endDate: "2026-09-30",
      storeId: "2",
      cashierId: "7",
      authorizedById: "9",
      search: "Kai",
      topLimit: "10"
    }, { role: "manager", accessibleBranches: [2] });

    assert.deepEqual(analytics, {
      summary: {
        totalVoidedItems: 12.5,
        totalVoidTransactions: 4,
        mostVoidedItem: { name: "Tea", voidCount: 6.5 },
        cashierWithMostVoids: { name: "Kai", voidCount: 3 }
      },
      cashierRankings: [{ name: "Kai", count: 8 }],
      approverRankings: [{ name: "Mina", count: 5 }]
    });
    assert.equal(calls.length, 5);
    calls.forEach(function (call) {
      assert.match(call.sql, /pos_void_item_audit_logs\.store_id IN \(\?\)/);
      assert.match(call.sql, /DATE\(pos_void_item_audit_logs\.created_at\) >= \?/);
      assert.match(call.sql, /DATE\(pos_void_item_audit_logs\.created_at\) <= \?/);
      assert.match(call.sql, /pos_void_item_audit_logs\.store_id = \?/);
      assert.match(call.sql, /pos_void_item_audit_logs\.cashier_id = \?/);
      assert.match(call.sql, /pos_void_item_audit_logs\.authorized_by = \?/);
      assert.match(call.sql, /pos_void_item_audit_logs\.cashier_name LIKE \?/);
      assert.match(call.sql, /EXISTS \(SELECT 1 FROM cashier_transactions void_search_transactions/);
      assert.deepEqual(call.params, [
        2,
        "2026-09-01",
        "2026-09-30",
        2,
        7,
        9,
        ...Array(17).fill("%Kai%")
      ]);
    });
    assert.match(calls[4].sql, /pos_authorization_audit_logs\.action_type = 'Void Item'/);
    assert.match(calls[4].sql, /pos_authorization_audit_logs\.authorization_status = 'approved'/);
    assert.match(calls[4].sql, /pos_authorization_audit_logs\.approved_by_name/);
    assert.match(calls[4].sql, /LEFT JOIN users approver_users ON approver_users\.id = pos_authorization_audit_logs\.approved_by/);
    assert.match(calls[4].sql, /COUNT\(DISTINCT pos_authorization_audit_logs\.id\) AS approval_count/);
    assert.match(calls[4].sql, /LIMIT 10/);
  } finally {
    loaded.restore();
  }
});

test("void activity analytics return empty values without store access", async function () {
  const pool = {
    async execute() {
      throw new Error("No analytics query expected without store access");
    }
  };
  const loaded = loadService(pool);

  try {
    const analytics = await loaded.service.getVoidedItemsAnalytics({}, { role: "manager", accessibleBranches: [] });
    assert.deepEqual(analytics, {
      summary: {
        totalVoidedItems: 0,
        totalVoidTransactions: 0,
        mostVoidedItem: null,
        cashierWithMostVoids: null
      },
      cashierRankings: [],
      approverRankings: []
    });
  } finally {
    loaded.restore();
  }
});

test("void-item branch choices include live branches and obey store permissions", async function () {
  const calls = [];
  const pool = {
    async execute(sql, params) {
      calls.push({ sql, params });
      if (/COUNT\(\*\) AS total/i.test(sql)) return [[{ total: "0" }]];
      if (/SELECT pos_void_item_audit_logs\.id/i.test(sql)) return [[]];
      if (/FROM stores/i.test(sql)) {
        return [[{ id: 5, name: "New Branch" }]];
      }
      if (/SELECT DISTINCT/i.test(sql)) return [[]];
      throw new Error("Unexpected void-item branch query: " + sql);
    }
  };
  const loaded = loadService(pool);

  try {
    const report = await loaded.service.listVoidedItemsReport({}, {
      role: "manager",
      accessibleBranches: [5]
    });
    const branchQuery = calls.find(function (call) { return /FROM stores/i.test(call.sql); });

    assert.deepEqual(report.filters.stores, [{ id: 5, name: "New Branch" }]);
    assert.match(branchQuery.sql, /WHERE id IN \(\?\)/);
    assert.deepEqual(branchQuery.params, [5]);
  } finally {
    loaded.restore();
  }
});

test("void items page adds KPI cards and filtered top-limit rankings above its unchanged table", function () {
  const fs = require("node:fs");
  const source = fs.readFileSync(require.resolve("../assets/js/void-reports.js"), "utf8");

  assert.ok(source.indexOf('${type === "items" ? voidAnalyticsMarkup() : type === "sales" ? voidSalesAnalyticsMarkup() : ""}') < source.indexOf('aria-label="${report.title} table"'));
  assert.match(source, /aria-label="Void Activity Analytics"/);
  assert.match(source, /Total Voided Items/);
  assert.match(source, /Total Void Transactions/);
  assert.match(source, /Most Voided Item/);
  assert.match(source, /Cashier with Most Voids/);
  assert.match(source, /data-void-ranking-limit/);
  assert.match(source, /getVoidedItemsAnalytics\(\{/);
  assert.match(source, /startDate: value\(page, "\[data-start-date\]"\)/);
  assert.match(source, /storeId: value\(page, "\[data-store-filter\]"\)/);
  assert.match(source, /cashierId: value\(page, "\[data-cashier-filter\]"\)/);
  assert.match(source, /authorizedById: value\(page, "\[data-authorizer-filter\]"\)/);
  assert.match(source, /search: value\(page, "\[data-report-search\]"\),\s*topLimit: state\.topLimit/);
  assert.match(source, /load\(page, state, state\.type === "items"\)/);
  assert.match(source, /async function fetchAllVoidedRows\(page, state\)[\s\S]*?query\.page = 1;\s*query\.pageSize = 100;[\s\S]*?currentPage <= totalPages/);
  assert.match(source, /async function exportFilteredReport\(page, state, format\)[\s\S]*?exportItemsExcel\(rows\)[\s\S]*?exportVoidedPdf\(page, state, rows\)/);
  assert.doesNotMatch(source, /exportItemsCsv|exportCsv|value="csv"/i);
  const ownerPage = fs.readFileSync(require.resolve("../views/owner/reports/voided-items.html"), "utf8");
  const managerPage = fs.readFileSync(require.resolve("../views/manager/reports/Voided-items.html"), "utf8");
  [ownerPage, managerPage].forEach(function (page) {
    assert.match(page, /api\.js\?v=void-activity-analytics-2/);
  });
  assert.match(ownerPage, /void-reports\.js\?v=void-items-filter-sync-1[^"]*void-ranking-limit-20261007-1/);
  assert.match(managerPage, /void-reports\.js\?v=void-items-filter-sync-1[^"]*void-ranking-limit-20261007-3/);
  assert.match(source, /@media \(min-width: 1024px\) \{\s*\.owner-page\.owner-page \.void-report-items \.void-activity-limit select\[data-void-ranking-limit\],\s*\.manager-page\.manager-page \.void-report-items \.void-activity-limit select\[data-void-ranking-limit\],\s*\.owner-page\.owner-page \.void-report-sales \.void-activity-limit select\[data-void-ranking-limit\],\s*\.manager-page\.manager-page \.void-report-sales \.void-activity-limit select\[data-void-ranking-limit\] \{\s*width: 82px !important;\s*min-width: 82px !important;\s*max-width: 82px !important;[\s\S]*?background-position: right 10px center !important;/);
});

test("voided items time filter defaults to All Day and sends hours only for Custom Period", function () {
  const fs = require("node:fs");
  const source = fs.readFileSync(require.resolve("../assets/js/void-reports.js"), "utf8");

  assert.match(source, /SakamotoReportDateRangePicker\.markup\("void-" \+ type\)\}\s*\$\{type === "items" \|\| type === "sales" \? voidTimeFilterMarkup\(type\) : ""\}/);
  assert.match(source, /<option value="allDay" selected>All Day<\/option>\s*<option value="custom">Custom Period<\/option>/);
  assert.match(source, /"12 AM", "1 AM", "2 AM"[\s\S]*?"12 PM", "1 PM"[\s\S]*?"10 PM", "11 PM"/);
  assert.match(source, /if \(type === "items" \|\| type === "sales"\) \{\s*populateTimeFilterHours\(page\);\s*page\.querySelector\("\[data-time-filter\]"\)\.value = "allDay";\s*syncTimeFilterState\(page\)/);
  assert.match(source, /group\.classList\.toggle\("custom-selected", isCustom\)/);
  assert.match(source, /function selectedStartHour\(page\) \{\s*return value\(page, "\[data-time-filter\]"\) === "custom" \? value\(page, "\[data-start-hour\]"\) : "";/);
  assert.match(source, /function selectedEndHour\(page\) \{\s*return value\(page, "\[data-time-filter\]"\) === "custom" \? value\(page, "\[data-end-hour\]"\) : "";/);
  const page = fs.readFileSync(require.resolve("../views/owner/reports/voided-items.html"), "utf8");
  assert.match(page, /void-reports\.js\?v=void-items-filter-sync-1/);
  assert.match(page, /\.void-items-time-group\.custom-selected\s*\{[\s\S]*?display: grid !important/);
  assert.match(page, /\.custom-time-controls:not\(\[hidden\]\)\s*\{[\s\S]*?position: static !important/);
});

test("voided sales time filters preserve local date ranges and filter report records", async function () {
  const calls = [];
  const pool = {
    async execute(sql, params) {
      calls.push({ sql, params });
      if (/COUNT\(\*\) AS total/i.test(sql)) return [[{ total: "0" }]];
      if (/SELECT pos_void_sale_audit_logs\.id/i.test(sql)) return [[]];
      if (/SELECT DISTINCT/i.test(sql)) return [[]];
      throw new Error("Unexpected void sales query: " + sql);
    }
  };
  const loaded = loadService(pool);

  try {
    const customPeriod = {
      startDate: "2026-10-03",
      endDate: "2026-10-07",
      startHour: "9",
      endHour: "17",
      storeId: "2",
      cashierId: "7",
      authorizedById: "9"
    };
    await loaded.service.listVoidedSalesReport(customPeriod, { role: "manager", accessibleBranches: [2] });

    const reportQueries = calls.filter(function (call) {
      return call.sql.includes("FROM pos_void_sale_audit_logs") &&
        (call.sql.includes("COUNT(*) AS total") || call.sql.includes("SELECT pos_void_sale_audit_logs.id"));
    });
    assert.equal(reportQueries.length, 2);
    reportQueries.forEach(function (call) {
      assert.match(call.sql, /DATE\(pos_void_sale_audit_logs\.created_at\) >= \?/);
      assert.match(call.sql, /DATE\(pos_void_sale_audit_logs\.created_at\) <= \?/);
      assert.match(call.sql, /TIME\(pos_void_sale_audit_logs\.created_at\) BETWEEN \? AND \?/);
      assert.deepEqual(call.params.slice(0, 8), [
        2,
        "2026-10-03",
        "2026-10-07",
        "09:00:00",
        "17:00:00",
        2,
        7,
        9
      ]);
    });
  } finally {
    loaded.restore();
  }
});

test("voided sales All Day omits hour limits while retaining the full local date range", async function () {
  const calls = [];
  const pool = {
    async execute(sql, params) {
      calls.push({ sql, params });
      if (/COUNT\(\*\) AS total/i.test(sql)) return [[{ total: "0" }]];
      if (/SELECT pos_void_sale_audit_logs\.id/i.test(sql)) return [[]];
      if (/SELECT DISTINCT/i.test(sql)) return [[]];
      throw new Error("Unexpected void sales query: " + sql);
    }
  };
  const loaded = loadService(pool);

  try {
    await loaded.service.listVoidedSalesReport({
      startDate: "2026-10-03",
      endDate: "2026-10-07"
    }, { role: "manager", accessibleBranches: [2] });

    const reportQueries = calls.filter(function (call) {
      return call.sql.includes("FROM pos_void_sale_audit_logs") &&
        (call.sql.includes("COUNT(*) AS total") || call.sql.includes("SELECT pos_void_sale_audit_logs.id"));
    });
    assert.equal(reportQueries.length, 2);
    reportQueries.forEach(function (call) {
      assert.match(call.sql, /DATE\(pos_void_sale_audit_logs\.created_at\) >= \?/);
      assert.match(call.sql, /DATE\(pos_void_sale_audit_logs\.created_at\) <= \?/);
      assert.doesNotMatch(call.sql, /TIME\(pos_void_sale_audit_logs\.created_at\)/);
      assert.deepEqual(call.params.slice(0, 3), [2, "2026-10-03", "2026-10-07"]);
    });
  } finally {
    loaded.restore();
  }
});

test("voided sales report applies overnight hours independently within single and multiple selected dates", async function () {
  const calls = [];
  const pool = {
    async execute(sql, params) {
      calls.push({ sql, params });
      if (/COUNT\(\*\) AS total/i.test(sql)) return [[{ total: "0" }]];
      if (/SELECT pos_void_sale_audit_logs\.id/i.test(sql)) return [[]];
      if (/SELECT DISTINCT/i.test(sql)) return [[]];
      throw new Error("Unexpected void sales query: " + sql);
    }
  };
  const loaded = loadService(pool);

  try {
    for (const range of [
      { startDate: "2026-09-27", endDate: "2026-09-27" },
      { startDate: "2026-09-01", endDate: "2026-09-30" }
    ]) {
      await loaded.service.listVoidedSalesReport(Object.assign({}, range, {
        startHour: "20",
        endHour: "8"
      }), { role: "manager", accessibleBranches: [2] });
    }

    const reportQueries = calls.filter(function (call) {
      return call.sql.includes("FROM pos_void_sale_audit_logs") &&
        (call.sql.includes("COUNT(*) AS total") || call.sql.includes("SELECT pos_void_sale_audit_logs.id"));
    });
    assert.equal(reportQueries.length, 4);
    reportQueries.forEach(function (call, index) {
      const range = index < 2
        ? { startDate: "2026-09-27", endDate: "2026-09-27" }
        : { startDate: "2026-09-01", endDate: "2026-09-30" };
      assert.match(call.sql, /DATE\(pos_void_sale_audit_logs\.created_at\) >= \?/);
      assert.match(call.sql, /DATE\(pos_void_sale_audit_logs\.created_at\) <= \?/);
      assert.match(call.sql, /\(TIME\(pos_void_sale_audit_logs\.created_at\) >= \? OR TIME\(pos_void_sale_audit_logs\.created_at\) <= \?\)/);
      assert.doesNotMatch(call.sql, /pos_void_sale_audit_logs\.created_at BETWEEN/);
      assert.deepEqual(call.params.slice(0, 5), [
        2,
        range.startDate,
        range.endDate,
        "20:00:00",
        "08:00:00"
      ]);
    });
  } finally {
    loaded.restore();
  }
});

test("void-item report and analytics apply selected hours to the local date range", async function () {
  const calls = [];
  const pool = {
    async execute(sql, params) {
      calls.push({ sql, params });
      if (/AS total_voided_items/i.test(sql)) {
        return [[{ total_voided_items: "0", total_void_transactions: "0" }]];
      }
      if (/COUNT\(\*\) AS total/i.test(sql)) return [[{ total: "0" }]];
      if (/FROM stores/i.test(sql)) return [[]];
      if (/FROM pos_void_item_audit_logs/i.test(sql) && /SELECT pos_void_item_audit_logs\.id/i.test(sql)) return [[]];
      if (/GROUP BY pos_void_item_audit_logs\.product_id/i.test(sql)) return [[]];
      if (/COUNT\(DISTINCT CONCAT\(pos_void_item_audit_logs\.store_id/i.test(sql)) return [[]];
      if (/SUM\(pos_void_item_audit_logs\.quantity_voided\) AS void_count/i.test(sql)) return [[]];
      if (/INNER JOIN pos_void_item_audit_logs/i.test(sql)) return [[]];
      if (/SELECT DISTINCT/i.test(sql)) return [[]];
      throw new Error("Unexpected void report query: " + sql);
    }
  };
  const loaded = loadService(pool);
  const query = {
    startDate: "2026-10-03",
    endDate: "2026-10-07",
    startHour: "9",
    endHour: "17",
    storeId: "2",
    cashierId: "7",
    authorizedById: "9",
    search: "Ciri Data"
  };

  try {
    await loaded.service.listVoidedItemsReport(query, { role: "manager", accessibleBranches: [2] });
    await loaded.service.getVoidedItemsAnalytics(query, { role: "manager", accessibleBranches: [2] });

    const dateTimeCalls = calls.filter(function (call) {
      return call.sql.includes("TIME(pos_void_item_audit_logs.created_at) BETWEEN ? AND ?");
    });
    assert.equal(dateTimeCalls.length, 7);
    dateTimeCalls.forEach(function (call) {
      assert.match(call.sql, /DATE\(pos_void_item_audit_logs\.created_at\) >= \?/);
      assert.match(call.sql, /DATE\(pos_void_item_audit_logs\.created_at\) <= \?/);
      assert.deepEqual(call.params.slice(0, 5), [
        2,
        "2026-10-03",
        "2026-10-07",
        "09:00:00",
        "17:00:00"
      ]);
      assert.match(call.sql, /EXISTS \(SELECT 1 FROM cashier_transactions void_search_transactions/);
      assert.equal(call.params.filter(function (param) { return param === "%Ciri Data%"; }).length, 17);
    });
  } finally {
    loaded.restore();
  }
});

test("void-item multi-day overnight hours apply to each selected date in report and analytics queries", async function () {
  const calls = [];
  const pool = {
    async execute(sql, params) {
      calls.push({ sql, params });
      if (/AS total_voided_items/i.test(sql)) {
        return [[{ total_voided_items: "0", total_void_transactions: "0" }]];
      }
      if (/COUNT\(\*\) AS total/i.test(sql)) return [[{ total: "0" }]];
      if (/FROM stores/i.test(sql)) return [[]];
      if (/FROM pos_void_item_audit_logs/i.test(sql) && /SELECT pos_void_item_audit_logs\.id/i.test(sql)) return [[]];
      if (/GROUP BY pos_void_item_audit_logs\.product_id/i.test(sql)) return [[]];
      if (/COUNT\(DISTINCT CONCAT\(pos_void_item_audit_logs\.store_id/i.test(sql)) return [[]];
      if (/SUM\(pos_void_item_audit_logs\.quantity_voided\) AS void_count/i.test(sql)) return [[]];
      if (/INNER JOIN pos_void_item_audit_logs/i.test(sql)) return [[]];
      if (/SELECT DISTINCT/i.test(sql)) return [[]];
      throw new Error("Unexpected void report query: " + sql);
    }
  };
  const loaded = loadService(pool);
  const query = {
    startDate: "2026-04-17",
    endDate: "2026-05-03",
    startHour: "20",
    endHour: "8",
    storeId: "2",
    cashierId: "7",
    authorizedById: "9"
  };

  try {
    await loaded.service.listVoidedItemsReport(query, { role: "manager", accessibleBranches: [2] });
    await loaded.service.getVoidedItemsAnalytics(query, { role: "manager", accessibleBranches: [2] });

    const dateTimeCalls = calls.filter(function (call) {
      return call.sql.includes("(TIME(pos_void_item_audit_logs.created_at) >= ? OR TIME(pos_void_item_audit_logs.created_at) <= ?)");
    });
    assert.equal(dateTimeCalls.length, 7);
    dateTimeCalls.forEach(function (call) {
      assert.match(call.sql, /DATE\(pos_void_item_audit_logs\.created_at\) >= \?/);
      assert.match(call.sql, /DATE\(pos_void_item_audit_logs\.created_at\) <= \?/);
      assert.deepEqual(call.params.slice(0, 7), [
        2,
        "2026-04-17",
        "2026-05-03",
        "20:00:00",
        "08:00:00",
        2,
        7
      ]);
    });
  } finally {
    loaded.restore();
  }
});

test("void report endpoints and requests disable caching", function () {
  const fs = require("node:fs");
  const api = fs.readFileSync(require.resolve("../assets/js/api.js"), "utf8");
  const routes = fs.readFileSync(require.resolve("../backend/api/shared/receiptReportApi.js"), "utf8");
  const voidItemApi = api.slice(
    api.indexOf("getVoidedItemsReport(params)"),
    api.indexOf("getVoidedSalesReport(params)")
  );

  assert.match(voidItemApi, /getVoidedItemsReport\(params\)[\s\S]*?cache: "no-store"/);
  assert.match(voidItemApi, /getVoidedItemsAnalytics\(params\)[\s\S]*?cache: "no-store"/);
  const voidSalesApi = api.slice(
    api.indexOf("getVoidedSalesReport(params)"),
    api.indexOf("getReceiptDetail(identifier)")
  );
  assert.match(voidSalesApi, /getVoidedSalesReport\(params\)[\s\S]*?cache: "no-store"/);
  ["/voided-items", "/voided-items/analytics", "/voided-sales"].forEach(function (path) {
    const route = routes.slice(routes.indexOf('router.get("' + path + '"'));
    assert.match(route, /Cache-Control", "private, no-store, no-cache, must-revalidate, max-age=0"/);
    assert.match(route, /Pragma", "no-cache"/);
  });
});

test("void reports keep only their page-managed store filter", function () {
  const fs = require("node:fs");
  const ownerNav = fs.readFileSync(require.resolve("../views/owner/assets/owner-nav.js"), "utf8");
  const managerNav = fs.readFileSync(require.resolve("../views/manager/assets/manager-nav.js"), "utf8");
  const reportSource = fs.readFileSync(require.resolve("../assets/js/void-reports.js"), "utf8");

  [ownerNav, managerNav].forEach(function (source) {
    const storeFilterPages = source.match(/storeFilterPages:\s*\[([\s\S]*?)\]/);
    assert.ok(storeFilterPages);
    assert.doesNotMatch(storeFilterPages[1], /reports\/voided-(items|sales)\.html/);
  });
  assert.match(reportSource, /<select class="filter-select" id="void-\$\{type\}-store-filter" data-store-filter/);
});

test("void report rankings use the redemption insight design without column headers", function () {
  const fs = require("node:fs");
  const source = fs.readFileSync(require.resolve("../assets/js/void-reports.js"), "utf8");
  const activityMarkup = source.slice(
    source.indexOf("function voidAnalyticsMarkup"),
    source.indexOf("function voidSalesAnalyticsMarkup")
  );
  const salesMarkup = source.slice(
    source.indexOf("function voidSalesAnalyticsMarkup"),
    source.indexOf("function bind")
  );

  [activityMarkup, salesMarkup].forEach(function (markup) {
    assert.doesNotMatch(markup, /void-ranking-columns|<span>Rank<\/span>|<span>Cashier Name<\/span>|<span>Void Count<\/span>|<span>Owner\/Manager Name<\/span>|<span>Approval Count<\/span>/);
    assert.match(markup, /class="void-ranking-heading"><h3>/);
    assert.match(markup, /class="void-ranking" data-/);
    assert.match(markup, /<option value="5">Top 5<\/option>[\s\S]*<option value="10">Top 10<\/option>/);
  });
  assert.match(activityMarkup, /Cashier with Most Voided Items/);
  assert.match(activityMarkup, /Most Frequent Void Approver/);
  assert.match(source, /\.void-ranking-main \{ display: grid; grid-template-columns: 24px minmax\(0, 1fr\) auto; align-items: center; gap: 9px; \}/);
  assert.match(source, /\.void-ranking-row \{ min-width: 0; padding: 13px 0; border-bottom: 1px solid #edf0f3; \}/);
  assert.match(source, /\.void-ranking-main > b \{[^}]*text-align: right;/);
  assert.match(source, /function refreshSelects\(page\) \{\s*if \(typeof window\.SakamotoResizeFilterSelects === "function"\) \{\s*window\.SakamotoResizeFilterSelects\(page\);/);
  assert.doesNotMatch(source, /window\.SakamotoSystemSelects/);
  ["../views/owner/reports/voided-items.html", "../views/owner/reports/voided-sales.html"].forEach(function (filename) {
    const page = fs.readFileSync(require.resolve(filename), "utf8");
    assert.match(page, /\.void-report-panel h2\.report-main-heading/);
    assert.doesNotMatch(page, /\.void-report-page h2\.report-main-heading/);
  });
});

test("voided sales analytics use existing fully voided sales report records", function () {
  const fs = require("node:fs");
  const source = fs.readFileSync(require.resolve("../assets/js/void-reports.js"), "utf8");

  assert.match(source, /Total Voided Sales/);
  assert.match(source, /Total Voided Amount/);
  assert.match(source, /Cashier with Most Voided Sales/);
  assert.match(source, /Most Frequent Void Approver/);
  assert.match(source, /Cashiers with Most Voided Sales/);
  assert.match(source, /Total Voided Amount<\/span>/);
  assert.match(source, /window\.SakamotoApi\.getVoidedSalesReport\(query\)/);
  assert.match(source, /aggregateSalesRanking\(rows, "cashierName"\)/);
  assert.match(source, /aggregateSalesRanking\(rows, "authorizedBy"\)/);
  assert.match(source, /sum \+ Number\(row\.finalAmount \|\| 0\)/);
  assert.match(source, /@media \(min-width: 1024px\) \{[\s\S]*?\.owner-page\.owner-page \.void-report-sales \.void-activity-limit select\[data-void-ranking-limit\],\s*\.manager-page\.manager-page \.void-report-sales \.void-activity-limit select\[data-void-ranking-limit\] \{\s*width: 82px !important;\s*min-width: 82px !important;\s*max-width: 82px !important;[\s\S]*?background-position: right 10px center !important;/);
  const ownerPage = fs.readFileSync(require.resolve("../views/owner/reports/voided-sales.html"), "utf8");
  const managerPage = fs.readFileSync(require.resolve("../views/manager/reports/Voided-sales.html"), "utf8");
  [ownerPage, managerPage].forEach(function (page) {
    assert.match(page, /api\.js\?v=void-sales-analytics-2/);
  });
  assert.match(ownerPage, /void-reports\.js\?v=void-sales-time-filter-1[^"]*void-ranking-limit-20261007-1/);
  assert.match(managerPage, /void-reports\.js\?v=void-sales-time-filter-1[^"]*void-ranking-limit-20261007-3/);
});

test("void analytics heading follows the table title inset on tablet and mobile", function () {
  const fs = require("node:fs");
  const source = fs.readFileSync(require.resolve("../assets/js/void-reports.js"), "utf8");
  const sharedCss = fs.readFileSync(require.resolve("../assets/css/role-workspace.css"), "utf8");
  const sharedJs = fs.readFileSync(require.resolve("../assets/js/role-workspace.js"), "utf8");

  assert.match(source, /<h2 class="report-main-heading">Void Activity<\/h2>/);
  assert.match(source, /<h2 class="report-main-heading">Void Sales Analytics<\/h2>/);
  assert.match(source, /<h2 class="report-table-heading report-main-heading">\$\{report\.title\}<\/h2>/);
  assert.match(sharedCss, /h2\.report-main-heading\s*\{[\s\S]*?font-size:\s*0\.95rem !important;[\s\S]*?font-weight:\s*700 !important;[\s\S]*?letter-spacing:\s*0 !important;[\s\S]*?line-height:\s*1\.2 !important;/);
  assert.match(sharedCss, /@media \(max-width: 760px\) \{[\s\S]*?h2\.report-main-heading[\s\S]*?font-size:\s*0\.86rem !important;[\s\S]*?line-height:\s*1\.2 !important;/);
  assert.match(sharedCss, /@media \(max-width: 340px\) \{[\s\S]*?h2\.report-main-heading[\s\S]*?font-size:\s*0\.74rem !important;/);
  assert.match(source, /@media \(max-width: 900px\) \{[\s\S]*?\.void-activity-grid \{ grid-template-columns: minmax\(0, 1fr\); \}/);
  assert.doesNotMatch(source, /\.void-activity-heading \{[^}]*padding-left:/);
  assert.doesNotMatch(source, /\.void-ranking-card \{ padding: 12px 14px; \}/);
  assert.match(sharedCss, /\.owner-page \.report-page:not\(\.void-report-page\) \.export-header:has\(\.export-actions\) h2,[\s\S]*?\.manager-page \.report-page:not\(\.void-report-page\) \.export-header:has\(\.export-actions\) h2/);
  assert.doesNotMatch(sharedCss, /\.owner-page \.report-page \.export-header:has\(\.export-actions\) h2,[\s\S]*?\.manager-page \.report-page \.export-header:has\(\.export-actions\) h2/);
  assert.match(sharedJs, /\.owner-page \.report-page:not\(\.void-report-page\) \.export-header:has\(\.export-actions\) h2,[\s\S]*?\.manager-page \.report-page:not\(\.void-report-page\) \.export-header:has\(\.export-actions\) h2/);
  assert.doesNotMatch(sharedJs, /\.owner-page \.report-page \.export-header:has\(\.export-actions\) h2,[\s\S]*?\.manager-page \.report-page \.export-header:has\(\.export-actions\) h2/);
  ["../views/owner/reports/voided-items.html", "../views/owner/reports/voided-sales.html"].forEach(function (filename) {
    const page = fs.readFileSync(require.resolve(filename), "utf8");
    assert.match(page, /responsive-heading=20261005-4/);
    assert.match(page, /void-heading-cascade=20261005-1/);
    assert.match(page, /role-workspace\.js\?v=report-heading-css-only-3/);
  });
});
