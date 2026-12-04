const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const pageScript = fs.readFileSync(path.join(root, "assets/js/add-item-api.js"), "utf8");
const productService = fs.readFileSync(path.join(root, "backend/services/productService.js"), "utf8");

test("barcode creation uses the saved record snapshot before showing the generated result", () => {
  assert.match(productService, /barcodeLabel,\s+hasVariants: product\.hasVariants,\s+variants: savedVariants/);
  assert.match(productService, /SELECT id, name, barcode, price, expiration_date\s+FROM products\s+WHERE id = \?/);
  assert.match(productService, /variantLabels: variantRows\.map/);
  assert.match(pageScript, /const barcodeLabel = barcodeCreationMode && saveResult \? saveResult\.barcodeLabel : null/);
  assert.match(pageScript, /barcodeLabel && barcodeLabel\.variantLabels/);
  assert.match(pageScript, /renderBarcodeLabel\(barcodeCanvas, label/);
});

test("barcode result renders saved price and expiration on parent and variant labels", () => {
  assert.match(pageScript, /price: savedPrice,[\s\S]*expirationDate: savedExpirationDate/);
  assert.match(pageScript, /Price: ' \+ escapeHtml\(formatBarcodePrice\(label\.price\)\)/);
  assert.match(pageScript, /Exp\. Date: ' \+ escapeHtml\(formatBarcodeExpirationDate\(label\.expirationDate\)\)/);
});

test("barcode result keeps download and print actions wired to the saved barcode", () => {
  assert.match(pageScript, /downloadBarcodeButton\.addEventListener\("click", downloadGeneratedBarcodeImage\)/);
  assert.match(pageScript, /printBarcodeButton\.addEventListener\("click", printGeneratedBarcode\)/);
  assert.match(pageScript, /download\.download = filenameBase \+ "-" \+ barcode \+ "\.png"/);
  assert.match(pageScript, /const barcode = successModal\.dataset\.generatedBarcode \|\| barcodeInput\.value \|\| ""/);
});

test("failed saves clear generated barcode state and do not show a barcode result", () => {
  assert.match(pageScript, /catch \(error\) \{[\s\S]*?const message = error\.message \|\| "Unable to save item\. Please try again\.";[\s\S]*?showError\(message\)/);
  assert.match(pageScript, /function showError\(message\) \{[\s\S]*?generatedBarcodeLabels = \[\];[\s\S]*?successMessage\.textContent = message;[\s\S]*?delete successModal\.dataset\.generatedBarcode;[\s\S]*?downloadBarcodeButton\.hidden = true;[\s\S]*?printBarcodeButton\.hidden = true;/);
});
