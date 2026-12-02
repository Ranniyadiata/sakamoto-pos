const assert = require("node:assert/strict");
const test = require("node:test");

const { __test } = require("../backend/services/productService");

test("cashier sale transactions retry a MySQL deadlock", async function () {
  let attempts = 0;
  const result = await __test.retryTransientTransaction(async function () {
    attempts += 1;
    if (attempts === 1) {
      const error = new Error("Deadlock found when trying to get lock");
      error.code = "ER_LOCK_DEADLOCK";
      error.errno = 1213;
      throw error;
    }
    return "completed";
  }, "test sale");

  assert.equal(result, "completed");
  assert.equal(attempts, 2);
});

test("cashier sale transactions do not retry validation failures", async function () {
  let attempts = 0;
  await assert.rejects(__test.retryTransientTransaction(async function () {
    attempts += 1;
    const error = new Error("Reward claim is no longer pending");
    error.status = 400;
    throw error;
  }, "test sale"), /no longer pending/);

  assert.equal(attempts, 1);
});

test("lock wait timeouts are treated as transient transaction errors", function () {
  assert.equal(__test.isTransientTransactionError({ code: "ER_LOCK_WAIT_TIMEOUT" }), true);
  assert.equal(__test.isTransientTransactionError({ errno: 1205 }), true);
  assert.equal(__test.isTransientTransactionError({ code: "ER_BAD_FIELD_ERROR" }), false);
});
