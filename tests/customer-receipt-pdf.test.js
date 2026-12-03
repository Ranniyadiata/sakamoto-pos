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

test("Vercel receipt PDF rendering uses bundled Chromium and closes its browser", async function () {
  const events = [];
  const pdfBuffer = Buffer.from("%PDF-1.7\n%%EOF\n");
  const runtime = {
    chromium: {
      args: ["--no-sandbox"],
      executablePath: async function () { events.push("executablePath"); return "/tmp/chromium"; }
    },
    playwright: {
      chromium: {
        launch: async function (options) {
          events.push(["launch", options]);
          return {
            newPage: async function () {
              return {
                goto: async function (url, options) { events.push(["goto", url, options]); },
                pdf: async function (options) { events.push(["pdf", options]); return pdfBuffer; }
              };
            },
            close: async function () { events.push("close"); }
          };
        }
      }
    }
  };

  const result = await customerReceiptPdfTest.renderServerlessHtmlPdf("file:///tmp/receipt.html", runtime);
  assert.equal(result.toString("ascii"), pdfBuffer.toString("ascii"));
  assert.deepEqual(events, [
    "executablePath",
    ["launch", { args: ["--no-sandbox"], executablePath: "/tmp/chromium", headless: true }],
    ["goto", "file:///tmp/receipt.html", { waitUntil: "load", timeout: 30000 }],
    ["pdf", { preferCSSPageSize: true }],
    "close"
  ]);
});

test("Vercel requests select bundled Chromium instead of a system Chrome executable", async function () {
  const originalVercel = process.env.VERCEL;
  const runtime = {
    chromium: { args: [], executablePath: async function () { return "/tmp/chromium"; } },
    playwright: {
      chromium: {
        launch: async function () {
          return {
            newPage: async function () {
              return {
                goto: async function (url) { assert.match(url, /^file:\/\/.*sakamoto-receipt-pdf-/); },
                pdf: async function () { return Buffer.from("%PDF-1.7\n%%EOF\n"); }
              };
            },
            close: async function () {}
          };
        }
      }
    }
  };
  process.env.VERCEL = "1";
  try {
    const result = await customerReceiptPdfTest.renderHtmlPdf(
      "<html><head><style>@page{size:80mm auto;margin:0}@media print{.receipt-paper{color:#000}}</style></head><body><div class=\"receipt-paper\"></div></body></html>",
      runtime
    );
    assert.equal(result.subarray(0, 5).toString("ascii"), "%PDF-");
  } finally {
    if (originalVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = originalVercel;
  }
});

test("Vercel receipt PDF rendering closes Chromium when PDF generation fails", async function () {
  let browserClosed = false;
  const runtime = {
    chromium: { args: [], executablePath: async function () { return "/tmp/chromium"; } },
    playwright: {
      chromium: {
        launch: async function () {
          return {
            newPage: async function () {
              return {
                goto: async function () {},
                pdf: async function () { throw new Error("simulated PDF failure"); }
              };
            },
            close: async function () { browserClosed = true; }
          };
        }
      }
    }
  };

  await assert.rejects(
    customerReceiptPdfTest.renderServerlessHtmlPdf("file:///tmp/receipt.html", runtime),
    /simulated PDF failure/
  );
  assert.equal(browserClosed, true);
});
