const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  authorizeSwitch,
  normalizeTransactionAction,
  validateTransactionDecision
} = require("../backend/services/accountSwitchService");

test("normalizes supported transaction actions", function () {
  assert.equal(normalizeTransactionAction("hold"), "hold");
  assert.equal(normalizeTransactionAction("held"), "held");
  assert.equal(normalizeTransactionAction("DISCARD"), "discard");
  assert.equal(normalizeTransactionAction("unexpected"), "none");
});

test("requires an explicit decision when a cart draft is supplied", function () {
  assert.throws(
    function () {
      validateTransactionDecision("none", { cart: [{ product: { id: 1 }, quantity: 1 }] });
    },
    function (error) {
      return error.status === 409;
    }
  );
});

test("requires cart content for hold and permits discard without a draft", function () {
  assert.throws(
    function () {
      validateTransactionDecision("hold", { cart: [] });
    },
    function (error) {
      return error.status === 400;
    }
  );
  assert.doesNotThrow(function () {
    validateTransactionDecision("discard", null);
  });
});

test("restricts switched accounts by role, identity, and branch", function () {
  const previousUser = { id: 10, role: "cashier", storeIds: [2] };

  assert.throws(function () {
    authorizeSwitch(previousUser, { id: 11, role: "customer", storeIds: [2] }, 2);
  }, /not authorized to use the POS workspace/);

  assert.throws(function () {
    authorizeSwitch(previousUser, { id: 10, role: "cashier", storeIds: [2] }, 2);
  }, /Use Unlock/);

  assert.throws(function () {
    authorizeSwitch(previousUser, { id: 12, role: "cashier", storeIds: [3] }, 2);
  }, /not authorized for the current branch/);

  assert.doesNotThrow(function () {
    authorizeSwitch(previousUser, { id: 13, role: "manager", storeIds: [2] }, 2);
  });

  assert.throws(function () {
    authorizeSwitch(previousUser, { id: 14, role: "owner", storeIds: [] }, 2);
  }, /not authorized for the current branch/);

  assert.doesNotThrow(function () {
    authorizeSwitch(previousUser, { id: 15, role: "owner", availableAllStores: true }, 2);
  });
});

test("renders only one form in each lock-screen state", function () {
  const source = fs.readFileSync(
    path.join(__dirname, "..", "views", "cashier", "assets", "cashier-lock.js"),
    "utf8"
  );
  const lockedView = functionSource(source, "renderLockedView", "renderTransactionWarning");
  const warningView = functionSource(source, "renderTransactionWarning", "renderSwitchView");
  const switchView = functionSource(source, "renderSwitchView", "submitUnlock");

  assert.equal((lockedView.match(/<form/g) || []).length, 1);
  assert.match(lockedView, /data-lock-password/);
  assert.doesNotMatch(lockedView, /data-switch-username|data-switch-password/);

  assert.equal((warningView.match(/<form/g) || []).length, 0);
  assert.match(warningView, /Hold &amp; Switch/);
  assert.match(warningView, /Switch Without Saving/);
  assert.match(warningView, /data-switch-decision-cancel/);

  assert.equal((switchView.match(/<form/g) || []).length, 1);
  assert.match(switchView, /data-switch-username/);
  assert.match(switchView, /data-switch-password/);
  assert.doesNotMatch(switchView, /data-lock-password/);
});

function functionSource(source, startName, endName) {
  const start = source.indexOf("function " + startName);
  const end = source.indexOf("function " + endName, start + 1);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  return source.slice(start, end);
}
