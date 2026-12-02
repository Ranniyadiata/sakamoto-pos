const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("owner and manager customer navigation use one direct Customer List link", function () {
  const ownerNav = read("views/owner/assets/owner-nav.js");
  const managerNav = read("views/manager/assets/manager-nav.js");

  assert.match(ownerNav, /label:\s*"Customer List"[\s\S]*?href:\s*"customers\/customer\.html"/);
  assert.match(managerNav, /label:\s*"Customer List"[\s\S]*?href:\s*"customer\/customer\.html"/);
  assert.doesNotMatch(ownerNav, /\["Loyalty History"|\["Point Adjustment"/);
  assert.doesNotMatch(managerNav, /\["Loyalty History"|\["Point Adjustment"/);
});

test("customer details modal keeps essential global loyalty information", function () {
  const moduleSource = read("assets/js/customer-list-page.js");
  [
    "Phone Number",
    "Email",
    "Customer ID",
    "Date Registered",
    "Loyalty Summary",
    "Total Points",
    "Available Points",
    "Redeemed Points",
    "Earned History",
    "Redemption History"
  ].forEach(function (label) {
    assert.match(moduleSource, new RegExp(label));
  });
  assert.doesNotMatch(moduleSource, /Customer Information|customer-avatar|Unassigned Branch|<th>Branch<\/th>/);
  assert.match(moduleSource, /customerAccountId:\s*selectedCustomer\.id/);
});

test("legacy loyalty pages redirect to Customer List", function () {
  [
    "views/owner/customers/loyalty-history.html",
    "views/owner/customers/point-adjustment.html",
    "views/manager/customer/loyalty-history.html",
    "views/manager/customer/point-adjustment.html"
  ].forEach(function (relativePath) {
    assert.match(read(relativePath), /window\.location\.replace\("customer\.html"\)/);
  });
});
