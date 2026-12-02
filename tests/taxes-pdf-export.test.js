const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const report = fs.readFileSync(path.join(root, "assets/js/taxes-report.js"), "utf8");

test("Taxes PDF uses a direct download and fetches every matching page", async function () {
  assert.match(report, /if \(event\.target\.value === "pdf"\) exportPdf\(page\)/);
  assert.match(report, /download\("taxes-report\.pdf", taxesMinimalPdf\(pages, pageWidth, pageHeight\), "application\/pdf"\)/);
  assert.match(report, /taxPdfCell\(commands, header, pdfColumns\[columnIndex\], pageHeight - 102, 10, "F2"\)/);
  assert.match(report, /"Page " \+ \(pageIndex \+ 1\) \+ " of " \+ rowPages\.length/);
  assert.doesNotMatch(report, /if \(event\.target\.value === "pdf"\) window\.print\(\)/);

  const start = report.indexOf("  async function fetchAllTaxRows(");
  const end = report.indexOf("\n  async function exportPdf(", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const definition = report.slice(start, end).trim();
  const requests = [];
  const apiWindow = {
    SakamotoReportFilters: { fromPage: function () { return { storeId: "4", startDate: "2026-11-01" }; } },
    SakamotoApi: {
      getTaxesReport: async function (params) {
        requests.push(params);
        return params.page === 1
          ? { rows: [{ date: "Nov 1" }], pagination: { totalPages: 2 } }
          : { rows: [{ date: "Nov 2" }], pagination: { totalPages: 2 } };
      }
    }
  };
  const fetchAllTaxRows = new Function("window", definition + "\nreturn fetchAllTaxRows;")(apiWindow);
  const page = { querySelector: function () { return { value: "VAT" }; } };
  const rows = await fetchAllTaxRows(page);

  assert.deepEqual(rows, [{ date: "Nov 1" }, { date: "Nov 2" }]);
  assert.deepEqual(requests.map(function (request) {
    return [request.storeId, request.startDate, request.search, request.page, request.pageSize];
  }), [
    ["4", "2026-11-01", "VAT", 1, 100],
    ["4", "2026-11-01", "VAT", 2, 100]
  ]);
});

test("Taxes PDF wraps full text fields without ellipses", function () {
  const start = report.indexOf("  function taxPdfWrap(");
  const end = report.indexOf("\n  function taxPdfCell(", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const definition = report.slice(start, end).trim();
  const wrap = new Function(definition + "\nreturn taxPdfWrap;")();
  const text = "Downtown Branch Non VAT Sales Report";
  const lines = wrap(text, { width: 110 }, 10);

  assert.ok(lines.length > 1);
  assert.equal(lines.join(" "), text);
  assert.ok(lines.every(function (line) { return !line.includes("..."); }));
});

test("Taxes PDF serializer creates a valid paginated PDF", function () {
  const start = report.indexOf("  function taxesMinimalPdf(");
  const end = report.indexOf("\n  function download(", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const definition = report.slice(start, end).trim();
  const createPdf = new Function(definition + "\nreturn taxesMinimalPdf;")();
  const pdf = createPdf([
    "(Taxes) Tj\n(Page 1 of 2) Tj",
    "(Taxes) Tj\n(Page 2 of 2) Tj"
  ], 1191, 842);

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
