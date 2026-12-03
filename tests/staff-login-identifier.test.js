const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const pool = require("../backend/config/database");
const { findLoginUserByIdentifier } = require("../backend/services/authService");
const authApi = fs.readFileSync(path.join(__dirname, "..", "backend", "api", "auth", "authApi.js"), "utf8");

async function withLoginRows(rows, expectedIdentifier, allowFullName, callback) {
  const originalExecute = pool.execute;
  pool.execute = async function (sql, params) {
    assert.match(sql, /LOWER\(TRIM\(users\.username\)\) = \? OR LOWER\(TRIM\(users\.email\)\) = \?/);
    assert.match(sql, /GROUP BY users\.id, roles\.name/);
    if (allowFullName) assert.match(sql, /LOWER\(TRIM\(users\.full_name\)\) = \?/);
    else assert.doesNotMatch(sql, /LOWER\(TRIM\(users\.full_name\)\) = \?/);
    assert.deepEqual(params, allowFullName
      ? [expectedIdentifier, expectedIdentifier, expectedIdentifier]
      : [expectedIdentifier, expectedIdentifier]);
    const identifier = String(params[0]).trim().toLowerCase();
    return [rows.filter(function (row) {
      const fields = allowFullName
        ? [row.username, row.email, row.full_name]
        : [row.username, row.email];
      return fields.some(function (value) {
        return String(value || "").trim().toLowerCase() === identifier;
      });
    }).slice(0, 2)];
  };
  try {
    await callback();
  } finally {
    pool.execute = originalExecute;
  }
}

test("staff login resolves the registered username after trimming and case normalization", async function () {
  const account = {
    id: 8,
    username: "  aries  ",
    email: "aries@example.test",
    full_name: "Aries Arieta"
  };

  await withLoginRows([account], "aries", false, async function () {
    const result = await findLoginUserByIdentifier("  ARIES ");
    assert.equal(result.id, account.id);
  });
});

test("staff login accepts email as an alternative identifier", async function () {
  const account = {
    id: 9,
    username: "aries",
    email: " aries@example.test ",
    full_name: "Aries Arieta"
  };

  await withLoginRows([account], "aries@example.test", false, async function () {
    const result = await findLoginUserByIdentifier(" ARIES@EXAMPLE.TEST ");
    assert.equal(result.id, account.id);
  });
});

test("staff login rejects ambiguous username and email matches instead of selecting an account", async function () {
  const accounts = [
    { id: 10, username: "other", email: "aries@example.test" },
    { id: 11, username: "aries@example.test", email: "other@example.test" }
  ];
  await withLoginRows(accounts, "aries@example.test", false, async function () {
    await assert.rejects(
      findLoginUserByIdentifier("aries@example.test"),
      function (error) {
        assert.equal(error.status, 409);
        assert.match(error.message, /matches more than one account/);
        return true;
      }
    );
  });
});

test("staff login accepts the Profile full name as an additional identifier", async function () {
  const account = {
    id: 12,
    username: "aries",
    email: "aries@example.test",
    full_name: "Aries Arieta"
  };

  await withLoginRows([account], "aries arieta", true, async function () {
    const result = await findLoginUserByIdentifier("  Aries Arieta ", { allowFullName: true });
    assert.equal(result.id, account.id);
  });
});

test("full-name identifier matching is enabled only on the staff login route", function () {
  const staffRoute = authApi.match(/router\.post\("\/login"[\s\S]*?\n\}\);/)[0];
  const customerRoute = authApi.match(/router\.post\("\/customer-login"[\s\S]*?\n\}\);/)[0];

  assert.match(staffRoute, /resolveLoginRateIdentity\(true\)/);
  assert.match(staffRoute, /resolvedUserKnown: req\.loginRateLimitResolved/);
  assert.match(customerRoute, /resolveLoginRateIdentity\(false\)/);
  assert.match(customerRoute, /resolvedUserKnown: req\.loginRateLimitResolved/);
  assert.doesNotMatch(customerRoute, /allowFullName/);
});

test("login failures do not disclose account state and use non-locking account risk tracking", function () {
  assert.match(authApi, /function genericLoginFailure\(error\)/);
  assert.match(authApi, /next\(genericLoginFailure\(error\)\)/);
  assert.match(authApi, /recordProgressiveAccountFailure\(req, name/);
  assert.match(authApi, /resolveLoginRateIdentity\(true\)/);
  assert.match(authApi, /resolveLoginRateIdentity\(false\)/);
});

test("staff name lookup rejects duplicate Profile names", async function () {
  const accounts = [
    { id: 13, username: "aries", email: "aries@example.test", full_name: "Aries Arieta" },
    { id: 14, username: "aries2", email: "aries2@example.test", full_name: "Aries Arieta" }
  ];

  await withLoginRows(accounts, "aries arieta", true, async function () {
    await assert.rejects(
      findLoginUserByIdentifier("Aries Arieta", { allowFullName: true }),
      function (error) {
        assert.equal(error.status, 409);
        assert.match(error.message, /matches more than one account/);
        return true;
      }
    );
  });
});
