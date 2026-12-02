const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("global modal focus manager prevents aria-hidden on focused descendants", () => {
  const source = read("assets/js/modal-focus-manager.js");

  assert.match(source, /window\.SakamotoModalFocusManager/);
  assert.match(source, /Element\.prototype\.setAttribute/);
  assert.match(source, /normalizedName === "aria-hidden" && normalizedValue === "true"/);
  assert.match(source, /moveFocusBeforeAriaHidden\(this\)/);
  assert.match(source, /container\.contains\(active\)/);
  assert.match(source, /visibleModalOutside\(container\)/);
  assert.match(source, /safeFallback\(root\)/);
  assert.match(source, /state\.opener/);
  assert.match(source, /lastOutsideFocus/);
  assert.match(source, /function closeModal\(root\)/);
  assert.match(source, /hiddenOnCloseSelector/);
  assert.match(source, /hiddenClassOnCloseSelector/);
  assert.match(source, /topVisibleModal\(\)/);
  assert.match(source, /event\.key !== "Escape"/);
  assert.doesNotMatch(source, /forceCloseUnexpectedModal/);
  assert.doesNotMatch(source, /trustedActionWindowMs/);
  assert.match(source, /preventScroll:\s*true/);
  assert.match(source, /MutationObserver/);
  assert.match(source, /attributeFilter:\s*\["class", "hidden", "style", "aria-hidden"\]/);
});

test("owner and manager workspace loads the modal focus manager fallback", () => {
  const workspace = read("assets/js/role-workspace.js");

  assert.match(workspace, /ensureGlobalModalFocusManager/);
  assert.match(workspace, /modal-focus-manager\.js\?v=modal-focus-2/);
  assert.match(workspace, /window\.SakamotoModalFocusManager/);
});

test("shared api installs the modal focus manager for cashier and api-backed pages", () => {
  const api = read("assets/js/api.js");

  assert.match(api, /installGlobalModalFocusManager\(\);/);
  assert.match(api, /window\.SakamotoModalFocusManager/);
  assert.match(api, /Element\.prototype\.setAttribute/);
  assert.match(api, /moveFocusBeforeAriaHidden\(this\)/);
  assert.match(api, /function closeModal\(root\)/);
  assert.doesNotMatch(api, /forceCloseUnexpectedModal/);
  assert.doesNotMatch(api, /trustedActionWindowMs/);
});
