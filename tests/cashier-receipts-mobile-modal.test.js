const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { __test: receiptReportTest } = require("../backend/services/receiptReportService");

const root = path.resolve(__dirname, "..");
const page = fs.readFileSync(path.join(root, "views/cashier/receipts.html"), "utf8");
const script = fs.readFileSync(path.join(root, "views/cashier/assets/cashier-receipts.js"), "utf8");
const style = fs.readFileSync(path.join(root, "views/cashier/assets/cashier.css"), "utf8");

function renderReceiptDetails(receipt) {
  const functionNames = [
    "renderReceiptDetails",
    "receiptDetailSubtitle",
    "optionalDetailField",
    "optionalDetailFieldHtml",
    "detailField",
    "detailFieldHtml",
    "hasDetailValue",
    "displayValue",
    "detailCustomerName",
    "loyaltyStatus",
    "paymentMethod"
  ];
  const functions = functionNames.map(function (name) {
    const match = script.match(new RegExp("  function " + name + "\\([\\s\\S]*?\\n  \\}"));
    assert.ok(match, name + " should be defined");
    return match[0];
  }).join("\n");
  const body = { innerHTML: "" };
  const context = {
    document: {
      querySelector(selector) {
        return selector === "[data-receipt-detail-body]" ? body : null;
      }
    },
    DASH: "—",
    escapeHtml(value) { return String(value); },
    paymentStatus() { return ""; },
    receiptNumber(value) { return value.receiptNumber || ""; },
    formatDateTime(value) { return value || "—"; },
    statusBadge(value) { return String(value); },
    refundSummaryFields() { return ""; },
    receiptItemsTable() { return ""; },
    refundHistoryMarkup() { return ""; },
    reprintHistoryMarkup() { return ""; },
    renderReceiptDetailActions() {},
    setDetailFooterDisabled() {}
  };
  const render = vm.runInNewContext(functions + "\nrenderReceiptDetails;", context);
  render(receipt);
  return body.innerHTML;
}

test("cashier receipt modal preserves item tables on mobile", function () {
  assert.match(page, /cashier\.css\?v=receipt-offline-reference-1/);
  assert.match(page, /cashier-receipts\.js\?v=receipt-offline-reference-1/);
  assert.match(script, /class="receipt-detail-table keep-table"/);
  assert.match(script, /class="receipt-detail-table refund-items-table keep-table"/);
  assert.match(script, /cashier-refund-items-table keep-table/);
  assert.match(script, /<table class="keep-table">/);
  assert.match(style, /\.receipt-history-table \.receipt-temporary-ref \{\s*display: block/);
});

test("cashier offline receipt keeps the saved temporary reference in the table and modal", function () {
  const receipt = receiptReportTest.mapReceiptRow({
    id: 201,
    reference_number: "POS-261026-000201",
    client_transaction_id: "client-transaction-00000201",
    temporary_offline_reference: "OFF-261026-02F2A3U",
    status: "Completed",
    transaction_type: "sale",
    payment_method: "Cash",
    amount_received: 25,
    amount_paid: 25,
    total_amount: 25,
    created_at: "2026-10-26T10:00:00+08:00"
  }, {});
  const helperNames = ["receiptNumberCell", "receiptDetailSubtitle"];
  const helpers = helperNames.map(function (name) {
    const match = script.match(new RegExp("  function " + name + "\\([\\s\\S]*?\\n  \\}"));
    assert.ok(match, name + " should be defined");
    return match[0];
  }).join("\n");
  const renderHelpers = vm.runInNewContext(
    helpers + "\n({ receiptNumberCell, receiptDetailSubtitle });",
    {
      escapeHtml(value) { return String(value); },
      displayValue(value) { return value || "—"; },
      receiptNumber(value) { return value.receiptNumber; },
      formatDateTime(value) { return value; }
    }
  );
  const cell = renderHelpers.receiptNumberCell(receipt);
  const subtitle = renderHelpers.receiptDetailSubtitle(receipt);
  const modal = renderReceiptDetails(receipt);

  assert.equal(receipt.clientTransactionId, "client-transaction-00000201");
  assert.equal(receipt.temporaryOfflineReference, "OFF-261026-02F2A3U");
  assert.match(cell, /<strong>POS-261026-000201<\/strong>/);
  assert.match(cell, /Temporary Ref: OFF-261026-02F2A3U/);
  assert.equal(subtitle, "POS-261026-000201 · 2026-10-26T10:00:00+08:00\nTemporary Ref: OFF-261026-02F2A3U");
  assert.match(modal, /Receipt Number<\/span><strong>POS-261026-000201<\/strong>/);
});

test("cashier normal online receipt omits the temporary reference from table and modal", function () {
  const receipt = receiptReportTest.mapReceiptRow({
    id: 202,
    reference_number: "POS-261026-000202",
    client_transaction_id: null,
    temporary_offline_reference: null,
    status: "Completed",
    transaction_type: "sale",
    payment_method: "Cash",
    amount_received: 25,
    amount_paid: 25,
    total_amount: 25,
    created_at: "2026-10-26T10:00:00+08:00"
  }, {});
  const match = script.match(/  function receiptNumberCell\([\s\S]*?\n  \}/);
  assert.ok(match, "receipt number cell helper should be defined");
  const renderCell = vm.runInNewContext(
    "(" + match[0] + ")",
    {
      escapeHtml(value) { return String(value); },
      displayValue(value) { return value || "—"; },
      receiptNumber(value) { return value.receiptNumber; }
    }
  );
  const cell = renderCell(receipt);
  const modal = renderReceiptDetails(receipt);

  assert.equal(receipt.temporaryOfflineReference, "");
  assert.match(cell, /<strong>POS-261026-000202<\/strong>/);
  assert.doesNotMatch(cell, /Temporary Ref/);
  assert.doesNotMatch(modal, /OFF-|Temporary Ref/);
});

test("only the top receipt modal remains interactive", function () {
  assert.match(script, /openReceiptModal\.dataset\.receiptModalActive = "false"/);
  assert.match(script, /openReceiptModal\.inert = true/);
  assert.match(script, /modal\.removeAttribute\("inert"\)/);
  assert.match(script, /focusTarget\.focus\(\{ preventScroll: true \}\)/);
  assert.match(style, /\.receipt-modal\[data-receipt-modal-active="false"\] \{\s*pointer-events: none/);
  assert.match(style, /\.receipt-modal\[data-receipt-modal-active="true"\] \{\s*z-index: 60010;\s*pointer-events: auto/);
});

test("cashier receipt history stacks filter controls on phone screens", function () {
  assert.match(style, /Receipt history phone filters: match the stacked report filter controls/);
  assert.match(style, /body\.cashier-secondary-page \.receipt-history-page \.held-page-toolbar \{\s*display: grid !important;\s*grid-template-columns: 1fr !important/);
  assert.match(style, /body\.cashier-secondary-page \.receipt-history-page \.held-filter-bar \{\s*display: grid !important;\s*grid-template-columns: 1fr !important/);
  assert.match(style, /body\.cashier-secondary-page \.receipt-history-page \.held-filter-bar select \{[\s\S]*?width: 100% !important/);
  assert.match(style, /body\.cashier-secondary-page \.receipt-history-page \.held-date-button,\s*body\.cashier-secondary-page \.receipt-history-page \.held-header-search \{[\s\S]*?min-height: 40px !important/);
});

test("cashier refund audit rows stack without overlap on mobile", function () {
  assert.match(style, /\.cashier-refund-audit-summary,\s*\.cashier-refund-loyalty-impact dl,\s*\.cashier-refund-audit-footer \{\s*grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(style, /\.receipt-history-list article \.cashier-refund-audit-summary > div,\s*\.receipt-history-list article \.cashier-refund-loyalty-impact dl > div,\s*\.receipt-history-list article \.cashier-refund-audit-footer > div/);
  assert.match(style, /justify-self: stretch;\s*width: 100%;\s*max-width: none/);
});

test("cashier receipt details omit the totals section", function () {
  assert.doesNotMatch(script, /receipt-totals-section/);
  assert.doesNotMatch(script, /<h3>Totals<\/h3>/);
});

test("cash receipt details hide missing customer, loyalty, and redundant provider fields", function () {
  const html = renderReceiptDetails({
    receiptNumber: "POS-261026-000101",
    transactionId: 101,
    dateTime: "2026-10-26T10:00:00+08:00",
    cashierName: "Cashier",
    branchName: "Branch 1",
    paymentMethod: "Cash",
    paymentMethodType: "Cash",
    paymentProvider: "Cash",
    receiptStatus: "Completed"
  });

  ["Receipt Number", "Date & Time", "Cashier Name", "Branch Name", "Payment Method"].forEach(function (label) {
    assert.match(html, new RegExp("<span>" + label + "<\\/span>"));
  });
  ["Transaction ID", "Customer Name", "Loyalty Member Status", "Payment Provider", "Payment Status", "Receipt Status"].forEach(function (label) {
    assert.doesNotMatch(html, new RegExp("<span>" + label + "<\\/span>"));
  });
});

test("cash receipt details show a customer name without implying loyalty membership", function () {
  const html = renderReceiptDetails({
    receiptNumber: "POS-261026-000102",
    transactionId: 102,
    dateTime: "2026-10-26T10:00:00+08:00",
    cashierName: "Cashier",
    branchName: "Branch 1",
    customerName: "Walk-in Customer",
    hasLoyaltyCustomer: false,
    paymentMethod: "Cash",
    paymentMethodType: "Cash",
    receiptStatus: "Completed"
  });

  assert.match(html, /<span>Customer Name<\/span><strong>Walk-in Customer<\/strong>/);
  assert.doesNotMatch(html, /<span>Loyalty Member Status<\/span>/);
  assert.doesNotMatch(html, /<span>Payment Provider<\/span>/);
});

test("loyalty receipt details keep customer name and hide member status", function () {
  const html = renderReceiptDetails({
    receiptNumber: "POS-261026-000103",
    transactionId: 103,
    dateTime: "2026-10-26T10:00:00+08:00",
    customerName: "Loyalty Customer",
    hasLoyaltyCustomer: true,
    loyaltyMemberStatus: "Member",
    paymentMethod: "Cash",
    paymentMethodType: "Cash",
    receiptStatus: "Completed"
  });

  assert.match(html, /<span>Customer Name<\/span><strong>Loyalty Customer<\/strong>/);
  assert.doesNotMatch(html, /<span>Loyalty Member Status<\/span>/);
});

test("e-wallet receipt details show only an actual provider value", function () {
  const validProviderHtml = renderReceiptDetails({
    receiptNumber: "POS-261026-000104",
    transactionId: 104,
    dateTime: "2026-10-26T10:00:00+08:00",
    paymentMethod: "Digital Wallet",
    paymentMethodType: "Digital Wallet",
    paymentProvider: "GCash",
    walletProvider: "GCash",
    receiptStatus: "Completed"
  });
  const missingProviderHtml = renderReceiptDetails({
    receiptNumber: "POS-261026-000105",
    transactionId: 105,
    dateTime: "2026-10-26T10:00:00+08:00",
    paymentMethod: "Digital Wallet",
    paymentMethodType: "Digital Wallet",
    paymentProvider: "Digital Wallet",
    walletProvider: "—",
    receiptStatus: "Completed"
  });

  assert.match(validProviderHtml, /<span>Payment Provider<\/span><strong>GCash<\/strong>/);
  assert.doesNotMatch(missingProviderHtml, /<span>Payment Provider<\/span>/);
  ["Receipt Number", "Date & Time", "Payment Method"].forEach(function (label) {
    assert.match(validProviderHtml, new RegExp("<span>" + label + "<\\/span>"));
  });
  assert.doesNotMatch(validProviderHtml, /<span>Transaction ID<\/span>/);
  ["Payment Status", "Receipt Status"].forEach(function (label) {
    assert.doesNotMatch(validProviderHtml, new RegExp("<span>" + label + "<\\/span>"));
  });
});

test("cashier receipt item wrappers scroll horizontally on mobile", function () {
  assert.match(style, /@media \(max-width: 680px\)/);
  assert.match(style, /\.receipt-modal \.receipt-items-wrap,\s*\.receipt-modal \.partial-refund-table,\s*\.receipt-modal \.refund-confirm-table-wrap/);
  assert.match(style, /overflow-x: auto/);
  assert.match(style, /-webkit-overflow-scrolling: touch/);
  assert.match(style, /\.receipt-modal table\.keep-table \{[\s\S]*?min-width: 720px/);
  assert.match(style, /\.receipt-modal table\.keep-table thead \{\s*display: table-header-group/);
});

test("refund confirmation product list has its own mobile scroll container", function () {
  assert.match(script, /<div class="refund-confirm-table-wrap"><table class="keep-table">/);
  assert.match(script, /class="receipt-modal-body refund-confirm-body"/);
  assert.match(style, /\.refund-confirm-table-wrap \{[\s\S]*?overflow-x: auto/);
  assert.match(style, /\[data-refund-confirm-summary\],\s*\.refund-confirm-items,\s*\.refund-confirm-table-wrap \{\s*min-width: 0;\s*max-width: 100%/);
  assert.match(style, /\.refund-confirm-body \{\s*display: contents/);
  assert.match(style, /@media \(min-width: 1025px\) \{/);
  assert.match(style, /\[data-refund-confirm-form\] \{\s*width: min\(760px, 100%\);\s*grid-template-rows: auto minmax\(0, 1fr\) auto;\s*overflow: hidden/);
  assert.match(style, /\.refund-confirm-body \{[\s\S]*?overflow-y: auto/);
  assert.match(style, /\[data-refund-confirm-form\] > \.receipt-modal-actions \{\s*flex: 0 0 auto/);
});
