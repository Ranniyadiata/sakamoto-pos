const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("void reports use compact mobile Top and Export controls for both roles", () => {
  const script = read("assets/js/void-reports.js");

  assert.match(script, /classList\.contains\("owner-page"\)[\s\S]*?bindMobileRankingLimit\(page\)/);
  assert.match(script, /@media \(min-width: 320px\) and \(max-width: 480px\)/);
  assert.match(script, /void-mobile-ranking-trigger[\s\S]*?width: 56px !important;[\s\S]*?height: 28px !important;[\s\S]*?font-size: \.64rem !important;/);
  assert.match(script, /void-report-page \.export-header[\s\S]*?grid-template-columns: minmax\(0, 1fr\) 62px !important;/);
  assert.match(script, /system-select-button \{[\s\S]*?width: 62px !important;[\s\S]*?height: 28px !important;[\s\S]*?font-size: \.64rem !important;/);
  assert.match(script, /export-actions > \.system-export-wrapper \{[\s\S]*?padding: 0 !important;[\s\S]*?position: relative !important;/);
  assert.match(script, /system-export-wrapper > \.system-select-menu \{[\s\S]*?right: auto !important;[\s\S]*?top: 32px !important;[\s\S]*?left: 0 !important;[\s\S]*?transform: none !important;[\s\S]*?width: 62px !important;[\s\S]*?padding: 2px 0 !important;/);
  assert.match(script, /system-select-menu > \.system-select-option \{[\s\S]*?min-height: 26px !important;[\s\S]*?height: 26px !important;[\s\S]*?font-size: \.64rem !important;/);
  assert.match(script, /@media \(min-width: 320px\) and \(max-width: 480px\) \{\s*\.void-kpis \{ grid-template-columns: minmax\(0, 1fr\); gap: 10px; \}/);
});

test("Owner and Manager void report pages reference the refreshed controls", () => {
  const pages = [
    "views/owner/reports/voided-items.html",
    "views/manager/reports/Voided-items.html",
    "views/owner/reports/voided-sales.html",
    "views/manager/reports/Voided-sales.html"
  ];

  for (const page of pages) {
    assert.match(read(page), /mobile-top-export-size=20261024-5&mobile-summary-stack=20261024-1/);
  }
});
