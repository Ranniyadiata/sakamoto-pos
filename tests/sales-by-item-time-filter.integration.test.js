const test = require("node:test");
const assert = require("node:assert/strict");
const pool = require("../backend/config/database");
const { buildTransactionFilter } = require("../backend/services/salesByItemReportService");

const databaseIntegrationEnabled = process.env.SALES_BY_ITEM_DB_INTEGRATION === "1";

test("sales-by-item date and time filters select expected timestamped transactions in MySQL", {
  skip: !databaseIntegrationEnabled
}, async function () {
  const transactions = [
    { id: 1, createdAt: "2026-10-05 00:00:00", storeId: 22, cashierId: 9 },
    { id: 2, createdAt: "2026-10-05 23:59:59", storeId: 22, cashierId: 9 },
    { id: 3, createdAt: "2026-10-06 00:00:00", storeId: 22, cashierId: 9 },
    { id: 4, createdAt: "2026-10-06 23:59:59", storeId: 22, cashierId: 9 },
    { id: 5, createdAt: "2026-10-04 23:59:59", storeId: 22, cashierId: 9 },
    { id: 6, createdAt: "2026-10-07 00:00:00", storeId: 22, cashierId: 9 },
    { id: 7, createdAt: "2026-10-05 12:00:00", storeId: 23, cashierId: 9 },
    { id: 8, createdAt: "2026-10-05 12:00:00", storeId: 22, cashierId: 10 },
    { id: 9, createdAt: "2026-10-05 07:59:59", storeId: 22, cashierId: 9 },
    { id: 10, createdAt: "2026-10-05 08:00:00", storeId: 22, cashierId: 9 },
    { id: 11, createdAt: "2026-10-05 17:00:00", storeId: 22, cashierId: 9 },
    { id: 12, createdAt: "2026-10-05 17:00:01", storeId: 22, cashierId: 9 },
    { id: 13, createdAt: "2026-10-06 12:00:00", storeId: 22, cashierId: 9 },
    { id: 14, createdAt: "2026-10-05 08:00:01", storeId: 22, cashierId: 9 },
    { id: 15, createdAt: "2026-10-05 19:59:59", storeId: 22, cashierId: 9 },
    { id: 16, createdAt: "2026-10-05 20:00:00", storeId: 22, cashierId: 9 },
    { id: 17, createdAt: "2026-10-05 23:59:59", storeId: 22, cashierId: 9 },
    { id: 18, createdAt: "2026-10-06 00:00:00", storeId: 22, cashierId: 9 },
    { id: 19, createdAt: "2026-10-06 08:00:00", storeId: 22, cashierId: 9 },
    { id: 20, createdAt: "2026-10-06 08:00:01", storeId: 22, cashierId: 9 },
    { id: 21, createdAt: "2026-10-06 20:00:00", storeId: 22, cashierId: 9 },
    { id: 22, createdAt: "2026-10-06 17:00:01", storeId: 22, cashierId: 9 },
    { id: 23, createdAt: "2026-10-06 02:00:00", storeId: 22, cashierId: 9 },
    { id: 24, createdAt: "2026-10-06 08:00:01", storeId: 22, cashierId: 9 },
    { id: 25, createdAt: "2026-10-07 02:00:00", storeId: 22, cashierId: 9 },
    { id: 26, createdAt: "2026-10-07 08:00:00", storeId: 22, cashierId: 9 },
    { id: 27, createdAt: "2026-10-07 20:00:00", storeId: 22, cashierId: 9 },
    { id: 28, createdAt: "2026-10-06 19:59:00", storeId: 22, cashierId: 9 },
    { id: 29, createdAt: "2026-10-06 20:00:00", storeId: 22, cashierId: 9 },
    { id: 30, createdAt: "2026-10-06 23:00:00", storeId: 22, cashierId: 9 },
    { id: 31, createdAt: "2026-10-07 07:59:00", storeId: 22, cashierId: 9 },
    { id: 32, createdAt: "2026-10-07 08:01:00", storeId: 22, cashierId: 9 },
    { id: 33, createdAt: "2026-10-08 02:00:00", storeId: 22, cashierId: 9 },
    { id: 34, createdAt: "2026-03-20 19:59:00", storeId: 22, cashierId: 9 },
    { id: 35, createdAt: "2026-03-20 20:00:00", storeId: 22, cashierId: 9 },
    { id: 36, createdAt: "2026-03-20 23:59:00", storeId: 22, cashierId: 9 },
    { id: 37, createdAt: "2026-03-21 00:00:00", storeId: 22, cashierId: 9 },
    { id: 38, createdAt: "2026-03-21 07:59:00", storeId: 22, cashierId: 9 },
    { id: 39, createdAt: "2026-03-21 08:00:00", storeId: 22, cashierId: 9 },
    { id: 40, createdAt: "2026-03-21 08:01:00", storeId: 22, cashierId: 9 },
    { id: 41, createdAt: "2026-01-10 20:00:00", storeId: 22, cashierId: 9 },
    { id: 42, createdAt: "2026-01-11 07:59:00", storeId: 22, cashierId: 9 },
    { id: 43, createdAt: "2026-01-11 08:01:00", storeId: 22, cashierId: 9 },
    { id: 44, createdAt: "2026-01-11 20:00:00", storeId: 22, cashierId: 9 },
    { id: 45, createdAt: "2026-01-12 08:00:00", storeId: 22, cashierId: 9 },
    { id: 46, createdAt: "2026-01-12 08:01:00", storeId: 22, cashierId: 9 },
    { id: 47, createdAt: "2026-01-12 20:00:00", storeId: 22, cashierId: 9 },
    { id: 48, createdAt: "2026-04-17 08:00:00", storeId: 22, cashierId: 9 },
    { id: 49, createdAt: "2026-04-17 07:59:00", storeId: 22, cashierId: 9 },
    { id: 50, createdAt: "2026-04-18 19:59:00", storeId: 22, cashierId: 9 },
    { id: 51, createdAt: "2026-04-18 20:00:00", storeId: 22, cashierId: 9 },
    { id: 52, createdAt: "2026-04-19 12:00:00", storeId: 22, cashierId: 9 },
    { id: 53, createdAt: "2026-04-20 12:00:00", storeId: 22, cashierId: 9 },
    { id: 54, createdAt: "2026-10-05 23:00:00", storeId: 23, cashierId: 9 },
    { id: 55, createdAt: "2026-10-05 23:00:00", storeId: 22, cashierId: 10 },
    { id: 56, createdAt: "2026-10-05 19:59:00", storeId: 22, cashierId: 9 },
    { id: 57, createdAt: "2026-10-05 20:00:00", storeId: 22, cashierId: 9 },
    { id: 58, createdAt: "2026-10-05 22:22:00", storeId: 22, cashierId: 9 },
    { id: 59, createdAt: "2026-10-05 23:24:00", storeId: 22, cashierId: 9 },
    { id: 60, createdAt: "2026-10-06 02:17:00", storeId: 22, cashierId: 9 },
    { id: 61, createdAt: "2026-10-06 02:18:00", storeId: 22, cashierId: 9 },
    { id: 62, createdAt: "2026-10-06 02:21:00", storeId: 22, cashierId: 9 },
    { id: 63, createdAt: "2026-10-06 07:59:00", storeId: 22, cashierId: 9 },
    { id: 64, createdAt: "2026-10-06 08:00:00", storeId: 22, cashierId: 9 },
    { id: 65, createdAt: "2026-10-06 08:01:00", storeId: 22, cashierId: 9 }
  ];

  async function selectedIds(query) {
    const filter = buildTransactionFilter(query, [22, 23]);
    const values = [];
    const transactionSelects = transactions.map(function (transaction) {
      values.push(
        transaction.id,
        transaction.createdAt,
        transaction.storeId,
        transaction.cashierId,
        "Completed"
      );
      return "SELECT ? AS id, CAST(? AS DATETIME) AS created_at, ? AS store_id, ? AS cashier_id, ? AS status";
    });
    const sql = `SELECT cashier_transactions.id
      FROM (${transactionSelects.join(" UNION ALL ")}) AS cashier_transactions
      WHERE ${filter.filters.join(" AND ")}
      ORDER BY cashier_transactions.id`;
    const [rows] = await pool.execute(sql, values.concat(filter.params));
    return rows.map(function (row) { return Number(row.id); });
  }

  try {
    const baseQuery = {
      startDate: "2026-10-05",
      endDate: "2026-10-06",
      storeId: "22",
      employeeId: "9"
    };
    const allDayFilter = buildTransactionFilter(baseQuery, [22, 23]);
    assert.doesNotMatch(allDayFilter.filters.join(" "), /\bTIME\(|\bHOUR\(/);
    const allDayIds = await selectedIds(baseQuery);
    assert.deepEqual(allDayIds, [1, 2, 3, 4, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 28, 29, 30, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65]);

    const daytimeIds = await selectedIds(Object.assign({}, baseQuery, {
      startHour: "8",
      endHour: "17"
    }));
    assert.deepEqual(daytimeIds, [10, 11, 13, 14, 19, 20, 24, 64, 65]);

    const overnightIds = await selectedIds(Object.assign({}, baseQuery, {
      startHour: "20",
      endHour: "8"
    }));
    assert.deepEqual(overnightIds, [2, 3, 16, 17, 18, 19, 23, 57, 58, 59, 60, 61, 62, 63, 64]);
    assert.notDeepEqual(overnightIds, allDayIds);
    assert.notDeepEqual(daytimeIds, allDayIds);
    assert.ok(overnightIds.every(function (id) {
      const transaction = transactions.find(function (row) { return row.id === id; });
      return transaction.storeId === 22 && transaction.cashierId === 9;
    }), "store and cashier filters must remain applied");
    assert.ok(!overnightIds.includes(54), "selected store excludes another store's transaction inside the time window");
    assert.ok(!overnightIds.includes(55), "selected cashier excludes another cashier's transaction inside the time window");

    const allStoreOvernightIds = await selectedIds(Object.assign({}, baseQuery, {
      storeId: "",
      startHour: "20",
      endHour: "8"
    }));
    assert.ok(allStoreOvernightIds.includes(54), "All Stores includes authorized branch sales in the time window");
    assert.ok(!allStoreOvernightIds.includes(55), "All Stores still respects the selected cashier");

    const allCashierOvernightIds = await selectedIds(Object.assign({}, baseQuery, {
      employeeId: "",
      startHour: "20",
      endHour: "8"
    }));
    assert.ok(allCashierOvernightIds.includes(55), "All Cashiers includes sales by another cashier in the time window");
    assert.ok(!allCashierOvernightIds.includes(54), "All Cashiers still respects the selected store");

    const allStoresAndCashiersOvernightIds = await selectedIds(Object.assign({}, baseQuery, {
      storeId: "",
      employeeId: "",
      startHour: "20",
      endHour: "8"
    }));
    assert.ok(allStoresAndCashiersOvernightIds.includes(54));
    assert.ok(allStoresAndCashiersOvernightIds.includes(55));

    const actualOvernightIds = await selectedIds({
      startDate: "2026-10-05",
      endDate: "2026-10-06",
      storeId: "",
      employeeId: "",
      startHour: "20",
      endHour: "8"
    });
    assert.ok(actualOvernightIds.includes(54), "All Stores includes the other authorized branch");
    assert.ok(actualOvernightIds.includes(55), "All Cashiers includes the other cashier");
    assert.deepEqual(actualOvernightIds.filter(function (id) {
      return id >= 56 && id <= 65;
    }), [57, 58, 59, 60, 61, 62, 63, 64]);
    assert.deepEqual(actualOvernightIds.filter(function (id) {
      return id >= 58 && id <= 62;
    }), [58, 59, 60, 61, 62], "all five completed transactions inside the actual period are returned");
    assert.ok(!actualOvernightIds.includes(56), "Oct 5 7:59 PM is before the interval");
    assert.ok(actualOvernightIds.includes(57), "Oct 5 8:00 PM is the inclusive start");
    assert.ok(actualOvernightIds.includes(63), "Oct 6 7:59 AM is inside the interval");
    assert.ok(actualOvernightIds.includes(64), "Oct 6 8:00 AM is the inclusive end");
    assert.ok(!actualOvernightIds.includes(65), "Oct 6 8:01 AM is after the interval");

    const twoDayOvernightIds = await selectedIds(Object.assign({}, baseQuery, {
      startDate: "2026-10-06",
      endDate: "2026-10-07",
      startHour: "20",
      endHour: "8"
    }));
    assert.deepEqual(twoDayOvernightIds, [4, 6, 21, 25, 26, 29, 30, 31]);
    assert.ok(!twoDayOvernightIds.includes(23), "Oct 6 at 2 AM precedes the selected start datetime");
    assert.ok(!twoDayOvernightIds.includes(28), "Oct 6 before 8 PM is outside the evening window");
    assert.ok(twoDayOvernightIds.includes(29), "Oct 6 at the selected 8 PM start is included");
    assert.ok(twoDayOvernightIds.includes(25), "Oct 7 at 2 AM is within the continuous overnight window");
    assert.ok(twoDayOvernightIds.includes(31), "Oct 7 at 7:59 AM is within the overnight window");
    assert.ok(twoDayOvernightIds.includes(26), "Oct 7 at the selected 8 AM end is included");
    assert.ok(!twoDayOvernightIds.includes(32), "Oct 7 after 8 AM is outside the overnight window");
    assert.ok(!twoDayOvernightIds.includes(27), "Oct 7 at 8 PM is after the selected end date window");

    const singleDateOvernightIds = await selectedIds({
      startDate: "2026-03-20",
      endDate: "2026-03-20",
      storeId: "22",
      employeeId: "9",
      startHour: "20",
      endHour: "8"
    });
    assert.deepEqual(singleDateOvernightIds, [35, 36, 37, 38, 39]);

    const arbitraryMultiDayOvernightIds = await selectedIds({
      startDate: "2026-01-10",
      endDate: "2026-01-12",
      storeId: "22",
      employeeId: "9",
      startHour: "20",
      endHour: "8"
    });
    assert.deepEqual(arbitraryMultiDayOvernightIds, [41, 42, 43, 44, 45]);

    const arbitraryDaytimeIds = await selectedIds({
      startDate: "2026-04-17",
      endDate: "2026-04-19",
      storeId: "22",
      employeeId: "9",
      startHour: "8",
      endHour: "20"
    });
    assert.deepEqual(arbitraryDaytimeIds, [48, 50, 51, 52]);
  } finally {
    await pool.end();
  }
});
