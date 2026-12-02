const test = require("node:test");
const assert = require("node:assert/strict");
const pool = require("../backend/config/database");
const schemaService = require("../backend/services/databaseSchemaService");
const storeService = require("../backend/services/storeService");

const originalExecute = pool.execute;
const originalEnsureCashierTransactionTables = schemaService.ensureCashierTransactionTables;
const originalListStores = storeService.listStores;
schemaService.ensureCashierTransactionTables = async function () {};
const { listSalesByEmployeeReport } = require("../backend/services/salesByEmployeeReportService");
schemaService.ensureCashierTransactionTables = originalEnsureCashierTransactionTables;

const stores = [
  { id: 2, name: "Main Branch" },
  { id: 9, name: "Second Branch" }
];
const cashiers = [
  { id: 11, name: "Ciri Diata", storeIds: [2, 9] },
  { id: 22, name: "Blair", storeIds: [9] },
  { id: 33, name: "bet you", storeIds: [2] },
  { id: 44, name: "Cashier D", storeIds: [9] },
  { id: 55, name: "Cashier E", storeIds: [9] },
  { id: 66, name: "Cashier F", storeIds: [9] },
  { id: 77, name: "Cashier G", storeIds: [9] },
  { id: 88, name: "Inactive Cashier", storeIds: [9], active: false },
  { id: 99, name: "Unassigned Cashier", storeIds: [] }
];
const transactions = [
  sale(101, 11, "Ciri Diata", 2, "2026-10-01", [{ quantity: 1, price: 194 }]),
  sale(102, 11, "Ciri Diata", 9, "2026-10-02", [{ quantity: 1, price: 25 }]),
  sale(201, 22, "Blair", 9, "2026-10-02", [{ quantity: 1, price: 200 }]),
  sale(801, 88, "Inactive Cashier", 9, "2026-10-02", [{ quantity: 1, price: 10000 }]),
  sale(901, 99, "Unassigned Cashier", 9, "2026-10-02", [{ quantity: 1, price: 20000 }])
];

test.after(function () {
  pool.execute = originalExecute;
  storeService.listStores = originalListStores;
});

function sale(id, cashierId, cashierName, storeId, createdAt, items) {
  return {
    id,
    cashierId,
    cashierName,
    storeId,
    createdAt,
    status: "Completed",
    discountAmount: 0,
    items: items.map(function (item) {
      return Object.assign({ returnedQuantity: 0, lineType: "sale" }, item);
    })
  };
}

function rowItems(transaction) {
  const transactionGross = transaction.items.reduce(function (total, item) {
    return total + (item.lineType === "sale" ? item.quantity * item.price : 0);
  }, 0);
  const store = stores.find(function (item) { return item.id === transaction.storeId; });
  return transaction.items.map(function (item) {
    return {
      transaction_id: transaction.id,
      employee_id: transaction.cashierId,
      employee_name: transaction.cashierName,
      store_id: transaction.storeId,
      branch_name: store ? store.name : "Unassigned Branch",
      discount_amount: transaction.discountAmount,
      transaction_type: "sale",
      quantity: item.quantity,
      returned_quantity: item.returnedQuantity,
      unit_price: item.price,
      line_type: item.lineType,
      transaction_gross: transactionGross,
      created_at: transaction.createdAt,
      status: transaction.status
    };
  });
}

function installDatabaseMock() {
  const queries = [];
  storeService.listStores = async function (user) {
    const accessIds = user && user.role === "manager" ? user.accessibleBranches || [] : [];
    return stores.filter(store => !accessIds.length || accessIds.includes(store.id));
  };
  pool.execute = async function (sql, params) {
    const values = params || [];
    queries.push({ sql, params: values });
    if (sql.includes("FROM cashier_transactions")) {
      const selectedStoreId = sql.includes("cashier_transactions.store_id = ?")
        ? values.find(value => typeof value === "number")
        : 0;
      const dates = values.filter(value => /^\d{4}-\d{2}-\d{2}$/.test(String(value)));
      const startDate = dates[0] || "";
      const endDate = dates[1] || "";
      const rows = transactions.filter(function (transaction) {
        const cashier = cashiers.find(function (item) { return item.id === transaction.cashierId; });
        return cashier && cashier.active !== false &&
          (cashier.availableAllStores || cashier.storeIds.includes(transaction.storeId)) &&
          (!selectedStoreId || transaction.storeId === selectedStoreId) &&
          (!startDate || transaction.createdAt >= startDate) &&
          (!endDate || transaction.createdAt <= endDate);
      }).flatMap(rowItems);
      return [rows, []];
    }
    if (sql.includes("SELECT DISTINCT users.id AS employee_id")) {
      const selectedStoreId = sql.includes("stores.id = ?")
        ? values.find(value => typeof value === "number")
        : 0;
      return [cashiers.filter(cashier => cashier.active !== false).flatMap(function (cashier) {
        return cashier.storeIds.filter(function (storeId) {
          return !selectedStoreId || storeId === selectedStoreId;
        }).map(function (storeId) {
          const store = stores.find(item => item.id === storeId);
          return {
            employee_id: cashier.id,
            employee_name: cashier.name,
            store_id: storeId,
            branch_name: store.name
          };
        });
      }), []];
    }
    if (sql.includes("SELECT DISTINCT users.id, COALESCE(users.full_name, users.username) AS name")) {
      return [cashiers.map(function (cashier) {
        return { id: cashier.id, name: cashier.name };
      }), []];
    }
    throw new Error("Unexpected report query: " + sql);
  };
  return queries;
}

function assertRowsAndRankingsUseSameData(report) {
  const totalsByCashier = new Map();
  report.rows.forEach(function (row) {
    const totals = totalsByCashier.get(row.employeeId) || {
      employeeName: row.employeeName,
      receipts: 0,
      grossSales: 0,
      discounts: 0,
      refunds: 0,
      netSales: 0
    };
    totals.receipts += row.receipts;
    totals.grossSales += row.grossSales;
    totals.discounts += row.discounts;
    totals.refunds += row.refunds;
    totals.netSales += row.netSales;
    totalsByCashier.set(row.employeeId, totals);
  });
  report.rankings.top.concat(report.rankings.attention).forEach(function (cashier) {
    const detailTotals = totalsByCashier.get(cashier.employeeId);
    assert.ok(detailTotals, "ranking cashier must exist in filtered details");
    assert.equal(cashier.netSales, detailTotals.netSales);
    assert.equal(cashier.receipts, detailTotals.receipts);
  });
  assert.equal(report.summary.netSales, report.rows.reduce((sum, row) => sum + row.netSales, 0));
}

test("all-store rankings aggregate filtered transactions and exclude top cashiers from attention", async function () {
  const queries = installDatabaseMock();
  const report = await listSalesByEmployeeReport({
    startDate: "2026-10-01",
    endDate: "2026-10-02"
  }, { role: "owner" });

  assert.deepEqual(report.filters.stores, stores);
  assert.deepEqual(report.rankings.top.map(row => [row.employeeName, row.netSales]), [
    ["Ciri Diata", 219],
    ["Blair", 200]
  ]);
  assert.deepEqual(report.rankings.attention.map(row => row.employeeName), [
    "bet you",
    "Cashier D",
    "Cashier E",
    "Cashier F",
    "Cashier G"
  ]);
  assert.equal(report.rankings.limit, 5);
  assert.ok(report.rankings.top.every(top => report.rankings.attention.every(attention =>
    attention.employeeId !== top.employeeId
  )));
  assert.ok(report.rankings.top.every(row => row.netSales > 0));
  assert.ok(report.rankings.attention.every(row => row.netSales === 0));
  assertRowsAndRankingsUseSameData(report);
  const transactionQuery = queries.find(entry => entry.sql.includes("FROM cashier_transactions"));
  assert.deepEqual(transactionQuery.params, [
    "Completed",
    "Paid",
    "Partially Refunded",
    "Refunded",
    "2026-10-01",
    "2026-10-02"
  ]);
  assert.match(transactionQuery.sql, /users\.is_active = 1/);
  assert.match(transactionQuery.sql, /cashier_store_scope\.store_id = cashier_transactions\.store_id/);
});

test("a selected branch and one date produce rankings only from that filtered branch/date", async function () {
  installDatabaseMock();
  const report = await listSalesByEmployeeReport({
    storeId: "2",
    startDate: "2026-10-01",
    endDate: "2026-10-01"
  }, { role: "owner" });

  assert.deepEqual(report.rows.map(row => row.storeId), [2, 2]);
  assert.deepEqual(report.rankings.top.map(row => [row.employeeName, row.netSales]), [
    ["Ciri Diata", 194]
  ]);
  assert.deepEqual(report.rankings.attention.map(row => [row.employeeName, row.netSales]), [
    ["bet you", 0]
  ]);
  assertRowsAndRankingsUseSameData(report);

  const topTen = await listSalesByEmployeeReport({
    storeId: "2",
    startDate: "2026-10-01",
    endDate: "2026-10-01",
    rankingLimit: "10"
  }, { role: "owner" });
  assert.equal(topTen.rankings.limit, 10);
  assert.deepEqual(topTen.rankings.top.map(row => row.employeeName), ["Ciri Diata"]);
  assert.deepEqual(topTen.rankings.attention.map(row => row.employeeName), ["bet you"]);
  assertRowsAndRankingsUseSameData(topTen);
});

test("the other existing branch has an independent multi-date report", async function () {
  installDatabaseMock();
  const report = await listSalesByEmployeeReport({
    storeId: "9",
    startDate: "2026-10-01",
    endDate: "2026-10-02"
  }, { role: "owner" });

  assert.ok(report.rows.every(row => row.storeId === 9));
  assert.deepEqual(report.rankings.top.slice(0, 2).map(row => [row.employeeName, row.netSales]), [
    ["Blair", 200],
    ["Ciri Diata", 25]
  ]);
  assertRowsAndRankingsUseSameData(report);
});

test("the 5/10 selection changes service ranking limits without overlapping attention", async function () {
  installDatabaseMock();
  const five = await listSalesByEmployeeReport({
    startDate: "2026-10-01",
    endDate: "2026-10-02",
    rankingLimit: "5"
  }, { role: "owner" });
  const ten = await listSalesByEmployeeReport({
    startDate: "2026-10-01",
    endDate: "2026-10-02",
    rankingLimit: "10"
  }, { role: "owner" });

  assert.equal(five.rankings.top.length, 2);
  assert.equal(five.rankings.attention.length, 5);
  assert.equal(ten.rankings.top.length, 2);
  assert.equal(ten.rankings.attention.length, 5);
  assert.ok(five.rankings.top.every(row => row.netSales > 0));
  assert.ok(ten.rankings.top.every(row => row.netSales > 0));
  assert.ok(five.rankings.attention.every(row => row.netSales === 0));
  assertRowsAndRankingsUseSameData(five);
  assertRowsAndRankingsUseSameData(ten);
});

test("Top 5 and Top 10 are ceilings over positive-sales cashiers", async function () {
  const addedTransactions = [
    sale(404, 44, "Cashier D", 9, "2026-10-02", [{ quantity: 1, price: 240 }]),
    sale(405, 55, "Cashier E", 9, "2026-10-02", [{ quantity: 1, price: 250 }]),
    sale(406, 66, "Cashier F", 9, "2026-10-02", [{ quantity: 1, price: 260 }]),
    sale(407, 77, "Cashier G", 9, "2026-10-02", [{ quantity: 1, price: 270 }])
  ];
  transactions.push(...addedTransactions);
  try {
    installDatabaseMock();
    const filters = { startDate: "2026-10-01", endDate: "2026-10-02" };
    const five = await listSalesByEmployeeReport(Object.assign({}, filters, { rankingLimit: "5" }), { role: "owner" });
    const ten = await listSalesByEmployeeReport(Object.assign({}, filters, { rankingLimit: "10" }), { role: "owner" });

    assert.equal(five.rankings.top.length, 5);
    assert.equal(ten.rankings.top.length, 6);
    assert.ok(five.rankings.top.every(row => row.netSales > 0));
    assert.ok(ten.rankings.top.every(row => row.netSales > 0));
    assert.deepEqual(ten.rankings.top.map(row => row.employeeName), [
      "Cashier G",
      "Cashier F",
      "Cashier E",
      "Cashier D",
      "Ciri Diata",
      "Blair"
    ]);
    assert.deepEqual(ten.rankings.attention.map(row => row.employeeName), ["bet you"]);
    assertRowsAndRankingsUseSameData(five);
    assertRowsAndRankingsUseSameData(ten);
  } finally {
    transactions.splice(transactions.length - addedTransactions.length, addedTransactions.length);
  }
});

test("new transaction and branch/cashier records are included automatically", async function () {
  const queries = installDatabaseMock();
  transactions.push(sale(103, 11, "Ciri Diata", 2, "2026-10-02", [{ quantity: 1, price: 30 }]));
  stores.push({ id: 15, name: "New Branch" });
  cashiers.push({ id: 188, name: "New Cashier", storeIds: [15] });
  transactions.push(sale(301, 188, "New Cashier", 15, "2026-10-02", [{ quantity: 1, price: 400 }]));

  const report = await listSalesByEmployeeReport({
    startDate: "2026-10-02",
    endDate: "2026-10-02"
  }, { role: "owner" });

  assert.ok(report.filters.stores.some(store => store.id === 15));
  assert.ok(report.rows.some(row => row.employeeName === "New Cashier" && row.netSales === 400));
  assert.equal(report.rankings.top[0].employeeName, "New Cashier");
  assert.equal(report.rankings.top[0].netSales, 400);
  assert.equal(report.rankings.top.find(row => row.employeeName === "Ciri Diata").netSales, 55);
  assertRowsAndRankingsUseSameData(report);

  const newBranch = await listSalesByEmployeeReport({
    storeId: "15",
    startDate: "2026-10-02",
    endDate: "2026-10-02"
  }, { role: "owner" });
  assert.deepEqual(newBranch.rows.map(row => row.storeId), [15]);
  assert.deepEqual(newBranch.rankings.top.map(row => row.employeeName), ["New Cashier"]);
  assertRowsAndRankingsUseSameData(newBranch);
  assert.ok(queries.some(entry => entry.sql.includes("cashier_transactions.created_at")));
});

test("branch choices come from the shared active accessible-store service on each request", async function () {
  installDatabaseMock();
  const manager = { role: "manager", accessibleBranches: [9] };
  const first = await listSalesByEmployeeReport({}, manager);
  assert.deepEqual(first.filters.stores, [{ id: 9, name: "Second Branch" }]);

  stores.push({ id: 19, name: "Newly Added Branch" });
  manager.accessibleBranches.push(19);
  const second = await listSalesByEmployeeReport({}, manager);
  assert.deepEqual(second.filters.stores, [
    { id: 9, name: "Second Branch" },
    { id: 19, name: "Newly Added Branch" }
  ]);
  stores.pop();
});
