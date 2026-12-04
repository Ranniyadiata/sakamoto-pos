const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const css = fs.readFileSync(path.join(root, "views/cashier/assets/cashier.css"), "utf8");
const dashboard = fs.readFileSync(path.join(root, "views/cashier/dashboard.html"), "utf8");

test("laptop reward validation modal is compact and hides details for alert-only states", function () {
  const desktopRule = css.slice(css.indexOf("/* Laptop reward alerts should stay compact."));

  assert.match(desktopRule, /@media \(min-width: 1024px\)/);
  assert.match(desktopRule, /\[data-reward-validation-modal\]\.checkout-modal:not\(\[hidden\]\)[\s\S]*?\.reward-validation-card[\s\S]*?width: min\(480px, calc\(100vw - 48px\)\) !important/);
  assert.match(desktopRule, /\[data-reward-validation-modal\][\s\S]*?\.checkout-detail-list\[hidden\][\s\S]*?display: none !important/);
  assert.match(dashboard, /cashier\.css\?[^\"]*reward-modal-desktop=1/);
});
