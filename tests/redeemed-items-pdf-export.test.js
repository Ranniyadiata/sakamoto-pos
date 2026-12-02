const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const report = fs.readFileSync(path.join(root, "assets/js/redeemed-items-report.js"), "utf8");

test("Redeemed Items PDF downloads all filtered rows with visible fields", function () {
  assert.match(report, /if \(event\.target\.value === "pdf"\) exportPdf\(page, state\)/);
  assert.match(report, /const data = exportRows\(page, state\)/);
  assert.match(report, /download\("redeemed-items-report\.pdf", redeemedItemsMinimalPdf\(pages, pageWidth, pageHeight\), "application\/pdf"\)/);
  assert.match(report, /redeemedPdfCell\(commands, header, pdfColumns\[columnIndex\], pageHeight - 102, 10, "F2"\)/);
  assert.match(report, /redeemedPdfCell\(commands, value, pdfColumns\[columnIndex\], y, 10, "F1"\)/);
  assert.match(report, /"Page " \+ \(pageIndex \+ 1\) \+ " of " \+ rowPages\.length/);
  assert.doesNotMatch(report, /if \(event\.target\.value === "pdf"\) window\.print\(\)/);
});

test("Redeemed Items PDF wraps full text fields without ellipses", function () {
  const start = report.indexOf("  function redeemedPdfWrap(");
  const end = report.indexOf("\n  function redeemedPdfCell(", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const definition = report.slice(start, end).trim();
  const wrap = new Function(definition + "\nreturn redeemedPdfWrap;")();
  const text = "A very long redeemed reward item name";
  const lines = wrap(text, { width: 52 }, 10);

  assert.ok(lines.length > 1);
  assert.equal(lines.join(" "), text);
  assert.ok(lines.every(function (line) { return !line.includes("..."); }));
});

test("Redeemed Items PDF keeps adjacent column text separated", function () {
  const start = report.indexOf("  function redeemedPdfCell(");
  const end = report.indexOf("\n  function redeemedPdfText(", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const definition = report.slice(start, end).trim();
  const cell = new Function("redeemedPdfText", definition + "\nreturn redeemedPdfCell;")(function (commands, text, x) {
    commands.push({ text: text, x: x });
  });
  const commands = [];
  cell(commands, "15", { x: 100, width: 100, align: "right", padding: 6 }, 10, 10, "F1");
  cell(commands, "Redemption Date and Time", { x: 200, width: 200, align: "left", padding: 6 }, 10, 10, "F1");

  assert.ok(commands[0].x + "15".length * 10 * 0.48 < commands[1].x);
  assert.match(report, /points: 0\.9/);
  assert.match(report, /padding: 6/);
});

test("Redeemed Items PDF serializer creates a valid paginated PDF", function () {
  const start = report.indexOf("  function redeemedItemsMinimalPdf(");
  const end = report.indexOf("\n  function download(", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const definition = report.slice(start, end).trim();
  const createPdf = new Function(definition + "\nreturn redeemedItemsMinimalPdf;")();
  const pdf = createPdf([
    "(Redeemed Items) Tj\n(Page 1 of 2) Tj",
    "(Redeemed Items) Tj\n(Page 2 of 2) Tj"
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

test("Owner and Manager Redeemed Items load the direct PDF download script revision", function () {
  for (const relativePath of [
    "views/owner/reports/redeem-items.html",
    "views/manager/reports/Redeem-items.html"
  ]) {
    const page = fs.readFileSync(path.join(root, relativePath), "utf8");
    assert.match(page, /pdf-direct-download=20261129-1/);
    assert.match(page, /pdf-column-gutter=20261203-1/);
  }
});
