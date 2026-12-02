const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { __test: receiptReportTest } = require("../backend/services/receiptReportService");

const root = path.resolve(__dirname, "..");
const report = fs.readFileSync(path.join(root, "assets/js/receipts-report.js"), "utf8");
const service = fs.readFileSync(path.join(root, "backend/services/receiptReportService.js"), "utf8");
const reportApi = fs.readFileSync(path.join(root, "backend/api/shared/receiptReportApi.js"), "utf8");
const cashierReceiptsApi = fs.readFileSync(path.join(root, "backend/api/cashier/cashierReceiptsApi.js"), "utf8");
const apiClient = fs.readFileSync(path.join(root, "assets/js/api.js"), "utf8");
const owner = fs.readFileSync(path.join(root, "views/owner/reports/receipts.html"), "utf8");
const manager = fs.readFileSync(path.join(root, "views/manager/reports/receipts.html"), "utf8");
const cashierReceipts = fs.readFileSync(path.join(root, "views/cashier/assets/cashier-receipts.js"), "utf8");
const cashierCss = fs.readFileSync(path.join(root, "views/cashier/assets/cashier.css"), "utf8");

test("owner and manager load the same refund audit receipt renderer", function () {
  assert.match(owner, /receipts-report\.js\?v=receipts-payment-summary-1/);
  assert.match(manager, /receipts-report\.js\?v=receipts-payment-summary-1/);
  assert.match(report, /window\.SakamotoApi\.getReceiptDetail\(receiptNumber\)/);
});

test("receipt detail shows saved cash tender and computed cash change", function () {
  const mapped = receiptReportTest.mapReceiptRow({
    id: 83,
    reference_number: "POS-261026-000083",
    status: "Completed",
    transaction_type: "sale",
    payment_method: "Cash",
    amount_received: 500,
    amount_paid: 500,
    total_amount: 445,
    created_at: "2026-10-26 10:00:00"
  }, {});
  const match = report.match(/function renderDetail\(page, receipt\) \{[\s\S]*?\n  \}/);
  assert.ok(match, "receipt detail renderer should be defined");
  const content = { innerHTML: "" };
  const subtitle = { textContent: "", style: {} };
  const renderDetail = require("node:vm").runInNewContext(
    "(" + match[0] + ")",
    {
      detail(label, value) { return '<div><span>' + label + '</span><strong>' + value + '</strong></div>'; },
      formatDateTime(value) { return value; },
      formatMoney(value) { return "₱" + Number(value || 0).toFixed(2); },
      formatQuantity(value) { return String(value); },
      discountDisplay() { return "0"; },
      refundStatusLabel() { return "No Refund"; },
      refundDetailsMarkup() { return ""; },
      escapeHtml(value) { return String(value); }
    }
  );

  renderDetail({
    querySelector(selector) {
      return selector === "[data-detail-subtitle]" ? subtitle : content;
    }
  }, mapped);

  assert.equal(mapped.changeAmount, 55);
  assert.match(content.innerHTML, /<span>Amount Received<\/span><strong>₱500\.00<\/strong>/);
  assert.match(content.innerHTML, /<span>Change Given<\/span><strong>₱55\.00<\/strong>/);
  assert.doesNotMatch(content.innerHTML, /Provider|Reference|Refund Status|Refunded Amount/);
});

test("receipt detail shows saved e-wallet payment amount and zero change", function () {
  const mapped = receiptReportTest.mapReceiptRow({
    id: 84,
    reference_number: "POS-261026-000084",
    status: "Completed",
    transaction_type: "sale",
    payment_method: "ewallet",
    payment_provider: "GCash",
    wallet_provider: "GCash",
    wallet_reference_number: "WALLET-123",
    amount_received: 500,
    amount_paid: 445,
    total_amount: 445,
    created_at: "2026-10-26 10:00:00"
  }, {});
  const match = report.match(/function renderDetail\(page, receipt\) \{[\s\S]*?\n  \}/);
  assert.ok(match, "receipt detail renderer should be defined");
  const content = { innerHTML: "" };
  const subtitle = { textContent: "", style: {} };
  const renderDetail = require("node:vm").runInNewContext(
    "(" + match[0] + ")",
    {
      detail(label, value) { return '<div><span>' + label + '</span><strong>' + value + '</strong></div>'; },
      formatDateTime(value) { return value; },
      formatMoney(value) { return "₱" + Number(value || 0).toFixed(2); },
      formatQuantity(value) { return String(value); },
      discountDisplay() { return "0"; },
      refundStatusLabel() { return "No Refund"; },
      refundDetailsMarkup() { return ""; },
      escapeHtml(value) { return String(value); }
    }
  );

  renderDetail({
    querySelector(selector) {
      return selector === "[data-detail-subtitle]" ? subtitle : content;
    }
  }, mapped);

  assert.equal(mapped.amountPaid, 445);
  assert.equal(mapped.changeAmount, 0);
  assert.match(content.innerHTML, /<span>Amount Received<\/span><strong>₱445\.00<\/strong>/);
  assert.match(content.innerHTML, /<span>Provider<\/span><strong>GCash<\/strong>/);
  assert.match(content.innerHTML, /<span>Reference<\/span><strong>WALLET-123<\/strong>/);
  assert.doesNotMatch(content.innerHTML, /Change Given|Refund Status|Refunded Amount/);
});

test("receipt detail shows the saved refund status and actual refunded amount", function () {
  const mapped = receiptReportTest.mapReceiptRow({
    id: 85,
    reference_number: "POS-261026-000085",
    status: "Partially Refunded",
    transaction_type: "sale",
    payment_method: "Cash",
    amount_received: 500,
    amount_paid: 500,
    total_amount: 445,
    refund_amount: 25,
    refunded_at: "2026-10-26 11:00:00",
    created_at: "2026-10-26 10:00:00"
  }, {});
  const match = report.match(/function renderDetail\(page, receipt\) \{[\s\S]*?\n  \}/);
  assert.ok(match, "receipt detail renderer should be defined");
  const content = { innerHTML: "" };
  const subtitle = { textContent: "", style: {} };
  const renderDetail = require("node:vm").runInNewContext(
    "(" + match[0] + ")",
    {
      detail(label, value) { return '<div><span>' + label + '</span><strong>' + value + '</strong></div>'; },
      formatDateTime(value) { return value; },
      formatMoney(value) { return "₱" + Number(value || 0).toFixed(2); },
      formatQuantity(value) { return String(value); },
      discountDisplay() { return "₱0.00"; },
      refundStatusLabel(receipt) { return receipt.status === "Partially Refunded" ? "Partial Refund" : "No Refund"; },
      refundDetailsMarkup() { return ""; },
      escapeHtml(value) { return String(value); }
    }
  );

  renderDetail({
    querySelector(selector) {
      return selector === "[data-detail-subtitle]" ? subtitle : content;
    }
  }, mapped);

  assert.match(content.innerHTML, /<span>Refund Status<\/span><strong>Partial Refund<\/strong>/);
  assert.match(content.innerHTML, /<span>Refunded Amount<\/span><strong>₱25\.00<\/strong>/);
  assert.match(content.innerHTML, /<span>Discount<\/span><strong>₱0\.00<\/strong>/);
});

test("offline receipt subtitle displays the saved Temporary Ref below POS receipt and date", function () {
  const match = report.match(/function renderDetail\(page, receipt\) \{[\s\S]*?\n  \}/);
  assert.ok(match, "receipt detail renderer should be defined");
  const subtitle = { textContent: "", style: {} };
  const content = { innerHTML: "" };
  const page = {
    querySelector(selector) {
      return selector === "[data-detail-subtitle]" ? subtitle : content;
    }
  };
  const context = {
    detail(label, value) { return "<div>" + label + ": " + value + "</div>"; },
    formatDateTime(value) { return value; },
    formatMoney(value) { return String(value || 0); },
    formatQuantity(value) { return String(value); },
    discountDisplay() { return "0"; },
    refundStatusLabel() { return "No Refund"; },
    refundDetailsMarkup() { return ""; },
    escapeHtml(value) { return String(value); }
  };
  const renderDetail = require("node:vm").runInNewContext(
    "(" + match[0] + ")",
    context
  );

  renderDetail(page, {
    receiptNumber: "POS-261026-000019",
    dateTime: "Oct 26, 2026, 1:42 PM",
    temporaryOfflineReference: "OFF-261026-02F2A3U",
    syncStatus: "Synced",
    items: []
  });

  assert.equal(
    subtitle.textContent,
    "POS-261026-000019 · Oct 26, 2026, 1:42 PM\nTemporary Ref: OFF-261026-02F2A3U"
  );
  assert.equal(subtitle.style.whiteSpace, "pre-line");
});

test("receipt detail requests bypass browser and intermediary caches", function () {
  assert.match(apiClient, /getReceiptDetail\(identifier\) \{\s*return request\([\s\S]*?cache: "no-store"/);
  [reportApi, cashierReceiptsApi].forEach(function (source) {
    assert.match(source, /router\.get\("\/receipts\/:identifier"/);
    assert.match(source, /Cache-Control", "private, no-store, no-cache, must-revalidate, max-age=0"[\s\S]*?Pragma", "no-cache"[\s\S]*?getReceiptDetail\(req\.params\.identifier/);
  });
});

test("offline receipt details expose the final POS receipt and persisted offline origin", function () {
  const mapped = receiptReportTest.mapReceiptRow({
    id: 81,
    reference_number: "POS-261026-000081",
    client_transaction_id: "client-transaction-00000081",
    temporary_offline_reference: "OFFLINE-client-transaction-00000081",
    store_id: 3,
    store_name: "Branch 3",
    cashier_id: 7,
    cashier_name: "Cashier",
    status: "Completed",
    transaction_type: "sale",
    payment_method: "Cash",
    amount_received: 25,
    amount_paid: 25,
    total_amount: 25,
    created_at: "2026-10-26 10:00:00"
  }, {});

  assert.equal(mapped.receiptNumber, "POS-261026-000081");
  assert.equal(mapped.clientTransactionId, "client-transaction-00000081");
  assert.equal(mapped.temporaryOfflineReference, "OFFLINE-client-transaction-00000081");
  assert.equal(mapped.offlineOrigin, true);
  assert.equal(mapped.syncStatus, "Synced");
  assert.match(report, /const temporaryOfflineReference = receipt\.temporaryOfflineReference \|\| receipt\.temporary_offline_reference/);
  [
    "Transaction Type",
    "Offline Transaction"
  ].forEach(function (label) {
    assert.ok(report.includes(label));
  });
  assert.doesNotMatch(report, /detail\("Sync Status"/);
  assert.doesNotMatch(report, /detail\("Sync Status", receipt\.syncStatus \|\| "Synced"\)/);
  assert.doesNotMatch(report, /detail\("Final POS Receipt Number"/);
  assert.doesNotMatch(report, /detail\("Temporary Ref", temporaryOfflineReference\)/);
  assert.match(report, /Temporary Ref: \" \+ temporaryOfflineReference/);
});

test("synced offline receipt rows display the saved Temporary Ref beneath the final receipt number", function () {
  const match = report.match(/function receiptCellHtml\(receipt, key\) \{[\s\S]*?\n  \}/);
  assert.ok(match, "receipt row renderer should be defined");
  const cellHtml = require("node:vm").runInNewContext(
    "(" + match[0] + ")",
    {
      escapeHtml(value) {
        return String(value).replace(/[&<>"']/g, function (character) {
          return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character];
        });
      },
      formatDateTimeCell(value) { return String(value || ""); },
      receiptColumnText(receipt, key) { return receipt[key] || "N/A"; }
    }
  );

  const html = cellHtml({
    receiptNumber: "POS-261026-000019",
    temporaryOfflineReference: "OFF-261026-02F2A3U"
  }, "receiptNumber");

  assert.equal(
    html,
    'POS-261026-000019<span class="receipt-temporary-ref">Temporary Ref: OFF-261026-02F2A3U</span>'
  );
  assert.match(report, /\.receipts-table td \.receipt-temporary-ref\{display:block!important;visibility:visible!important/);
  assert.match(report, /receipt-temporary-ref\{[^}]*font-size:\.3rem!important;font-weight:600/);
  assert.match(report, /\.receipts-table th:nth-child\(1\),\.receipts-live-page \.receipts-table td:nth-child\(1\)\{width:190px;white-space:nowrap!important\}/);
  assert.match(report, /\.receipts-live-page \.receipts-table th\{white-space:nowrap!important\}/);
  assert.match(report, /\.receipts-table th:nth-child\(3\),\.receipts-live-page \.receipts-table td:nth-child\(3\)\{width:150px;text-align:center\}/);
  assert.match(report, /\.receipts-table th:nth-child\(6\),\.receipts-live-page \.receipts-table td:nth-child\(6\)\{width:160px;text-align:center\}/);
  assert.match(report, /\.receipts-table th:nth-child\(7\),\.receipts-live-page \.receipts-table td:nth-child\(7\)\{width:150px\}/);
  assert.match(report, /\.receipts-table th:nth-child\(8\),\.receipts-live-page \.receipts-table td:nth-child\(8\)\{width:160px!important;padding-right:12px!important;padding-left:12px!important;text-align:center!important;white-space:nowrap!important\}/);
  assert.match(report, /\.receipts-table th:nth-child\(9\),\.receipts-live-page \.receipts-table td:nth-child\(9\)\{width:120px;text-align:center;white-space:nowrap!important\}/);
});

test("normal online receipts omit offline-origin values and report-modal fields", function () {
  const mapped = receiptReportTest.mapReceiptRow({
    id: 82,
    reference_number: "POS-261026-000082",
    client_transaction_id: null,
    temporary_offline_reference: null,
    store_id: 3,
    store_name: "Branch 3",
    cashier_id: 7,
    cashier_name: "Cashier",
    status: "Completed",
    transaction_type: "sale",
    payment_method: "Cash",
    amount_received: 25,
    amount_paid: 25,
    total_amount: 25,
    created_at: "2026-10-26 10:00:00"
  }, {});

  assert.equal(mapped.offlineOrigin, false);
  assert.equal(mapped.temporaryOfflineReference, "");
  assert.equal(mapped.syncStatus, "");
});

test("receipt details render complete refund audit fields and refunded items", function () {
  [
    "Refund Details",
    "Refund #",
    "Status",
    "Date",
    "Refund Amount",
    "Reason",
    "Processed By",
    "Authorized By",
    "Refunded Items",
    "Product",
    "Qty",
    "Unit Price",
    "Loyalty Impact"
  ].forEach(function (label) {
    assert.match(report, new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  });
  assert.match(report, /Qty Purchased/);
  assert.match(report, /Qty Refunded/);
  assert.match(report, /Qty Remaining/);
});

test("owner refund history uses the cashier receipt card and table design", function () {
  [
    /class="receipt-history-list"/,
    /class="receipt-detail-table refund-items-table(?: [^"]*)?"/,
    /<article>/
  ].forEach(function (pattern) {
    assert.match(cashierReceipts, pattern);
    assert.match(report, pattern);
  });
  assert.doesNotMatch(report, /refund-status-pill|refund-detail-grid|refund-history-entry/);
});

test("cashier refund history uses the same compact audit layout", function () {
  const cashierPage = fs.readFileSync(path.join(root, "views/cashier/receipts.html"), "utf8");
  assert.match(cashierPage, /cashier\.css\?v=receipt-mobile-toolbar-1/);
  assert.match(cashierPage, /cashier-receipts\.js\?v=refund-confirm-mobile-1/);
  assert.match(cashierReceipts, /class="cashier-refund-audit"/);
  assert.match(cashierReceipts, /refundAuditRow\("Status", refundTypeLabel/);
  assert.match(cashierReceipts, /refundAuditRow\("Date", formatDateTime/);
  assert.match(cashierReceipts, /refundLoyaltyImpactMarkup\(row\)/);
  assert.match(cashierReceipts, /refundAuditPerson\("Processed By", processedBy\)/);
  assert.match(cashierReceipts, /refundAuditPerson\("Authorized By", authorizedBy\)/);
  assert.match(cashierCss, /\.cashier-refund-audit-summary/);
  assert.match(cashierCss, /\.cashier-refund-loyalty-impact dl > div:nth-child\(2\),\s*\.cashier-refund-audit-footer > div:nth-child\(2\)/);
  assert.match(cashierCss, /grid-template-columns: 112px minmax\(0, 1fr\)/);
  assert.match(cashierCss, /width: 300px;\s*max-width: 100%/);
  assert.match(cashierCss, /\.cashier-refund-items-table tbody tr:last-child td \{\s*border-bottom: 0/);
});

test("refund cards use the compact audit hierarchy without duplicated fields", function () {
  assert.match(report, /class="refund-audit-header"><h4>Refund #/);
  assert.match(report, /auditRow\("Status", type\)/);
  assert.match(report, /auditRow\("Date", createdAt\)/);
  assert.match(report, /<th>Refund Amount<\/th><th>Reason<\/th>/);
  assert.match(report, /auditPerson\("Processed By", processedBy\)/);
  assert.match(report, /auditPerson\("Authorized By", authorizedBy\)/);
  assert.doesNotMatch(report, /class="refund-audit-reason"/);
  assert.doesNotMatch(report, /Refund Reference \/ Transaction ID:/);
  assert.doesNotMatch(report, /Refund Date &amp; Time:/);
});

test("loyalty impact supports earned reversals, reward restorations, and balance", function () {
  assert.match(report, /function loyaltyImpactMarkup\(refund\)/);
  assert.match(report, /if \(!impact\.pointsReversed && !impact\.pointsRestored\) return ""/);
  assert.match(report, /Points Reversed/);
  assert.match(report, /Points Restored/);
  assert.match(report, /Current Balance/);
  assert.match(report, /earnedPointsAdjustment \|\| entry\.earned_points_adjustment/);
  assert.match(report, /rewardPointRestorations \|\| entry\.reward_point_restorations/);
  const reversedPosition = report.indexOf('auditRow("Points Reversed"');
  const balancePosition = report.indexOf('auditRow("Current Balance"');
  const restoredPosition = report.indexOf('auditRow("Points Restored"');
  assert.ok(reversedPosition < balancePosition);
  assert.ok(balancePosition < restoredPosition);
  assert.match(report, /\.refund-audit-summary\{grid-template-columns:minmax\(0,1fr\) auto/);
  assert.match(report, /\.refund-audit-summary>div\{grid-template-columns:auto auto;justify-content:start;gap:6px/);
  assert.match(report, /\.refund-audit-summary>div:nth-child\(2\)\{justify-self:end/);
  assert.match(report, /\.refund-loyalty-impact dl\{grid-template-columns:minmax\(0,1fr\) minmax\(0,1fr\)/);
  assert.match(report, /\.refund-loyalty-impact dl>div:nth-child\(2\),\.refund-audit-footer>div:nth-child\(2\)\{justify-self:end;width:min\(100%,300px\);grid-template-columns:112px minmax\(0,1fr\)\}/);
  assert.match(report, /\.refund-audit-footer\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\);gap:8px 18px;padding-top:2px\}/);
  assert.match(report, /\.refund-audit-footer>div\{display:grid;grid-template-columns:112px minmax\(0,1fr\);gap:8px\}/);
  assert.doesNotMatch(report, /\.refund-audit-footer\{[^}]*border-top/);
  assert.match(report, /\.refund-loyalty-impact\{padding-top:2px\}/);
  assert.doesNotMatch(report, /\.refund-loyalty-impact\{[^}]*border-top/);
  assert.doesNotMatch(report, /Customer earned points were adjusted due to this refund/);
});

test("refund detail API returns live chronological audit entries with actor roles", function () {
  assert.match(service, /FROM cashier_refund_audit_entries refund_audit/);
  assert.match(service, /LEFT JOIN users requester_users/);
  assert.match(service, /LEFT JOIN roles requester_roles/);
  assert.match(service, /refund_audit\.requested_by_role/);
  assert.match(service, /ORDER BY refund_audit\.created_at ASC, refund_audit\.id ASC/);
  assert.match(service, /processedBy/);
  assert.match(service, /processedRole/);
  assert.match(service, /refundedItems: items/);
});

test("refund audit schema preserves the processing role at refund time", function () {
  const workflow = fs.readFileSync(path.join(root, "backend/services/receiptWorkflowService.js"), "utf8");
  const schema = fs.readFileSync(path.join(root, "database/schema.sql"), "utf8");
  const bootstrap = fs.readFileSync(path.join(root, "backend/services/databaseSchemaService.js"), "utf8");
  assert.match(workflow, /requested_by_role, authorized_by/);
  assert.match(schema, /requested_by_role VARCHAR\(50\)/);
  assert.match(bootstrap, /ADD COLUMN requested_by_role VARCHAR\(50\)/);
});

test("offline origin is stored alongside the canonical client transaction identity", function () {
  const schema = fs.readFileSync(path.join(root, "database/schema.sql"), "utf8");
  const bootstrap = fs.readFileSync(path.join(root, "backend/services/databaseSchemaService.js"), "utf8");
  const products = fs.readFileSync(path.join(root, "backend/services/productService.js"), "utf8");
  assert.match(schema, /client_transaction_id VARCHAR\(64\)[\s\S]*?temporary_offline_reference VARCHAR\(120\)/);
  assert.match(bootstrap, /ADD COLUMN temporary_offline_reference VARCHAR\(120\) DEFAULT NULL AFTER client_transaction_id/);
  assert.match(products, /resolveTemporaryOfflineReference\(body \|\| \{\}, clientTransactionId\)/);
  assert.match(products, /UPDATE cashier_transactions SET temporary_offline_reference = \? WHERE id = \? AND temporary_offline_reference IS NULL/);
});
