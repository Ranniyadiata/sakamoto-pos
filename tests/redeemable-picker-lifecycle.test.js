const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

function functionBody(source, name) {
  const marker = "function " + name + "(";
  const start = source.indexOf(marker);
  assert.ok(start >= 0, "function should exist: " + name);
  const nextFunction = source.indexOf("\n    function ", start + marker.length);
  return source.slice(start, nextFunction >= 0 ? nextFunction : source.length);
}

test("redeemable edit modal does not auto-open the inventory product picker", () => {
  const source = read("assets/js/redeemable-items-page.js");
  const openModal = functionBody(source, "openModal");

  assert.match(openModal, /modal\.classList\.remove\("hidden"\)/);
  assert.match(openModal, /modal\.setAttribute\("aria-hidden", "false"\)/);
  assert.match(openModal, /productResults\.hidden = true/);
  assert.match(openModal, /closeButton\.focus\(\{ preventScroll: true \}\)/);
  assert.doesNotMatch(openModal, /loadProductOptions\(\{ search: ""/);
  assert.doesNotMatch(openModal, /productSearchInput\.focus/);
});

test("redeemable inventory picker opens from explicit user interaction", () => {
  const source = read("assets/js/redeemable-items-page.js");
  const closeModal = functionBody(source, "closeModal");

  assert.match(source, /productSearchInput\.addEventListener\("focus"/);
  assert.match(source, /productSearchInput\.addEventListener\("click"/);
  assert.match(source, /function openProductPicker\(\)/);
  assert.match(source, /function showSelectedProductOption\(\)/);
  assert.match(source, /currentValue === productLabel\(selectedProduct\)/);
  assert.match(source, /products = \[selectedProduct\]/);
  assert.match(closeModal, /SakamotoModalFocusManager\.beforeHide\(modal\)/);
});

test("owner and manager redeemable pages load the current cache-busted script", () => {
  const owner = read("views/owner/product/redeemable-items.html");
  const manager = read("views/manager/product/redeemable-items.html");

  assert.match(owner, /redeemable-items-page\.js\?v=redeemable-delete-modal-1/);
  assert.match(manager, /redeemable-items-page\.js\?v=redeemable-delete-modal-1/);
});
