const test = require("node:test");
const assert = require("node:assert/strict");
const { createSalesAnalyticsService } = require("../backend/services/salesAnalyticsService");

test("sales analytics computes day extremes, branch ranking, and period comparison", async function () {
  const service = createSalesAnalyticsService({
    providers: {
      async listSalesSummaryReport(query) {
        if (query.storeId === 1) return { summary: { netSales: 300 } };
        if (query.storeId === 2) return { summary: { netSales: 500 } };
        if (query.startDate === "2026-07-01") {
          return {
            summary: { netSales: 1200 },
            rows: [
              { date: "2026-07-01", netSales: 200 },
              { date: "2026-07-02", netSales: 700 },
              { date: "2026-07-03", netSales: 300 }
            ]
          };
        }
        return { summary: { netSales: 1000 }, rows: [] };
      },
      async listStores() {
        return [{ id: 1, name: "North" }, { id: 2, name: "South" }];
      }
    }
  });
  const query = { startDate: "2026-07-01", endDate: "2026-07-31" };
  const owner = { role: "owner", availableAllStores: true };

  assert.equal((await service.getHighestSalesDay(query, owner)).row.date, "2026-07-02");
  assert.equal((await service.getLowestSalesDay(query, owner)).row.date, "2026-07-01");
  assert.equal((await service.getBranchSalesRanking(query, owner)).rows[0].branchName, "South");

  const comparison = await service.comparePeriods([
    { label: "this month", startDate: "2026-07-01", endDate: "2026-07-31" },
    { label: "last month", startDate: "2026-06-01", endDate: "2026-06-30" }
  ], owner);
  assert.equal(comparison.difference.amount, 200);
  assert.equal(comparison.difference.percentage, 20);
  assert.equal(comparison.difference.absoluteAmount, 200);
  assert.equal(comparison.difference.direction, "increased");
});

test("payment and hourly analytics apply authorized and selected store/date filters", async function () {
  const calls = [];
  const service = createSalesAnalyticsService({
    providers: {
      pool: {
        async execute(sql, params) {
          calls.push({ sql, params });
          if (sql.includes("GROUP BY HOUR")) {
            return [[{ sale_hour: 14, transaction_count: 3, net_sales: 225 }]];
          }
          return [[
            { payment_method: "Cash", transaction_count: 2, net_sales: 150, discounts: 10, refunds: 5 },
            { payment_method: "Card", transaction_count: 1, net_sales: 75, discounts: 0, refunds: 0 }
          ]];
        }
      }
    }
  });
  const user = { role: "manager", storeId: 7 };
  const query = { storeId: "7", startDate: "2026-07-01", endDate: "2026-07-31" };

  const paymentResult = await service.getSalesByPaymentMethod(query, user);
  assert.equal(paymentResult.summary.transactions, 3);
  assert.equal(paymentResult.summary.netSales, 225);
  assert.deepEqual(paymentResult.rows.map(function (row) { return row.paymentMethod; }), ["Cash", "Card"]);
  assert.match(calls[0].sql, /cashier_transactions\.store_id IN \(\?\)/);
  assert.match(calls[0].sql, /cashier_transactions\.store_id = \?/);
  assert.deepEqual(calls[0].params.slice(-4), [7, 7, "2026-07-01", "2026-07-31"]);

  const hourResult = await service.getBusiestHour(query, user);
  assert.equal(hourResult.busiest.hour, 14);
  assert.equal(calls.length, 2);
});
