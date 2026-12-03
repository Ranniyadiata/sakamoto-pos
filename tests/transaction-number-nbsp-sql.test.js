const test = require("node:test");
const assert = require("node:assert/strict");
const { receiptNumberWithoutNbspSql } = require("../backend/services/transactionNumberService");

test("receipt number SQL removes UTF-8 NBSP without invalid binary CHAR conversion", function () {
  const sql = receiptNumberWithoutNbspSql("reference_number");

  assert.match(sql, /CONVERT\(X'C2A0' USING utf8mb4\)/);
  assert.doesNotMatch(sql, /CHAR\(160\)/i);
  assert.match(sql, /'&#xA0;'/);
  assert.match(sql, /'&#xa0;'/);
  assert.match(sql, /'&#160;'/);
  assert.match(sql, /'&nbsp;'/);
});
