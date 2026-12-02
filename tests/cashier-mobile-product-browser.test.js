const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const page = fs.readFileSync(path.join(root, "views/cashier/dashboard.html"), "utf8");
const style = fs.readFileSync(path.join(root, "views/cashier/assets/cashier.css"), "utf8");

test("cashier dashboard serves the compact mobile product browser styles", function () {
  assert.match(page, /product-card-wrap-fix=2/);
  assert.match(style, /\/\* Compact Browse Products cards and contain scrolling on phone screens\. \*\//);
  assert.match(style, /@media \(max-width: 520px\)/);
});

test("mobile product browser contains scrolling inside the list", function () {
  assert.match(style, /\.product-browser-panel \{[\s\S]*?grid-template-rows: auto auto minmax\(0, 1fr\)/);
  assert.match(style, /\.product-browser-table-wrap \{[\s\S]*?overflow-y: auto/);
  assert.match(style, /\.product-browser-panel \{[\s\S]*?overflow: hidden/);
});

test("mobile product rows use compact product cards", function () {
  assert.match(style, /body\.pos-terminal \.product-browser \.product-browser-table tr \{\s*display: grid !important;\s*grid-template-columns: minmax\(0, 1fr\) auto/);
  assert.match(style, /body\.pos-terminal \.product-browser \.product-browser-table td::before \{\s*content: none !important/);
  assert.match(style, /body\.pos-terminal \.product-browser \.product-browser-table td:last-child \.small-button \{\s*width: 72px !important/);
  assert.match(style, /grid-row: 2 !important;\s*width: auto !important;\s*margin-top: 2px !important/);
});

test("tablet and laptop cashier product cards expand for wrapped text", function () {
  const tabletStyles = style.slice(style.indexOf("/* Keep wrapped product names and categories in independent, content-sized rows. */"));
  assert.match(tabletStyles, /@media \(min-width: 761px\) and \(max-width: 1366px\)/);
  assert.match(tabletStyles, /\.inline-product-card \{[\s\S]*?display: flex !important;[\s\S]*?flex-direction: column !important;[\s\S]*?height: auto !important;[\s\S]*?min-height: 96px !important/);
  assert.match(tabletStyles, /\.inline-product-name,[\s\S]*?flex: 0 0 auto !important;[\s\S]*?max-height: none !important;[\s\S]*?white-space: normal !important;[\s\S]*?overflow-wrap: anywhere !important/);
  assert.match(tabletStyles, /\.inline-product-meta \{[\s\S]*?margin-top: auto !important/);
});

test("tablet product list fills its grid row and remains touch-scrollable", function () {
  const tabletStart = style.indexOf("/* Fluid cashier layout for the supported tablet viewport range. */");
  const tabletEnd = style.indexOf("/* Reinforce the same proportional tracks", tabletStart);
  const tabletStyles = style.slice(tabletStart, tabletEnd);

  assert.ok(tabletStart >= 0);
  assert.match(tabletStyles, /\.inline-product-list \{[\s\S]*height:\s*auto\s*!important[\s\S]*align-self:\s*stretch\s*!important[\s\S]*overflow-y:\s*auto\s*!important[\s\S]*-webkit-overflow-scrolling:\s*touch\s*!important/);
});
