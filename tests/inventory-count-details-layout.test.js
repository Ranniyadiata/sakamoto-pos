const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");

const root = path.resolve(__dirname, "..");

function extractFunction(source, name) {
  const start = source.indexOf("function " + name + "(");
  assert.notEqual(start, -1, name + " should exist");
  const openBrace = source.indexOf("{", start);
  let depth = 0;
  for (let index = openBrace; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    if (source[index] === "}" && --depth === 0) return source.slice(start, index + 1);
  }
  assert.fail(name + " should have a complete function body");
}

test("owner inventory count details hides the notification bell and profile control", () => {
  const ownerNav = fs.readFileSync(
    path.join(root, "views/owner/assets/owner-nav.js"),
    "utf8"
  );
  const detailsPage = fs.readFileSync(
    path.join(root, "views/owner/inventory/inventory-count-details.html"),
    "utf8"
  );

  assert.match(
    ownerNav,
    /hideUserProfilePaths:[\s\S]*"inventory\/inventory-count-details\.html"/
  );
  assert.match(
    detailsPage,
    /owner-nav\.js/
  );
});

test("owner inventory count details fills the padded workspace without capping or shifting the card", () => {
  const detailsPage = fs.readFileSync(
    path.join(root, "views/owner/inventory/inventory-count-details.html"),
    "utf8"
  );
  const workspaceStyles = fs.readFileSync(
    path.join(root, "assets/css/role-workspace.css"),
    "utf8"
  );

  assert.match(detailsPage, /\.details-page\s*\{[^}]*width:\s*100%;[^}]*max-width:\s*100%;[^}]*min-width:\s*0;/s);
  assert.doesNotMatch(detailsPage, /\.details-page\s*\{[^}]*max-width:\s*1040px/s);
  assert.match(workspaceStyles, /\.owner-page\s*\{[^}]*padding:\s*24px;[^}]*min-width:\s*0;/s);
});

test("owner inventory count details restores workspace top spacing without moving the sidebar", () => {
  const detailsPage = fs.readFileSync(
    path.join(root, "views/owner/inventory/inventory-count-details.html"),
    "utf8"
  );

  assert.match(detailsPage, /\.owner-layout > \.owner-main > \.owner-page:has\(\.details-page\)\s*\{[^}]*padding-top:\s*24px\s*!important;/s);
  assert.match(detailsPage, /@media \(max-width:\s*1024px\)\s*\{[\s\S]*?\.owner-layout > \.owner-main > \.owner-page:has\(\.details-page\)\s*\{[^}]*padding-top:\s*24px\s*!important;/);
  assert.match(detailsPage, /@media \(max-width:\s*420px\)\s*\{[\s\S]*?\.owner-layout > \.owner-main > \.owner-page:has\(\.details-page\)\s*\{[^}]*padding-top:\s*20px\s*!important;/);
});

test("manager inventory count details uses matching responsive top spacing", () => {
  const detailsPage = fs.readFileSync(
    path.join(root, "views/manager/inventory-management/inventory-count-details.html"),
    "utf8"
  );

  assert.match(detailsPage, /\.manager-layout > \.manager-main > \.manager-page:has\(\.details-page\)\s*\{[^}]*padding-top:\s*24px\s*!important;/s);
  assert.match(detailsPage, /@media \(max-width:\s*1024px\)\s*\{[\s\S]*?\.manager-layout > \.manager-main > \.manager-page:has\(\.details-page\)\s*\{[^}]*padding-top:\s*24px\s*!important;/);
  assert.match(detailsPage, /@media \(max-width:\s*420px\)\s*\{[\s\S]*?\.manager-layout > \.manager-main > \.manager-page:has\(\.details-page\)\s*\{[^}]*padding-top:\s*20px\s*!important;/);
});

test("owner and manager inventory count PDFs leave uncounted result cells blank", () => {
  const detailPages = [
    fs.readFileSync(
      path.join(root, "views/owner/inventory/inventory-count-details.html"),
      "utf8"
    ),
    fs.readFileSync(
      path.join(root, "views/manager/inventory-management/inventory-count-details.html"),
      "utf8"
    )
  ];

  for (const page of detailPages) {
    const exportPdfStart = page.indexOf("function exportPdf()");
    const exportPdfEnd = page.indexOf("\n      function downloadFile", exportPdfStart);
    const exportPdf = page.slice(exportPdfStart, exportPdfEnd);
    const pdfColumns = exportPdf.match(/const columns = \[([\s\S]*?)\n        \];/);

    assert.notEqual(exportPdfStart, -1);
    assert.notEqual(exportPdfEnd, -1);
    assert.ok(pdfColumns);
    assert.match(pdfColumns[1], /label: "Item"/);
    assert.match(pdfColumns[1], /label: isCompleted \? "Previous Stock" : "Current Stock"/);
    assert.match(pdfColumns[1], /label: isCompleted \? "Current Stock" : "Adjustment Stock"/);
    assert.match(pdfColumns[1], /label: "Reason"/);
    assert.match(exportPdf, /const isCounted = item\.isCounted !== false/);
    assert.match(exportPdf, /formatNumber\(item\.liveStock \?\? item\.expectedStock \?\? 0\), columns\[1\]/);
    assert.match(exportPdf, /isCounted \? formatNumber\(item\.counted \|\| 0\) : ""/);
    assert.match(exportPdf, /pdfCell\(commands, reasonSummary, columns\[3\]/);
    assert.doesNotMatch(exportPdf, /Stock Change|Stock Value Change/);
    assert.doesNotMatch(exportPdf, /Not counted/);
    assert.match(page, /data-stock-baseline-label/);
    assert.match(page, /data-stock-result-label/);
    assert.match(page, /<th data-stock-baseline-label>Current Stock<\/th>/);
    assert.match(page, /isCompleted \? "Previous Stock" : "Current Stock"/);
    assert.match(page, /isCompleted \? "Current Stock" : "Adjustment Stock"/);
  }
});

test("owner and manager count details keep rendering selectors in sync with their markup", () => {
  const detailPages = [
    fs.readFileSync(
      path.join(root, "views/owner/inventory/inventory-count-details.html"),
      "utf8"
    ),
    fs.readFileSync(
      path.join(root, "views/manager/inventory-management/inventory-count-details.html"),
      "utf8"
    )
  ];
  const requiredSelectors = [
    "[data-count-number]",
    "[data-count-status]",
    "[data-count-created]",
    "[data-count-by]",
    "[data-count-store]",
    "[data-count-address]",
    "[data-count-notes]",
    "[data-page-error]"
  ];

  for (const page of detailPages) {
    const templateStart = page.indexOf("page.innerHTML = `");
    const templateEnd = page.indexOf("`;", templateStart);
    assert.notEqual(templateStart, -1);
    assert.notEqual(templateEnd, -1);
    const markup = page.slice(templateStart, templateEnd);

    for (const selector of requiredSelectors) {
      const attributeName = selector.slice(1, -1);
      assert.ok(markup.includes(attributeName), `Missing page markup for ${selector}`);
    }
    assert.match(page, /function requireInventoryCount\(result\)/);
    assert.match(page, /The inventory count response did not include count details/);
    assert.match(page, /function renderError\(message\)/);
    assert.match(page, /Unable to refresh inventory count:/);
    assert.match(page, /function renderSummaryRows\(rows\)/);
    assert.match(page, /tbody\.innerHTML = rows\.map/);
    assert.doesNotMatch(page, /querySelector\("\[data-(?:stock-added|stock-removed|net-stock-change|net-stock-value-change)\]"\)\.textContent/);
    const renderErrorStart = page.indexOf("function renderError(message)");
    const renderErrorEnd = page.indexOf("function setSummaryValues(value)", renderErrorStart);
    const renderError = page.slice(renderErrorStart, renderErrorEnd);
    assert.doesNotMatch(renderError, /notes:\s*message|itemsBody\.innerHTML/);
    assert.match(page, /Loading inventory count\.\.\./);
    assert.match(page, /createdBy:\s*"-"/);
    assert.doesNotMatch(page, /catch \(error\) \{\s*\}/);
  }
});

test("owner and manager inventory total summaries retain horizontal table rows on mobile", () => {
  const detailPages = [
    fs.readFileSync(
      path.join(root, "views/owner/inventory/inventory-count-details.html"),
      "utf8"
    ),
    fs.readFileSync(
      path.join(root, "views/manager/inventory-management/inventory-count-details.html"),
      "utf8"
    )
  ];

  for (const page of detailPages) {
    assert.match(page, /<table class="stock-change-summary-table keep-table">/);
    assert.match(page, /<thead>[\s\S]*?<th scope="col">Summary<\/th><th scope="col">Result<\/th>/);
    assert.match(page, /<tr><th scope="row">Total Stock Added<\/th><td data-stock-added>/);
    assert.match(page, /<tr><th scope="row">Net Stock Value Change<\/th><td data-net-stock-value-change>/);
    const templateStart = page.indexOf("page.innerHTML = `");
    const templateEnd = page.indexOf("`;", templateStart);
    const markup = page.slice(templateStart, templateEnd);
    const paginationIndex = markup.indexOf('<div class="table-pagination table-footer inventory-count-pagination" data-items-pagination>');
    const calculationIndex = markup.indexOf('<div class="stock-change-calculation" data-stock-calculation');
    const pageErrorIndex = markup.indexOf('<p class="count-page-error" data-page-error');
    const detailsCardEndIndex = markup.indexOf("</section>", pageErrorIndex);
    const summaryEndIndex = markup.indexOf("</section>", markup.indexOf('<section class="stock-change-summary"'));
    assert.ok(paginationIndex >= 0);
    assert.ok(calculationIndex > paginationIndex);
    assert.ok(pageErrorIndex >= 0);
    assert.ok(detailsCardEndIndex < calculationIndex);
    assert.ok(summaryEndIndex < calculationIndex);
    assert.match(page, /\.details-page\s*\{[^}]*gap:\s*16px;/s);
    assert.match(page, /\.stock-change-calculation\s*\{[^}]*margin:\s*0;[^}]*border:\s*1px solid #f5d6a5;[^}]*background:\s*#fff8eb;/s);
  }
});

test("owner and manager details show the arithmetic behind stock totals", () => {
  const detailPages = [
    fs.readFileSync(
      path.join(root, "views/owner/inventory/inventory-count-details.html"),
      "utf8"
    ),
    fs.readFileSync(
      path.join(root, "views/manager/inventory-management/inventory-count-details.html"),
      "utf8"
    )
  ];

  for (const page of detailPages) {
    const target = { innerHTML: "" };
    const renderCalculation = new Function(
      "count",
      "page",
      "formatNumber",
      "formatMoney",
      "formatVariance",
      "escapeHtml",
      extractFunction(page, "renderStockCalculation") + "; return renderStockCalculation;"
    )(
      {
        status: "Completed",
        items: [
          { name: "Product A", liveStock: 5, counted: 15, unitCost: 2, isCounted: true },
          { name: "Product B", liveStock: 20, counted: 10, unitCost: 2, isCounted: true }
        ]
      },
      { querySelector: () => target },
      (value) => Number(value).toLocaleString("en-US"),
      (value) => (Number(value) < 0 ? "-PHP " : "PHP ") + Math.abs(Number(value)).toFixed(2),
      (value) => (value > 0 ? "+" : "") + Number(value).toLocaleString("en-US") + " pcs",
      (value) => String(value)
    );

    renderCalculation(10, 10, 0, 0, 0);

    assert.match(target.innerHTML, /10 pcs added − 10 pcs removed = 0 pcs/);
    assert.match(target.innerHTML, /Current Stock 15 − Previous Stock 5\) pcs × PHP 2\.00 cost = PHP 20\.00/);
    assert.match(target.innerHTML, /Current Stock 10 − Previous Stock 20\) pcs × PHP 2\.00 cost = -PHP 20\.00/);
    assert.match(target.innerHTML, /Current Stock − Previous Stock/);
    assert.match(target.innerHTML, /Total value change: PHP 0\.00/);
  }
});

test("owner and manager count detail actions stay on one row on mobile", () => {
  const detailPages = [
    fs.readFileSync(
      path.join(root, "views/owner/inventory/inventory-count-details.html"),
      "utf8"
    ),
    fs.readFileSync(
      path.join(root, "views/manager/inventory-management/inventory-count-details.html"),
      "utf8"
    )
  ];

  for (const page of detailPages) {
    assert.match(page, /@media \(max-width:\s*760px\)[\s\S]*?\.details-topbar \.details-actions\s*\{[^}]*display:\s*grid;[^}]*grid-template-columns:\s*minmax\(0, 1\.2fr\) minmax\(0, 0\.7fr\) minmax\(0, 0\.8fr\);/s);
    assert.match(page, /@media \(max-width:\s*760px\)[\s\S]*?\.details-actions > \.action-button,\s*\.details-actions > \.more-wrapper\s*\{[^}]*width:\s*100%;[^}]*min-width:\s*0;/s);
    assert.match(page, /class="action-button count-stock-button"/);
    assert.match(page, /class="action-button edit-button"/);
    assert.match(page, /class="more-button"/);
  }
});

test("owner and manager inventory total summaries have no vertical column divider at any size", () => {
  const detailPages = [
    fs.readFileSync(
      path.join(root, "views/owner/inventory/inventory-count-details.html"),
      "utf8"
    ),
    fs.readFileSync(
      path.join(root, "views/manager/inventory-management/inventory-count-details.html"),
      "utf8"
    )
  ];

  for (const page of detailPages) {
    assert.match(page, /\.stock-change-summary-table th:first-child,\s*\.stock-change-summary-table td:first-child\s*\{[^}]*border-right:\s*0 !important;/s);
    assert.match(page, /\.stock-change-summary-table th:last-child,\s*\.stock-change-summary-table td:last-child\s*\{[^}]*border-left:\s*0 !important;/s);
  }
});

test("owner and manager inventory summary Result heading aligns right with its values", () => {
  const detailPages = [
    fs.readFileSync(
      path.join(root, "views/owner/inventory/inventory-count-details.html"),
      "utf8"
    ),
    fs.readFileSync(
      path.join(root, "views/manager/inventory-management/inventory-count-details.html"),
      "utf8"
    )
  ];

  for (const [index, page] of detailPages.entries()) {
    const role = index === 0 ? "owner" : "manager";
    assert.match(
      page,
      new RegExp("\\." + role + "-page \\.details-page \\.stock-change-summary table\\.stock-change-summary-table thead th:last-child\\s*\\{[^}]*text-align:\\s*right;", "s")
    );
  }
});

test("summary renderer replaces a stale no-record row instead of assigning through missing cells", () => {
  const detailPages = [
    fs.readFileSync(
      path.join(root, "views/owner/inventory/inventory-count-details.html"),
      "utf8"
    ),
    fs.readFileSync(
      path.join(root, "views/manager/inventory-management/inventory-count-details.html"),
      "utf8"
    )
  ];
  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);

  for (const pageSource of detailPages) {
    const functionStart = pageSource.indexOf("function renderSummaryRows(rows)");
    const functionEnd = pageSource.indexOf("\n      function ", functionStart + 1);
    assert.notEqual(functionStart, -1);
    assert.notEqual(functionEnd, -1);
    const rendererSource = pageSource.slice(functionStart, functionEnd);
    const rowBody = { innerHTML: '<tr><td colspan="2">No records yet</td></tr>' };
    const table = {
      querySelector(selector) {
        return selector === "tbody" ? rowBody : null;
      }
    };
    const page = {
      querySelector(selector) {
        return selector === ".stock-change-summary-table" ? table : null;
      }
    };
    const errors = [];
    const renderSummaryRows = new Function(
      "page",
      "showPageError",
      "escapeHtml",
      rendererSource + "\nreturn renderSummaryRows;"
    )(page, message => errors.push(message), escapeHtml);

    renderSummaryRows([
      ["Total Stock Added", "0 pcs", "data-stock-added"],
      ["Net Stock Change", "+2 pcs", "data-net-stock-change", true]
    ]);

    assert.doesNotMatch(rowBody.innerHTML, /No records yet/);
    assert.match(rowBody.innerHTML, /data-stock-added/);
    assert.match(rowBody.innerHTML, /data-net-stock-change/);
    assert.match(rowBody.innerHTML, /class="net-stock-change-row"/);
    assert.deepEqual(errors, []);

    const missingBodyPage = {
      querySelector() {
        return { querySelector() { return null; } };
      }
    };
    const reportMissingBody = [];
    const renderWithMissingBody = new Function(
      "page",
      "showPageError",
      "escapeHtml",
      rendererSource + "\nreturn renderSummaryRows;"
    )(missingBodyPage, message => reportMissingBody.push(message), escapeHtml);
    renderWithMissingBody([]);
    assert.match(reportMissingBody[0], /table body is missing/);
  }
});
