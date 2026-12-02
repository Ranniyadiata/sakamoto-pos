const test = require("node:test");
const assert = require("node:assert/strict");
const pool = require("../backend/config/database");
const { buildReportTransactionFilters } = require("../backend/services/reportFilterService");

const databaseIntegrationEnabled = process.env.SALES_BY_CATEGORY_DB_INTEGRATION === "1";
const existingStoreId = 951001;
const secondStoreId = 951002;
const newStoreId = 951003;
const authorizedStoreIds = [existingStoreId, secondStoreId, newStoreId];
const transactions = [
  { id: 1, createdAt: "2026-10-05 07:59:00", storeId: existingStoreId },
  { id: 2, createdAt: "2026-10-05 08:00:00", storeId: existingStoreId },
  { id: 3, createdAt: "2026-10-05 17:00:00", storeId: existingStoreId },
  { id: 4, createdAt: "2026-10-05 17:01:00", storeId: existingStoreId },
  { id: 5, createdAt: "2026-10-05 12:00:00", storeId: secondStoreId },
  { id: 6, createdAt: "2026-10-05 12:00:00", storeId: newStoreId },
  { id: 7, createdAt: "2026-10-06 12:00:00", storeId: newStoreId },
  { id: 8, createdAt: "2026-10-06 12:00:00", storeId: secondStoreId }
];

test.after(async function () {
  await pool.end();
});

async function selectedTransactionIds(rows, query, accessIds) {
  const filter = buildReportTransactionFilters(query, accessIds);
  const values = [];
  const source = rows.map(function (transaction) {
    values.push(transaction.id, transaction.createdAt, transaction.storeId);
    return "SELECT ? AS id, CAST(? AS DATETIME) AS created_at, ? AS store_id";
  });
  const [result] = await pool.execute(
    `SELECT cashier_transactions.id
       FROM (${source.join(" UNION ALL ")}) AS cashier_transactions
      WHERE ${filter.filters.join(" AND ")}
      ORDER BY cashier_transactions.id`,
    values.concat(filter.params)
  );
  return result.map(function (row) { return Number(row.id); });
}

test("existing branch sales are selected for the active store and date", {
  skip: !databaseIntegrationEnabled
}, async function () {
  assert.deepEqual(await selectedTransactionIds(transactions, {
    startDate: "2026-10-05",
    endDate: "2026-10-05",
    storeId: String(existingStoreId)
  }, authorizedStoreIds), [1, 2, 3, 4]);
});

test("new branch sales are selected after its branch ID becomes authorized", {
  skip: !databaseIntegrationEnabled
}, async function () {
  assert.deepEqual(await selectedTransactionIds(transactions, {
    startDate: "2026-10-05",
    endDate: "2026-10-06",
    storeId: String(newStoreId)
  }, authorizedStoreIds), [6, 7]);
});

test("All Stores selects sales across every authorized branch", {
  skip: !databaseIntegrationEnabled
}, async function () {
  assert.deepEqual(await selectedTransactionIds(transactions, {
    startDate: "2026-10-05",
    endDate: "2026-10-06"
  }, authorizedStoreIds), [1, 2, 3, 4, 5, 6, 7, 8]);
});

test("selecting a specific new branch excludes every other branch", {
  skip: !databaseIntegrationEnabled
}, async function () {
  assert.deepEqual(await selectedTransactionIds(transactions, {
    startDate: "2026-10-05",
    endDate: "2026-10-06",
    storeId: String(newStoreId)
  }, authorizedStoreIds), [6, 7]);
});

test("a transaction added after the first fetch is returned by the next query", {
  skip: !databaseIntegrationEnabled
}, async function () {
  const query = {
    startDate: "2026-10-05",
    endDate: "2026-10-05",
    storeId: String(existingStoreId)
  };
  const beforeRefresh = await selectedTransactionIds(transactions, query, authorizedStoreIds);
  const refreshedTransactions = transactions.concat({
    id: 9,
    createdAt: "2026-10-05 14:00:00",
    storeId: existingStoreId
  });
  const afterRefresh = await selectedTransactionIds(refreshedTransactions, query, authorizedStoreIds);

  assert.deepEqual(beforeRefresh, [1, 2, 3, 4]);
  assert.deepEqual(afterRefresh, [1, 2, 3, 4, 9]);
});

test("different calendar date ranges select only their matching sales", {
  skip: !databaseIntegrationEnabled
}, async function () {
  assert.deepEqual(await selectedTransactionIds(transactions, {
    startDate: "2026-10-05",
    endDate: "2026-10-05"
  }, authorizedStoreIds), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(await selectedTransactionIds(transactions, {
    startDate: "2026-10-06",
    endDate: "2026-10-06"
  }, authorizedStoreIds), [7, 8]);
});

test("All Day and Custom Period share date filtering and apply selected hour boundaries", {
  skip: !databaseIntegrationEnabled
}, async function () {
  const allDay = await selectedTransactionIds(transactions, {
    startDate: "2026-10-05",
    endDate: "2026-10-05",
    storeId: String(existingStoreId)
  }, authorizedStoreIds);
  const customPeriod = await selectedTransactionIds(transactions, {
    startDate: "2026-10-05",
    endDate: "2026-10-05",
    storeId: String(existingStoreId),
    startHour: "8",
    endHour: "17"
  }, authorizedStoreIds);

  assert.deepEqual(allDay, [1, 2, 3, 4]);
  assert.deepEqual(customPeriod, [2, 3]);
});
