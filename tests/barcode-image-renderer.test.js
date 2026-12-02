const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const rendererScript = fs.readFileSync(path.join(root, "assets/js/barcode-image-renderer.js"), "utf8");

function createCanvas() {
  const calls = [];
  const context = {
    fillRect: function (...args) { calls.push(["fillRect", ...args]); },
    fillText: function (...args) { calls.push(["fillText", ...args]); },
    drawImage: function (...args) { calls.push(["drawImage", ...args.slice(1)]); }
  };
  return {
    calls,
    canvas: {
      getContext: function () { return context; }
    }
  };
}

test("successful-generation and barcode-management downloads use the shared image renderer", () => {
  const creationPage = fs.readFileSync(path.join(root, "assets/js/add-item-api.js"), "utf8");
  const managementPage = fs.readFileSync(path.join(root, "assets/js/barcode-management-page.js"), "utf8");

  assert.match(creationPage, /SakamotoBarcodeImageRenderer\.render\(canvas/);
  assert.match(managementPage, /SakamotoBarcodeImageRenderer\.render\(canvas/);
  assert.match(creationPage, /renderBarcodeLabel\(barcodeCanvas,\s*\{\s*barcode:\s*savedBarcode/);
  assert.match(creationPage, /price:\s*savedPrice,\s*expirationDate:\s*savedExpirationDate/);
  assert.match(creationPage, /price:\s*successModal\.dataset\.generatedPrice,\s*expirationDate:\s*successModal\.dataset\.generatedExpirationDate/);
  assert.match(creationPage, /window\.SakamotoBarcodeImageRenderer\.render\(canvas,\s*details\)/);
  assert.match(managementPage, /SakamotoBarcodeImageRenderer\.createPdf\(labelCanvases\)/);
  assert.match(managementPage, /window\.SakamotoBarcodeImageRenderer\.render\(canvas,\s*barcodeImageDetails\(product\)\)/);
  assert.match(managementPage, /function barcodeImageDetails\(product\)/);
  assert.match(managementPage, /downloadBarcodeImage\(findProduct\(download\.dataset\.downloadBarcode\)\)/);
  assert.match(managementPage, /price:\s*displayPrice\(product\)/);
  assert.match(managementPage, /formatExpirationDate\(product\.expirationDate\s*\|\|\s*product\.expiration_date\)/);
  assert.match(managementPage, /const headers = \["Product Name", "Barcode Number", "Category", "Price", "Expiration Date", "Barcode Source", "Date Generated"\]/);
  assert.match(managementPage, /exportPrice\(displayPrice\(product\)\)/);
  assert.doesNotMatch(managementPage, /labelStoreNameForImage/);
  assert.doesNotMatch(managementPage, /barcodeLabelsPdf/);
  assert.match(creationPage, /data-generated-barcode-label/);
  assert.match(creationPage, /function renderBarcodeLabel\(canvas, details/);
  assert.match(creationPage, /if \(!match\) return "N\/A"/);

  [
    "views/owner/product/barcode-creation.html",
    "views/manager/product/barcode-creation.html"
  ].forEach(function (relativePath) {
    const page = fs.readFileSync(path.join(root, relativePath), "utf8");
    assert.match(page, /barcode-image-renderer\.js\?v=barcode-pdf-grid-3/);
    assert.match(page, /add-item-api\.js\?v=barcode-shared-label-6/);
  });
  [
    "views/owner/product/barcode.html",
    "views/manager/product/Barcode-management.html"
  ].forEach(function (relativePath) {
    const page = fs.readFileSync(path.join(root, relativePath), "utf8");
    assert.match(page, /barcode-image-renderer\.js\?v=barcode-pdf-grid-3/);
    assert.match(page, /barcode-management-page\.js\?v=barcode-export-mobile-1/);
  });
});

test("shared renderer preserves the modal template and displays unavailable expiration as N/A", () => {
  let renderedBarcode;
  const browser = {
    Intl,
    Date,
    String,
    Number,
    Math,
    window: {
      JsBarcode: function (canvas, barcode, options) {
        renderedBarcode = { barcode, options };
        canvas.width = 400;
      }
    },
    document: {
      createElement: function () {
        return {
          width: 0,
          height: 0
        };
      }
    }
  };
  vm.runInNewContext(rendererScript, browser);
  const { canvas, calls } = createCanvas();
  browser.window.SakamotoBarcodeImageRenderer.render(canvas, {
    barcode: "4800000000002",
    storeName: "North Branch",
    productName: "Sample Product",
    price: 12.5,
    expirationDate: null
  });

  assert.equal(canvas.width, 520);
  assert.equal(canvas.height, 280);
  assert.equal(renderedBarcode.barcode, "4800000000002");
  assert.equal(renderedBarcode.options.format, "EAN13");
  assert.equal(renderedBarcode.options.height, 105);
  assert.match(rendererScript, /context\.textAlign = "center"/);
  assert.match(rendererScript, /context\.fillStyle = "#6B7280";\s*context\.font = "400 12px Arial, Helvetica, sans-serif"/);
  const textCalls = calls.filter(function (call) { return call[0] === "fillText"; });
  assert.deepEqual(textCalls.map(function (call) { return call.slice(1); }), [
    ["North Branch", 260, 14],
    ["Sample Product", 260, 40],
    ["4800000000002", 260, 184],
    ["Price: ₱12.50", 260, 218],
    ["Exp. Date: N/A", 260, 238]
  ]);
});

test("shared PDF renderer arranges four barcode labels per row and paginates dynamically", () => {
  const browser = {
    TextEncoder,
    window: { atob },
    document: { createElement: function () { return {}; } }
  };
  vm.runInNewContext(rendererScript, browser);
  const canvases = Array.from({ length: 21 }, function () {
    return {
      width: 520,
      height: 280,
      toDataURL: function () { return "data:image/jpeg;base64,AQID"; }
    };
  });

  const pdf = browser.window.SakamotoBarcodeImageRenderer.createPdf(canvases);
  const contents = Buffer.from(pdf).toString("latin1");
  const placements = Array.from(contents.matchAll(/q ([\d.]+) 0 0 ([\d.]+) ([\d.]+) ([\d.]+) cm \/Im\d+ Do Q/g));

  assert.match(contents, /\/Count 2/);
  assert.match(contents, /\/MediaBox \[0 0 842 595\]/);
  assert.equal(placements.length, 21);
  assert.deepEqual(placements.slice(0, 4).map(function (placement) { return Number(placement[3]); }), [24, 230, 436, 642]);
  assert.equal(new Set(placements.slice(0, 4).map(function (placement) { return placement[4]; })).size, 1);
  assert.equal(Number(placements[4][3]), 24);
  assert.notEqual(placements[4][4], placements[0][4]);
  assert.equal((contents.match(/\/Subtype \/Image/g) || []).length, 21);
  assert.equal((contents.match(/\/Width 520 \/Height 280/g) || []).length, 21);
});
