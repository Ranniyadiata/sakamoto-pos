const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const schemaSource = fs.readFileSync(
  path.join(__dirname, "..", "backend", "services", "databaseSchemaService.js"),
  "utf8"
);

test("cashier schema initialization is protected by a TiDB lock and persistent completion marker", function () {
  assert.match(schemaSource, /SELECT GET_LOCK\(\?, 1\) AS acquired/);
  assert.match(schemaSource, /CREATE TABLE IF NOT EXISTS sakamoto_app_initialization_state/);
  assert.match(schemaSource, /SELECT schema_key FROM sakamoto_app_initialization_state WHERE schema_key = \? LIMIT 1/);
  assert.match(schemaSource, /INSERT INTO sakamoto_app_initialization_state \(schema_key\) VALUES \(\?\)/);
  assert.match(schemaSource, /SELECT RELEASE_LOCK\(\?\)/);

  const markerCheck = schemaSource.indexOf("SELECT schema_key FROM sakamoto_app_initialization_state");
  const initializer = schemaSource.indexOf("await ensureCashierTransactionTablesInternal();", markerCheck);
  const markerWrite = schemaSource.indexOf("INSERT INTO sakamoto_app_initialization_state", initializer);
  assert.ok(markerCheck >= 0 && initializer > markerCheck && markerWrite > initializer);
});
