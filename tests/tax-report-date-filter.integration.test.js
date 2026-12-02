const test = require("node:test");
const assert = require("node:assert/strict");
const pool = require("../backend/config/database");
const { buildReportTransactionFilters } = require("../backend/services/reportFilterService");

const databaseIntegrationEnabled = process.env.TAX_REPORT_DB_INTEGRATION === "1";
const transactions = [
  { id: 1, createdAt: "2026-10-04 23:59:59", storeId: 2, cashierId: 9 },
  { id: 2, createdAt: "2026-10-05 00:00:00", storeId: 2, cashierId: 9 },
  { id: 3, createdAt: "2026-10-05 08:00:00", storeId: 2, cashierId: 9 },
  { id: 4, createdAt: "2026-10-05 12:00:00", storeId: 2, cashierId: 9 },
  { id: 5, createdAt: "2026-10-05 19:59:00", storeId: 2, cashierId: 9 },
  { id: 6, createdAt: "2026-10-05 20:00:00", storeId: 2, cashierId: 9 },
  { id: 7, createdAt: "2026-10-06 02:00:00", storeId: 3, cashierId: 10 },
  { id: 8, createdAt: "2026-10-06 08:00:00", storeId: 3, cashierId: 10 },
  { id: 9, createdAt: "2026-10-06 08:01:00", storeId: 3, cashierId: 10 },
  { id: 10, createdAt: "2026-10-06 12:00:00", storeId: 3, cashierId: 10 },
  { id: 11, createdAt: "2026-10-06 20:00:00", storeId: 3, cashierId: 10 },
  { id: 12, createdAt: "2026-10-07 00:00:00", storeId: 3, cashierId: 10 },
  { id: 13, createdAt: "2026-10-07 23:59:59", storeId: 3, cashierId: 10 },
  { id: 14, createdAt: "2026-10-08 00:00:00", storeId: 3, cashierId: 10 },
  { id: 15, createdAt: "2026-12-30 23:59:59", storeId: 3, cashierId: 10 },
  { id: 16, createdAt: "2026-12-31 00:00:00", storeId: 3, cashierId: 10 },
  { id: 17, createdAt: "2026-12-31 23:59:59", storeId: 3, cashierId: 10 },
  { id: 18, createdAt: "2027-01-01 00:00:00", storeId: 3, cashierId: 10 },
  { id: 19, createdAt: "2027-01-01 23:59:59", storeId: 3, cashierId: 10 },
  { id: 20, createdAt: "2027-01-02 00:00:00", storeId: 3, cashierId: 10 }
];

async function selectedIds(query) {
  const filter = buildReportTransactionFilters(query, [2, 3]);
  const values = [];
  const selects = transactions.map(function (transaction) {
    values.push(
      transaction.id,
      transaction.createdAt,
      transaction.storeId,
      transaction.cashierId
    );
    return "SELECT ? AS id, CAST(? AS DATETIME) AS created_at, ? AS store_id, ? AS cashier_id";
  });
  const sql = `SELECT cashier_transactions.id
    FROM (${selects.join(" UNION ALL ")}) AS cashier_transactions
    WHERE ${filter.filters.join(" AND ")}
    ORDER BY cashier_transactions.id`;
  const [rows] = await pool.execute(sql, values.concat(filter.params));
  return rows.map(function (row) { return Number(row.id); });
}

test("Taxes shared date filters exclude every row outside the exact selected calendar dates in MySQL", {
  skip: !databaseIntegrationEnabled
}, async function () {
  try {
    assert.deepEqual(await selectedIds({
      startDate: "2026-10-06",
      endDate: "2026-10-07"
    }), [7, 8, 9, 10, 11, 12, 13]);
    assert.deepEqual(await selectedIds({
      startDate: "2026-10-05",
      endDate: "2026-10-05"
    }), [2, 3, 4, 5, 6]);
    assert.deepEqual(await selectedIds({
      startDate: "2026-10-06",
      endDate: "2026-10-06"
    }), [7, 8, 9, 10, 11]);
    assert.deepEqual(await selectedIds({
      startDate: "2026-10-07",
      endDate: "2026-10-07"
    }), [12, 13]);
    assert.deepEqual(await selectedIds({
      startDate: "2026-12-31",
      endDate: "2027-01-01"
    }), [16, 17, 18, 19]);
    assert.deepEqual(await selectedIds({
      startDate: "2026-10-05",
      endDate: "2026-10-06",
      startHour: "20",
      endHour: "8"
    }), [6, 7, 8]);
    assert.deepEqual(await selectedIds({
      startDate: "2026-10-05",
      endDate: "2026-10-06",
      startHour: "20",
      endHour: "8",
      storeId: "3",
      employeeId: "10"
    }), [7, 8]);
  } finally {
    await pool.end();
  }
});
