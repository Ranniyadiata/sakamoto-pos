const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const dashboard = fs.readFileSync(path.join(root, "views/cashier/dashboard.html"), "utf8");
const heldOrders = fs.readFileSync(path.join(root, "views/cashier/held-orders.html"), "utf8");
const cashierSettings = fs.readFileSync(path.join(root, "views/cashier/settings.html"), "utf8");
const cashierStyles = fs.readFileSync(path.join(root, "views/cashier/assets/cashier.css"), "utf8");
const ownerReceipts = fs.readFileSync(path.join(root, "views/owner/reports/receipts.html"), "utf8");
const ownerSuppliers = fs.readFileSync(path.join(root, "views/owner/inventory/suppliers.html"), "utf8");
const ownerInventoryCounts = fs.readFileSync(path.join(root, "views/owner/inventory/inventory-counts.html"), "utf8");
const databaseConfig = fs.readFileSync(path.join(root, "backend/config/database.js"), "utf8");

test("cashier POS renders Philippine peso amounts with UTF-8", function () {
  assert.match(dashboard, /<meta charset="UTF-8">/i);
  assert.match(dashboard, /data-top-total>&#8369;0\.00/);
  assert.match(dashboard, /class="amount-input-currency"[^>]*>&#8369;/);
  assert.match(dashboard, /type="text" value="0\.00"[^>]*data-amount/);
  assert.match(cashierStyles, /\.amount-input-currency\s*\{\s*position:\s*absolute/);

  const formatterSource = dashboard.match(/function formatMoney\(value\)\s*\{([\s\S]*?)\n\s*\}/);
  assert.ok(formatterSource, "POS currency formatter exists");

  const formatMoney = new Function("value", formatterSource[1]);
  assert.equal(formatMoney(25), "\u20b125.00");
  assert.equal(formatMoney(50), "\u20b150.00");
  assert.equal(formatMoney(0), "\u20b10.00");
});

test("cashier and owner templates preserve Unicode labels without mojibake", function () {
  assert.match(cashierSettings, /← Return to Cashier/);
  assert.match(heldOrders, /return "—"/);
  assert.match(dashboard, /restricted \? " · Approval"/);
  assert.match(dashboard, /\|\| "—"/);
  assert.match(ownerReceipts, /Total Sales Amount<\/span><strong class="summary-value">₱0\.00/);
  assert.match(ownerReceipts, /Total Refund Amount<\/span><strong class="summary-value">₱0\.00/);
  assert.doesNotMatch(
    [cashierSettings, heldOrders, dashboard, ownerReceipts, ownerSuppliers, ownerInventoryCounts].join("\n"),
    /Ã|Â|â€|�/
  );
});

test("MySQL connection uses an utf8mb4 collation", function () {
  assert.match(databaseConfig, /charset:\s*"UTF8MB4_UNICODE_CI"/);
});
