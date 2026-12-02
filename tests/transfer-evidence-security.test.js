const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const service = fs.readFileSync(path.join(root, "backend", "services", "transferOrderService.js"), "utf8");
const routes = fs.readFileSync(path.join(root, "backend", "routes", "sharedRoutes.js"), "utf8");
const evidenceApi = fs.readFileSync(path.join(root, "backend", "api", "shared", "transferEvidenceApi.js"), "utf8");
const staticRoutes = fs.readFileSync(path.join(root, "backend", "routes", "staticRoutes.js"), "utf8");

test("transfer evidence is returned through an authenticated branch-checked endpoint", function () {
  assert.match(service, /function protectedEvidenceUrl\(value\)/);
  assert.match(service, /\/api\/shared\/transfer-evidence\//);
  assert.match(service, /async function getTransferEvidenceFile\(fileName, user\)/);
  assert.match(service, /!canAccessTransfer\(rows\[0\], user\)/);
  assert.match(routes, /router\.use\("\/transfer-evidence", allowRoles\("owner", "manager", "admin"\)/);
  assert.match(evidenceApi, /Cache-Control.*private, no-store/s);
  assert.ok(staticRoutes.indexOf("/assets/uploads/transfer-evidence/*") < staticRoutes.indexOf('router.use("/assets", express.static'));
});

test("transfer evidence file names are restricted before filesystem access", function () {
  assert.match(service, /\^\[a-z0-9\]\[a-z0-9\._-\]\{0,254\}\\\.\(\?:jpg\|jpeg\|png\|webp\)/);
  assert.match(service, /absolutePath\.startsWith\(uploadsRoot \+ path\.sep\)/);
});
