const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const { __test } = require("../backend/services/productService");

test("wallet payment status is cashier-confirmed and required for wallet sales", function () {
  assert.equal(__test.resolveWalletPaymentStatus({ paymentStatus: "received" }, true), "received");
  assert.equal(__test.resolveWalletPaymentStatus({ payment_status: "received" }, true), "received");
  assert.equal(__test.resolveWalletPaymentStatus({}, false), null);

  assert.throws(
    function () {
      __test.resolveWalletPaymentStatus({ paymentStatus: "not_received" }, true);
    },
    /Confirm that the e-wallet payment was received/
  );
});

test("cashier e-wallet checkout requires cashier confirmation without gateway-verification copy in the modal", function () {
  const dashboard = fs.readFileSync(path.join(__dirname, "../views/cashier/dashboard.html"), "utf8");

  assert.doesNotMatch(dashboard, /Record the customer payment details\. This system does not verify e-wallet transactions through a payment gateway\./);
  assert.match(dashboard, /data-wallet-payment-received/);
  assert.match(dashboard, /I verified that the e-wallet payment was received/);
  assert.match(dashboard, /paymentStatus: sale\.paymentStatus/);
  assert.match(dashboard, /paymentStatus === "received" \? "Cashier confirmed receipt"/);
});

test("wallet payment status is included in the cashier transaction schema and insert", function () {
  const schema = fs.readFileSync(path.join(__dirname, "../database/schema.sql"), "utf8");
  const service = fs.readFileSync(path.join(__dirname, "../backend/services/productService.js"), "utf8");
  const receiptService = fs.readFileSync(path.join(__dirname, "../backend/services/receiptReportService.js"), "utf8");
  const receiptView = fs.readFileSync(path.join(__dirname, "../views/cashier/assets/cashier-receipts.js"), "utf8");

  assert.match(schema, /payment_status VARCHAR\(24\) DEFAULT NULL/);
  assert.match(service, /payment_method, payment_status, client_transaction_id, temporary_offline_reference, payment_provider/);
  assert.match(service, /payment_status: paymentStatus/);
  assert.match(receiptService, /paymentStatus: clean\(row\.payment_status\)/);
  assert.match(receiptView, /status === "received" \? "Received" : status/);
});
