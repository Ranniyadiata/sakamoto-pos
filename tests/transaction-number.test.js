const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const {
  businessDateParts,
  nextReceiptNumber,
  nextTransactionNumber,
  normalizeReceiptNumber
} = require("../backend/services/transactionNumberService");
const { resolveCashierBranchId } = require("../backend/utils/cashierBranchAccess");

function createConnection(sequences, statements) {
  let lastInsertId = 0;
  return {
    async execute(sql, parameters) {
      if (sql.includes("INSERT INTO pos_transaction_number_sequences")) {
        if (statements) statements.push({ sql, parameters });
        const [date, name] = parameters;
        const key = date + ":" + name;
        lastInsertId = Number(sequences.get(key) || 0) + 1;
        sequences.set(key, lastInsertId);
        return [{ affectedRows: 1 }];
      }
      if (sql.includes("SELECT LAST_INSERT_ID()")) {
        return [[{ sequence_number: lastInsertId }]];
      }
      throw new Error("Unexpected SQL in transaction number test.");
    }
  };
}

test("receipt numbers share one daily sequence across branches and cashiers", async function () {
  const sequences = new Map();
  const allocationStatements = [];
  const date = new Date("2026-10-25T16:30:00.000Z");
  const refs = await Promise.all(Array.from({ length: 24 }, function () {
    return nextReceiptNumber(createConnection(sequences, allocationStatements), date);
  }));

  assert.equal(new Set(refs).size, 24);
  assert.equal(allocationStatements.length, 24);
  assert.ok(allocationStatements.every(({ sql, parameters }) =>
    sql.includes("ON DUPLICATE KEY UPDATE last_sequence = LAST_INSERT_ID(last_sequence + 1)") &&
    parameters[0] === "2026-10-26" &&
    parameters[1] === "POS"
  ));
  assert.deepEqual(refs.sort(), Array.from({ length: 24 }, (_, index) =>
    "POS-261026-" + String(index + 1).padStart(6, "0")
  ));
  assert.equal(sequences.get("2026-10-26:POS"), 24);
  assert.equal(await nextReceiptNumber(createConnection(sequences), date), "POS-261026-000025");
  assert.equal(await nextReceiptNumber(
    createConnection(sequences),
    new Date("2026-10-26T16:30:00.000Z")
  ), "POS-261027-000001");
});

test("newly created branches join global numbering without a branch-specific sequence", async function () {
  const sequences = new Map();
  const existingBranchIds = [5, 12];
  const newlyCreatedBranchId = Math.max(...existingBranchIds) + 1;
  const branchIds = [existingBranchIds[0], existingBranchIds[1], newlyCreatedBranchId];
  const now = new Date("2026-10-25T16:30:00.000Z");
  const sales = await Promise.all(branchIds.map(async function (branchId) {
    const cashier = {
      role: "cashier",
      activeBranchId: branchId,
      assignedBranches: [{ id: branchId, name: "Branch " + branchId }]
    };
    const authorizedBranchId = resolveCashierBranchId(cashier, branchId);
    const receiptNumber = await nextReceiptNumber(createConnection(sequences), now);
    return { branchId: authorizedBranchId, receiptNumber };
  }));

  assert.deepEqual(
    sales.map((sale) => sale.branchId),
    branchIds
  );
  assert.deepEqual(
    sales.map((sale) => sale.receiptNumber).sort(),
    branchIds.map((_, index) => "POS-261026-" + String(index + 1).padStart(6, "0")).sort()
  );
  assert.deepEqual(Array.from(sequences.keys()), ["2026-10-26:POS"]);
  assert.equal(sequences.get("2026-10-26:POS"), branchIds.length);
});

test("receipt numbering always uses the Asia/Manila business date", async function () {
  assert.deepEqual(
    businessDateParts(new Date("2026-10-25T16:30:00.000Z"), "Asia/Manila"),
    { day: "26", month: "10", year: "26", sequenceDate: "2026-10-26" }
  );
  assert.equal(
    await nextReceiptNumber(createConnection(new Map()), new Date("2026-10-25T16:30:00.000Z")),
    "POS-261026-000001"
  );
});

test("held and refund references retain their distinct namespaces", async function () {
  const sequences = new Map();
  assert.match(await nextTransactionNumber(createConnection(sequences), "HOLD"), /^HOLD-\d{6}-001$/);
  assert.match(await nextTransactionNumber(createConnection(sequences), "RF"), /^RF-\d{6}-001$/);
});

test("unsupported transaction number prefixes fail explicitly", async function () {
  await assert.rejects(
    nextTransactionNumber(createConnection(new Map()), "INV"),
    /Unsupported transaction number prefix/
  );
});

test("receipt number normalization strips encoded and literal non-breaking spaces", function () {
  assert.equal(normalizeReceiptNumber("26&#xA0;1026-01"), "261026-01");
  assert.equal(normalizeReceiptNumber("26&nbsp;1026-01"), "261026-01");
  assert.equal(normalizeReceiptNumber("26\u00a01026-01"), "261026-01");
});

test("receipt migrations preserve existing daily sequences and seed the POS format", function () {
  const migration = fs.readFileSync(
    path.join(__dirname, "..", "database", "migrations", "20261026_daily_receipt_numbers.sql"),
    "utf8"
  );
  const posFormatMigration = fs.readFileSync(
    path.join(__dirname, "..", "database", "migrations", "20261026_pos_daily_receipt_number_format.sql"),
    "utf8"
  );

  assert.match(migration, /'RECEIPT'/);
  assert.ok(migration.includes("normalized_reference REGEXP '^[0-9]{6}-[0-9]{2,}$'"));
  assert.ok(migration.includes("'&#xA0;'"));
  assert.match(migration, /ON DUPLICATE KEY UPDATE last_sequence = GREATEST/);
  assert.match(posFormatMigration, /reference_number REGEXP '\^POS-\[0-9\]\{6\}-\[0-9\]\{6,\}\$'/);
  assert.match(posFormatMigration, /'POS'/);
  assert.match(posFormatMigration, /ON DUPLICATE KEY UPDATE last_sequence = GREATEST/);
});

test("receipt uniqueness is global and enforced on saved transaction references", function () {
  const schema = fs.readFileSync(path.join(__dirname, "..", "database", "schema.sql"), "utf8");
  const transactionTable = schema.slice(schema.indexOf("CREATE TABLE IF NOT EXISTS cashier_transactions"));
  const sequenceTable = schema.slice(schema.indexOf("CREATE TABLE IF NOT EXISTS pos_transaction_number_sequences"));
  const sequenceDefinition = sequenceTable.slice(0, sequenceTable.indexOf(");"));

  assert.match(transactionTable, /reference_number VARCHAR\(120\) NOT NULL UNIQUE/);
  assert.match(sequenceDefinition, /PRIMARY KEY \(sequence_date, number_prefix\)/);
  assert.doesNotMatch(sequenceDefinition, /store_id|branch_id|cashier_id/);
});
