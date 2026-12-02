const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const dashboard = fs.readFileSync(path.join(root, "views/cashier/dashboard.html"), "utf8");
const cashierStyles = fs.readFileSync(path.join(root, "views/cashier/assets/cashier.css"), "utf8");

function extractFunction(name, dependencies) {
  const match = dashboard.match(new RegExp(
    "    function " + name + "\\([^)]*\\) \\{[\\s\\S]*?\\n    \\}"
  ));
  assert.ok(match, name + " should exist");
  const dependencyNames = Object.keys(dependencies || {});
  return Function.apply(null, dependencyNames.concat("return (" + match[0].trim() + ");"))(
    ...dependencyNames.map(function (dependencyName) {
      return dependencies[dependencyName];
    })
  );
}

const roundQuantity = extractFunction("roundQuantity");
const composeKeypadValue = extractFunction("composeKeypadValue");
const canAddProduct = function (product, quantityToAdd, currentQuantity) {
  const stock = Number(product.inStock);
  return !Number.isFinite(stock) || stock > 0 && currentQuantity + quantityToAdd <= stock;
};
const updateCartQuantity = extractFunction("updateCartQuantity", { roundQuantity, canAddProduct });

test("cashier cart quantity can be entered directly with a numeric keypad", function () {
  assert.match(dashboard, /<input class="qty-input qty-display" type="number" inputmode="' \+ \(isWeightVolume \? 'decimal' : 'numeric'\)/);
  assert.match(dashboard, /data-quantity-input=/);
  assert.match(dashboard, /input\.addEventListener\("change"/);
  assert.match(dashboard, /input\.addEventListener\("keydown"/);
  assert.match(dashboard, /keypadTarget\.type === "quantity"\)\s*\{\s*updateQuantityFromKeypad\(key\)/);
  assert.match(dashboard, /keypadTarget = \{ type: "quantity", id: input\.dataset\.quantityInput \}/);
  assert.match(dashboard, /function updateQuantityFromKeypad\(key\)/);
  assert.match(dashboard, /if \(result === "updated"\) \{\s*renderCart\(\)/);
  assert.match(cashierStyles, /\.qty-controls\.qty-controls-increase-only \.qty-input:focus/);
});

test("POS keypad appends, replaces, clears, and deletes digits in the selected input", function () {
  assert.equal(composeKeypadValue("0.00", "5", false), "5");
  assert.equal(composeKeypadValue("25", "1", false), "251");
  assert.equal(composeKeypadValue("25", "1", true), "1");
  assert.equal(composeKeypadValue("25", "clear", false), "0");
  assert.equal(composeKeypadValue("25", "back", false), "2");
});

test("quantity can increase directly but cannot decrease", function () {
  const item = { product: { soldBy: "unit", inStock: 20 }, quantity: 10 };

  assert.equal(updateCartQuantity(item, "11"), "updated");
  assert.equal(item.quantity, 11);
  assert.equal(updateCartQuantity(item, "9"), "decrease");
  assert.equal(item.quantity, 11);
});

test("quantity entry rejects amounts above stock and invalid unit quantities", function () {
  const item = { product: { soldBy: "unit", inStock: 12 }, quantity: 10 };

  assert.equal(updateCartQuantity(item, "13"), "stock");
  assert.equal(item.quantity, 10);
  assert.equal(updateCartQuantity(item, "10.5"), "invalid");
  assert.equal(updateCartQuantity(item, ""), "invalid");
});

test("weight and volume quantities allow up to three decimals and remain increase-only", function () {
  const item = { product: { soldBy: "weight_volume", inStock: 5 }, quantity: 1.25 };

  assert.equal(updateCartQuantity(item, "1.5"), "updated");
  assert.equal(item.quantity, 1.5);
  assert.equal(updateCartQuantity(item, "1.4"), "decrease");
  assert.equal(updateCartQuantity(item, "1.5005"), "invalid");
  assert.equal(item.quantity, 1.5);
});
