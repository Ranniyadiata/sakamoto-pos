const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const report = fs.readFileSync(path.join(root, "assets/js/receipts-report.js"), "utf8");
const ownerPage = fs.readFileSync(path.join(root, "views/owner/reports/receipts.html"), "utf8");
const managerPage = fs.readFileSync(path.join(root, "views/manager/reports/Receipts.html"), "utf8");

test("Owner Receipts employee filter is labeled All Cashiers without changing Manager wording", function () {
  assert.match(report, /role === "owner" \? "All Cashiers" : "All Employees"/);
  assert.match(report, /page\.classList\.contains\("owner-page"\) \? "All Cashiers" : "All Employees"/);
  assert.match(ownerPage, /<option value="">All Cashiers<\/option>/);
  assert.match(ownerPage, /receipts-report\.js\?v=date-range-label-1&receipts-fresh-data-2/);
  assert.match(managerPage, /receipts-report\.js\?v=date-range-label-1&receipts-fresh-data-1/);
});
