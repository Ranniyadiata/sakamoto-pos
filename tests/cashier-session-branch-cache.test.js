const test = require("node:test");
const assert = require("node:assert/strict");
const { mayReuseCachedSessionUser } = require("../backend/middleware/authMiddleware");

test("multi-branch cashier sessions do not reuse process-local branch context", function () {
  assert.equal(mayReuseCachedSessionUser({ user: {
    role: "cashier",
    assignedBranches: [{ id: 1 }, { id: 2 }]
  } }), false);
  assert.equal(mayReuseCachedSessionUser({ user: {
    role: "cashier",
    assignedBranches: []
  } }), false);
});

test("single-branch cashiers and non-cashier sessions retain the existing refresh cache", function () {
  assert.equal(mayReuseCachedSessionUser({ user: {
    role: "cashier",
    assignedBranches: [{ id: 1 }]
  } }), true);
  assert.equal(mayReuseCachedSessionUser({ user: {
    role: "owner",
    assignedBranches: [{ id: 1 }, { id: 2 }]
  } }), true);
  assert.equal(mayReuseCachedSessionUser({ user: null }), true);
});
