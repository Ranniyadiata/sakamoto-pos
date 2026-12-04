const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const schema = fs.readFileSync(path.join(root, "backend/services/databaseSchemaService.js"), "utf8");
const database = fs.readFileSync(path.join(root, "backend/config/database.js"), "utf8");
const vercel = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));
const loyalty = fs.readFileSync(path.join(root, "backend/services/customerLoyaltyService.js"), "utf8");
const productService = fs.readFileSync(path.join(root, "backend/services/productService.js"), "utf8");

test("checkout schema dependencies use persistent completion markers across serverless instances", function () {
  assert.deepEqual(vercel.regions, ["sin1"]);
  [
    "discounts-schema-2026-12-04",
    "employee-schema-2026-12-04",
    "stores-schema-2026-12-04",
    "product-store-availability-schema-2026-12-04",
    "product-variant-schema-2026-12-04",
    "inventory-batch-schema-2026-12-04"
  ].forEach(function (schemaKey) {
    assert.ok(schema.includes(schemaKey), "missing persistent schema marker: " + schemaKey);
  });
  assert.match(loyalty, /customer-loyalty-schema-2026-12-04/);
  assert.match(schema, /SELECT GET_LOCK\(\?, 10\) AS acquired/);
  assert.match(database, /mysql\.createPool\(Object\.assign\(\{\}, databaseConnectionOptions,/);
  assert.match(database, /pool\.createDedicatedConnection = function \(\) \{\s*return mysql\.createConnection\(databaseConnectionOptions\);/);
  assert.match(schema, /const usesDedicatedConnection = typeof pool\.createDedicatedConnection === "function"/);
  assert.match(schema, /if \(usesDedicatedConnection && typeof connection\.end === "function"\)\s*\{\s*await connection\.end\(\)\.catch/);
  assert.match(schema, /const connection = usesDedicatedConnection\s*\? await pool\.createDedicatedConnection\(\)/);
  assert.match(productService, /await ensureInventoryBatches\(\);[\s\S]*?await ensureDiscountsTable\(\);[\s\S]*?await ensureEmployeeTables\(\);[\s\S]*?if \(uniqueRewardRedemptionCodes\.length\) await ensureCustomerLoyaltyTables\(\);/);
  assert.doesNotMatch(productService, /await ensureEmployeeTables\(\);\s*await ensureCustomerLoyaltyTables\(\);/);
});

test("reward QR token uniqueness is added separately from its column for TiDB compatibility", function () {
  assert.match(loyalty, /ADD COLUMN qr_token VARCHAR\(128\) DEFAULT NULL AFTER redemption_code/);
  assert.match(loyalty, /ADD UNIQUE KEY uq_reward_claims_qr_token \(qr_token\)/);
  assert.doesNotMatch(loyalty, /ADD COLUMN qr_token VARCHAR\(128\) DEFAULT NULL UNIQUE/);
});
