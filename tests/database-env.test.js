const test = require("node:test");
const assert = require("node:assert/strict");
const { resolveDatabaseConfig, missingProductionDatabaseVariables } = require("../backend/config/databaseEnv");

test("TiDB integration variables configure the app database with TLS opt-in", function () {
  const config = resolveDatabaseConfig({
    TIDB_HOST: "db.example.test",
    TIDB_PORT: "4000",
    TIDB_USER: "app-user",
    TIDB_PASSWORD: "test-only-secret",
    TIDB_DATABASE: "sakamoto",
    DB_SSL: "1"
  });

  assert.deepEqual(config, {
    host: "db.example.test",
    port: 4000,
    user: "app-user",
    password: "test-only-secret",
    database: "sakamoto",
    ssl: true,
    sslCa: ""
  });
  assert.deepEqual(missingProductionDatabaseVariables({
    TIDB_HOST: "db.example.test",
    TIDB_USER: "app-user",
    TIDB_PASSWORD: "test-only-secret",
    TIDB_DATABASE: "sakamoto",
    DB_SSL: "1"
  }), []);
});

test("explicit DB_* values take precedence over TiDB integration values", function () {
  const config = resolveDatabaseConfig({
    DB_HOST: "override.example.test",
    DB_PORT: "3307",
    DB_USER: "override-user",
    DB_PASSWORD: "override-secret",
    DB_NAME: "override-db",
    TIDB_HOST: "tidb.example.test",
    TIDB_PORT: "4000",
    TIDB_USER: "tidb-user",
    TIDB_PASSWORD: "tidb-secret",
    TIDB_DATABASE: "tidb-db",
    DB_SSL: "1"
  });

  assert.equal(config.host, "override.example.test");
  assert.equal(config.port, 3307);
  assert.equal(config.user, "override-user");
  assert.equal(config.password, "override-secret");
  assert.equal(config.database, "override-db");
});

test("production database validation still requires TLS configuration", function () {
  const missing = missingProductionDatabaseVariables({
    TIDB_HOST: "db.example.test",
    TIDB_USER: "app-user",
    TIDB_PASSWORD: "test-only-secret",
    TIDB_DATABASE: "sakamoto"
  });

  assert.deepEqual(missing, ["DB_SSL"]);
});
