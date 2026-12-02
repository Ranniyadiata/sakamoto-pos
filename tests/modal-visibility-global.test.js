const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

function blockBetween(source, startText, endText) {
  const start = source.indexOf(startText);
  assert.ok(start >= 0, "start marker should exist: " + startText);
  const end = source.indexOf(endText, start + startText.length);
  assert.ok(end > start, "end marker should exist: " + endText);
  return source.slice(start, end);
}

test("owner and manager tablet modal fit only targets already-open overlays", () => {
  const css = read("assets/css/role-workspace.css");
  const block = blockBetween(css, "/* Final tablet modal fit pass.", "/* EOF notification date picker mirror");

  assert.match(block, /\.modal-overlay\.open/);
  assert.match(block, /\.confirm-modal-backdrop\.open/);
  assert.match(block, /\.save-confirmation-modal\.open/);
  assert.match(css, /\[aria-hidden="true"\][\s\S]*display:\s*none\s*!important/);
  assert.doesNotMatch(block, /\.modal-overlay,\s*\r?\n/);
  assert.doesNotMatch(block, /\.confirm-modal-backdrop,\s*\r?\n/);
  assert.doesNotMatch(block, /\.save-confirmation-modal,\s*\r?\n/);
});

test("cashier tablet modal fit only targets already-open overlays", () => {
  const css = read("views/cashier/assets/cashier.css");
  const block = blockBetween(css, "/* Final tablet modal fit pass.", "/* Landscape tablets:");

  assert.match(block, /\.checkout-modal:not\(\[hidden\]\)/);
  assert.match(block, /\.receipt-modal:not\(\[hidden\]\)/);
  assert.match(block, /\.cashier-profile-modal\.open/);
  assert.match(block, /\.product-browser:not\(\[hidden\]\)/);
  assert.match(css, /\[aria-hidden="true"\]\s*\{\s*display:\s*none\s*!important/);
  assert.doesNotMatch(block, /\.checkout-modal,\s*\r?\n/);
  assert.doesNotMatch(block, /\.receipt-modal,\s*\r?\n/);
  assert.doesNotMatch(block, /\.product-browser\s*\r?\n/);
});

test("runtime mobile modal styles only target visible modal states", () => {
  const workspace = read("assets/js/role-workspace.js");
  const block = blockBetween(workspace, "function injectMobileModalCenteringStyles()", "function injectMobilePaginationStyles()");

  assert.match(block, /\.modal-overlay\.modal-overlay\.open/);
  assert.match(block, /\.confirm-modal-backdrop\.confirm-modal-backdrop\.open/);
  assert.match(block, /\.save-confirmation-modal\.save-confirmation-modal\.open/);
  assert.match(block, /\[aria-hidden="true"\][\s\S]*display:\s*none\s*!important/);
  assert.doesNotMatch(block, /\.modal-overlay\.modal-overlay,\s*\r?\n/);
  assert.doesNotMatch(block, /\.save-confirmation-modal\.save-confirmation-modal,\s*\r?\n/);
});
