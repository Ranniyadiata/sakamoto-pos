const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("barcode management table fills the panel on desktop and tablet", () => {
  const script = read("assets/js/barcode-management-page.js");
  const maxContentIndex = script.indexOf("width:max-content!important");
  const desktopOverrideIndex = script.indexOf("@media (min-width:761px)", maxContentIndex);
  const nextMobileOverrideIndex = script.indexOf("@media (max-width:760px)", desktopOverrideIndex);

  assert.ok(maxContentIndex > -1, "the older max-content rule should remain for cascade context");
  assert.ok(desktopOverrideIndex > maxContentIndex, "desktop/tablet fix should override max-content");
  assert.ok(nextMobileOverrideIndex > desktopOverrideIndex, "desktop/tablet fix should stay outside mobile rules");

  const desktopOverride = script.slice(desktopOverrideIndex, nextMobileOverrideIndex);
  assert.match(desktopOverride, /width:100%!important/);
  assert.match(desktopOverride, /min-width:0!important/);
  assert.match(desktopOverride, /table-layout:fixed!important/);
  assert.match(desktopOverride, /text-overflow:ellipsis!important/);
  assert.match(desktopOverride, /nth-child\(8\)/);
});

test("barcode pages load the refreshed management script", () => {
  const owner = read("views/owner/product/barcode.html");
  const manager = read("views/manager/product/Barcode-management.html");

  assert.match(owner, /barcode-management-page\.js\?v=barcode-export-mobile-1/);
  assert.match(manager, /barcode-management-page\.js\?v=barcode-export-mobile-1/);
});

test("barcode export control uses compact sizing only on mobile", () => {
  const script = read("assets/js/barcode-management-page.js");
  const mobileRuleIndex = script.indexOf("@media (max-width:480px)");
  const desktopRuleIndex = script.indexOf("@media (min-width:761px)", mobileRuleIndex);
  const mobileRule = script.slice(mobileRuleIndex, desktopRuleIndex);

  assert.ok(mobileRuleIndex > -1, "compact export sizing should be mobile-only");
  assert.match(mobileRule, /\.table-header > \.system-export-wrapper[\s\S]*?width:62px!important/);
  assert.match(mobileRule, /\.table-header > \.system-export-wrapper > \.system-select-button[\s\S]*?height:28px!important/);
  assert.match(mobileRule, /font-size:\.64rem!important/);
  assert.match(mobileRule, /system-select-menu[\s\S]*?width:64px!important/);
  assert.match(mobileRule, /system-select-option[\s\S]*?min-height:26px!important/);
  assert.match(script, /@media \(min-width:761px\)[\s\S]*?flex:0 0 92px!important/);
});

test("generate barcode button uses only its icon for the plus sign", () => {
  const script = read("assets/js/barcode-management-page.js");

  assert.match(script, /data-bulk-generate[\s\S]*?<svg[\s\S]*?Generate Barcode/);
  assert.doesNotMatch(script, /\+\s+Generate Barcode/);
});
