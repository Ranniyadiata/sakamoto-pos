const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("Taxes mobile Export control is compact for Owner and Manager pages", function () {
  const script = read("assets/js/taxes-report.js");
  const ownerPage = read("views/owner/reports/taxes.html");
  const managerPage = read("views/manager/reports/Taxes.html");

  assert.match(script, /@media\(min-width:320px\) and \(max-width:480px\)/);
  for (const role of ["owner-page", "manager-page"]) {
    assert.ok(script.includes(`.${role}.${role} .taxes-live-page`), `Expected role-specific Export styles for ${role}`);
  }
  assert.match(script, /width:62px!important;[\s\S]*?height:28px!important;[\s\S]*?font-size:\.64rem!important/);
  assert.match(script, /export-header \.export-actions>\.system-export-wrapper\{[\s\S]*?flex:0 0 62px!important;[\s\S]*?width:62px!important;[\s\S]*?min-width:62px!important;[\s\S]*?max-width:62px!important;[\s\S]*?justify-self:end!important/);
  assert.match(script, /\.report-page\.taxes-live-page\.taxes-live-page \.export-header:has\(\.export-actions\) \.export-actions>\.system-export-wrapper\{[\s\S]*?min-width:62px!important/);
  assert.match(script, /background-position:right 9px center!important/);
  assert.match(script, /system-select-menu\{[\s\S]*?left:0!important;[\s\S]*?width:62px!important/);
  assert.match(ownerPage, /taxes-report\.js\?v=tax-filters-global-refresh-2&mobile-export-size=20261024-3&pdf-direct-download=20261129-1&pdf-empty-modal=20261129-1/);
  assert.match(managerPage, /taxes-report\.js\?v=tax-filters-global-refresh-2&mobile-export-size=20261024-3&pdf-direct-download=20261129-1&pdf-empty-modal=20261129-1/);
});
