const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const report = fs.readFileSync(path.join(root, "assets/js/receipts-report.js"), "utf8");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("Receipts export dropdown sits between search and Displayed Fields with PDF only", function () {
  const searchPosition = report.indexOf('<input id="receipt-search"');
  const exportPosition = report.indexOf('<select class="export-select receipt-export-select" data-export');
  const fieldsPosition = report.indexOf('<div class="fields-wrapper">');
  const selectMarkup = report.slice(exportPosition, report.indexOf("</select>", exportPosition));

  assert.ok(searchPosition < exportPosition && exportPosition < fieldsPosition);
  assert.match(selectMarkup, /<option value="">Export<\/option>[\s\S]*<option value="pdf">PDF<\/option>/);
  assert.doesNotMatch(selectMarkup, /csv|excel|print/i);
});

test("Receipts export handles filtered report rows and empty PDF results", function () {
  assert.match(report, /page\.querySelector\("\[data-export\]"\)\.addEventListener\("change"/);
  assert.match(report, /if \(format === "pdf"\) exportPdf\(page, state\)/);
  assert.doesNotMatch(report, /csv|exportCsv|csvRow/i);
  assert.match(report, /if \(!bodyRows\.length\) \{\s*window\.SakamotoReportExportModal\.showNoRecords\(page, "receipts and refunds"\)/);
});

test("Receipts PDF downloads visible filtered columns as a paginated 10pt document", function () {
  assert.match(report, /const data = exportRows\(page, state\.filtered\)/);
  assert.match(report, /const selected = selectedColumns\(page\)/);
  assert.match(report, /receiptPdfCell\(commands, header, pdfColumns\[columnIndex\], pageHeight - 102, 10, "F2"\)/);
  assert.match(report, /receiptPdfText\(commands, line, x, y - lineIndex \* 12, 10, "F1"\)/);
  assert.match(report, /usedHeight \+= layout\.height;\s*receiptPdfLine\(commands, margin, pageHeight - 120 - usedHeight, pageWidth - margin, pageHeight - 120 - usedHeight, 0\.35\)/);
  assert.match(report, /"Page " \+ \(pageIndex \+ 1\) \+ " of " \+ rowPages\.length/);
  assert.match(report, /download\("receipts-report\.pdf", receiptsMinimalPdf\(pages, pageWidth, pageHeight\), "application\/pdf"\)/);
  assert.doesNotMatch(report, /if \(format === "pdf"\) window\.print\(\)/);
});

test("Receipts PDF wraps long values without truncation", function () {
  const start = report.indexOf("  function receiptPdfWrap(");
  const end = report.indexOf("\n  function receiptsMinimalPdf(", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const definitions = report.slice(start, end).trim();
  const wrap = new Function(definitions + "\nreturn receiptPdfWrap;")();
  const value = "Customer Reference Number ReferenceCode1234567";
  const lines = wrap(value, { width: 110 }, 10);

  assert.ok(lines.length > 1);
  assert.equal(lines.join(" "), value);
});

test("Receipts PDF keeps discount text on one line when it fits the widened column", function () {
  const start = report.indexOf("  function receiptPdfWrap(");
  const end = report.indexOf("\n  function receiptPdfCell(", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const definition = report.slice(start, end).trim();
  const wrap = new Function("receiptPdfSafe", definition + "\nreturn receiptPdfWrap;")(function (value) {
    return String(value == null ? "" : value);
  });
  const weights = [1.5, 1.3, 1.2, 1.2, 0.9, 1.1, 1.3, 1.5, 1];
  const discountWidth = 1131 * 1.5 / weights.reduce(function (total, weight) {
    return total + weight;
  }, 0);

  assert.match(report, /discount: 1\.5,/);
  assert.deepEqual(wrap("PHP 5.00 (testing4 manager)", { width: discountWidth }, 10), [
    "PHP 5.00 (testing4 manager)"
  ]);
});

test("Receipts PDF serializer produces a valid paginated PDF", function () {
  const start = report.indexOf("  function receiptsMinimalPdf(");
  const end = report.indexOf("\n  function download(", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const definition = report.slice(start, end).trim();
  const createPdf = new Function(definition + "\nreturn receiptsMinimalPdf;")();
  const pdf = createPdf(["(Receipts) Tj", "(Receipts) Tj"], 1191, 842);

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

test("Owner and Manager Receipts pages load the PDF-only export revision", function () {
  for (const relativePath of [
    "views/owner/reports/receipts.html",
    "views/manager/reports/Receipts.html"
  ]) {
    assert.match(read(relativePath), /pdf-export-no-csv=20261203-1/);
  }
});
