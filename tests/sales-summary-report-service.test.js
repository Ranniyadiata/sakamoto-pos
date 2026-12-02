const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

function cacheEntry(filename, exports) {
  return { id: filename, filename, loaded: true, exports, children: [], paths: [] };
}

function loadService(pool) {
  const databasePath = require.resolve("../backend/config/database");
  const schemaPath = require.resolve("../backend/services/databaseSchemaService");
  const configurationPath = require.resolve("../backend/services/storeConfigurationService");
  const accessPath = require.resolve("../backend/utils/storeAccess");
  const servicePath = require.resolve("../backend/services/salesSummaryReportService");
  const previous = {};

  [databasePath, schemaPath, configurationPath, accessPath].forEach(function (filename) {
    previous[filename] = require.cache[filename];
  });
  require.cache[databasePath] = cacheEntry(databasePath, pool);
  require.cache[schemaPath] = cacheEntry(schemaPath, {
    ensureCashierTransactionTables: async function () {}
  });
  require.cache[configurationPath] = cacheEntry(configurationPath, {
    getStoreConfiguration: async function () { return { settings: {} }; }
  });
  require.cache[accessPath] = cacheEntry(accessPath, {
    accessibleStoreIds: function (user) { return user.authorizedStoreIds; },
    noStoreAccess: function () { return false; }
  });
  delete require.cache[servicePath];

  return {
    service: require(servicePath),
    restore() {
      delete require.cache[servicePath];
      Object.keys(previous).forEach(function (filename) {
        if (previous[filename]) require.cache[filename] = previous[filename];
        else delete require.cache[filename];
      });
    }
  };
}

test("sales summary uses inclusive selected dates and shares filtered data between summary and chart", async function () {
  const calls = [];
  const pool = {
    async execute(sql, params) {
      calls.push({ sql, params });
      if (/SELECT DATE_FORMAT\(cashier_transactions\.created_at/i.test(sql)) {
        return [[
          {
            sale_date: "2026-10-01",
            store_id: 3,
            transaction_type: "sale",
            discount_amount: 10,
            quantity: 1,
            returned_quantity: 0,
            unit_price: 100,
            line_type: "sale",
            unit_cost: 30,
            transaction_gross: 100
          },
          {
            sale_date: "2026-10-07",
            store_id: 3,
            transaction_type: "sale",
            discount_amount: 10,
            quantity: 2,
            returned_quantity: 1,
            unit_price: 50,
            line_type: "sale",
            unit_cost: 30,
            transaction_gross: 100
          }
        ]];
      }
      if (/SELECT stores\.id, stores\.name FROM stores/i.test(sql)) return [[]];
      if (/SELECT DISTINCT users\.id/i.test(sql)) return [[]];
      throw new Error("Unexpected sales summary query: " + sql);
    }
  };
  const loaded = loadService(pool);

  try {
    const report = await loaded.service.listSalesSummaryReport({
      startDate: "2026-10-01",
      endDate: "2026-10-07",
      startHour: "0",
      endHour: "23"
    }, { role: "owner", authorizedStoreIds: [3] });

    const transactionsQuery = calls.find(function (call) {
      return /SELECT DATE_FORMAT\(cashier_transactions\.created_at/i.test(call.sql);
    });
    assert.ok(transactionsQuery);
    assert.match(transactionsQuery.sql, /cashier_transactions\.status IN \(\?,\?,\?,\?\)/);
    assert.match(transactionsQuery.sql, /cashier_transactions\.created_at >= \?/);
    assert.match(transactionsQuery.sql, /cashier_transactions\.created_at < \?/);
    assert.match(transactionsQuery.sql, /TIME\(cashier_transactions\.created_at\) BETWEEN \? AND \?/);
    assert.match(transactionsQuery.sql, /JOIN cashier_transactions AS filtered_transactions/);
    assert.match(transactionsQuery.sql, /filtered_transactions\.created_at >= \?/);
    assert.match(transactionsQuery.sql, /filtered_transactions\.created_at < \?/);
    assert.deepEqual(transactionsQuery.params, [
      "Completed", "Paid", "Partially Refunded", "Refunded",
      3, "2026-10-01 00:00:00", "2026-10-08 00:00:00",
      "00:00:00", "23:00:00",
      "Completed", "Paid", "Partially Refunded", "Refunded",
      3, "2026-10-01 00:00:00", "2026-10-08 00:00:00",
      "00:00:00", "23:00:00"
    ]);

    assert.deepEqual(report.rows.map(function (row) { return row.date; }), ["2026-10-07", "2026-10-01"]);
    assert.equal(report.summary.grossSales, 200);
    assert.equal(report.summary.refunds, 45);
    assert.equal(report.summary.discounts, 20);
    assert.equal(report.summary.netSales, 135);
    assert.equal(report.summary.grossProfit, 75);
    ["grossSales", "refunds", "discounts", "netSales", "grossProfit"].forEach(function (metric) {
      const chartTotal = report.series.reduce(function (total, row) { return total + row[metric]; }, 0);
      assert.equal(chartTotal, report.summary[metric], metric + " card and chart must use the same filtered transactions");
    });
  } finally {
    loaded.restore();
  }
});

test("sales summary restricts transaction gross totals to the selected report scope", async function () {
  const calls = [];
  const pool = {
    async execute(sql, params) {
      calls.push({ sql, params });
      if (/SELECT DATE_FORMAT\(cashier_transactions\.created_at/i.test(sql)) return [[]];
      if (/SELECT stores\.id, stores\.name FROM stores/i.test(sql)) return [[]];
      if (/SELECT DISTINCT users\.id/i.test(sql)) return [[]];
      throw new Error("Unexpected sales summary query: " + sql);
    }
  };
  const loaded = loadService(pool);

  try {
    await loaded.service.listSalesSummaryReport({
      startDate: "2026-10-01",
      endDate: "2026-10-07",
      storeId: "3"
    }, { role: "owner", authorizedStoreIds: [3] });

    const query = calls.find(function (call) {
      return /SELECT DATE_FORMAT\(cashier_transactions\.created_at/i.test(call.sql);
    });
    assert.ok(query);
    assert.match(query.sql, /JOIN cashier_transactions AS filtered_transactions/);
    assert.match(query.sql, /filtered_transactions\.status IN \(\?,\?,\?,\?\)/);
    assert.match(query.sql, /filtered_transactions\.store_id IN \(\?\)/);
    assert.match(query.sql, /filtered_transactions\.store_id = \?/);
    assert.match(query.sql, /filtered_transactions\.created_at >= \?/);
    assert.match(query.sql, /filtered_transactions\.created_at < \?/);
    assert.deepEqual(query.params.slice(0, 9), [
      "Completed", "Paid", "Partially Refunded", "Refunded",
      3, 3, "2026-10-01 00:00:00", "2026-10-08 00:00:00",
      "Completed"
    ]);
  } finally {
    loaded.restore();
  }
});

test("sales summary returns branch-assigned and all-stores cashiers and filters their sales with the selected branch and dates", async function () {
  const calls = [];
  const cashierAccounts = [
    { id: 11, name: "Alex Santos", role: "cashier", active: true, allStores: false, storeIds: [3] },
    { id: 12, name: "Alex Santos", role: "cashier", active: true, allStores: true, storeIds: [] },
    { id: 13, name: "Other Branch Cashier", role: "cashier", active: true, allStores: false, storeIds: [4] },
    { id: 14, name: "Inactive Cashier", role: "cashier", active: false, allStores: false, storeIds: [3] },
    { id: 15, name: "Branch Manager", role: "manager", active: true, allStores: false, storeIds: [3] }
  ];
  const pool = {
    async execute(sql, params) {
      calls.push({ sql, params });
      if (/SELECT DATE_FORMAT\(cashier_transactions\.created_at/i.test(sql)) {
        const cashierId = params[6];
        const amount = cashierId === 11 ? 100 : 200;
        return [[{
          sale_date: "2026-10-01",
          store_id: 3,
          transaction_type: "sale",
          discount_amount: 0,
          quantity: 1,
          returned_quantity: 0,
          unit_price: amount,
          line_type: "sale",
          unit_cost: 30,
          transaction_gross: amount
        }]];
      }
      if (/SELECT stores\.id, stores\.name FROM stores/i.test(sql)) return [[{ id: 3, name: "Main Branch" }]];
      if (/SELECT DISTINCT users\.id/i.test(sql)) {
        const selectedStoreId = params[0];
        return [cashierAccounts.filter(function (account) {
          return account.active && account.role === "cashier" &&
            (account.allStores || account.storeIds.includes(selectedStoreId));
        }).map(function (account) {
          return { id: account.id, name: account.name };
        })];
      }
      throw new Error("Unexpected sales summary query: " + sql);
    }
  };
  const loaded = loadService(pool);

  try {
    const reports = await Promise.all([11, 12].map(function (employeeId) {
      return loaded.service.listSalesSummaryReport({
        storeId: "3",
        employeeId: String(employeeId),
        startDate: "2026-10-01",
        endDate: "2026-10-01"
      }, { role: "owner", authorizedStoreIds: [3] });
    }));
    const report = reports[0];

    const transactionQuery = calls.find(function (call) {
      return /SELECT DATE_FORMAT\(cashier_transactions\.created_at/i.test(call.sql);
    });
    assert.match(transactionQuery.sql, /cashier_transactions\.store_id IN \(\?\)/);
    assert.match(transactionQuery.sql, /cashier_transactions\.store_id = \?/);
    assert.match(transactionQuery.sql, /cashier_transactions\.cashier_id = \?/);
    assert.match(transactionQuery.sql, /cashier_transactions\.created_at >= \?/);
    assert.match(transactionQuery.sql, /cashier_transactions\.created_at < \?/);
    assert.deepEqual(transactionQuery.params, [
      "Completed", "Paid", "Partially Refunded", "Refunded",
      3, 3, 11, "2026-10-01 00:00:00", "2026-10-02 00:00:00",
      "Completed", "Paid", "Partially Refunded", "Refunded",
      3, 3, 11, "2026-10-01 00:00:00", "2026-10-02 00:00:00"
    ]);

    const employeeQuery = calls.find(function (call) {
      return /SELECT DISTINCT users\.id/i.test(call.sql);
    });
    assert.match(employeeQuery.sql, /users\.is_active = 1/);
    assert.match(employeeQuery.sql, /roles\.name = 'cashier'/);
    assert.match(employeeQuery.sql, /users\.available_all_stores = 1 OR user_stores\.store_id IN \(\?\)/);
    assert.deepEqual(employeeQuery.params, [3]);
    assert.deepEqual(report.filters.employees, [
      { id: 11, name: "Alex Santos" },
      { id: 12, name: "Alex Santos" }
    ]);
    assert.deepEqual(reports.map(function (result) { return result.summary.grossSales; }), [100, 200]);
  } finally {
    loaded.restore();
  }
});

test("Sales Summary cashier custom select keeps distinct accounts with duplicate names", function () {
  const source = fs.readFileSync(path.join(__dirname, "..", "assets", "js", "role-workspace.js"), "utf8");
  assert.match(source, /select\.matches\("\.sales-summary-live-page \[data-employee-filter\]"\)/);
  assert.match(source, /const optionKey = preserveDuplicateLabels\s*\?\s*String\(option\.value\)/);
});
