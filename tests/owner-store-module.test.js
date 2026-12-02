const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");

const root = path.resolve(__dirname, "..");

test("owner and manager store pages use module attributes recognized by the shared store module", () => {
  const moduleSource = fs.readFileSync(
    path.join(root, "assets/js/owner-store-module.js"),
    "utf8"
  );
  const modeMatch = moduleSource.match(/const mode = ([^;]+);/);

  assert.ok(modeMatch, "the shared store module should read its page mode");
  assert.match(modeMatch[1], /mount\.dataset\.managerStoreModule/);
  assert.match(modeMatch[1], /mount\.dataset\.ownerStoreModule/);

  [
    ["views/owner/store/tax-information.html", "owner", "tax"],
    ["views/owner/store/branch-management.html", "owner", "branches"],
    ["views/owner/store/loyalty-settings.html", "owner", "loyalty"],
    ["views/owner/store/settings.html", "owner", "settings"],
    ["views/manager/store/tax-information.html", "manager", "tax"],
    ["views/manager/store/branch-management.html", "manager", "branches"],
    ["views/manager/store/loyalty-settings.html", "manager", "loyalty"],
    ["views/manager/store/settings.html", "manager", "settings"],
    ["views/manager/store/store-information.html", "manager", "info"]
  ].forEach(([relativePath, role, mode]) => {
    const page = fs.readFileSync(path.join(root, relativePath), "utf8");
    assert.match(
      page,
      new RegExp(`<div data-${role}-store-module="${mode}" hidden><\\/div>`),
      relativePath
    );
  });
});

test("loyalty expiration settings omit custom day selection", () => {
  const moduleSource = fs.readFileSync(
    path.join(root, "assets/js/owner-store-module.js"),
    "utf8"
  );
  const ownerPage = fs.readFileSync(
    path.join(root, "views/owner/store/loyalty-settings.html"),
    "utf8"
  );
  const managerPage = fs.readFileSync(
    path.join(root, "views/manager/store/loyalty-settings.html"),
    "utf8"
  );

  assert.doesNotMatch(moduleSource, /Custom Days|loyaltyCustomExpirationRadio/);
  assert.match(moduleSource, /loyaltyExpirationRadio\("none", "No Expiration"/);
  assert.match(moduleSource, /loyaltyExpirationRadio\("30", "30 Days"/);
  assert.match(moduleSource, /loyaltyExpirationRadio\("90", "90 Days"/);
  assert.match(moduleSource, /loyaltyExpirationRadio\("365", "1 Year"/);
  assert.match(ownerPage, /owner-store-module\.js\?v=loyalty-expiration-no-custom-1/);
  assert.match(managerPage, /owner-store-module\.js\?v=loyalty-expiration-no-custom-1/);
});
