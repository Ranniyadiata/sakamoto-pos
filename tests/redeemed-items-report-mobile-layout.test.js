const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const reportScript = fs.readFileSync(
  path.join(__dirname, "../assets/js/redeemed-items-report.js"),
  "utf8"
);
const reportPage = fs.readFileSync(
  path.join(__dirname, "../views/owner/reports/redeem-items.html"),
  "utf8"
);
const managerReportPage = fs.readFileSync(
  path.join(__dirname, "../views/manager/reports/Redeem-items.html"),
  "utf8"
);

test("Redeem Items has compact mobile Top and Export controls", function () {
  assert.match(
    reportScript,
    /@media\(min-width:320px\) and \(max-width:480px\)[\s\S]*?\.redeemed-items-mobile-limit-trigger[\s\S]*?width:56px!important;[\s\S]*?height:28px!important;[\s\S]*?font-size:\.64rem!important/
  );
  assert.match(
    reportScript,
    /\.system-select-button[\s\S]*?width:62px!important;[\s\S]*?height:28px!important;[\s\S]*?font-size:\.64rem!important/
  );
  assert.match(
    reportScript,
    /system-export-wrapper > \.system-select-menu[\s\S]*?left:0!important;[\s\S]*?right:auto!important;[\s\S]*?transform:none!important/
  );
  assert.match(
    reportScript,
    /system-export-wrapper\{\s*box-sizing:border-box!important;\s*padding:0!important;/
  );
  assert.match(
    reportScript,
    /grid-template-columns:minmax\(0,1fr\) 62px!important/
  );
  assert.match(reportPage, /dropdown-mobile-20261024-3/);
});

test("Redeem Items mobile summary cards stack like the Receipts report", function () {
  assert.match(
    reportScript,
    /@media\(min-width:320px\) and \(max-width:480px\)\{[\s\S]*?\.redeemed-items-report \.redemption-kpis\{grid-template-columns:minmax\(0,1fr\);gap:10px\}/
  );
  assert.match(
    reportScript,
    /@media\(max-width:760px\)\{[\s\S]*?\.redeemed-items-report \.redemption-kpis\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\);gap:8px\}/
  );
  assert.match(reportPage, /mobile-summary-stack=20261024-1/);
  assert.match(managerReportPage, /mobile-summary-stack=20261024-1/);
});
