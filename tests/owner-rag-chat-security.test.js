const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { requireAuth } = require("../backend/middleware/authMiddleware");
const { allowRoles } = require("../backend/middleware/roleMiddleware");

const root = path.resolve(__dirname, "..");

test("Owner RAG route retains authentication and Owner-only role checks", function () {
  const route = fs.readFileSync(
    path.join(root, "backend", "routes", "ownerRagChatRoutes.js"),
    "utf8"
  );
  assert.match(route, /router\.use\(requireAuth, allowRoles\("owner"\)\)/);
});

test("Owner RAG authentication rejects anonymous requests", async function () {
  const result = {};
  const response = {
    status(status) {
      result.status = status;
      return this;
    },
    json(body) {
      result.body = body;
      return this;
    }
  };
  await requireAuth({ headers: {} }, response, function () {
    assert.fail("Anonymous request must not reach the route.");
  });
  assert.equal(result.status, 401);
});

test("Owner role middleware rejects non-Owner and allows Owner requests", function () {
  const checkRole = allowRoles("owner");
  const result = {};
  const response = {
    status(status) {
      result.status = status;
      return this;
    },
    json(body) {
      result.body = body;
      return this;
    }
  };
  let allowed = false;
  checkRole({ user: { role: "manager" } }, response, function () { allowed = true; });
  assert.equal(result.status, 403);
  assert.equal(allowed, false);

  checkRole({ user: { role: "owner" } }, response, function () { allowed = true; });
  assert.equal(allowed, true);
});
