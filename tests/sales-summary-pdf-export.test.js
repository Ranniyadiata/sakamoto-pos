const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const report = fs.readFileSync(path.join(root, "assets/js/sales-summary-report.js"), "utf8");

test("Sales Summary PDF export downloads a generated PDF instead of opening print", () => {
  assert.match(report, /if \(format === "pdf"\) exportPdf\(page, state\)/);
  assert.doesNotMatch(report, /if \(format === "pdf"\) window\.print\(\)/);
  assert.match(report, /download\("sales-summary\.pdf", summaryMinimalPdf\(pages, pageWidth, pageHeight\), "application\/pdf"\)/);
});

test("Sales Summary PDF contains all filtered rows, displayed columns, and paginates", () => {
  assert.match(report, /const data = exportData\(page, state\);[\s\S]*?const selected = visibleColumns\(page\)/);
  assert.match(report, /const bodyRows = data\.slice\(1\);[\s\S]*?const totalPages = Math\.max\(1, Math\.ceil\(bodyRows\.length \/ rowsPerPage\)\)/);
  assert.match(report, /const pageRows = bodyRows\.slice\(pageIndex \* rowsPerPage, \(pageIndex \+ 1\) \* rowsPerPage\)/);
  assert.match(report, /const dateRange = page\.querySelector\("\[data-date-label\]"\)\.textContent/);
});

test("Sales Summary PDF serializer produces a valid multi-page PDF", () => {
  const start = report.indexOf("  function summaryMinimalPdf(");
  const end = report.indexOf("\n  function populateFilters(", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const definition = report.slice(start, end).trim();
  const createPdf = new Function(definition + "\nreturn summaryMinimalPdf;")();
  const pdf = createPdf(["(page one)", "(page two)"], 792, 612);

  assert.ok(pdf.startsWith("%PDF-1.4\n"));
  assert.ok(pdf.endsWith("%%EOF"));
  assert.match(pdf, /\/Count 2/);

  const xrefOffset = Number(pdf.match(/startxref\n(\d+)/)[1]);
  assert.equal(pdf.slice(xrefOffset, xrefOffset + 4), "xref");
  const xref = pdf.slice(xrefOffset).split("\n");
  const objectOffsets = xref.slice(3, 3 + Number(xref[1].split(" ")[1]) - 1);
  objectOffsets.forEach(function (entry, index) {
    const objectOffset = Number(entry.slice(0, 10));
    assert.ok(pdf.slice(objectOffset).startsWith((index + 1) + " 0 obj\n"));
  });
});

test("Owner and Manager Sales Summary pages load the direct-download script revision", () => {
  for (const relativePath of [
    "views/owner/reports/sales-summary.html",
    "views/manager/reports/Sales-summary.html"
  ]) {
    const page = fs.readFileSync(path.join(root, relativePath), "utf8");
    assert.match(page, /pdf-direct-download=20261124-1/);
  }
});
