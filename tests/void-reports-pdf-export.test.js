const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const report = fs.readFileSync(path.join(root, "assets/js/void-reports.js"), "utf8");

test("Voided items and sales export direct PDFs using all filtered pages", async function () {
  assert.match(report, /if \(format === "pdf"\) exportFilteredReport\(page, state, format\)/);
  assert.match(report, /download\(report\.filename \+ "\.pdf", voidMinimalPdf\(pages, pageWidth, pageHeight\), "application\/pdf"\)/);
  assert.match(report, /voidPdfCell\(commands, header, pdfColumns\[columnIndex\], pageHeight - 102, 10, "F2"\)/);
  assert.match(report, /"Page " \+ \(pageIndex \+ 1\) \+ " of " \+ rowPages\.length/);
  assert.doesNotMatch(report, /if \(format === "pdf"\) window\.print\(\)/);

  const start = report.indexOf("  async function fetchAllVoidedRows(");
  const end = report.indexOf("\n  function exportItemsExcel(", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const definition = report.slice(start, end).trim();
  for (const type of ["items", "sales"]) {
    const requests = [];
    const endpoint = type === "items" ? "getVoidedItemsReport" : "getVoidedSalesReport";
    const api = {
      [endpoint]: async function (params) {
        requests.push(Object.assign({}, params));
        return params.page === 1
          ? { rows: [{ id: 1 }], pagination: { totalPages: 2 } }
          : { rows: [{ id: 2 }], pagination: { totalPages: 2 } };
      }
    };
    const fetchAllRows = new Function(
      "config",
      "params",
      "window",
      definition + "\nreturn fetchAllVoidedRows;"
    )({ [type]: { endpoint: endpoint } }, function () {
      return { storeId: "4", startDate: "2026-11-01", page: 1, pageSize: 10 };
    }, { SakamotoApi: api });
    const rows = await fetchAllRows({}, { type: type });

    assert.deepEqual(rows, [{ id: 1 }, { id: 2 }]);
    assert.deepEqual(requests.map(function (request) {
      return [request.storeId, request.startDate, request.page, request.pageSize];
    }), [
      ["4", "2026-11-01", 1, 100],
      ["4", "2026-11-01", 2, 100]
    ]);
  }
});

test("Voided report PDFs wrap complete text fields without ellipses", function () {
  const start = report.indexOf("  function voidPdfWrap(");
  const end = report.indexOf("\n  function voidPdfCell(", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const definition = report.slice(start, end).trim();
  const wrap = new Function(definition + "\nreturn voidPdfWrap;")();
  const text = "Long Product Name From Downtown Branch";
  const lines = wrap(text, { width: 110 }, 10);

  assert.ok(lines.length > 1);
  assert.equal(lines.join(" "), text);
  assert.ok(lines.every(function (line) { return !line.includes("..."); }));
});

test("Voided Sales PDF separates the final amount from the authorized-by text", function () {
  const start = report.indexOf("  function voidPdfCell(");
  const end = report.indexOf("\n  function voidMinimalPdf(", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const helpers = new Function(
    report.slice(start, end) + "\nreturn { voidPdfCell, voidPdfText, voidPdfEscape };"
  )();
  const commands = [];
  helpers.voidPdfCell(commands, "PHP 40.00", { x: 100, width: 100, padding: 8, align: "right" }, 100, 10, "F1");
  helpers.voidPdfCell(commands, "Aries Arieta", { x: 200, width: 160, padding: 8, align: "left" }, 100, 10, "F1");
  const amountX = Number(commands[0].match(/Tf ([\d.]+) 100 Td/)[1]);
  const authorizedByX = Number(commands[1].match(/Tf ([\d.]+) 100 Td/)[1]);

  assert.match(report, /padding: 8,\s*align: column\[0\] === "totalAmountVoided"/);
  assert.ok(authorizedByX - (amountX + "PHP 40.00".length * 10 * 0.48) >= 15);
});

test("Voided report PDF serializer creates a valid paginated PDF", function () {
  const start = report.indexOf("  function voidMinimalPdf(");
  const end = report.indexOf("\n  function exportRowsForRows(", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const definition = report.slice(start, end).trim();
  const createPdf = new Function(definition + "\nreturn voidMinimalPdf;")();
  const pdf = createPdf([
    "(Voided Items) Tj\n(Page 1 of 2) Tj",
    "(Voided Sales) Tj\n(Page 2 of 2) Tj"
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

test("Owner and Manager void report pages load the direct PDF script revision", function () {
  for (const relativePath of [
    "views/owner/reports/voided-items.html",
    "views/manager/reports/Voided-items.html",
    "views/owner/reports/voided-sales.html",
    "views/manager/reports/Voided-sales.html"
  ]) {
    const page = fs.readFileSync(path.join(root, relativePath), "utf8");
    assert.match(page, /pdf-direct-download=20261129-1/);
  }
});
