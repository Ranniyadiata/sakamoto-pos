const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("purchase order details show each item's variant without adding a table column", function () {
  const service = read("backend/services/purchaseOrderService.js");
  assert.match(service, /product_variants\.variant_name/);
  assert.match(service, /variantName: row\.variant_name \|\| ""/);

  for (const relativePath of [
    "views/owner/inventory/purchase-order-details.html",
    "views/manager/inventory-management/purchase-order-details.html"
  ]) {
    const page = read(relativePath);
    assert.match(page, /<strong>\$\{escapeHtml\(item\.itemName\)\}<\/strong>\s*<span>\$\{escapeHtml\(item\.variantName \? "Variant: " \+ item\.variantName : ""\)\}<\/span>/);
    assert.doesNotMatch(page, /<th>Variant<\/th>/);
  }
});

test("purchase order PDFs include variant names in the existing item description", function () {
  const service = read("backend/services/purchaseOrderService.js");
  const start = service.indexOf("function purchaseOrderPdfContent(order, options)");
  const end = service.indexOf("\nfunction purchaseOrderItemName(", start);
  const pdfContent = service.slice(start, end);

  assert.match(pdfContent, /const variantName = purchaseOrderItemVariantName\(item\)/);
  assert.match(pdfContent, /20 \+ \(variantName \? 12 : 0\) \+ \(sku \? 12 : 0\)/);
  assert.match(pdfContent, /truncatePdfText\("Variant: " \+ variantName, 52\)/);
  assert.match(service, /function purchaseOrderItemVariantName\(item\) \{\s*return nullableText\(item && \(item\.variantName \|\| item\.variant_name\)\);/);
});
