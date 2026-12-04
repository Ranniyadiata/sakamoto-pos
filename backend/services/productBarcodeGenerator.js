const DEFAULT_START_BARCODE = "200001";
const MAX_BARCODE_STORAGE_LENGTH = 80;
// CODE128-C uses two digits per codeword; 32 digits fit the 440px label at 2px/module.
const MAX_GENERATED_BARCODE_LENGTH = 32;

function needsGeneratedBarcode(barcode) {
  return String(barcode ?? "").trim() === "";
}

async function reserveUniqueBarcode(connection, reservedBy, options) {
  const settings = options || {};
  const startBarcode = String(settings.startBarcode ?? DEFAULT_START_BARCODE);
  const maxLength = Number(settings.maxLength ?? MAX_GENERATED_BARCODE_LENGTH);
  if (!/^[1-9]\d*$/.test(startBarcode) || startBarcode.length > maxLength ||
      !Number.isInteger(maxLength) || maxLength < 1 || maxLength > MAX_GENERATED_BARCODE_LENGTH) {
    throw new Error("Invalid system-generated barcode range.");
  }

  const [productRows] = await connection.execute(
    `SELECT barcode, product_code
     FROM products`
  );
  const [reservationRows] = await connection.execute(
    "SELECT barcode FROM product_barcode_reservations"
  );
  const [variantRows] = await connection.execute(
    "SELECT barcode FROM product_variants WHERE barcode IS NOT NULL AND barcode <> ''"
  );
  const occupied = new Set();
  (settings.excludeBarcodes || []).forEach(function (barcode) {
    occupied.add(String(barcode ?? "").trim());
  });
  productRows.forEach(function (row) {
    if (row.barcode !== null && row.barcode !== undefined) occupied.add(String(row.barcode).trim());
    if (row.product_code !== null && row.product_code !== undefined) occupied.add(String(row.product_code).trim());
  });
  reservationRows.forEach(function (row) {
    if (row.barcode !== null && row.barcode !== undefined) occupied.add(String(row.barcode).trim());
  });
  variantRows.forEach(function (row) {
    if (row.barcode !== null && row.barcode !== undefined) occupied.add(String(row.barcode).trim());
  });

  let candidateNumber = BigInt(startBarcode);
  while (candidateNumber.toString().length <= maxLength) {
    const candidate = candidateNumber.toString();
    candidateNumber += 1n;
    if (occupied.has(candidate)) continue;
    try {
      await connection.execute(
        "INSERT INTO product_barcode_reservations (barcode, reserved_by) VALUES (?, ?)",
        [candidate, reservedBy || null]
      );
      return candidate;
    } catch (error) {
      if (error && error.code === "ER_DUP_ENTRY") {
        occupied.add(candidate);
        continue;
      }
      throw error;
    }
  }
  const error = new Error("No unused system-generated barcode remains within the " + maxLength + "-digit CODE128 label limit.");
  error.code = "BARCODE_ALLOCATION_EXHAUSTED";
  throw error;
}

module.exports = {
  DEFAULT_START_BARCODE,
  MAX_BARCODE_STORAGE_LENGTH,
  MAX_GENERATED_BARCODE_LENGTH,
  needsGeneratedBarcode,
  reserveUniqueBarcode
};
