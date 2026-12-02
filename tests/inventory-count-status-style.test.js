const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("Owner and Manager Inventory Counts use compact rectangular status badges", function () {
  const owner = read("views/owner/inventory/inventory-counts.html");
  const manager = read("views/manager/inventory-management/Inventory-counts.html");

  [owner, manager].forEach(function (page) {
    assert.match(page, /\.status-pill\s*\{[\s\S]*?min-height:\s*22px !important[\s\S]*?border-radius:\s*2px !important/);
    assert.doesNotMatch(page, /\.status-pill\s*\{[^}]*border-radius:\s*999px/);
    assert.match(page, /\.status-progress\s*\{[\s\S]*?background:\s*#fff3cd !important[\s\S]*?border-color:\s*#e5c564 !important[\s\S]*?color:\s*#7a4d00 !important/);
    assert.match(page, /\.status-completed\s*\{[\s\S]*?background:\s*#e8f5ee !important[\s\S]*?border-color:\s*#b9dfc8 !important[\s\S]*?color:\s*#21643d !important/);
    assert.match(page, /count\.status === "Completed" \? "status-completed" : "status-progress"/);
  });
});
