const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");

const root = path.resolve(__dirname, "..");

test("owner and manager inventory valuation pages load the mobile header spacing fix", () => {
  const ownerPage = fs.readFileSync(
    path.join(root, "views/owner/inventory/inventory-valuation.html"),
    "utf8"
  );
  const managerPage = fs.readFileSync(
    path.join(root, "views/manager/inventory-management/inventory-valuation.html"),
    "utf8"
  );
  const sharedScript = fs.readFileSync(
    path.join(root, "assets/js/inventory-valuation-page.js"),
    "utf8"
  );

  for (const page of [ownerPage, managerPage]) {
    assert.match(page, /inventory-valuation-page\.js\?v=mobile-header-spacing-1/);
  }

  assert.match(
    sharedScript,
    /@media\(max-width:760px\)\{\.owner-page \.valuation-page \.panel-header,\.manager-page \.valuation-page \.panel-header\{padding:12px!important;\}\}/
  );
});

test("inventory history tables scroll horizontally and keep dates on one line", () => {
  const sharedScript = fs.readFileSync(
    path.join(root, "assets/js/inventory-valuation-page.js"),
    "utf8"
  );

  assert.equal(
    (sharedScript.match(/section\.classList\.add\("valuation-history-section"\)/g) || []).length,
    2
  );
  assert.match(
    sharedScript,
    /\.valuation-history-section \.valuation-inner-wrap\{[^}]*width:100%;min-width:0;max-width:100%;overflow-x:auto;/
  );
  assert.match(
    sharedScript,
    /\.valuation-history-section \.valuation-inner-table th:first-child,\.valuation-history-section \.valuation-inner-table td:first-child\{min-width:110px;white-space:nowrap;\}/
  );
});
