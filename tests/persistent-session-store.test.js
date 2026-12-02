const test = require("node:test");
const assert = require("node:assert/strict");
const pool = require("../backend/config/database");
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
