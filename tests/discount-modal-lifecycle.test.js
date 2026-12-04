const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("discount edit modal uses the shared modal open and close lifecycle", () => {
  const source = read("assets/js/discount-page.js");

  assert.match(source, /data-discount-modal hidden aria-hidden="true"/);
  assert.match(source, /modal\.hidden = false/);
  assert.match(source, /modal\.setAttribute\("aria-hidden", "false"\)/);
  assert.match(source, /modal\.classList\.add\("open"\)/);
  assert.match(source, /SakamotoModalFocusManager\.beforeHide\(modal\)/);
  assert.match(source, /modal\.classList\.remove\("open"\)/);
  assert.match(source, /modal\.hidden = true/);
  assert.match(source, /modal\.setAttribute\("aria-hidden", "true"\)/);
});

test("owner and manager discount pages load the cache-busted lifecycle script", () => {
  const owner = read("views/owner/product/discount.html");
  const manager = read("views/manager/product/discounts.html");

  assert.match(owner, /discount-page\.js\?v=discount-branches-fix-20261204-1/);
  assert.match(manager, /discount-page\.js\?v=discount-branches-fix-20261204-1/);
});

test("discount branch options render the loaded store list without an undefined branches variable", () => {
  const source = read("assets/js/discount-page.js");
  const renderStart = source.indexOf("function renderBranchOptions() {");
  const renderEnd = source.indexOf("\n    function openModal", renderStart);
  const renderBranchOptions = source.slice(renderStart, renderEnd);

  assert.match(renderBranchOptions, /stores\.length/);
  assert.match(renderBranchOptions, /stores\.map\(/);
  assert.doesNotMatch(renderBranchOptions, /branches\.(?:length|map)\b/);
});
