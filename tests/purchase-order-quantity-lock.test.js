const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  arePurchaseOrderQuantitiesLocked,
  hasPurchaseOrderQuantityChanges
} = require("../backend/utils/purchaseOrderPolicy");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("purchase order quantities lock after supplier email or any received quantity", () => {
  assert.equal(arePurchaseOrderQuantitiesLocked(null, [{ received_quantity: 0 }]), false);
  assert.equal(arePurchaseOrderQuantitiesLocked("2026-11-02 10:00:00", [{ received_quantity: 0 }]), true);
  assert.equal(arePurchaseOrderQuantitiesLocked(null, [
    { received_quantity: 0 },
    { received_quantity: 1 },
    { received_quantity: 0 }
  ]), true);
});

test("locked purchase orders reject changed, added, removed, or duplicated item lines", () => {
  const existing = [
    { id: 11, quantity: 5, received_quantity: 0 },
    { id: 12, quantity: 8, received_quantity: 1 }
  ];

  assert.equal(hasPurchaseOrderQuantityChanges(existing, [
    { id: 11, quantity: 5 },
    { id: 12, quantity: 8 }
  ]), false);
  assert.equal(hasPurchaseOrderQuantityChanges(existing, [
    { id: 11, quantity: 4 },
    { id: 12, quantity: 8 }
  ]), true);
  assert.equal(hasPurchaseOrderQuantityChanges(existing, [{ id: 11, quantity: 5 }]), true);
  assert.equal(hasPurchaseOrderQuantityChanges(existing, [
    { id: 11, quantity: 5 },
    { id: 12, quantity: 8 },
    { id: 13, quantity: 1 }
  ]), true);
  assert.equal(hasPurchaseOrderQuantityChanges(existing, [
    { id: 11, quantity: 5 },
    { id: 11, quantity: 8 }
  ]), true);
});

test("owner and manager edit forms lock Ordered Qty without changing its input sizing class", () => {
  const forms = [
    "views/owner/inventory/add-purchase-order.html",
    "views/manager/inventory-management/add-purchase-order.html"
  ];

  forms.forEach(function (relativePath) {
    const html = read(relativePath);
    assert.ok(html.includes('class="table-input quantity-input"'));
    assert.ok(html.includes("${orderQuantitiesLocked ? 'readonly aria-readonly="));
    assert.ok(html.includes("addItemButton.disabled = orderQuantitiesLocked;"));
    assert.ok(
      html.includes('${orderQuantitiesLocked ? "disabled" : ""}') ||
      html.includes('${orderQuantitiesLocked || receivedQuantity > 0 ? "disabled" : ""}')
    );
    assert.ok(html.includes("Number(item.receivedQuantity ?? item.received_quantity ?? 0) > 0"));
  });
});

test("purchase order email records supplier dispatch and backend rejects locked quantity changes", () => {
  const service = read("backend/services/purchaseOrderService.js");
  assert.ok(service.includes("arePurchaseOrderQuantitiesLocked(existingOrder.supplier_sent_at, existingRows)"));
  assert.ok(service.includes("hasPurchaseOrderQuantityChanges(existingRows, purchaseOrder.items)"));
  assert.ok(service.includes("Ordered quantities cannot be changed after the purchase order is sent to the supplier or any item has been received."));
  assert.ok(service.includes("supplier_sent_at = COALESCE(supplier_sent_at, CURRENT_TIMESTAMP)"));
  assert.ok(service.includes("supplierSentAt: row.supplier_sent_at || null"));
});

test("supplier dispatch timestamp is represented in schema and a versioned migration", () => {
  const schema = read("database/schema.sql");
  const schemaService = read("backend/services/databaseSchemaService.js");
  const migration = read("database/migrations/20261102_purchase_order_supplier_sent_at.sql");

  assert.ok(schema.includes("supplier_sent_at DATETIME DEFAULT NULL"));
  assert.ok(schemaService.includes('addColumnIfMissing("purchase_orders", "supplier_sent_at", "DATETIME DEFAULT NULL AFTER status")'));
  assert.ok(migration.includes("ADD COLUMN IF NOT EXISTS supplier_sent_at DATETIME DEFAULT NULL AFTER status"));
});
