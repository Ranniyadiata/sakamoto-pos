const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

function ordered(source, labels) {
  let position = -1;
  for (const label of labels) {
    const next = source.indexOf(label, position + 1);
    if (next === -1) return false;
    position = next;
  }
  return true;
}

function mobileCss(source) {
  const start = source.indexOf("@media (max-width: 760px)");
  const end = source.indexOf("@media (max-width: 340px)", start);
  assert.ok(start > -1, "mobile void report styles should exist");
  assert.ok(end > start, "mobile void report styles should be bounded");
  return source.slice(start, end);
}

function cssBlock(source, selector) {
  const start = source.indexOf(selector + " {");
  assert.notEqual(start, -1, `${selector} block should exist`);
  const open = source.indexOf("{", start);
  const close = source.indexOf("}", open);
  return source.slice(open + 1, close);
}

test("voided items detail keeps every mobile field through void reason", () => {
  const script = read("assets/js/void-reports.js");

  assert.ok(ordered(script, [
    "Date & Time",
    "Void ID",
    "Branch",
    "Product Name",
    "Category",
    "Quantity Voided",
    "Unit Price",
    "Total Amount Voided",
    "Cashier Name",
    "Authorized Manager/Owner Name",
    "Authorized Role",
    "Void Reason"
  ]));
});

test("voided items mobile modal centers in the viewport and scrolls only the body", () => {
  const css = mobileCss(read("assets/js/void-reports.js"));
  const backdropBlock = cssBlock(css, ".void-detail-backdrop");
  const cardBlock = cssBlock(css, ".void-detail-card");
  const headerBlock = cssBlock(css, ".void-detail-header");
  const contentBlock = cssBlock(css, ".void-detail-content");

  assert.match(backdropBlock, /align-items:\s*center\s*!important/);
  assert.match(backdropBlock, /justify-content:\s*center\s*!important/);
  assert.match(backdropBlock, /max-height:\s*100dvh\s*!important/);
  assert.match(backdropBlock, /overflow:\s*hidden\s*!important/);
  assert.match(cardBlock, /display:\s*flex\s*!important/);
  assert.match(cardBlock, /flex-direction:\s*column\s*!important/);
  assert.match(cardBlock, /max-height:\s*100%\s*!important/);
  assert.match(cardBlock, /height:\s*auto\s*!important/);
  assert.match(cardBlock, /overflow:\s*hidden\s*!important/);
  assert.match(headerBlock, /flex:\s*0 0 auto\s*!important/);
  assert.match(headerBlock, /position:\s*relative\s*!important/);
  assert.match(contentBlock, /flex:\s*1 1 auto\s*!important/);
  assert.match(contentBlock, /min-height:\s*0\s*!important/);
  assert.match(contentBlock, /overflow-y:\s*auto\s*!important/);
  assert.match(contentBlock, /overflow-x:\s*hidden\s*!important/);
  assert.doesNotMatch(backdropBlock, /align-items:\s*flex-start/);
  assert.doesNotMatch(cardBlock, /height:\s*100vh/);
});

test("manager and owner voided items pages load refreshed report script", () => {
  const manager = read("views/manager/reports/Voided-items.html");
  const owner = read("views/owner/reports/voided-items.html");

  assert.match(manager, /void-reports\.js\?v=void-items-filter-sync-1/);
  assert.match(owner, /void-reports\.js\?v=void-items-filter-sync-1/);
});
