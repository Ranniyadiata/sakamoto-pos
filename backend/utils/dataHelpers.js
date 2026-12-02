function nullableText(value) {
  const text = String(value || "").trim();
  return text || null;
}

function nullableNumber(value) {
  if (value === "" || value === null || value === undefined) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function intNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.trunc(number)) : 0;
}

function decimalNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, number) : 0;
}

function nullablePositiveInteger(value) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
}

function nullableDate(value) {
  const text = nullableText(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(text || "") ? text : null;
}

module.exports = {
  decimalNumber,
  intNumber,
  nullableDate,
  nullableNumber,
  nullablePositiveInteger,
  nullableText
};
