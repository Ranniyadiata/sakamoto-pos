const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const pageScript = fs.readFileSync(path.join(root, "assets/js/add-item-api.js"), "utf8");
const productService = fs.readFileSync(path.join(root, "backend/services/productService.js"), "utf8");

test("barcode creation uses the saved record snapshot before showing the generated result", () => {
  assert.match(productService, /return \{ id: productId \|\| null, barcode: product\.barcode \|\| null, barcodeLabel, message: "Item saved\." \}/);
  assert.match(productService, /SELECT id, name, barcode, price, expiration_date\s+FROM products\s+WHERE id = \?/);
  assert.match(pageScript, /const barcodeLabel = barcodeCreationMode && saveResult \? saveResult\.barcodeLabel : null/);
  assert.match(pageScript, /showSuccess\(barcodeProductName, generatedBarcode, barcodeStoreName, barcodeLabel\)/);
  assert.match(pageScript, /renderBarcodeSvg\(barcodeSvg, savedBarcode, barcodeError, 92\)/);
});

test("barcode result displays saved price and expiration as secondary text", () => {
  assert.match(pageScript, /Price: ' \+ escapeHtml\(formatBarcodePrice\(savedPrice\)\)/);
  assert.match(pageScript, /Exp\. Date: ' \+ escapeHtml\(formatBarcodeExpirationDate\(savedExpirationDate\)\)/);
  assert.match(pageScript, /\.barcode-success-secondary\s*\{\s*color:\s*#6B7280;\s*font-size:\s*12px;\s*font-weight:\s*400;\s*text-align:\s*center;/);
});

test("barcode result keeps download and print actions wired to the saved barcode", () => {
  assert.match(pageScript, /downloadBarcodeButton\.addEventListener\("click", downloadGeneratedBarcodeImage\)/);
  assert.match(pageScript, /printBarcodeButton\.addEventListener\("click", printGeneratedBarcode\)/);
  assert.match(pageScript, /download\.download = filenameBase \+ "-" \+ barcode \+ "\.png"/);
  assert.match(pageScript, /const barcode = successModal\.dataset\.generatedBarcode \|\| barcodeInput\.value \|\| ""/);
});

test("failed saves clear generated barcode state and do not show a barcode result", () => {
  assert.match(pageScript, /catch \(error\) \{[\s\S]*?showError\(error\.message \|\| "Unable to save item\. Please try again\."\)/);
  assert.match(pageScript, /function showError\(message\) \{[\s\S]*?successMessage\.textContent = message;[\s\S]*?delete successModal\.dataset\.generatedBarcode;[\s\S]*?downloadBarcodeButton\.hidden = true;[\s\S]*?printBarcodeButton\.hidden = true;/);
});
