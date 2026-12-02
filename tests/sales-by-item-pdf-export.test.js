const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const report = fs.readFileSync(path.join(root, "assets/js/sales-by-item-report.js"), "utf8");

test("Sales by Item PDF uses a direct download with all report rows and selected fields", function () {
  assert.match(report, /if \(event\.target\.value === "pdf"\) exportPdf\(page\)/);
  assert.match(report, /const selected = selectedColumns\(page\)/);
  assert.match(report, /const bodyRows = \(page\._itemSalesRows \|\| \[\]\)\.map/);
  assert.match(report, /"Sales by Item"/);
  assert.match(report, /"Page " \+ \(pageIndex \+ 1\) \+ " of " \+ totalPages/);
  assert.match(report, /pdfColumns\[columnIndex\], pageHeight - 102, 10, "F2"/);
  assert.match(report, /pdfColumns\[columnIndex\], y, 10, "F1"/);
  assert.match(report, /item: 3\.2/);
  assert.match(report, /itemPdfWrap\(row\[itemColumnIndex\] \|\| "", pdfColumns\[itemColumnIndex\], 10\)/);
  assert.match(report, /if \(columnIndex === itemColumnIndex\) \{\s*layout\.itemLines\.forEach/);
  assert.match(report, /download\("sales-by-item\.pdf", itemSalesMinimalPdf\(pages, pageWidth, pageHeight\), "application\/pdf"\)/);
  assert.doesNotMatch(report, /printWindow\.print\(\)/);
});

test("Sales by Item PDF wraps full item names without ellipses", function () {
  const start = report.indexOf("  function itemPdfWrap(");
  const end = report.indexOf("\n  function itemPdfCell(", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const definition = report.slice(start, end).trim();
  const wrap = new Function(definition + "\nreturn itemPdfWrap;")();
  const itemName = "Premium Cotton Towel Large Pack";
  const lines = wrap(itemName, { width: 52 }, 10);

  assert.ok(lines.length > 1);
  assert.equal(lines.join(" "), itemName);
  assert.ok(lines.every(function (line) { return !line.includes("..."); }));
  const longWord = "ExtraordinarilyLongProductName";
  assert.equal(wrap(longWord, { width: 52 }, 10).join(""), longWord);
});

test("Sales by Item PDF serializer creates a valid paginated PDF", function () {
  const start = report.indexOf("  function itemSalesMinimalPdf(");
  const end = report.indexOf("\n  function download(", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const definition = report.slice(start, end).trim();
  const createPdf = new Function(definition + "\nreturn itemSalesMinimalPdf;")();
  const pdf = createPdf([
    "(Sales by Item) Tj\n(Page 1 of 2) Tj\n(Item name) Tj",
    "(Sales by Item) Tj\n(Page 2 of 2) Tj\n(Second page item) Tj"
  ], 1191, 842);

  assert.ok(pdf.startsWith("%PDF-1.4\n"));
  assert.ok(pdf.endsWith("%%EOF"));
  assert.match(pdf, /\/Count 2/);
  assert.match(pdf, /\(Page 1 of 2\) Tj/);
  assert.match(pdf, /\(Page 2 of 2\) Tj/);

  const xrefOffset = Number(pdf.match(/startxref\n(\d+)/)[1]);
  assert.equal(pdf.slice(xrefOffset, xrefOffset + 4), "xref");
  const xref = pdf.slice(xrefOffset).split("\n");
  const objectOffsets = xref.slice(3, 3 + Number(xref[1].split(" ")[1]) - 1);
  objectOffsets.forEach(function (entry, index) {
    const objectOffset = Number(entry.slice(0, 10));
    assert.ok(pdf.slice(objectOffset).startsWith((index + 1) + " 0 obj\n"));
  });
});

test("Sales by Item pages load the direct-download script revision", function () {
  for (const relativePath of [
    "views/manager/reports/Sale-by-item.html",
    "views/owner/reports/sales-by-item.html"
  ]) {
    const page = fs.readFileSync(path.join(root, relativePath), "utf8");
    assert.match(page, /pdf-direct-download=20261128-1&pdf-item-wrap=20261129-1/);
  }
});
