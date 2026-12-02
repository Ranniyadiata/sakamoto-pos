const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const apiSource = fs.readFileSync(path.join(root, "assets/js/api.js"), "utf8");
const summarySource = fs.readFileSync(path.join(root, "assets/js/sales-summary-report.js"), "utf8");
const itemReportSource = fs.readFileSync(path.join(root, "assets/js/sales-by-item-report.js"), "utf8");

function loadApi(pathname, fetch) {
  const window = {
    location: { protocol: "http:", hostname: "localhost", port: "3000", pathname },
    SakamotoModalFocusManager: {},
    localStorage: { getItem: function () { return null; } },
    sessionStorage: { getItem: function () { return null; } },
    setTimeout: function (callback) { return setTimeout(callback, 0); },
    clearTimeout,
    setInterval: function () { return 0; },
    addEventListener: function () {},
    dispatchEvent: function () {}
  };
  const document = {
    hidden: false,
    addEventListener: function () {}
  };
  const errors = [];

  vm.runInNewContext(apiSource, {
    window,
    document,
    fetch,
    AbortController,
    CustomEvent: function () {},
    console: { error: function (event, details) { errors.push({ event, details }); } },
    setTimeout,
    clearTimeout
  });

  return { api: window.SakamotoApi, errors };
}

test("report API requests abort when the backend does not respond", async function () {
  const urls = [];
  const loaded = loadApi("/views/owner/reports/sales-by-item.html", function (url, options) {
    urls.push(url);
    return new Promise(function (_, reject) {
      options.signal.addEventListener("abort", function () {
        reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
      }, { once: true });
    });
  });

  await assert.rejects(
    loaded.api.getSalesByItemReport({}),
    /Report request timed out after 15 seconds/
  );
  assert.deepEqual(urls, ["/api/owner/reports/sales-by-item"]);
  assert.equal(loaded.errors.length, 1);
  assert.equal(loaded.errors[0].event, "[report-api] request_failed");
  assert.equal(loaded.errors[0].details.code, "REPORT_REQUEST_TIMEOUT");
});

test("background inventory and notification requests abort when they stall", async function () {
  const urls = [];
  const loaded = loadApi("/views/owner/reports/sales-summary.html", function (url, options) {
    urls.push(url);
    assert.ok(options.signal, "background request should have an abort signal");
    assert.equal(options.requestTimeoutMs, undefined, "internal timeout option must not reach fetch");
    return new Promise(function (_resolve, reject) {
      options.signal.addEventListener("abort", function () {
        reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
      }, { once: true });
    });
  });

  await assert.rejects(loaded.api.getInventorySyncState(), {
    code: "API_REQUEST_TIMEOUT",
    message: "Background request timed out after 8000ms."
  });
  await assert.rejects(loaded.api.getNotificationUnreadCount(), {
    code: "API_REQUEST_TIMEOUT",
    message: "Background request timed out after 8000ms."
  });
  await assert.rejects(loaded.api.getInventoryNotificationCounts(), {
    code: "API_REQUEST_TIMEOUT",
    message: "Background request timed out after 8000ms."
  });

  assert.deepEqual(urls, [
    "/api/shared/products/inventory-sync-state",
    "/api/shared/notifications/unread-count",
    "/api/shared/notifications/inventory-badges"
  ]);
});

test("Manager reports keep their existing API base and successful response behavior", async function () {
  const loaded = loadApi("/views/manager/reports/Sale-by-item.html", async function (url) {
    assert.equal(url, "/api/manager/reports/sales-by-item");
    return {
      ok: true,
      text: async function () { return JSON.stringify({ rows: [] }); }
    };
  });

  const result = await loaded.api.getSalesByItemReport({});
  assert.equal(result.rows.length, 0);
  assert.equal(loaded.errors.length, 0);
});

test("sales summary API requests bypass caches for recalculated ranges", async function () {
  const loaded = loadApi("/views/owner/reports/sales-summary.html", async function (url, options) {
    assert.equal(url, "/api/owner/reports/sales-summary?startDate=2026-10-01&endDate=2026-10-07");
    assert.equal(options.cache, "no-store");
    return {
      ok: true,
      text: async function () { return JSON.stringify({ rows: [], series: [], summary: {} }); }
    };
  });

  await loaded.api.getSalesSummaryReport({ startDate: "2026-10-01", endDate: "2026-10-07" });
  assert.equal(loaded.errors.length, 0);
});

test("owner and manager sales summaries use the shared trailing-seven-day default", function () {
  assert.match(summarySource, /const initialRange = window\.SakamotoReportDateRangePicker\.getDateRanges\(\)\.last7/);
  assert.match(summarySource, /setRange\(page, initialRange\[0\], initialRange\[1\], ""\)/);
  assert.match(summarySource, /\["\[data-start-hour\]", "\[data-end-hour\]", "\[data-store-filter\]", "\[data-employee-filter\]"\][\s\S]*?state\.page = 1;[\s\S]*?load\(page, state\)/);
  assert.match(summarySource, /JSON\.stringify\(currentReportParams\(page\)\) !== requestKey/);
});

test("sales summary branch filter uses the stores returned by its report API", function () {
  assert.match(
    summarySource,
    /populateSelect\(page\.querySelector\("\[data-store-filter\]"\), filters\.stores, "All Branches"\)/
  );
  assert.doesNotMatch(
    summarySource,
    /populateSelect\(page\.querySelector\("\[data-store-filter\]"\), filters\.branches,/
  );
});

test("sales by item PDF export downloads all filtered rows with the selected columns", function () {
  assert.match(itemReportSource, /<option value="pdf">PDF<\/option>/);
  assert.match(itemReportSource, /if \(event\.target\.value === "pdf"\) exportPdf\(page\)/);
  assert.match(itemReportSource, /const bodyRows = \(page\._itemSalesRows \|\| \[\]\)\.map/);
  assert.match(itemReportSource, /download\("sales-by-item\.pdf", itemSalesMinimalPdf\(pages, pageWidth, pageHeight\), "application\/pdf"\)/);
  assert.doesNotMatch(itemReportSource, /printWindow\.print\(\)/);
});

test("every Sales Summary chart metric renders with the shared green chart styling", function () {
  assert.match(summarySource, /class="sales-chart summary-dynamic-chart"/);
  assert.doesNotMatch(summarySource, /is-gross-sales/);
  [
    ".summary-dynamic-chart .chart-line{stroke:#15803d!important}",
    ".summary-dynamic-chart .chart-point{fill:#15803d!important;stroke:#15803d!important}",
    ".summary-dynamic-chart .chart-area{fill:rgba(21,128,61,.16)!important}",
    ".summary-dynamic-chart .summary-chart-bar{fill:#15803d!important}"
  ].forEach(function (rule) {
    assert.ok(summarySource.includes(rule), "missing green chart rule: " + rule);
  });
});
