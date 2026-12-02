const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const reportScript = fs.readFileSync(
  path.join(root, "assets/js/discounts-report.js"),
  "utf8"
);
const ownerPage = fs.readFileSync(
  path.join(root, "views/owner/reports/discounts.html"),
  "utf8"
);
const managerPage = fs.readFileSync(
  path.join(root, "views/manager/reports/Discount.html"),
  "utf8"
);

test("Discounts report uses compact mobile Top and Export controls for both roles", function () {
  assert.match(
    reportScript,
    /@media\(min-width:320px\) and \(max-width:480px\)\{[\s\S]*?discount-mobile-limit-trigger[\s\S]*?width:56px!important;[\s\S]*?height:28px!important;[\s\S]*?font-size:\.64rem!important/
  );
  assert.match(
    reportScript,
    /export-header \.export-actions > \.system-export-wrapper[\s\S]*?width:62px!important;[\s\S]*?height:28px!important/
  );
  assert.match(
    reportScript,
    /export-header \.export-actions > \.system-export-wrapper > \.system-select-button[\s\S]*?width:62px!important;[\s\S]*?height:28px!important;[\s\S]*?font-size:\.64rem!important/
  );
  assert.match(
    reportScript,
    /\.discount-mobile-limit-option\{\s*min-height:26px!important;\s*height:26px!important;/
  );
  assert.match(
    reportScript,
    /export-header \.export-actions > \.system-export-wrapper > \.system-select-menu\{\s*position:absolute!important;[\s\S]*?left:0!important;/
  );
  assert.match(
    reportScript,
    /bindMobileApprovalLimitDropdown\(page\);/
  );
  assert.match(ownerPage, /mobile-dropdown-20261024-3/);
  assert.match(managerPage, /mobile-dropdown-20261024-3/);
});

test("Discount Approval heading and Show control share one mobile row", function () {
  assert.match(
    reportScript,
    /@media\(max-width:760px\)\{[\s\S]*?\.discount-approval-heading\{align-items:center;justify-content:space-between;flex-direction:row;gap:8px\}\.discount-approval-heading h2\{min-width:0;margin:0;white-space:nowrap\}/
  );
  assert.match(ownerPage, /approval-heading-inline=20261024-1/);
  assert.match(managerPage, /approval-heading-inline=20261024-1/);
});

test("Discount mobile Export aligns to the search field's right edge", function () {
  assert.match(
    reportScript,
    /@media\(min-width:320px\) and \(max-width:480px\)\{[\s\S]*?grid-template-columns:minmax\(0,1fr\) 62px!important;[\s\S]*?\.export-header:has\(\.export-actions\) \.export-actions > \.system-export-wrapper,[\s\S]*?width:62px!important;[\s\S]*?min-width:62px!important;[\s\S]*?max-width:62px!important;[\s\S]*?justify-self:end!important;/
  );
  assert.match(ownerPage, /export-align-search-edge=20261024-1/);
  assert.match(managerPage, /export-align-search-edge=20261024-1/);
});

test("Owner Discounts export menu uses the shared dropdown positioning", function () {
  assert.match(
    ownerPage,
    /\.owner-page \.report-page \.export-panel,\s*\.owner-page \.report-page \.table-wrap\s*\{\s*position: relative !important;/
  );
  assert.doesNotMatch(
    ownerPage,
    /\.owner-page \.report-page \.system-select-menu,[\s\S]*?position: relative !important;/
  );
  assert.doesNotMatch(ownerPage, /<option value="csv">CSV<\/option>|value === "csv"|text\/csv/);
});
