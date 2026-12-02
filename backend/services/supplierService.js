const pool = require("../config/database");
const { ensurePurchaseOrderTables, ensureSuppliersTable } = require("./databaseSchemaService");
const { nullableText } = require("../utils/dataHelpers");
const { httpError } = require("../utils/httpError");

function normalizeSupplier(body) {
  return {
    name: nullableText(body.name || body.supplierName),
    contactPerson: nullableText(body.contactPerson),
    email: nullableText(body.email),
    phoneNumber: nullableText(body.phoneNumber),
    website: nullableText(body.website),
    addressLine1: nullableText(body.addressLine1),
    addressLine2: nullableText(body.addressLine2),
    city: nullableText(body.city),
    province: nullableText(body.province),
    zipCode: nullableText(body.zipCode),
    country: nullableText(body.country || "Philippines"),
    notes: nullableText(body.notes)
  };
}

function mapSupplierRow(row) {
  return {
    id: row.id,
    name: row.name,
    contactPerson: row.contact_person,
    email: row.email,
    phoneNumber: row.phone_number,
    website: row.website,
    addressLine1: row.address_line1,
    addressLine2: row.address_line2,
    city: row.city,
    province: row.province,
    zipCode: row.zip_code,
    country: row.country,
    notes: row.notes,
    isActive: Boolean(row.is_active),
    status: Number(row.is_active) === 1 ? "active" : "inactive",
    useCount: Number(row.use_count || 0),
    storeIds: row.store_ids ? String(row.store_ids).split(",").filter(Boolean).map(Number) : [],
    storeNames: row.store_names ? String(row.store_names).split("||").filter(Boolean) : [],
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

async function listSuppliers(user, query) {
  await ensureSuppliersTable();
  await ensurePurchaseOrderTables();

  const filters = [];
  const params = [];
  const startDate = String(query && (query.startDate || query.start_date) || "").trim();
  const endDate = String(query && (query.endDate || query.end_date) || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(startDate)) { filters.push("DATE(suppliers.created_at) >= ?"); params.push(startDate); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(endDate)) { filters.push("DATE(suppliers.created_at) <= ?"); params.push(endDate); }
  const [rows] = await pool.execute(
    `SELECT suppliers.id, suppliers.name, suppliers.contact_person, suppliers.email,
            suppliers.phone_number, suppliers.website, suppliers.address_line1,
            suppliers.address_line2, suppliers.city, suppliers.province,
            suppliers.zip_code, suppliers.country, suppliers.notes, suppliers.is_active,
            suppliers.created_at, suppliers.updated_at,
            COUNT(purchase_orders.id) AS use_count,
            GROUP_CONCAT(DISTINCT purchase_orders.store_id ORDER BY purchase_orders.store_id SEPARATOR ',') AS store_ids,
            GROUP_CONCAT(DISTINCT purchase_orders.store_name ORDER BY purchase_orders.store_name SEPARATOR '||') AS store_names
     FROM suppliers
     LEFT JOIN purchase_orders
       ON LOWER(TRIM(purchase_orders.supplier_name)) = LOWER(TRIM(suppliers.name))
     ${filters.length ? "WHERE " + filters.join(" AND ") : ""}
     GROUP BY suppliers.id, suppliers.name, suppliers.contact_person, suppliers.email,
              suppliers.phone_number, suppliers.website, suppliers.address_line1,
              suppliers.address_line2, suppliers.city, suppliers.province,
              suppliers.zip_code, suppliers.country, suppliers.notes, suppliers.is_active,
              suppliers.created_at, suppliers.updated_at
     ORDER BY suppliers.updated_at DESC, suppliers.id DESC`,
    params
  );
  return rows.map(mapSupplierRow);
}

async function saveSupplier(body) {
  await ensureSuppliersTable();
  const supplier = normalizeSupplier(body || {});
  if (!supplier.name) throw httpError(400, "Supplier name is required.");

  const [existingRows] = await pool.execute(
    "SELECT id FROM suppliers WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) LIMIT 1",
    [supplier.name]
  );
  if (existingRows.length) throw httpError(409, "This supplier is already registered.");

  let result;
  try {
    [result] = await pool.execute(
    `INSERT INTO suppliers
     (name, contact_person, email, phone_number, website, address_line1, address_line2, city, province, zip_code, country, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     `,
      [
        supplier.name, supplier.contactPerson, supplier.email, supplier.phoneNumber,
        supplier.website, supplier.addressLine1, supplier.addressLine2, supplier.city,
        supplier.province, supplier.zipCode, supplier.country, supplier.notes
      ]
    );
  } catch (error) {
    if (error && error.code === "ER_DUP_ENTRY") throw httpError(409, "This supplier is already registered.");
    throw error;
  }
  const [rows] = await pool.execute(
    `SELECT id, name, contact_person, email, phone_number, website,
            address_line1, address_line2, city, province, zip_code,
            country, notes, is_active, 0 AS use_count, NULL AS store_ids,
            NULL AS store_names, created_at, updated_at
     FROM suppliers
     WHERE name = ?
     LIMIT 1`,
    [supplier.name]
  );
  return {
    id: rows[0]?.id || result.insertId || null,
    supplier: rows[0] ? mapSupplierRow(rows[0]) : null,
    message: "Supplier saved."
  };
}

async function updateSupplier(id, body) {
  await ensureSuppliersTable();
  const supplierId = Number(id);
  if (!Number.isInteger(supplierId) || supplierId <= 0) throw httpError(400, "Valid supplier id is required.");
  const supplier = normalizeSupplier(body || {});
  if (!supplier.name) throw httpError(400, "Supplier name is required.");

  const [existingRows] = await pool.execute(
    "SELECT id FROM suppliers WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) AND id <> ? LIMIT 1",
    [supplier.name, supplierId]
  );
  if (existingRows.length) throw httpError(409, "This supplier is already registered.");

  const [result] = await pool.execute(
    `UPDATE suppliers
     SET name = ?, contact_person = ?, email = ?, phone_number = ?, website = ?,
         address_line1 = ?, address_line2 = ?, city = ?, province = ?, zip_code = ?,
         country = ?, notes = ?, updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [
      supplier.name, supplier.contactPerson, supplier.email, supplier.phoneNumber,
      supplier.website, supplier.addressLine1, supplier.addressLine2, supplier.city,
      supplier.province, supplier.zipCode, supplier.country, supplier.notes, supplierId
    ]
  );
  if (!result.affectedRows) throw httpError(404, "Supplier not found.");

  const [rows] = await pool.execute(
    `SELECT suppliers.id, suppliers.name, suppliers.contact_person, suppliers.email,
            suppliers.phone_number, suppliers.website, suppliers.address_line1,
            suppliers.address_line2, suppliers.city, suppliers.province,
            suppliers.zip_code, suppliers.country, suppliers.notes, suppliers.is_active,
            suppliers.created_at, suppliers.updated_at,
            COUNT(purchase_orders.id) AS use_count,
            GROUP_CONCAT(DISTINCT purchase_orders.store_id ORDER BY purchase_orders.store_id SEPARATOR ',') AS store_ids,
            GROUP_CONCAT(DISTINCT purchase_orders.store_name ORDER BY purchase_orders.store_name SEPARATOR '||') AS store_names
     FROM suppliers
     LEFT JOIN purchase_orders
       ON LOWER(TRIM(purchase_orders.supplier_name)) = LOWER(TRIM(suppliers.name))
     WHERE suppliers.id = ?
     GROUP BY suppliers.id, suppliers.name, suppliers.contact_person, suppliers.email,
              suppliers.phone_number, suppliers.website, suppliers.address_line1,
              suppliers.address_line2, suppliers.city, suppliers.province,
              suppliers.zip_code, suppliers.country, suppliers.notes, suppliers.is_active,
              suppliers.created_at, suppliers.updated_at
     LIMIT 1`,
    [supplierId]
  );

  return {
    id: supplierId,
    supplier: rows[0] ? mapSupplierRow(rows[0]) : null,
    message: "Supplier updated."
  };
}

async function deleteSupplier(id) {
  await ensureSuppliersTable();
  const supplierId = Number(id);
  if (!Number.isInteger(supplierId) || supplierId <= 0) throw httpError(400, "Valid supplier id is required.");
  const [result] = await pool.execute("DELETE FROM suppliers WHERE id = ?", [supplierId]);
  if (!result.affectedRows) throw httpError(404, "Supplier not found.");
  return { message: "Supplier deleted." };
}

async function updateSupplierStatus(ids, status) {
  await ensureSuppliersTable();
  const supplierIds = Array.isArray(ids) ? ids.map(Number).filter(function (id) {
    return Number.isInteger(id) && id > 0;
  }) : [];
  if (!supplierIds.length) throw httpError(400, "Select at least one supplier.");
  const normalizedStatus = String(status || "").trim().toLowerCase();
  if (!["active", "inactive"].includes(normalizedStatus)) throw httpError(400, "Supplier status must be active or inactive.");
  const [result] = await pool.query(
    "UPDATE suppliers SET is_active = ?, updated_at = CURRENT_TIMESTAMP WHERE id IN (?)",
    [normalizedStatus === "active" ? 1 : 0, supplierIds]
  );
  return {
    message: "Supplier status updated.",
    updated: result.affectedRows || 0
  };
}

module.exports = {
  deleteSupplier,
  listSuppliers,
  saveSupplier,
  updateSupplier,
  updateSupplierStatus
};
