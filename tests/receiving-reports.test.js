const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("Receiving Reports is an Owner-only Reports navigation item and page", function () {
  const ownerNav = read("views/owner/assets/owner-nav.js");
  const managerNav = read("views/manager/assets/manager-nav.js");
  const page = read("views/owner/reports/receiving-reports.html");
  const staticRoutes = read("backend/routes/staticRoutes.js");

  assert.match(ownerNav, /\["Receipts & Refunds", "reports\/receipts\.html"\],[\s\S]*\["Receiving Reports", "reports\/receiving-reports\.html"\],[\s\S]*\["Redeem Items"/);
  const storeFilterPages = ownerNav.match(/storeFilterPages:\s*\[([\s\S]*?)\]/);
  assert.ok(storeFilterPages);
  assert.doesNotMatch(storeFilterPages[1], /reports\/receiving-reports\.html/);
  assert.doesNotMatch(managerNav, /Receiving Reports|receiving-reports\.html/);
  assert.match(page, /data-owner-layout/);
  assert.match(page, /receiving-reports\.css\?v=report-header-tint-4&pdf-mobile-size=20261024-1/);
  assert.match(page, /role-workspace\.js\?v=global-store-filter-lifecycle-3/);
  assert.match(page, /api\.js\?v=receiving-report-pdf-download-2/);
  assert.match(page, /receiving-reports\.js\?v=branch-filter-fix-20261125-1[^"]*pdf-only-export-dropdown=20261129-1[^"]*hide-success-feedback=20261203-1/);
  assert.match(staticRoutes, /"\/views\/owner\/reports\/receiving-reports\.html"[\s\S]*requireReceivingReportsOwner/);
  assert.match(staticRoutes, /function requireReceivingReportsOwner[\s\S]*res\.status\(403\)[\s\S]*send\("Forbidden"\)/);
  assert.match(staticRoutes, /router\.use\("\/views\/owner", requirePageAuth, serveLockedSessionPage, allowPageRoles\("owner"\)/);
});

test("Receiving Reports PDF-only export dropdown matches the report export control sizing", function () {
  const styles = read("assets/css/receiving-reports.css");

  assert.match(styles, /\.receiving-report-button\s*\{[^}]*min-height:\s*38px;[^}]*border-radius:\s*6px;[^}]*font-size:\s*0\.88rem;[^}]*font-weight:\s*600;/s);
  assert.match(styles, /\.owner-page \.receiving-reports-page \.receiving-reports-actions > \.receiving-report-export,[\s\S]*?flex: 0 0 108px !important;[\s\S]*?width: 108px !important/);
  assert.match(styles, /@media \(max-width: 760px\) \{[\s\S]*\.receiving-reports-actions > \.receiving-report-export,[\s\S]*width: 62px !important;[\s\S]*height: 28px !important/);
});

test("Receiving Reports export feedback appears outside the table panel", function () {
  const script = read("assets/js/receiving-reports.js");
  const tablePosition = script.indexOf('<div class="table-wrap receiving-reports-table-wrap">');
  const footerPosition = script.indexOf('<div class="table-footer receiving-reports-footer">');
  const feedbackPosition = script.indexOf('<div class="receiving-reports-feedback" data-report-feedback');
  const panelEndPosition = script.indexOf('\n        </section>\n        <div class="receiving-reports-feedback"');

  assert.ok(tablePosition < footerPosition && footerPosition < panelEndPosition && panelEndPosition < feedbackPosition);
});

test("Receiving Reports API and service enforce Owner authorization", function () {
  const api = read("backend/api/shared/receiptReportApi.js");
  const service = read("backend/services/receivingReportService.js");
  const browserApi = read("assets/js/api.js");

  assert.match(api, /router\.get\("\/receiving-reports", allowRoles\("owner"\)/);
  assert.match(api, /router\.post\("\/receiving-reports\/pdf", allowRoles\("owner"\)/);
  assert.match(api, /router\.get\("\/receiving-reports\/:identifier", allowRoles\("owner"\)/);
  assert.match(service, /function assertOwner\(user\)/);
  assert.match(service, /Receiving Reports are available only to Owner users/);
  assert.match(service, /httpError\(403/);
  assert.match(browserApi, /getReceivingReports\(params\)/);
  assert.match(browserApi, /getReceivingReportDetail\(identifier\)/);
  assert.match(browserApi, /downloadReceivingReportsPdf\(identifiers\)/);
});

test("Receiving Reports PDF export downloads a generated A4 document without exposing print preview", function () {
  const script = read("assets/js/receiving-reports.js");
  const browserApi = read("assets/js/api.js");
  const api = read("backend/api/shared/receiptReportApi.js");
  const pdfService = read("backend/services/receivingReportPdfService.js");
  const packageJson = JSON.parse(read("package.json"));
  const exportFunction = script.match(/async function exportSelectedReports[\s\S]*?\n  }\n\n  function value/);

  assert.ok(exportFunction);
  assert.doesNotMatch(exportFunction[0], /window\.print/);
  assert.match(exportFunction[0], /downloadReceivingReportsPdf\(selectedIdentifiers\)/);
  assert.doesNotMatch(script, /Print Report|data-print|printSelectedReports|window\.print/);
  assert.match(exportFunction[0], /downloadReceivingReportsPdf\(selectedIdentifiers\);\s*showReportFeedback\(page, "", false\)/);
  assert.doesNotMatch(exportFunction[0], /Receiving report PDF generated successfully/);
  assert.match(browserApi, /download\(roleBase \+ "\/reports\/receiving-reports\/pdf"[\s\S]*method: "POST"/);
  assert.match(api, /Content-Type", "application\/pdf"/);
  assert.match(api, /Content-Disposition", 'attachment; filename="/);
  assert.match(pdfService, /new PDFDocument/);
  assert.match(pdfService, /size: "A4"/);
  assert.match(pdfService, /bufferPages: true/);
  assert.match(pdfService, /addPageFooters/);
  assert.match(pdfService, /sharp\(input\)[\s\S]*\.jpeg/);
  assert.match(pdfService, /this\.document\.image/);
  assert.match(pdfService, /function evidenceImageHeight[\s\S]*count <= 1\) return 150/);
  assert.match(pdfService, /Receiving_Report_/);
  assert.equal(typeof packageJson.dependencies.pdfkit, "string");
  assert.equal(typeof packageJson.dependencies.sharp, "string");
});

test("Receiving Reports PDF renderer returns a valid PDF buffer for report details", async function () {
  const {
    renderReceivingReportsPdf,
    receivingReportsPdfFilename
  } = require("../backend/services/receivingReportPdfService");
  const report = {
    transfer: {
      transferNumber: "TO-TEST-DAMAGE-20260729",
      transferDate: "2026-07-29T08:00:00+08:00",
      receivedDate: "2026-07-29T10:00:00+08:00",
      fromBranch: "Main Branch",
      toBranch: "North Branch",
      sender: "Owner",
      receiver: "Receiver",
      status: "Partial",
      goodQuantity: 8,
      damagedQuantity: 1,
      missingQuantity: 1
    },
    items: [{
      itemName: "Test Item",
      barcode: "480000000001",
      category: "Grocery",
      unit: "pcs",
      goodQuantity: 8,
      damagedQuantity: 1,
      missingQuantity: 1,
      remainingQuantity: 0,
      inspections: [{
        inspectedBy: "Receiver",
        inspectedAt: "2026-07-29T10:00:00+08:00",
        damagedQuantity: 1,
        missingQuantity: 1,
        issueReason: "Damaged packaging",
        inspectionNotes: "Documented during receiving.",
        evidence: []
      }]
    }],
    timeline: [{
      label: "Transfer Received",
      notes: "Receiving inspection completed.",
      performedBy: "Receiver",
      branch: "North Branch",
      date: "2026-07-29T10:00:00+08:00"
    }]
  };

  const buffer = await renderReceivingReportsPdf([report], new Map());
  assert.ok(Buffer.isBuffer(buffer));
  assert.equal(buffer.subarray(0, 5).toString("ascii"), "%PDF-");
  assert.ok(buffer.length > 1500);
  assert.equal(receivingReportsPdfFilename([report]), "Receiving_Report_TO-TEST-DAMAGE-20260729.pdf");
});

test("Receiving Reports backend supports audit filters, sorting, pagination, and read-only detail data", function () {
  const service = read("backend/services/receivingReportService.js");

  ["startDate", "endDate", "branchId", "transferNumber", "receivedBy", "status", "search"].forEach(function (filter) {
    assert.match(service, new RegExp(filter));
  });
  ["receivedDate", "transferNumber", "transferDate", "fromBranch", "toBranch", "receivedBy", "status"].forEach(function (sort) {
    assert.match(service, new RegExp(sort));
  });
  assert.match(service, /\|\| "receivedDate"/);
  assert.match(service, /PAGE_SIZES = new Set\(\[10, 25, 50, 100\]\)/);
  assert.match(service, /LIMIT \? OFFSET \?/);
  assert.match(service, /transfer_receiving_inspection_items/);
  assert.match(service, /transfer_receiving_inspection_evidence/);
  assert.match(service, /inventory_history/);
  assert.match(service, /goodQuantity/);
  assert.match(service, /damagedQuantity/);
  assert.match(service, /missingQuantity/);
  assert.match(service, /remainingQuantity/);
  assert.match(service, /issueReason/);
  assert.match(service, /evidence/);
  assert.match(service, /timeline/);
  assert.doesNotMatch(service, /\bUPDATE\b|\bDELETE\b/);
});

test("Receiving Reports UI provides required columns, filters, details, sorting, and PDF export", function () {
  const script = read("assets/js/receiving-reports.js");
  const detailScript = read("assets/js/receiving-report-details.js");
  const detailPage = read("views/owner/reports/receiving-report-details.html");
  const ownerNav = read("views/owner/assets/owner-nav.js");
  const staticRoutes = read("backend/routes/staticRoutes.js");
  const styles = read("assets/css/receiving-reports.css");
  const tabletLayout = read("assets/js/report-tablet-filter-layout.js");

  ["Transfer Number", "Transfer Date", "From Branch", "To Branch", "Received By", "Status"].forEach(function (column) {
    assert.match(script, new RegExp(column));
  });
  assert.match(script, /SakamotoReportDateRangePicker/);
  assert.match(script, /data-branch-filter/);
  assert.match(script, /filter-control receiving-reports-filter/);
  assert.match(script, /class="filter-select"/);
  assert.match(script, /data-menu-skip-selected="true"/);
  assert.match(script, /All Stores/);
  assert.doesNotMatch(script, /All Branches/);
  assert.doesNotMatch(script, /data-transfer-number/);
  assert.match(script, /data-received-by/);
  assert.match(script, /data-status/);
  assert.match(script, /data-search/);
  assert.match(script, /export-panel receiving-reports-panel/);
  assert.match(script, /table-wrap receiving-reports-table-wrap/);
  assert.match(script, /class="small-input"/);
  assert.match(script, /class="rows-select"/);
  assert.match(styles, /\.receiving-reports-table[\s\S]*min-width: 980px !important/);
  assert.match(styles, /\.receiving-reports-toolbar\.owner-profile-toolbar-host > \.report-date-range-picker[\s\S]*order: -10 !important/);
  assert.match(tabletLayout, /isOwnerReceivingReportsToolbar[\s\S]*isOwnerPriorityToolbar/);
  assert.match(tabletLayout, /function enforceReceivingReportsOrder[\s\S]*"-100"[\s\S]*-90 \+ index/);
  assert.match(read("assets/js/role-workspace.js"), /usesFullWidthMobileFilter[\s\S]*receiving-reports-filter[\s\S]*max-width: 760px/);
  assert.match(styles, /\.receiving-reports-filter select[\s\S]*border: 0 !important/);
  assert.match(styles, /\.receiving-reports-search input\[type="search"\][\s\S]*border: 0 !important/);
  assert.match(styles, /\.receiving-report-status[\s\S]*border-radius: 3px/);
  assert.match(script, /data-sort/);
  assert.match(script, /sortBy: "transferDate"/);
  assert.doesNotMatch(script, /data-sort-indicator|receiving-report-sort-indicator|▲|▼/);
  assert.match(script, /data-previous/);
  assert.match(script, /data-next/);
  assert.match(script, /Rows per page:/);
  assert.match(script, /<select class="export-select receiving-report-export" data-export aria-label="Export report">[\s\S]*?<option value="">Export<\/option>\s*<option value="pdf">PDF<\/option>/);
  assert.doesNotMatch(script, /data-export-pdf|Export to PDF/);
  assert.match(script, /page\.querySelector\("\[data-export\]"\)\.addEventListener\("change"/);
  assert.match(script, /if \(format === "pdf"\) exportSelectedReports\(page, state\)/);
  assert.match(script, /data-select-all/);
  assert.match(script, /data-report-check/);
  assert.match(script, /selectAll\.indeterminate/);
  assert.match(script, /exportSelect\.disabled = selectedCount === 0 && checkboxes\.length > 0/);
  assert.match(script, /Please select at least one receiving report\./);
  assert.match(script, /\[data-report-check\]:checked/);
  assert.match(styles, /\.receiving-reports-table input\[type="checkbox"\][\s\S]*width:\s*17px[\s\S]*height:\s*17px[\s\S]*accent-color:\s*#20242a/);
  assert.match(styles, /Receiving Reports mobile-only filter sizing and checkbox alignment/);
  assert.match(styles, /receiving-reports-toolbar\.receiving-reports-toolbar\s*\{[\s\S]*flex-direction:\s*column !important[\s\S]*flex-wrap:\s*nowrap !important/);
  assert.match(styles, /@media \(max-width:\s*760px\)[\s\S]*receiving-reports-toolbar\.receiving-reports-toolbar > \.receiving-reports-filter[\s\S]*width:\s*100% !important/);
  assert.match(styles, /\.receiving-reports-filter\.system-select-control > \.system-select-button[\s\S]*width:\s*100% !important/);
  assert.match(styles, /:is\(th, td\)\.receiving-report-selection-cell[\s\S]*width:\s*52px !important/);
  assert.match(styles, /\.receiving-report-selection-cell input\[type="checkbox"\][\s\S]*margin:\s*0 auto !important/);
  assert.match(styles, /\.receiving-report-row\.is-selected\s*\{[^}]*background:\s*#FFF1F3/s);
  assert.match(script, /receiving-report-details\.html\?id=/);
  assert.doesNotMatch(script, /data-detail-modal|aria-modal="true"/);
  assert.match(detailPage, /data-owner-layout/);
  assert.match(detailPage, /receiving-reports\.css\?v=mobile-evidence-viewer-1/);
  assert.match(detailPage, /receiving-report-details\.js/);
  assert.match(ownerNav, /hideUserProfilePaths:[\s\S]*"reports\/receiving-report-details\.html"/);
  assert.match(ownerNav, /"reports\/receiving-reports\.html": \["reports\/receiving-report-details\.html"\]/);
  assert.match(staticRoutes, /"\/views\/owner\/reports\/receiving-report-details\.html"[\s\S]*requireReceivingReportsOwner/);
  assert.match(detailScript, /Item Inspection Results/);
  assert.match(detailScript, /Good Quantity/);
  assert.match(detailScript, /Damaged Quantity/);
  assert.match(detailScript, /Missing Quantity/);
  assert.match(detailScript, /Remaining Quantity/);
  assert.match(detailScript, /Damage or discrepancy reason/);
  assert.match(detailScript, /Uploaded Photo Evidence/);
  assert.match(detailScript, /Receiving Timeline/);
  assert.doesNotMatch(detailScript, /data-page-status/);
  assert.doesNotMatch(detailScript, /data-export-pdf|data-print/);
  assert.match(detailScript, /data-evidence-preview/);
  assert.match(detailScript, /data-evidence-src/);
  assert.match(detailScript, /data-evidence-zoom-in/);
  assert.match(detailScript, /data-evidence-zoom-out/);
  assert.match(detailScript, /setEvidenceZoom/);
  assert.doesNotMatch(detailScript, /target="_blank"/);
  assert.match(detailScript, /Receiving issues require review/);
  assert.match(detailScript, /Issue Reported/);
  assert.match(detailScript, /receiving-report-details-shell/);
  assert.match(detailScript, /receiving-report-details-topbar/);
  assert.match(detailScript, /receiving-report-details-route/);
  assert.match(detailScript, /receiving-report-transfer-info/);
  assert.match(styles, /Receiving Report mobile full-screen evidence viewer/);
  assert.match(styles, /\.receiving-report-evidence-preview\s*\{[\s\S]*z-index:\s*50000 !important/);
  assert.match(styles, /\.receiving-report-evidence-preview-dialog\.receiving-report-evidence-preview-dialog\s*\{[\s\S]*grid-template-rows:\s*auto minmax\(0, 1fr\) !important[\s\S]*max-height:\s*none !important/);
  assert.match(styles, /\.receiving-report-evidence-preview-canvas img\s*\{[\s\S]*width:\s*100% !important[\s\S]*height:\s*100% !important[\s\S]*object-fit:\s*contain !important/);
  assert.match(styles, /\.receiving-reports-panel\s*\{[^}]*border:\s*1px solid #dde1e6[^}]*border-radius:\s*10px/s);
  assert.match(styles, /\.receiving-reports-table\s*\{[^}]*border-collapse:\s*collapse/s);
  assert.match(styles, /\.receiving-report-page-item\.has-issue\s*\{[^}]*border-color:\s*#f2b8b5/s);
  assert.match(styles, /\.receiving-report-discrepancy\s*\{[^}]*border-left:\s*3px solid #dc2626/s);
  assert.match(styles, /\.receiving-report-details-shell\s*\{[^}]*border:\s*1px solid #dde1e6[^}]*border-radius:\s*8px[^}]*box-shadow:\s*0 1px 3px/s);
  assert.match(styles, /\.receiving-report-details-topbar\s*\{[^}]*min-height:\s*58px[^}]*border-bottom:\s*1px solid #e6e9ee/s);
  assert.match(styles, /\.receiving-report-transfer-info-heading\s*\{[^}]*min-height:\s*42px[^}]*background:\s*#FFF1F3/s);
  assert.match(styles, /@media print/);
});
