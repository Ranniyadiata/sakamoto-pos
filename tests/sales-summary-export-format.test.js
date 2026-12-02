const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const report = fs.readFileSync(path.join(root, "assets/js/sales-summary-report.js"), "utf8");

function createExportHarness() {
  const window = {
    location: { pathname: "/views/owner/reports/sales-summary.html" },
    SakamotoReportDateRangePicker: {
      formatDate: function () { return "12/2/2026"; }
    },
    captureDownload: function (name, content, type) {
      window.download = { name, content, type };
    }
  };
  const document = {
    readyState: "loading",
    addEventListener: function () {}
  };
  const instrumented = report
    .replace("  function exportExcel(page, state) {", "  window.exportExcelForTest = exportExcel;\n  function exportExcel(page, state) {")
    .replace('download("sales-summary.xlsx", createStoredZip(files), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");',
      'window.captureDownload("sales-summary.xlsx", createStoredZip(files), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");');
  vm.runInNewContext(instrumented, { window, document, TextEncoder });
  return window;
}

function allColumnsPage() {
  return {
    querySelectorAll: function () {
      return [
        "grossSales", "refunds", "discounts", "netSales", "costOfGoods",
        "grossProfit", "margin", "taxes"
      ].map(function (columnToggle) {
        return { dataset: { columnToggle } };
      });
    }
  };
}

function readStoredZip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const files = {};
  let offset = 0;
  while (offset + 4 <= bytes.length && view.getUint32(offset, true) === 0x04034b50) {
    const compressedSize = view.getUint32(offset + 18, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    const nameStart = offset + 30;
    const contentStart = nameStart + nameLength + extraLength;
    const name = Buffer.from(bytes.slice(nameStart, nameStart + nameLength)).toString("utf8");
    files[name] = Buffer.from(bytes.slice(contentStart, contentStart + compressedSize)).toString("utf8");
    offset = contentStart + compressedSize;
  }
  assert.equal(view.getUint32(offset, true), 0x02014b50);
  assert.equal(view.getUint32(bytes.length - 22, true), 0x06054b50);
  return files;
}

const rows = [{
  date: "2026-12-02",
  grossSales: 3552,
  refunds: 0,
  discounts: 5,
  netSales: 3547,
  costOfGoods: 1638,
  grossProfit: 1909,
  margin: 53.82,
  taxes: 380.06
}];

test("Sales Summary export dropdown does not offer CSV", function () {
  const selectStart = report.indexOf('<select class="export-select" data-export');
  const selectEnd = report.indexOf("</select>", selectStart);
  const selectMarkup = report.slice(selectStart, selectEnd);

  assert.notEqual(selectStart, -1);
  assert.match(selectMarkup, /<option value="excel">Excel \(\.xlsx\)<\/option>[\s\S]*<option value="pdf">PDF<\/option>/);
  assert.doesNotMatch(selectMarkup, /csv/i);
  assert.doesNotMatch(report, /exportCsv|sales-summary\.csv|text\/csv/i);
});

test("Sales Summary Excel export gives columns readable widths and cell spacing", function () {
  const window = createExportHarness();
  window.exportExcelForTest(allColumnsPage(), { rows });
  const files = readStoredZip(window.download.content);
  const worksheet = files["xl/worksheets/sheet1.xml"];
  const styles = files["xl/styles.xml"];

  assert.equal(window.download.name, "sales-summary.xlsx");
  assert.equal(window.download.type, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  assert.match(worksheet, /<col min="1" max="1" width="16" customWidth="1"\/>/);
  assert.match(worksheet, /<c r="A2" s="1"><v>46358<\/v><\/c>/);
  assert.match(worksheet, /Gross Sales/);
  assert.match(worksheet, /<c r="H2" s="4"><v>0\.538200<\/v><\/c>/);
  assert.match(styles, /formatCode="dd-mmm-yyyy"/);
  assert.doesNotMatch(worksheet, /12\/2\/2026/);
});
