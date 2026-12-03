const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const schemaPath = path.join(__dirname, "..", "backend", "services", "databaseSchemaService.js");
const schemaSource = fs.readFileSync(schemaPath, "utf8");
const { redeemItemProductMatches } = require("../backend/services/databaseSchemaService");

test("redeem item backfill resolves product IDs without a subquery in a JOIN condition", function () {
  const start = schemaSource.indexOf("async function backfillRedeemItemProductIds");
  const end = schemaSource.indexOf("function normalizeProductLookupValue", start);
  const backfill = schemaSource.slice(start, end);

  assert.match(backfill, /SELECT id, barcode, item_code FROM redeem_items WHERE product_id IS NULL/);
  assert.match(backfill, /FROM products\s+WHERE barcode IN/);
  assert.match(backfill, /UPDATE redeem_items\s+SET product_id = CASE id/);
  assert.doesNotMatch(backfill, /JOIN products\s+ON products\.id = \(\s*SELECT/);
});

test("redeem item product matching keeps the newest matching product and ignores empty codes", function () {
  const productByCode = new Map([
    ["abc", { id: 7, updated_at: "2026-01-01T00:00:00Z" }],
    ["reward-2", { id: 9, updated_at: "2026-02-01T00:00:00Z" }]
  ]);
  assert.deepEqual(redeemItemProductMatches([
    { id: 1, barcode: " ABC ", item_code: "" },
    { id: 2, barcode: null, item_code: "Reward-2" },
    { id: 3, barcode: "", item_code: null }
  ], productByCode), [
    { redeemItemId: 1, productId: 7 },
    { redeemItemId: 2, productId: 9 }
  ]);
});
