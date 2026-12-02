const test = require("node:test");
const assert = require("node:assert/strict");

function cacheEntry(filename, exports) {
  return { id: filename, filename, loaded: true, exports, children: [], paths: [] };
}

function loadService(pool) {
  const databasePath = require.resolve("../backend/config/database");
  const schemaPath = require.resolve("../backend/services/databaseSchemaService");
  const configurationPath = require.resolve("../backend/services/storeConfigurationService");
  const accessPath = require.resolve("../backend/utils/storeAccess");
  const servicePath = require.resolve("../backend/services/salesByCategoryReportService");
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

test("category sales applies branch, cashier, date, and time filters and reconciles category totals", async function () {
  const calls = [];
  const pool = {
    async execute(sql, params) {
      calls.push({ sql, params });
      if (/SELECT cashier_transactions\.id AS transaction_id/i.test(sql)) {
        return [[
          {
            transaction_id: 100,
            store_id: 2,
            discount_amount: 20,
            quantity: 2,
            returned_quantity: 1,
            unit_price: 50,
            line_type: "sale",
            category: "Beverages",
            unit_cost: 30,
            transaction_gross: 200
          },
          {
            transaction_id: 100,
            store_id: 2,
            discount_amount: 20,
            quantity: 1,
            returned_quantity: 0,
            unit_price: 100,
            line_type: "sale",
            category: "Snacks",
            unit_cost: 40,
            transaction_gross: 200
          }
        ]];
      }
      if (/SELECT stores\.id, stores\.name FROM stores/i.test(sql)) {
        return [[{ id: 2, name: "Main Branch" }]];
      }
      if (/SELECT DISTINCT users\.id/i.test(sql)) {
        return [[{ id: 8, name: "Cashier A" }]];
      }
      throw new Error("Unexpected category report query: " + sql);
    }
  };
  const loaded = loadService(pool);

  try {
    const report = await loaded.service.listSalesByCategoryReport({
      startDate: "2026-10-21",
      endDate: "2026-10-21",
      startHour: "8",
      endHour: "17",
      storeId: "2",
      employeeId: "8"
    }, { role: "manager", authorizedStoreIds: [2] });

    const transactionQuery = calls.find(function (call) {
      return /SELECT cashier_transactions\.id AS transaction_id/i.test(call.sql);
    });
    assert.match(transactionQuery.sql, /cashier_transactions\.store_id IN \(\?\)/);
    assert.match(transactionQuery.sql, /cashier_transactions\.store_id = \?/);
    assert.match(transactionQuery.sql, /cashier_transactions\.cashier_id = \?/);
    assert.match(transactionQuery.sql, /DATE\(cashier_transactions\.created_at\) >= \?/);
    assert.match(transactionQuery.sql, /DATE\(cashier_transactions\.created_at\) <= \?/);
    assert.match(transactionQuery.sql, /TIME\(cashier_transactions\.created_at\) BETWEEN \? AND \?/);
    assert.deepEqual(transactionQuery.params, [
      "Completed", "Paid", "Partially Refunded", "Refunded",
      2, 2, 8, "2026-10-21", "2026-10-21", "08:00:00", "17:00:00"
    ]);
    assert.match(calls.find(call => /SELECT DISTINCT users\.id/i.test(call.sql)).sql, /roles\.name = 'cashier'/);
    assert.deepEqual(report.filters.employees, [{ id: 8, name: "Cashier A" }]);
    assert.deepEqual(report.rows.map(function (row) {
      return [row.category, row.grossSales, row.refunds, row.discounts, row.netSales, row.costOfGoods, row.grossProfit];
    }), [
      ["Snacks", 100, 0, 10, 90, 40, 50],
      ["Beverages", 100, 45, 10, 45, 30, 15]
    ]);

    const totals = report.rows.reduce(function (result, row) {
      ["grossSales", "refunds", "discounts", "netSales", "costOfGoods", "grossProfit"].forEach(function (metric) {
        result[metric] += row[metric];
      });
      return result;
    }, { grossSales: 0, refunds: 0, discounts: 0, netSales: 0, costOfGoods: 0, grossProfit: 0 });
    assert.deepEqual(totals, {
      grossSales: 200,
      refunds: 45,
      discounts: 20,
      netSales: 135,
      costOfGoods: 70,
      grossProfit: 65
    });
  } finally {
    loaded.restore();
  }
});

test("category sales rejects branch filters outside the Manager authorization scope", async function () {
  let transactionQueryCount = 0;
  const pool = {
    async execute(sql) {
      if (/SELECT cashier_transactions\.id AS transaction_id/i.test(sql)) transactionQueryCount += 1;
      throw new Error("Unexpected query for unauthorized branch");
    }
  };
  const loaded = loadService(pool);

  try {
    const report = await loaded.service.listSalesByCategoryReport(
      { storeId: "3", startDate: "2026-10-21", endDate: "2026-10-21" },
      { role: "manager", authorizedStoreIds: [2] }
    );
    assert.deepEqual(report.rows, []);
    assert.deepEqual(report.filters, { stores: [], employees: [] });
    assert.equal(transactionQueryCount, 0);
  } finally {
    loaded.restore();
  }
});
