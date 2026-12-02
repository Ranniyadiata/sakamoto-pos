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

function cssBlock(source, selector) {
  const start = source.indexOf(selector + " {");
  assert.notEqual(start, -1, `${selector} block should exist`);
  const open = source.indexOf("{", start);
  const close = source.indexOf("}", open);
  return source.slice(open + 1, close);
}

test("voided sales mobile detail keeps sale fields before the item table", () => {
  const script = read("assets/js/void-reports.js");

  assert.ok(ordered(script, [
    "Original Sale Amount",
    "Discount Amount",
    "Tax Amount",
    "Final Amount",
    "Cashier Name",
    "Authorized Manager/Owner Name",
    "Authorized Role",
    "Void Reason",
    "Voided Sale Items",
    "<th>Item</th>",
    "<th>Category</th>",
    "<th>Qty</th>",
    "<th>Unit Price</th>",
    "<th>Line Total</th>"
  ]));
});

test("voided sales mobile item table uses separate horizontal scrolling", () => {
  const script = read("assets/js/void-reports.js");
  const mobileStart = script.indexOf("@media (max-width: 760px)");
  const mobileEnd = script.indexOf("@media (max-width: 340px)", mobileStart);
  assert.ok(mobileStart > -1, "mobile detail styles should exist");
  assert.ok(mobileEnd > mobileStart, "mobile detail styles should be bounded");

  const mobileCss = script.slice(mobileStart, mobileEnd);
  const contentBlock = cssBlock(mobileCss, ".void-detail-content");
  const sectionBlock = cssBlock(mobileCss, ".void-detail-items");
  const scrollerBlock = cssBlock(mobileCss, ".void-detail-items-scroll");

  assert.match(script, /class="void-detail-items-scroll"><table><thead><tr><th>Item<\/th><th>Category<\/th><th>Qty<\/th><th>Unit Price<\/th><th>Line Total<\/th><\/tr><\/thead><tbody>/);
  assert.match(script, /return "<tr><td>"/);
  assert.match(contentBlock, /overflow-y:\s*auto\s*!important/);
  assert.match(contentBlock, /overflow-x:\s*hidden\s*!important/);
  assert.match(sectionBlock, /overflow:\s*visible\s*!important/);
  assert.doesNotMatch(sectionBlock, /display:\s*none|visibility:\s*hidden|max-height|height:\s*0/);
  assert.match(scrollerBlock, /overflow-x:\s*auto\s*!important/);
  assert.match(scrollerBlock, /overflow-y:\s*visible\s*!important/);
  assert.doesNotMatch(scrollerBlock, /display:\s*none|visibility:\s*hidden|max-height|height:\s*0/);
});

test("manager and owner voided sales pages load refreshed report script", () => {
  const manager = read("views/manager/reports/Voided-sales.html");
  const owner = read("views/owner/reports/voided-sales.html");

  assert.match(manager, /void-reports\.js\?v=void-sales-time-filter-1/);
  assert.match(owner, /void-reports\.js\?v=void-sales-time-filter-1/);
});
