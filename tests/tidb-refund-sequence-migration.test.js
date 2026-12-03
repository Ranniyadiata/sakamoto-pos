const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { legacyRefundSequenceRows } = require("../backend/services/transactionNumberService");

test("refund sequence backfill parses valid legacy references and ignores malformed dates", function () {
  assert.deepEqual(legacyRefundSequenceRows([
    "RF-261204-001",
    "RF-261204-042",
    "RF-261204-010",
    "RF-991231-007",
    "RF-260229-004",
    "RF-261332-006",
    "RF-?-003",
    "not-a-refund-reference"
  ]), [
    { sequenceDate: "1999-12-31", lastSequence: 7 },
    { sequenceDate: "2026-12-04", lastSequence: 42 }
  ]);
});

test("refund sequence migration avoids SQL date parsing of legacy values and retries TiDB 8028", function () {
  const source = fs.readFileSync(
    path.join(__dirname, "..", "backend", "services", "databaseSchemaService.js"),
    "utf8"
  );
  assert.match(source, /SELECT refund_reference FROM cashier_refund_audit_entries WHERE refund_reference LIKE 'RF-%'/);
  assert.match(source, /legacyRefundSequenceRows\(refundReferenceRows\.map/);
  assert.match(source, /Number\(error\.errno \|\| 0\) === 8028/);
});
