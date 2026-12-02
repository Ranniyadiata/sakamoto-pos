const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("Empty export modal uses the system confirmation dialog design", function () {
  const modal = read("assets/js/report-export-modal.js");

  assert.match(modal, /className = "confirm-modal-backdrop report-export-empty-backdrop"/);
  assert.match(modal, /className = "confirm-modal report-export-empty-dialog"/);
  assert.match(modal, /setAttribute\("role", "dialog"\)/);
  assert.match(modal, /setAttribute\("aria-modal", "true"\)/);
  assert.match(modal, /actions\.className = "confirm-actions"/);
  assert.match(modal, /closeButton\.className = "primary-button"/);
  assert.match(modal, /document\.body\.appendChild\(backdrop\)/);
  assert.match(modal, /position: fixed !important;[\s\S]*?inset: 0 !important;[\s\S]*?display: none !important;[\s\S]*?place-items: center !important/);
  assert.match(modal, /display: grid !important;[\s\S]*?width: min\(460px, 100%\) !important;[\s\S]*?margin: auto !important/);
  assert.match(modal, /No Records to Export/);
  assert.match(modal, /no PDF was downloaded/);
});

test("PDF report exports show the empty modal instead of downloading blank reports", function () {
  const expectations = [
    ["assets/js/sales-summary-report.js", /if \(!bodyRows\.length\) \{\s*window\.SakamotoReportExportModal\.showNoRecords\(page, "sales summary"\);\s*return;/],
    ["assets/js/sales-by-item-report.js", /if \(!bodyRows\.length\) \{\s*window\.SakamotoReportExportModal\.showNoRecords\(page, "sales by item"\);\s*return;/],
    ["assets/js/sales-by-category-report.js", /if \(!pdfRows\.length\) \{\s*window\.SakamotoReportExportModal\.showNoRecords\(page, "sales by category"\);\s*return;/],
    ["assets/js/sales-by-employee-report.js", /if \(!pdfRows\.length\) \{\s*window\.SakamotoReportExportModal\.showNoRecords\(page, "sales by employee"\);\s*return;/],
    ["assets/js/redeemed-items-report.js", /if \(!bodyRows\.length\) \{\s*window\.SakamotoReportExportModal\.showNoRecords\(page, "redeemed items"\);\s*return;/],
    ["assets/js/discounts-report.js", /if \(!bodyRows\.length\) \{\s*window\.SakamotoReportExportModal\.showNoRecords\(page, "discounts"\);\s*return;/],
    ["assets/js/taxes-report.js", /if \(!rows\.length\) \{\s*window\.SakamotoReportExportModal\.showNoRecords\(page, "tax"\);\s*return;/],
    ["assets/js/void-reports.js", /if \(format === "pdf" && !rows\.length\) \{\s*window\.SakamotoReportExportModal\.showNoRecords\(page, state\.type === "items" \? "voided item" : "voided sale"\);\s*return;/]
  ];

  expectations.forEach(function (expectation) {
    assert.match(read(expectation[0]), expectation[1], expectation[0]);
  });
});

test("Receiving Reports shows the empty modal when there are no reports to export", function () {
  const script = read("assets/js/receiving-reports.js");
  assert.match(script, /if \(!state\.total\) \{\s*window\.SakamotoReportExportModal\.showNoRecords\(page, "receiving"\);\s*return;/);
  assert.match(script, /exportSelect\.disabled = selectedCount === 0 && checkboxes\.length > 0/);
});

test("Report pages load the shared empty-export modal before their report scripts", function () {
  const pages = [
    "views/owner/reports/discounts.html",
    "views/owner/reports/receipts.html",
    "views/owner/reports/receiving-reports.html",
    "views/owner/reports/sales-by-item.html",
    "views/owner/reports/voided-items.html",
    "views/owner/reports/sales-by-category.html",
    "views/owner/reports/redeem-items.html",
    "views/owner/reports/taxes.html",
    "views/owner/reports/sales-summary.html",
    "views/owner/reports/sales-by-employee.html",
    "views/owner/reports/voided-sales.html",
    "views/manager/reports/Discount.html",
    "views/manager/reports/Receipts.html",
    "views/manager/reports/Sale-by-item.html",
    "views/manager/reports/Redeem-items.html",
    "views/manager/reports/Sales-by-category.html",
    "views/manager/reports/Sales-by-employee.html",
    "views/manager/reports/Taxes.html",
    "views/manager/reports/Voided-items.html",
    "views/manager/reports/Voided-sales.html",
    "views/manager/reports/Sales-summary.html"
  ];

  pages.forEach(function (relativePath) {
    const page = read(relativePath);
    const modalScriptIndex = page.indexOf("report-export-modal.js?v=20261129-3");
    const reportScriptIndex = page.search(/(?:sales-summary-report|sales-by-item-report|sales-by-category-report|sales-by-employee-report|redeemed-items-report|discounts-report|taxes-report|void-reports|receiving-reports|receipts-report)\.js/);
    assert.notEqual(modalScriptIndex, -1, relativePath + " loads the shared modal");
    if (reportScriptIndex !== -1) {
      assert.ok(modalScriptIndex < reportScriptIndex, relativePath + " loads the modal before its report script");
    }
  });
});
