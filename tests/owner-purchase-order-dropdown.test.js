const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const page = fs.readFileSync(
  path.join(__dirname, "..", "views", "owner", "inventory", "add-purchase-order.html"),
  "utf8"
);

test("owner purchase order dropdowns use viewport space beyond the details card", function () {
  assert.match(page, /function updateSuggestionsHeight\(input, suggestions\) \{[\s\S]*?const dropdownTop = input\.getBoundingClientRect\(\)\.bottom \+ 4;[\s\S]*?const viewportSpace = window\.innerHeight - dropdownTop - 8;[\s\S]*?Math\.min\(220,\s*viewportSpace\)/);
  assert.doesNotMatch(page, /containerSpace|detailsCard\.getBoundingClientRect/);
  assert.match(page, /\.owner-page \.po-form-page \.supplier-field\s*\{[^}]*z-index:\s*7100 !important/);
});
