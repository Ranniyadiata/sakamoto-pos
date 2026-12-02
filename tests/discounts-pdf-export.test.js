const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const report = fs.readFileSync(path.join(root, "assets/js/discounts-report.js"), "utf8");

test("Discounts PDF downloads all filtered rows with 10pt table text", function () {
  assert.match(report, /if \(event\.target\.value === "pdf"\) exportPdf\(page, state\)/);
  assert.match(report, /const data = exportRows\(state\)/);
  assert.match(report, /download\("discounts-report\.pdf", discountsMinimalPdf\(pages, pageWidth, pageHeight\), "application\/pdf"\)/);
  assert.match(report, /discountPdfCell\(commands, header, pdfColumns\[columnIndex\], pageHeight - 102, 10, "F2"\)/);
  assert.match(report, /"Page " \+ \(pageIndex \+ 1\) \+ " of " \+ rowPages\.length/);
  assert.doesNotMatch(report, /if \(event\.target\.value === "pdf"\) window\.print\(\)/);
});

test("Discounts PDF wraps full text fields without ellipses", function () {
  const start = report.indexOf("  function discountPdfWrap(");
  const end = report.indexOf("\n  function discountPdfCell(", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const definition = report.slice(start, end).trim();
  const wrap = new Function(definition + "\nreturn discountPdfWrap;")();
  const text = "Employee Appreciation Seasonal Discount";
  const lines = wrap(text, { width: 120 }, 10);

  assert.ok(lines.length > 1);
  assert.equal(lines.join(" "), text);
  assert.ok(lines.every(function (line) { return !line.includes("..."); }));
});

test("Discounts PDF adds space between adjacent amount and cashier cells", function () {
  const start = report.indexOf("  function discountPdfCell(");
  const end = report.indexOf("\n  function discountsMinimalPdf(", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const helpers = new Function(
    report.slice(start, end) + "\nreturn { discountPdfCell, discountPdfText, discountPdfEscape };"
  )();
  const commands = [];
  helpers.discountPdfCell(commands, "5.00", { x: 100, width: 100, padding: 8, align: "right" }, 100, 10, "F1");
  helpers.discountPdfCell(commands, "Applied by Ciri Diata", { x: 200, width: 200, padding: 8, align: "left" }, 100, 10, "F1");
  const amountX = Number(commands[0].match(/Tf ([\d.]+) 100 Td/)[1]);
  const cashierX = Number(commands[1].match(/Tf ([\d.]+) 100 Td/)[1]);

  assert.ok(cashierX - (amountX + "5.00".length * 10 * 0.48) >= 15);
});

test("Discounts PDF serializer creates a valid paginated PDF", function () {
  const start = report.indexOf("  function discountsMinimalPdf(");
  const end = report.indexOf("\n  function download(", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const definition = report.slice(start, end).trim();
  const createPdf = new Function(definition + "\nreturn discountsMinimalPdf;")();
  const pdf = createPdf([
    "(Discounts) Tj\n(Page 1 of 2) Tj",
    "(Discounts) Tj\n(Page 2 of 2) Tj"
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

test("Owner and Manager Discounts pages load the direct PDF download script revision", function () {
  for (const relativePath of [
    "views/owner/reports/discounts.html",
    "views/manager/reports/Discount.html"
  ]) {
    const page = fs.readFileSync(path.join(root, relativePath), "utf8");
    assert.match(page, /pdf-direct-download=20261129-1/);
  }
});
