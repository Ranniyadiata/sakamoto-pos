const test = require("node:test");
const assert = require("node:assert/strict");
const { resolveSalesSummaryDateIntent } = require("../backend/utils/salesSummaryDateIntent");

const now = new Date("2026-11-04T12:00:00.000Z");
const options = { now, timeZone: "Asia/Manila" };

test("resolves common relative Sales Summary periods in the app timezone", function () {
  assert.deepEqual(resolveSalesSummaryDateIntent("gross sales last month", options), {
    startDate: "2026-10-01",
    endDate: "2026-10-31"
  });
  assert.deepEqual(resolveSalesSummaryDateIntent("what were today's sales?", options), {
    startDate: "2026-11-04",
    endDate: "2026-11-04"
  });
  assert.deepEqual(resolveSalesSummaryDateIntent("gross sales for last month's period", options), {
    startDate: "2026-10-01",
    endDate: "2026-10-31"
  });
  assert.deepEqual(resolveSalesSummaryDateIntent("this month", options), {
    startDate: "2026-11-01",
    endDate: "2026-11-04"
  });
  assert.deepEqual(resolveSalesSummaryDateIntent("last week", options), {
    startDate: "2026-10-26",
    endDate: "2026-11-01"
  });
  assert.deepEqual(resolveSalesSummaryDateIntent("yesterday", options), {
    startDate: "2026-11-03",
    endDate: "2026-11-03"
  });
  assert.deepEqual(resolveSalesSummaryDateIntent("the last 7 days", options), {
    startDate: "2026-10-29",
    endDate: "2026-11-04"
  });
  assert.deepEqual(resolveSalesSummaryDateIntent("last quarter", options), {
    startDate: "2026-07-01",
    endDate: "2026-09-30"
  });
  assert.deepEqual(resolveSalesSummaryDateIntent("this year", options), {
    startDate: "2026-01-01",
    endDate: "2026-11-04"
  });
});

test("resolves named dates, month/year requests, and explicit ranges", function () {
  assert.deepEqual(resolveSalesSummaryDateIntent("gross sales on October 15, 2026", options), {
    startDate: "2026-10-15",
    endDate: "2026-10-15"
  });
  assert.deepEqual(resolveSalesSummaryDateIntent("gross sales for October 2026", options), {
    startDate: "2026-10-01",
    endDate: "2026-10-31"
  });
  assert.deepEqual(resolveSalesSummaryDateIntent("sales from 2026-10-10 to 2026-10-15", options), {
    startDate: "2026-10-10",
    endDate: "2026-10-15"
  });
  assert.deepEqual(resolveSalesSummaryDateIntent("sales between October 10 and October 15, 2026", options), {
    startDate: "2026-10-10",
    endDate: "2026-10-15"
  });
  assert.deepEqual(resolveSalesSummaryDateIntent("sales for 2025", options), {
    startDate: "2025-01-01",
    endDate: "2025-12-31"
  });
});

test("leaves the selected report dates unchanged when the question has no date intent", function () {
  assert.equal(resolveSalesSummaryDateIntent("What does Net Sales mean?", options), null);
});
