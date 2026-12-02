const test = require("node:test");
const assert = require("node:assert/strict");
const { aggregatePaymentTypeRows, summarizeRows } = require("../backend/services/salesByPaymentTypeReportService");

test("payment type report groups each transaction once and uses the shared refund and discount calculations", function () {
  const rows = aggregatePaymentTypeRows([
    { transaction_id: 1, payment_method: "cash", transaction_gross: 100, discount_amount: 10, quantity: 1, returned_quantity: 0, unit_price: 60, line_type: "sale" },
    { transaction_id: 1, payment_method: "cash", transaction_gross: 100, discount_amount: 10, quantity: 1, returned_quantity: 0, unit_price: 40, line_type: "sale" },
    { transaction_id: 2, payment_method: "ewallet", payment_provider: "GCash", transaction_gross: 50, discount_amount: 0, quantity: 1, returned_quantity: 1, unit_price: 50, line_type: "sale" }
  ], {});
  assert.equal(rows.length, 2);
  const cash = rows.find((row) => row.paymentType === "Cash");
  const wallet = rows.find((row) => row.paymentType === "Digital Wallet");
  assert.deepEqual(cash, {
    paymentType: "Cash", transactions: 1, itemsSold: 2, itemsRefunded: 0,
    grossSales: 100, refunds: 0, discounts: 10, netSales: 90, taxes: 0
  });
  assert.equal(wallet.transactions, 1);
  assert.equal(wallet.refunds, 50);
  assert.equal(wallet.netSales, 0);
  assert.equal(summarizeRows(rows).transactions, 2);
});
