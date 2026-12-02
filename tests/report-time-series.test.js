const test = require("node:test");
const assert = require("node:assert/strict");
const timeSeries = require("../assets/js/report-time-series");

test("selects the required automatic granularity thresholds", function () {
  assert.equal(timeSeries.chooseGranularity("2025-01-01", "2025-01-31"), "day");
  assert.equal(timeSeries.chooseGranularity("2025-01-01", "2025-02-01"), "week");
  assert.equal(timeSeries.chooseGranularity("2025-01-01", "2025-06-29"), "week");
  assert.equal(timeSeries.chooseGranularity("2025-01-01", "2025-06-30"), "month");
  assert.equal(timeSeries.chooseGranularity("2025-01-01", "2026-12-31"), "month");
  assert.equal(timeSeries.chooseGranularity("2024-01-01", "2025-12-31"), "year");
});

test("creates continuous daily buckets and preserves empty dates", function () {
  const result = timeSeries.buildContinuousSeries([
    { date: "2025-01-02", netSales: 25 }
  ], {
    startDate: "2025-01-01",
    endDate: "2025-01-03",
    metrics: ["netSales"]
  });

  assert.equal(result.granularity, "day");
  assert.deepEqual(result.buckets.map(bucket => bucket.netSales), [0, 25, 0]);
  assert.deepEqual(result.buckets.map(bucket => bucket.label), ["Jan 1", "Jan 2", "Jan 3"]);
});

test("aggregates monthly values and labels every month with a year", function () {
  const result = timeSeries.buildContinuousSeries([
    { date: "2025-01-15", grossSales: 100 },
    { date: "2025-01-20", grossSales: 50 },
    { date: "2026-06-30", grossSales: 25 }
  ], {
    startDate: "2025-01-01",
    endDate: "2026-06-30",
    metrics: ["grossSales"]
  });

  assert.equal(result.granularity, "month");
  assert.equal(result.buckets.length, 18);
  assert.equal(result.buckets[0].label, "Jan 2025");
  assert.equal(result.buckets[0].grossSales, 150);
  assert.equal(result.buckets[17].label, "Jun 2026");
  assert.equal(result.buckets[17].grossSales, 25);
});

test("uses exact clipped ranges in weekly tooltips", function () {
  const result = timeSeries.buildContinuousSeries([], {
    startDate: "2025-01-01",
    endDate: "2025-02-01",
    metrics: ["netSales"]
  });

  assert.equal(result.buckets[0].tooltipLabel, "Jan 1, 2025 - Jan 5, 2025");
  assert.equal(result.buckets.at(-1).tooltipLabel, "Jan 27, 2025 - Feb 1, 2025");
});

test("uses continuous yearly buckets for long ranges", function () {
  const result = timeSeries.buildContinuousSeries([
    { date: "2024-04-10", refunds: 12 }
  ], {
    startDate: "2022-01-01",
    endDate: "2026-12-31",
    metrics: ["refunds"]
  });

  assert.equal(result.granularity, "year");
  assert.deepEqual(result.buckets.map(bucket => bucket.label), ["2022", "2023", "2024", "2025", "2026"]);
  assert.deepEqual(result.buckets.map(bucket => bucket.refunds), [0, 0, 12, 0, 0]);
});

test("includes years on short cross-year daily ranges", function () {
  const result = timeSeries.buildContinuousSeries([], {
    startDate: "2025-12-28",
    endDate: "2026-01-03",
    metrics: ["netSales"]
  });

  assert.equal(result.granularity, "day");
  assert.equal(result.buckets[0].label, "Dec 28, 2025");
  assert.equal(result.buckets.at(-1).label, "Jan 3, 2026");
});
