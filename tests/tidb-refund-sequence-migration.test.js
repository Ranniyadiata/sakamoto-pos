const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("refund sequence backfill ignores malformed legacy reference values", function () {
  const source = fs.readFileSync(
    path.join(__dirname, "..", "backend", "services", "databaseSchemaService.js"),
    "utf8"
  );
  const start = source.indexOf("SELECT sequence_date,\n            'RF',");
  assert.notEqual(start, -1);
  const end = source.indexOf("ON DUPLICATE KEY UPDATE last_sequence", start);
  assert.notEqual(end, -1);
  const statement = source.slice(start, end);

  assert.match(statement, /CASE\s+WHEN refund_reference REGEXP '\^RF-\[0-9\]\{6\}-\[0-9\]\{3,\}\$'\s+THEN STR_TO_DATE/);
  assert.match(statement, /ELSE NULL\s+END AS sequence_date/);
  assert.match(statement, /ELSE NULL\s+END AS sequence_number/);
  assert.match(statement, /WHERE sequence_date IS NOT NULL\s+GROUP BY sequence_date/);
});
