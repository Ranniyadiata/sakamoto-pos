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
  const servicePath = require.resolve("../backend/services/taxReportService");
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

test("tax report keeps active authorized store options independent of tax records", async function () {
  const calls = [];
  let activeStores = [{ id: 3, name: "No Tax Yet" }, { id: 8, name: "New Branch" }];
  let activeEmployees = [{ id: 19, name: "Cashier without tax sales" }];
  const pool = {
    async execute(sql, params) {
      calls.push({ sql, params });
      if (/SELECT cashier_transactions\.id AS transaction_id/i.test(sql)) return [[]];
      if (/SELECT stores\.id, stores\.name FROM stores/i.test(sql)) {
        return [activeStores.map(function (row) { return Object.assign({}, row); })];
      }
      if (/SELECT DISTINCT users\.id/i.test(sql)) {
        return [activeEmployees.map(function (row) { return Object.assign({}, row); })];
      }
      throw new Error("Unexpected tax report query: " + sql);
    }
  };
  const loaded = loadService(pool);

  try {
    const report = await loaded.service.listTaxReport({
      startDate: "2026-10-06",
      endDate: "2026-10-07"
    }, { role: "manager", authorizedStoreIds: [3, 8] });

    assert.deepEqual(report.rows, []);
    assert.deepEqual(report.summary, {
      taxableSales: 0,
      nonTaxableSales: 0,
      totalNetSales: 0,
      netSales: 0,
      grossSales: 0,
      refunds: 0,
      discounts: 0,
      taxAmount: 0,
      taxes: 0,
      receiptCount: 0,
      transactionCount: 0
    });
    assert.deepEqual(report.filters.stores, activeStores);
    assert.deepEqual(report.filters.employees, activeEmployees);
    assert.match(calls[0].sql, /cashier_transactions\.store_id IN \(\?,\?\)/);
    assert.doesNotMatch(calls[0].sql, /cashier_transactions\.store_id = \?/);
    assert.doesNotMatch(calls[0].sql, /cashier_transactions\.cashier_id = \?/);
    assert.doesNotMatch(calls[0].sql, /TIME\(cashier_transactions\.created_at\)/);
    assert.deepEqual(calls[0].params, [
      "Completed", "Paid", "Partially Refunded", "Refunded",
      3, 8, "2026-10-06", "2026-10-07"
    ]);
    assert.match(calls[1].sql, /stores\.is_active = 1 AND stores\.id IN \(\?,\?\)/);
    assert.deepEqual(calls[1].params, [3, 8]);
    assert.match(calls[2].sql, /users\.is_active = 1/);
    assert.match(calls[2].sql, /roles\.name = 'cashier'/);
    assert.match(calls[2].sql, /user_stores\.store_id IN \(\?,\?\)/);
    assert.deepEqual(calls[2].params, [3, 8]);

    activeStores = activeStores.concat([{ id: 9, name: "Created after first fetch" }]);
    activeEmployees = activeEmployees.concat([{ id: 21, name: "New cashier" }]);
    const refreshed = await loaded.service.listTaxReport({
      startDate: "2026-10-06",
      endDate: "2026-10-07"
    }, { role: "manager", authorizedStoreIds: [3, 8, 9] });
    assert.deepEqual(refreshed.filters.stores, activeStores);
    assert.deepEqual(refreshed.filters.employees, activeEmployees);
    assert.match(calls[0].sql, /cashier_transactions\.store_id IN \(\?,\?\)/);
    assert.match(calls[0].sql, /report_store\.is_active = 1/);
    assert.match(calls[1].sql, /stores\.is_active = 1 AND stores\.id IN \(\?,\?\)/);
    assert.deepEqual(calls[1].params, [3, 8]);
  } finally {
    loaded.restore();
  }
});

test("tax report applies the shared time and store filters to the rows and their summary", async function () {
  const calls = [];
  const newTransactions = [
    makeTransaction(801, "2026-10-05 20:00:00", 8, 19, "VAT", 112),
    makeTransaction(802, "2026-10-06 02:00:00", 8, 19, "VAT", 112),
    makeTransaction(803, "2026-10-06 08:00:00", 8, 19, "Non-VAT", 50),
    makeTransaction(804, "2026-10-06 08:01:00", 8, 19, "Non-VAT", 1000),
    makeTransaction(805, "2026-10-05 12:00:00", 8, 19, "Non-VAT", 500),
    makeTransaction(806, "2026-10-05 19:59:00", 8, 19, "Non-VAT", 300),
    makeTransaction(807, "2026-10-06 02:00:00", 3, 19, "Non-VAT", 400),
    makeTransaction(808, "2026-10-06 02:00:00", 8, 20, "Non-VAT", 600)
  ];
  const pool = {
    async execute(sql, params) {
      calls.push({ sql, params });
      if (/SELECT cashier_transactions\.id AS transaction_id/i.test(sql)) {
        const start = params[params.length - 2];
        const end = params[params.length - 1];
        return [newTransactions.filter(function (transaction) {
          return transaction.created_at >= start &&
            transaction.created_at <= end &&
            transaction.store_id === 8 &&
            transaction.cashier_id === 19;
        })];
      }
      if (/SELECT stores\.id, stores\.name FROM stores/i.test(sql)) {
        return [[{ id: 3, name: "No Tax Yet" }, { id: 8, name: "New Branch" }]];
      }
      if (/SELECT DISTINCT users\.id/i.test(sql)) return [[{ id: 19, name: "Cashier" }]];
      throw new Error("Unexpected tax report query: " + sql);
    }
  };
  const loaded = loadService(pool);

  try {
    const report = await loaded.service.listTaxReport({
      startDate: "2026-10-05",
      endDate: "2026-10-06",
      startHour: "20",
      endHour: "8",
      storeId: "8",
      employeeId: "19",
      pageSize: "100"
    }, { role: "manager", authorizedStoreIds: [3, 8] });

    assert.deepEqual(calls[0].params, [
      "Completed", "Paid", "Partially Refunded", "Refunded",
      3, 8, 8, 19,
      "2026-10-05 20:00:00", "2026-10-06 08:00:00"
    ]);
    assert.match(calls[0].sql, /cashier_transactions\.created_at BETWEEN \? AND \?/);
    assert.equal(report.rows.length, 3);
    assert.deepEqual(report.summary, {
      taxableSales: 224,
      nonTaxableSales: 50,
      totalNetSales: 274,
      netSales: 274,
      grossSales: 274,
      refunds: 0,
      discounts: 0,
      taxAmount: 24,
      taxes: 24,
      receiptCount: 3,
      transactionCount: 3
    });
    assert.equal(report.rows.reduce((total, row) => total + row.taxableSales, 0), report.summary.taxableSales);
    assert.equal(report.rows.reduce((total, row) => total + row.nonTaxableSales, 0), report.summary.nonTaxableSales);
    assert.equal(report.rows.reduce((total, row) => total + row.netSales, 0), report.summary.totalNetSales);
    assert.equal(report.rows.reduce((total, row) => total + row.taxAmount, 0), report.summary.taxAmount);
    assert.deepEqual(report.filters.stores, [
      { id: 3, name: "No Tax Yet" },
      { id: 8, name: "New Branch" }
    ]);
  } finally {
    loaded.restore();
  }
});

test("tax report formats SQL dates from local calendar components", async function () {
  const calls = [];
  const transaction = Object.assign(
    makeTransaction(901, "2026-10-06 12:00:00", 8, 19, "VAT", 112),
    { sale_date: new Date(2026, 9, 6) }
  );
  const pool = {
    async execute(sql, params) {
      calls.push({ sql, params });
      if (/SELECT cashier_transactions\.id AS transaction_id/i.test(sql)) return [[transaction]];
      if (/SELECT stores\.id, stores\.name FROM stores/i.test(sql)) return [[{ id: 8, name: "New Branch" }]];
      if (/SELECT DISTINCT users\.id/i.test(sql)) return [[{ id: 19, name: "Cashier" }]];
      throw new Error("Unexpected tax report query: " + sql);
    }
  };
  const loaded = loadService(pool);

  try {
    const report = await loaded.service.listTaxReport({
      startDate: "2026-10-06",
      endDate: "2026-10-07"
    }, { role: "manager", authorizedStoreIds: [8] });

    assert.match(calls[0].sql, /DATE_FORMAT\(cashier_transactions\.created_at, '%Y-%m-%d'\) AS sale_date/);
    assert.match(calls[0].sql, /DATE\(cashier_transactions\.created_at\) >= \?/);
    assert.match(calls[0].sql, /DATE\(cashier_transactions\.created_at\) <= \?/);
    assert.deepEqual(calls[0].params.slice(-2), ["2026-10-06", "2026-10-07"]);
    assert.equal(report.rows[0].date, "2026-10-06");
  } finally {
    loaded.restore();
  }
});

function makeTransaction(id, createdAt, storeId, cashierId, taxType, price) {
  return {
    transaction_id: id,
    reference_number: "NEW-" + id,
    created_at: createdAt,
    sale_date: createdAt.slice(0, 10),
    store_id: storeId,
    store_name: storeId === 8 ? "New Branch" : "No Tax Yet",
    cashier_id: cashierId,
    cashier_name: "Cashier",
    status: "Completed",
    tax_profile_json: JSON.stringify({
      taxType,
      taxRate: taxType === "VAT" ? "12" : "0",
      taxStatus: "Registered"
    }),
    discount_amount: 0,
    quantity: 1,
    returned_quantity: 0,
    unit_price: price,
    unit_cost: 0,
    transaction_gross: price,
    line_type: "sale"
  };
}

test("Taxes request path sends shared custom times and bypasses cached report responses", function () {
  const root = path.resolve(__dirname, "..");
  const reportScript = fs.readFileSync(path.join(root, "assets", "js", "taxes-report.js"), "utf8");
  const filterService = fs.readFileSync(path.join(root, "assets", "js", "report-date-range-picker.js"), "utf8");
  const api = fs.readFileSync(path.join(root, "assets", "js", "api.js"), "utf8");
  const endpoint = fs.readFileSync(path.join(root, "backend", "api", "shared", "receiptReportApi.js"), "utf8");
  const reportService = fs.readFileSync(path.join(root, "backend", "services", "taxReportService.js"), "utf8");

  assert.match(reportScript, /SakamotoReportFilters\.fromPage\(page\)/);
  assert.match(filterService, /startHour: isCustomTime \? readValue\("\[data-start-hour\]"\) : ""/);
  assert.match(filterService, /endHour: isCustomTime \? readValue\("\[data-end-hour\]"\) : ""/);
  assert.match(api, /getTaxesReport\(params\)\s*\{\s*return request\(roleBase \+ "\/reports\/taxes" \+ queryString\(params \|\| \{\}\), \{ cache: "no-store" \}\);/);
  assert.match(api, /encodeURIComponent\(key\) \+ "=" \+ encodeURIComponent\(params\[key\]\)/);
  assert.match(endpoint, /router\.get\("\/taxes", async \(req, res, next\) => \{\s*try \{\s*res\.setHeader\("Cache-Control", "private, no-store, no-cache/);
  assert.match(reportService, /buildReportTransactionFilters\(safeQuery, accessIds\)/);
  assert.match(reportService, /cashier_transactions\.created_at DESC/);
});
