const NUMBER_PREFIXES = new Set(["RF", "HOLD"]);
const RECEIPT_SEQUENCE = "POS";
const RECEIPT_TIME_ZONE = "Asia/Manila";
const env = require("../config/env");

async function nextTransactionNumber(connection, prefix) {
  const normalizedPrefix = String(prefix || "").trim().toUpperCase();
  if (!NUMBER_PREFIXES.has(normalizedPrefix)) {
    throw new Error("Unsupported transaction number prefix.");
  }

  const date = businessDateParts(new Date());
  const sequence = await allocateSequence(connection, date.sequenceDate, normalizedPrefix);
  return normalizedPrefix + "-" + date.year + date.month + date.day + "-" + String(sequence).padStart(3, "0");
}

async function nextReceiptNumber(connection, now) {
  const date = businessDateParts(now || new Date(), RECEIPT_TIME_ZONE);
  const sequence = await allocateSequence(connection, date.sequenceDate, RECEIPT_SEQUENCE);
  return "POS-" + date.year + date.month + date.day + "-" + String(sequence).padStart(6, "0");
}

async function allocateSequence(connection, sequenceDate, sequenceName) {
  await connection.execute(
    `INSERT INTO pos_transaction_number_sequences (sequence_date, number_prefix, last_sequence)
     VALUES (?, ?, LAST_INSERT_ID(1))
     ON DUPLICATE KEY UPDATE last_sequence = LAST_INSERT_ID(last_sequence + 1)`,
    [sequenceDate, sequenceName]
  );
  const [sequenceRows] = await connection.execute("SELECT LAST_INSERT_ID() AS sequence_number");
  const sequence = Number(sequenceRows[0] && sequenceRows[0].sequence_number);
  if (!Number.isSafeInteger(sequence) || sequence < 1) {
    throw new Error("Unable to allocate a transaction number.");
  }
  return sequence;
}

function businessDateParts(date, timeZone) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: timeZone || env.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);
  const values = {};
  parts.forEach(function (part) {
    if (part.type === "year" || part.type === "month" || part.type === "day") {
      values[part.type] = part.value;
    }
  });
  if (!/^\d{4}$/.test(values.year || "") ||
      !/^\d{2}$/.test(values.month || "") ||
      !/^\d{2}$/.test(values.day || "")) {
    throw new Error("Unable to determine the store-local business date for transaction numbering.");
  }
  return {
    day: values.day,
    month: values.month,
    year: values.year.slice(-2),
    sequenceDate: values.year + "-" + values.month + "-" + values.day
  };
}

function normalizeReceiptNumber(value) {
  return String(value === null || value === undefined ? "" : value)
    .replace(/(?:&#x0*a0;|&#0*160;|&nbsp;|\u00a0)/gi, "")
    .trim();
}

function receiptNumberWithoutNbspSql(column) {
  return "REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(" + column +
    ", '&#xA0;', ''), '&#xa0;', ''), '&#160;', ''), '&nbsp;', ''), CONVERT(X'C2A0' USING utf8mb4), '')";
}

module.exports = {
  businessDateParts,
  nextReceiptNumber,
  nextTransactionNumber,
  normalizeReceiptNumber,
  receiptNumberWithoutNbspSql
};
