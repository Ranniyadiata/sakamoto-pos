const test = require("node:test");
const assert = require("node:assert/strict");
const pool = require("../backend/config/database");
const env = require("../backend/config/env");
const authMiddleware = require("../backend/middleware/authMiddleware");
const store = require("../backend/services/persistentSessionStore");

test("persistent session storage hashes tokens and omits transient refresh promises", async function () {
  const originalExecute = pool.execute;
  const calls = [];
  let savedJson = "";
  pool.execute = async function (sql, params) {
    calls.push({ sql: String(sql), params: params || [] });
    if (/INSERT INTO app_sessions/.test(String(sql))) savedJson = params[1];
    if (/SELECT session_data, created_at_ms, last_seen_at_ms FROM app_sessions/.test(String(sql))) {
      const saved = JSON.parse(savedJson);
      return [[{ session_data: savedJson, created_at_ms: saved.createdAt, last_seen_at_ms: saved.lastSeenAt }], []];
    }
    return [{ affectedRows: 1 }, []];
  };
  try {
    await store.saveSession("test-secret-session-token", {
      user: { id: 5, role: "manager" }, createdAt: Date.now(), lastSeenAt: Date.now(), refreshPromise: Promise.resolve()
    });
    const save = calls.find((call) => /INSERT INTO app_sessions/.test(call.sql));
    assert.ok(save);
    assert.notEqual(save.params[0], "test-secret-session-token");
    assert.equal(save.params[0].length, 64);
    assert.equal(JSON.parse(save.params[1]).refreshPromise, undefined);
    const loaded = await store.loadSession("test-secret-session-token");
    assert.equal(loaded.user.id, 5);
    assert.equal(loaded.user.role, "manager");
  } finally {
    pool.execute = originalExecute;
  }
});

test("warm cashier instances reload the persistent active branch before API requests", async function () {
  const originalLoad = store.loadSession;
  const originalTouch = store.touchSession;
  const now = Date.now();
  const token = authMiddleware.createSession({
    id: 8,
    role: "cashier",
    assignedBranches: [{ id: 1, name: "Main branch" }, { id: 15, name: "Second branch" }],
    activeBranchId: 1,
    activeBranchName: "Main branch"
  });
  let loadCount = 0;
  store.loadSession = async function () {
    loadCount += 1;
    return {
      user: {
        id: 8,
        role: "cashier",
        assignedBranches: [{ id: 1, name: "Main branch" }, { id: 15, name: "Second branch" }],
        activeBranchId: 15,
        activeBranchName: "Second branch"
      },
      activeBranchId: 15,
      activeBranchName: "Second branch",
      createdAt: now,
      lastSeenAt: now,
      refreshedAt: 0
    };
  };
  store.touchSession = async function () {};
  try {
    await new Promise(function (resolve, reject) {
      authMiddleware.hydrateSessionForRequest({
        path: "/api/cashier/products",
        headers: { cookie: env.sessionCookieName + "=" + token },
        get: function () { return ""; }
      }, {}, function (error) {
        if (error) reject(error);
        else resolve();
      });
    });
    const current = authMiddleware.getCurrentSession({
      headers: { cookie: env.sessionCookieName + "=" + token }
    });
    assert.equal(loadCount, 1);
    assert.equal(current.session.activeBranchId, 15);
    assert.equal(current.session.activeBranchName, "Second branch");
  } finally {
    store.loadSession = originalLoad;
    store.touchSession = originalTouch;
  }
});
