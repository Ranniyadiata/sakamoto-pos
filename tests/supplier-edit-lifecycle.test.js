const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("supplier edit is wired through the shared inventory API", () => {
  const service = read("backend/services/supplierService.js");
  const router = read("backend/api/shared/inventoryManagementApi.js");
  const api = read("assets/js/api.js");

  assert.match(service, /async function updateSupplier\(id, body\)/);
  assert.match(service, /AND id <> \?/);
  assert.match(service, /updateSupplier,/);
  assert.match(router, /updateSupplier/);
  assert.match(router, /router\.put\("\/suppliers\/:id"/);
  assert.match(api, /updateSupplier\(id, supplier\)/);
  assert.match(api, /method: "PUT"/);
});

test("owner and manager supplier lists open the edit form from explicit edit actions", () => {
  const owner = read("views/owner/inventory/suppliers.html");
  const manager = read("views/manager/inventory-management/suppliers.html");

  for (const source of [owner, manager]) {
    assert.match(source, /data-edit-supplier="\$\{supplier\.id\}"/);
    assert.match(source, /function renderForm\(supplierToEdit\)/);
    assert.match(source, /const isEditing = Boolean\(supplierToEdit && supplierToEdit\.id\)/);
    assert.match(source, /renderForm\(supplier\)/);
    assert.match(source, /document\.createElement\("div"\)/);
    assert.match(source, /supplier-form-overlay open/);
    assert.match(source, /role="dialog" aria-modal="true"/);
    assert.match(source, /closeSupplierFormModal\(opener\)/);
    assert.match(source, /closeSupplierFormOnEscape/);
    assert.match(source, /Save Changes/);
    assert.match(source, /updateSupplier\(supplierToEdit\.id, payload\)/);
    assert.doesNotMatch(source, /page\.innerHTML = `\s*<section class="suppliers-page" aria-label="\$\{isEditing \? "Edit supplier" : "Add supplier"\}">/);
  }
});

test("supplier lists keep search and CRUD actions wired", () => {
  const adapter = read("assets/js/report-date-range-adapter.js");
  const service = read("backend/services/supplierService.js");
  const api = read("assets/js/api.js");
  const router = read("backend/api/shared/inventoryManagementApi.js");

  for (const path of [
    "views/owner/inventory/suppliers.html",
    "views/manager/inventory-management/suppliers.html"
  ]) {
    const source = read(path);
    assert.match(source, /(?:matchesSearch =|return) !query \|\| searchable\.includes\(query\)/);
    assert.match(source, /getSuppliers\(\)/);
    assert.match(source, /supplier\.name,\s*supplier\.contactPerson,\s*supplier\.phoneNumber,\s*supplier\.email/);
    assert.match(source, /visibleSuppliers\.map\(function \(supplier\)/);
    assert.match(source, /data-edit-supplier="\$\{supplier\.id\}"/);
    assert.match(source, /window\.SakamotoApi\.deleteSupplier\(supplierId\)/);
    assert.match(source, /window\.confirm\(message\)/);
    assert.match(source, /window\.SakamotoApi\.saveSupplier\(payload\)/);
    assert.match(source, /window\.SakamotoApi\.updateSupplier\(supplierToEdit\.id, payload\)/);
  }

  const owner = read("views/owner/inventory/suppliers.html");
  assert.doesNotMatch(owner, /id="supplier-sort-filter"|id="supplier-date-start"|id="supplier-date-end"|data-default-all-dates/);
  assert.doesNotMatch(owner, /supplier-date-start|supplier-date-end|dateRangeLabel\(|getDateRange\(/);
  assert.match(owner, /return !query \|\| searchable\.includes\(query\)/);
  assert.match(owner, /await loadSupplierData\(\)/);
  assert.doesNotMatch(owner, /await loadSuppliers\(\)/);
  const manager = read("views/manager/inventory-management/suppliers.html");
  assert.doesNotMatch(manager, /supplier-sort-filter|supplier-date-start|supplier-date-end|Open date range filter|Name A-Z|Recently Added|Most Used Supplier/);
  assert.match(manager, /return !query \|\| searchable\.includes\(query\)/);
  assert.match(manager, /return String\(a\.name \|\| ""\)\.localeCompare\(String\(b\.name \|\| ""\)\)/);
  assert.match(adapter, /const defaultsToAllDates = picker\.dataset\.defaultAllDates === "true"/);
  assert.match(service, /FROM suppliers[\s\S]*?LEFT JOIN purchase_orders/);
  assert.match(api, /getSuppliers\(\)\s*\{\s*return request\(roleBase \+ "\/inventory\/suppliers"\)/);
  assert.match(api, /saveSupplier\(supplier\)/);
  assert.match(api, /updateSupplier\(id, supplier\)/);
  assert.match(api, /deleteSupplier\(id\)/);
  assert.match(router, /router\.get\("\/suppliers"/);
  assert.match(router, /router\.post\("\/suppliers"/);
  assert.match(router, /router\.put\("\/suppliers\/:id"/);
  assert.match(router, /router\.delete\("\/suppliers\/:id"/);
});

test("supplier date and sort filters are removed from owner and manager pages", () => {
  const owner = read("views/owner/inventory/suppliers.html");
  const manager = read("views/manager/inventory-management/suppliers.html");

  assert.doesNotMatch(owner, /supplier-sort-filter|supplier-date-start|supplier-date-end/);
  assert.doesNotMatch(manager, /supplier-sort-filter|supplier-date-start|supplier-date-end|Open date range filter|Name A-Z|Recently Added|Most Used Supplier/);
});

test("owner supplier table column headings use the crimson tint", () => {
  const owner = read("views/owner/inventory/suppliers.html");

  assert.match(owner, /\.owner-page\.owner-page\.owner-page\.owner-page \.suppliers-page \.supplier-table thead th\s*\{\s*background-color:\s*#fff1f2 !important;\s*color:\s*#be123c !important;/i);
});

test("owner supplier title bar containing supplier count uses a neutral white background", () => {
  const owner = read("views/owner/inventory/suppliers.html");

  assert.match(owner, /\.owner-page\.owner-page\.owner-page\.report-header-tint-page \.suppliers-page \.table-actions\s*\{\s*background-color:\s*#ffffff !important;/i);
});

test("manager supplier title bar stays white and column headings use the crimson tint", () => {
  const manager = read("views/manager/inventory-management/suppliers.html");

  assert.match(manager, /\.manager-page\.manager-page\.manager-page\.report-header-tint-page \.suppliers-page \.table-actions\s*\{\s*background-color:\s*#ffffff !important;/i);
  assert.match(manager, /\.manager-page\.manager-page\.manager-page\.manager-page \.suppliers-page \.supplier-table thead th\s*\{\s*background-color:\s*#fff1f2 !important;\s*color:\s*#be123c !important;/i);
});
