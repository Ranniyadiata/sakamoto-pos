const assert = require("node:assert/strict");
const test = require("node:test");
const { __test: customerReceiptPdfTest } = require("../backend/services/customerReceiptPdfService");

test("customer receipt PDF is generated as a direct-download PDF document", async function () {
  const buffer = await customerReceiptPdfTest.renderCustomerReceiptPdf({
    receiptNumber: "POS-261121-000002",
    dateTime: "2026-11-21T11:26:00.000Z",
    branchName: "Main branch",
    cashierName: "Cashier",
    paymentMethod: "Cash",
    amountReceived: 30,
    changeAmount: 0,
    totalAmount: 30,
    vatAmount: 0,
    loyaltyPoints: 2,
    items: [{
      itemName: "Coffee",
      quantity: 1,
      unitPrice: 30,
      lineTotal: 30
    }]
  }, {
    receiptProfile: {
      businessName: "Sakamoto Convenience Store",
      showLoyaltyPoints: true
    },
    taxProfile: { taxType: "Non-VAT", taxRate: 0 }
  });

  assert.equal(buffer.subarray(0, 5).toString("ascii"), "%PDF-");
  assert.ok(buffer.length > 1000);
  assert.equal(buffer.subarray(-6).toString("ascii"), "%%EOF\n");
});

test("receipt PDF currency text remains printable with standard PDF fonts", function () {
  assert.equal(customerReceiptPdfTest.pdfText("₱1,234.50 • Sale"), "PHP 1,234.50 | Sale");
});

test("receipt PDF cancels printer alignment offsets so the receipt is not clipped", function () {
  const html = customerReceiptPdfTest.renderReceiptHtml({ receiptNumber: "POS-1", items: [] }, {});
  const pdfHtml = customerReceiptPdfTest.htmlWithExactPrintLayout(html);
  const printerOffset = pdfHtml.lastIndexOf("transform:translateX(-6mm)!important");
  const pdfAlignment = pdfHtml.lastIndexOf(".receipt-paper{transform:none!important;left:auto!important;right:auto!important}");

  assert.notEqual(printerOffset, -1);
  assert.ok(pdfAlignment > printerOffset);
});
