const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const page = fs.readFileSync(
  path.join(__dirname, "..", "views", "manager", "inventory-management", "add-purchase-order.html"),
  "utf8"
);

test("manager supplier dropdown loads independently and overlays the details card", function () {
  assert.match(page, /id="supplier"[^>]*autocomplete="off"/);
  assert.match(page, /data-supplier-suggestions hidden/);
  assert.match(page, /const supplierPromise = Promise\.resolve\(\)\.then[\s\S]*?getSuppliers\(\)[\s\S]*?renderSupplierSuggestions\(\)/);
  assert.match(page, /const results = await Promise\.all\(\[[\s\S]*?getProducts\(\),[\s\S]*?getStores\(\)/);
  assert.doesNotMatch(page, /if \(supplierSuggestions\) supplierSuggestions\.innerHTML = "";\s*itemOptions\.innerHTML/);
  assert.match(page, /\.owner-page \.supplier-field,\s*\.manager-page \.supplier-field\s*\{[^}]*z-index:\s*20 !important/);
  assert.match(page, /\.manager-page \.po-form-page \.supplier-field\s*\{[^}]*z-index:\s*7100 !important/);
  assert.match(page, /\.supplier-suggestions\s*\{[\s\S]*?position:\s*absolute;[\s\S]*?max-height:\s*220px;[\s\S]*?overflow-y:\s*auto;/);
  assert.match(page, /\.supplier-suggestions\.viewport-positioned\s*\{[\s\S]*?position:\s*fixed;[\s\S]*?z-index:\s*10000/);
  assert.match(page, /Math\.min\(220,\s*viewportSpace\)/);
  assert.doesNotMatch(page, /containerSpace|detailsCard\.getBoundingClientRect/);
  assert.match(page, /document\.body\.appendChild\(supplierSuggestions\)/);
  assert.match(page, /supplierSuggestionsParent\.insertBefore/);
  assert.match(page, /positionSupplierSuggestions\(\)/);
  assert.match(page, /supplierInput\.addEventListener\("click", showSupplierSuggestions\)/);
  assert.match(page, /hideSupplierSuggestions\(\);[\s\S]*?item-search-field/);
});
