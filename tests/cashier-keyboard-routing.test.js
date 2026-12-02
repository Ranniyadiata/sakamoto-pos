const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const dashboard = fs.readFileSync(path.join(__dirname, "../views/cashier/dashboard.html"), "utf8");

test("native search entry only processes while the search is intentionally focused", function () {
  assert.match(dashboard, /function isEditableElement\(element\)/);
  assert.match(dashboard, /tagName === "INPUT" \|\| tagName === "TEXTAREA" \|\| tagName === "SELECT"/);
  assert.match(dashboard, /element\.isContentEditable/);
  assert.match(dashboard, /function isInlineSearchEntryActive\(\)/);
  assert.match(dashboard, /return !isPosModalOpen\(\) && document\.activeElement === inlineProductSearch/);
  assert.match(dashboard, /if \(!isInlineSearchEntryActive\(\)\) return;\s*const query = inlineProductSearch\.value\.trim\(\)/);
});

test("scanner input uses the timed global detector without focusing search", function () {
  assert.match(dashboard, /barcode-scanner-detector\.js\?v=timed-scan-1/);
  assert.match(dashboard, /createBarcodeScannerDetector\(\{/);
  assert.match(dashboard, /document\.addEventListener\("keydown", globalBarcodeScanner\.handleKeydown, true\)/);
  assert.match(dashboard, /shouldIgnore: shouldIgnoreGlobalScannerInput/);
  assert.match(dashboard, /onScan: processGlobalBarcodeScan/);
  assert.doesNotMatch(dashboard, /productBrowserSearch\.value \+= pressedKey/);
  assert.match(dashboard, /inlineProductSearch\.addEventListener\("blur", function \(\) \{\s*window\.clearTimeout\(inlineSearchTimer\)/);
});

test("global scans ignore editable fields and route without search focus", function () {
  assert.match(dashboard, /isEditableElement\(event && event\.target\) \|\| isEditableElement\(document\.activeElement\)/);
  assert.match(dashboard, /function processGlobalBarcodeScan\(scannedValue\)/);
  assert.match(dashboard, /addSearchMatch\(scan\.lookupValue\)/);
  const handler = dashboard.slice(dashboard.indexOf("function processGlobalBarcodeScan"), dashboard.indexOf("async function addExactInlineBarcodeMatch"));
  assert.doesNotMatch(handler, /focusSearch|\.focus\(/);
});

test("deferred search focus preserves an active editable field", function () {
  assert.match(dashboard, /function canFocusProductSearch\(\)/);
  assert.match(dashboard, /if \(!canFocusProductSearch\(\)\) return;\s*focusEditableOnDesktop\(inlineProductSearch, true\)/);
  assert.match(dashboard, /active\.closest\("\[hidden\], \[inert\]"\)/);
});

test("product selection cannot summon an editable keyboard on touch devices", function () {
  assert.match(dashboard, /function isTouchFirstDevice\(\)/);
  assert.match(dashboard, /window\.navigator\.maxTouchPoints/);
  assert.match(dashboard, /window\.matchMedia\("\(pointer: coarse\)"\)\.matches/);
  assert.match(dashboard, /window\.matchMedia\("\(hover: none\)"\)\.matches/);
  assert.match(dashboard, /function shouldAutoFocusEditable\(\)/);
  assert.match(dashboard, /!isTouchFirstDevice\(\) && window\.matchMedia\("\(min-width: 1025px\)"\)\.matches/);
  assert.match(dashboard, /addToCart\(product\);\s*focusSearch\(\)/);
  assert.doesNotMatch(dashboard, /inlineProductSearch\.focus\(\)/);
});
