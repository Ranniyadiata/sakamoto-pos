const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");

function countRoleGroupings(relativePath) {
  const source = fs.readFileSync(path.join(root, relativePath), "utf8");
  return (source.match(/GROUP BY users\.id,\s*roles\.name/g) || []).length;
}

test("user and role aggregate queries comply with TiDB ONLY_FULL_GROUP_BY", function () {
  assert.equal(countRoleGroupings("backend/middleware/authMiddleware.js"), 1);
  assert.equal(countRoleGroupings("backend/services/authService.js"), 1);
  assert.equal(countRoleGroupings("backend/services/employeeService.js"), 3);
  assert.equal(countRoleGroupings("backend/services/notificationService.js"), 2);
});
