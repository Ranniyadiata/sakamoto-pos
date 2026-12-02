const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("manager Taxes report uses the available desktop width", function () {
  const source = read("views/manager/reports/Taxes.html");

  assert.match(source, /manager-report-wide-page/);
  assert.match(source, /report-page manager-wide-report/);
  assert.match(source, /\.report-page\.manager-wide-report\s*\{[^}]*width:\s*100%[^}]*max-width:\s*none/s);
  assert.match(source, /\.report-page\.manager-wide-report \.report-table\s*\{[^}]*width:\s*100% !important[^}]*min-width:\s*920px !important/s);
  assert.match(source, /@media \(max-width: 760px\)/);
});

test("manager Redeem Items report uses the available desktop width", function () {
  const page = read("views/manager/reports/Redeem-items.html");
  const source = read("assets/js/redeemed-items-report.js");

  assert.match(page, /redeemed-items-report\.js\?v=report-ranking-type-scale-2/);
  assert.match(source, /page\.classList\.add\("manager-report-wide-page"\)/);
  assert.match(source, /\.redeemed-items-report\{[^}]*width:100%[^}]*max-width:none/s);
  assert.match(source, /\.redeemed-items-report \.export-panel\{[^}]*width:100%[^}]*max-width:none/s);
  assert.match(source, /\.redeemed-items-report \.report-table\{[^}]*width:100%!important[^}]*min-width:980px!important/s);
  assert.match(source, /@media\(max-width:760px\)[\s\S]*?\.redeemed-items-report \.report-table\{min-width:820px!important\}/);
  assert.match(source, /@media\(max-width:760px\)/);
});

test("manager Sales by Employee report uses the available desktop width", function () {
  const page = read("views/manager/reports/Sales-by-employee.html");
  const source = read("assets/js/sales-by-employee-report.js");

  assert.match(page, /sales-by-employee-report\.js\?v=report-ranking-type-scale-2/);
  assert.match(source, /page\.classList\.add\("manager-report-wide-page"\)/);
  assert.match(source, /\.employee-sales-live-page\s*\{[^}]*width:\s*100% !important[^}]*max-width:\s*none !important/s);
  assert.match(source, /\.employee-sales-live-page \.export-panel\s*\{[\s\S]*?width:\s*100% !important/);
  assert.match(source, /\.employee-sales-live-page \.employee-sales-table\s*\{[^}]*width:\s*100% !important[^}]*min-width:\s*1180px !important/s);
  assert.match(source, /@media \(max-width: 760px\)[\s\S]*?min-width:\s*980px !important/);
});
