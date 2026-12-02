const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");

const root = path.resolve(__dirname, "..");

test("owner and manager tax information pages load centered mobile section headings", () => {
  const ownerPage = fs.readFileSync(
    path.join(root, "views/owner/store/tax-information.html"),
    "utf8"
  );
  const managerPage = fs.readFileSync(
    path.join(root, "views/manager/store/tax-information.html"),
    "utf8"
  );
  const sharedModule = fs.readFileSync(
    path.join(root, "assets/js/owner-store-module.js"),
    "utf8"
  );

  for (const page of [ownerPage, managerPage]) {
    assert.match(page, /owner-store-module\.js\?v=tax-header-title-center-1/);
  }

  assert.match(
    sharedModule,
    /@media\(max-width:760px\)\{\.owner-page \.tax-receipt-page \.store-admin-card \.panel-header,\.manager-page \.tax-receipt-page \.store-admin-card \.panel-header\{align-items:center!important;flex-direction:row!important;justify-content:flex-start!important\}\}/
  );
});
