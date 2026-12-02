const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const {
  applyCountStockSnapshots,
  assertLiveStockUnchanged,
  calculateProjectedStock,
  differenceForItem,
  adjustmentDirectionForReason,
  normalizeCountItem,
  summarizeInventoryCountItems,
  validateUniqueInventoryCountItems,
  validateInventoryCountCompletion,
  validateInventoryCountReasons,
  reasonMovementForItem
} = require("../backend/services/inventoryCountService");

const root = path.resolve(__dirname, "..");
function extractFunction(source, name) {
  const start = source.indexOf("function " + name + "(");
  assert.notEqual(start, -1, name + " should exist");
  const openBrace = source.indexOf("{", start);
  let depth = 0;
  for (let index = openBrace; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    if (source[index] === "}" && --depth === 0) return source.slice(start, index + 1);
  }
  assert.fail(name + " should have a complete function body");
}

test("inventory counts reject duplicate product rows before saving or completion", () => {
  const duplicateItems = [
    { productId: 41, name: "Rice" },
    { productId: 41, name: "Rice duplicate" }
  ];
  assert.throws(
    () => validateUniqueInventoryCountItems(duplicateItems),
    { status: 400, message: "A product can only be included once in an inventory count." }
  );
  assert.doesNotThrow(() => validateUniqueInventoryCountItems([
    { productId: 41, name: "Rice" },
    { productId: 42, name: "Beans" }
  ]));

  const source = fs.readFileSync(
    path.join(root, "backend/services/inventoryCountService.js"),
    "utf8"
  );
  const normalizeStart = source.indexOf("function normalizeCount(body)");
  const normalizeEnd = source.indexOf("\nfunction validateUniqueInventoryCountItems(", normalizeStart);
  const completeStart = source.indexOf("async function completeInventoryCount(");
  const completeEnd = source.indexOf("\nasync function replaceItems(", completeStart);
  const normalizeSource = source.slice(normalizeStart, normalizeEnd);
  const completeSource = source.slice(completeStart, completeEnd);

  assert.match(normalizeSource, /if \(!normalized\) \{\s*throw httpError\(400, "Every inventory count item must include a valid product and item name\."\)/);
  assert.match(normalizeSource, /validateUniqueInventoryCountItems\(items\)/);
  assert.ok(completeSource.indexOf("validateUniqueInventoryCountItems(items)") <
    completeSource.indexOf("applyCompletedCountAdjustments"));
});

test("saved original stock snapshots remain unchanged while live stock drives variance", () => {
  const item = normalizeCountItem({
    productId: 41,
    name: "Rice",
    expectedStock: 12,
    liveStock: 12,
    unitCost: 2.5,
    reasons: [{ reason: "Loss", quantity: 2, remarks: "Damaged package" }]
  });

  item.liveStock = 8;
  applyCountStockSnapshots([item], [{ product_id: 41, expected_stock: 12 }]);

  assert.equal(item.expectedStock, 12);
  assert.equal(item.liveStock, 8);
  assert.equal(item.counted, 6);
  assert.equal(item.discrepancy, -2);
  assert.equal(item.costDifference, -5);
});

test("resuming File A after File B preserves 59/89 snapshots and uses live stock 30/90", () => {
  const items = [
    normalizeCountItem({
      productId: 41,
      variantId: 1,
      name: "Shirt - Blue",
      expectedStock: 59,
      liveStock: 59,
      reasons: [{ reason: "Loss", quantity: 5 }]
    }),
    normalizeCountItem({
      productId: 41,
      variantId: 2,
      name: "Shirt - Green",
      expectedStock: 89,
      liveStock: 89,
      reasons: [{ reason: "Found Stock", quantity: 1 }]
    })
  ];

  items[0].liveStock = 30;
  items[1].liveStock = 90;
  applyCountStockSnapshots(items, [
    { product_id: 41, variant_id: 1, expected_stock: 59 },
    { product_id: 41, variant_id: 2, expected_stock: 89 }
  ]);

  assert.deepEqual(items.map((item) => item.expectedStock), [59, 89]);
  assert.deepEqual(items.map((item) => item.liveStock), [30, 90]);
  assert.deepEqual(items.map((item) => item.counted), [25, 91]);
  assert.deepEqual(items.map(differenceForItem), [-5, 1]);

  assert.throws(
    () => assertLiveStockUnchanged(items, new Map([["41:1", 59], ["41:2", 89]]), () => "stale live stock"),
    { status: 409, message: "stale live stock" }
  );
  assert.doesNotThrow(() => assertLiveStockUnchanged(
    items,
    new Map([["41:1", 30], ["41:2", 90]]),
    () => "stale live stock"
  ));
});

test("pending count detail reads refresh live stock without changing the saved snapshot", () => {
  const source = fs.readFileSync(
    path.join(root, "backend/services/inventoryCountService.js"),
    "utf8"
  );
  const start = source.indexOf("async function getInventoryCount(");
  const end = source.indexOf("\nasync function loadCountItems(", start);
  const lookupSource = source.slice(start, end);

  assert.ok(start >= 0 && end > start);
  assert.match(lookupSource, /const items = await loadCountItems\(pool, Number\(count\.id\)\)/);
  assert.match(lookupSource, /if \(count\.status === "In Progress" && count\.store_id && items\.length\)/);
  assert.match(lookupSource, /await refreshItemsFromCurrentInventory\(pool, Number\(count\.store_id\), items, false, false\)/);
  assert.doesNotMatch(lookupSource, /item\.expectedStock\s*=/);
});

test("completed legacy counts recover Live Stock from their actual stock adjustment", () => {
  const schema = fs.readFileSync(
    path.join(root, "backend/services/databaseSchemaService.js"),
    "utf8"
  );
  const start = schema.indexOf("UPDATE inventory_count_items\n     JOIN inventory_counts");
  const end = schema.indexOf("`", start);
  const backfillSource = schema.slice(start, end);

  assert.ok(start >= 0 && end > start);
  assert.match(backfillSource, /stock_adjustments\.reference = inventory_counts\.count_number/);
  assert.match(backfillSource, /stock_adjustments\.variant_id <=> inventory_count_items\.variant_id/);
  assert.match(backfillSource, /stock_adjustments\.reason = 'Inventory Count'/);
  assert.match(backfillSource, /SET inventory_count_items\.validated_stock = stock_adjustments\.stock_before/);
  assert.match(backfillSource, /WHERE inventory_counts\.status = 'Completed'/);
  assert.doesNotMatch(backfillSource, /SET inventory_count_items\.expected_stock\s*=/);
});

test("owner and manager count details share dynamic branch and variant stock lookup", () => {
  const service = fs.readFileSync(
    path.join(root, "backend/services/inventoryCountService.js"),
    "utf8"
  );
  const refreshStart = service.indexOf("async function refreshItemsFromCurrentInventory(");
  const refreshEnd = service.indexOf("\nfunction applyCountStockSnapshots(", refreshStart);
  const refreshSource = service.slice(refreshStart, refreshEnd);
  const sharedApi = fs.readFileSync(
    path.join(root, "backend/api/shared/inventoryManagementApi.js"),
    "utf8"
  );
  const ownerApi = fs.readFileSync(
    path.join(root, "backend/api/owner/ownerInventoryApi.js"),
    "utf8"
  );
  const managerApi = fs.readFileSync(
    path.join(root, "backend/api/manager/managerInventoryApi.js"),
    "utf8"
  );

  assert.match(refreshSource, /productId, storeId/);
  assert.match(refreshSource, /product_store_inventory\.store_id = \?/);
  assert.match(refreshSource, /item\.productId/);
  assert.match(refreshSource, /item\.variantId/);
  assert.match(refreshSource, /getCountableStock\(connection, item\.productId, storeId, item\.variantId, recordedStock\)/);
  for (const roleApi of [ownerApi, managerApi]) {
    assert.match(roleApi, /createInventoryManagementApi/);
  }
  assert.match(sharedApi, /getInventoryCount\(req\.params\.number, req\.user \|\| null\)/);
});

test("completion updates stock without overwriting the count's expected-stock snapshot", () => {
  const source = fs.readFileSync(
    path.join(root, "backend/services/inventoryCountService.js"),
    "utf8"
  );
  const start = source.indexOf("async function applyCompletedCountAdjustments(");
  const end = source.indexOf("\nfunction countAdjustmentNotes(", start);
  const applySource = source.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(source, /applyCountStockSnapshots\(count\.items, snapshots\)/g);
  assert.match(source, /validated_stock/);
  assert.doesNotMatch(applySource, /SET expected_stock\s*=/);
  assert.match(applySource, /SET counted_stock = \?, unit_cost = \?, discrepancy_quantity = \?/);
  assert.match(source, /SELECT id FROM stock_adjustments WHERE reference = \? LIMIT 1/);
  assert.match(source, /SELECT id, store_id, status FROM inventory_counts WHERE id = \? FOR UPDATE/);
});

test("saving an inventory count does not apply stock adjustments before completion", () => {
  const source = fs.readFileSync(
    path.join(root, "backend/services/inventoryCountService.js"),
    "utf8"
  );
  const start = source.indexOf("async function updateInventoryCount(");
  const end = source.indexOf("\nasync function completeInventoryCount(", start);
  const updateSource = source.slice(start, end);

  assert.ok(start >= 0 && end > start);
  assert.doesNotMatch(updateSource, /applyCompletedCountAdjustments|setStoreStock|UPDATE products SET in_stock/);
});

test("in-progress counts can save all items removed while completed counts remain immutable", () => {
  const source = fs.readFileSync(
    path.join(root, "backend/services/inventoryCountService.js"),
    "utf8"
  );
  const start = source.indexOf("async function updateInventoryCount(");
  const end = source.indexOf("\nasync function completeInventoryCount(", start);
  const updateSource = source.slice(start, end);

  assert.ok(start >= 0 && end > start);
  assert.match(updateSource, /if \(!Array\.isArray\(body && body\.items\)\) throw httpError\(400, "Count items are required\."\)/);
  assert.doesNotMatch(updateSource, /if \(!count\.items\.length\)/);
  assert.match(updateSource, /SELECT id, store_id, status FROM inventory_counts WHERE id = \? FOR UPDATE/);
  assert.match(updateSource, /if \(lockedCount\.status !== "In Progress"\) throw httpError\(409/);
  assert.match(updateSource, /await replaceItems\(connection, existing\.id, store\.id, count\.items\)/);
  assert.doesNotMatch(updateSource, /applyCompletedCountAdjustments|UPDATE products SET in_stock/);

  const completeStart = source.indexOf("async function completeInventoryCount(");
  const completeEnd = source.indexOf("\nasync function replaceItems(", completeStart);
  const completeSource = source.slice(completeStart, completeEnd);
  assert.match(completeSource, /if \(!savedRows\.length\) throw httpError\(400, "Add at least one counted item before completing this count\."\)/);
});

test("removing a saved item deletes only its count-scoped item and reasons transactionally", () => {
  const source = fs.readFileSync(
    path.join(root, "backend/services/inventoryCountService.js"),
    "utf8"
  );
  const start = source.indexOf("async function removeInventoryCountItem(");
  const end = source.indexOf("\nasync function createInventoryCount(", start);
  const removeSource = source.slice(start, end);

  assert.ok(start >= 0 && end > start);
  assert.match(removeSource, /await connection\.beginTransaction\(\)/);
  assert.match(removeSource, /getInventoryCount\(number, user\)/);
  assert.match(removeSource, /SELECT id, status FROM inventory_counts WHERE id = \? FOR UPDATE/);
  assert.match(removeSource, /lockedCount\.status !== "In Progress"/);
  assert.match(removeSource, /SELECT id FROM inventory_count_items[\s\S]*WHERE id = \? AND inventory_count_id = \?[\s\S]*FOR UPDATE/);
  assert.match(removeSource, /DELETE FROM inventory_count_item_reasons[\s\S]*WHERE inventory_count_id = \? AND inventory_count_item_id = \?/);
  assert.match(removeSource, /DELETE FROM inventory_count_items WHERE id = \? AND inventory_count_id = \?/);
  assert.match(removeSource, /await connection\.commit\(\)[\s\S]*getInventoryCount\(existing\.number, user\)/);
  assert.match(removeSource, /await connection\.rollback\(\)/);
  assert.doesNotMatch(removeSource, /DELETE FROM products|UPDATE .*stock|applyCompletedCountAdjustments/);
  assert.match(source, /countItemId: Number\(row\.count_item_id\)/);
  assert.doesNotMatch(source, /delete item\.countItemId/);

  const routes = fs.readFileSync(
    path.join(root, "backend/api/shared/inventoryManagementApi.js"),
    "utf8"
  );
  assert.match(routes, /router\.delete\("\/counts\/:number\/items\/:itemId"[\s\S]*removeInventoryCountItem\(req\.params\.number, req\.params\.itemId, req\.user \|\| null\)/);
});

test("inventory count lookup accepts count numbers and database IDs with access filtering", () => {
  const source = fs.readFileSync(
    path.join(root, "backend/services/inventoryCountService.js"),
    "utf8"
  );
  const start = source.indexOf("async function getInventoryCount(");
  const end = source.indexOf("\nasync function loadCountItems(", start);
  const lookupSource = source.slice(start, end);

  assert.ok(start >= 0 && end > start);
  assert.match(lookupSource, /inventory_counts\.count_number = \? OR inventory_counts\.id = \?/);
  assert.match(lookupSource, /access\.params\.concat\(value, nullablePositiveInteger\(value\), value\)/);
  assert.match(lookupSource, /ORDER BY \(inventory_counts\.count_number = \?\) DESC/);
});

test("completion validates persisted count items and rejects stale or uncounted items", () => {
  const source = fs.readFileSync(
    path.join(root, "backend/services/inventoryCountService.js"),
    "utf8"
  );
  const start = source.indexOf("async function completeInventoryCount(");
  const end = source.indexOf("\nasync function replaceItems(", start);
  const completeSource = source.slice(start, end);
  const adjustmentStart = source.indexOf("async function applyCompletedCountAdjustments(");
  const adjustmentEnd = source.indexOf("\nfunction countAdjustmentNotes(", adjustmentStart);
  const adjustmentSource = source.slice(adjustmentStart, adjustmentEnd);

  assert.ok(start >= 0 && end > start);
  assert.match(completeSource, /connection\.beginTransaction\(\)/);
  assert.match(completeSource, /SELECT id, store_id, status FROM inventory_counts WHERE id = \? FOR UPDATE/);
  assert.match(completeSource, /loadCountItems\(connection, existing\.id\)/);
  assert.match(completeSource, /assertLiveStockUnchanged\(items, validatedStockByItemId/);
  assert.match(completeSource, /Live stock changed for /);
  assert.match(completeSource, /Completed inventory counts cannot be completed again/);
  assert.doesNotMatch(completeSource, /normalizeCount\(body/);
  const validationStart = completeSource.indexOf("validateInventoryCountCompletion(items)");
  const refresh = completeSource.indexOf("refreshItemsFromCurrentInventory", validationStart);
  const validationAfterRefresh = completeSource.indexOf("validateInventoryCountCompletion(items)", validationStart + 1);
  const adjustments = completeSource.indexOf("applyCompletedCountAdjustments", validationAfterRefresh);
  const statusUpdate = completeSource.indexOf("SET status = 'Completed'", adjustments);
  assert.ok(validationStart >= 0 && refresh > validationStart);
  assert.ok(validationAfterRefresh > refresh && adjustments > validationAfterRefresh);
  assert.ok(statusUpdate > adjustments);
  assert.match(adjustmentSource, /if \(!item\.isCounted \|\| !stockMovement\) continue;/);
});

test("inventory count distinguishes unsaved items from an explicit zero target", () => {
  const uncounted = normalizeCountItem({
    productId: 41,
    name: "Rice",
    expectedStock: 8,
    counted: 0,
    isCounted: false,
    reasons: []
  });
  const countedZero = normalizeCountItem({
    productId: 41,
    name: "Rice",
    expectedStock: 8,
    reasons: [{ reason: "Manual Correction", quantity: 0 }]
  });

  assert.equal(uncounted.isCounted, false);
  assert.equal(differenceForItem(uncounted), 0);
  assert.equal(countedZero.isCounted, true);
  assert.equal(differenceForItem(countedZero), -8);
});

test("reason quantities determine projected stock and variance", () => {
  const item = normalizeCountItem({
    productId: 41,
    name: "Rice",
    expectedStock: 8,
    reasons: [
      { reason: "Damage", quantity: 1, remarks: "Packaging damaged" },
      { reason: "Loss", quantity: 0.5, remarks: "" }
    ]
  });

  assert.equal(item.counted, 6.5);
  assert.equal(differenceForItem(item), -1.5);
  assert.doesNotThrow(() => validateInventoryCountReasons([item]));
});

test("found and missing quantities produce the final stock, signed change and cost change", () => {
  const item = normalizeCountItem({
    productId: 41,
    name: "Rice",
    expectedStock: 17,
    unitCost: 2.5,
    reasons: [
      { reason: "Found Stock", quantity: 5 },
      { reason: "Loss", quantity: 2 }
    ]
  });

  assert.equal(item.expectedStock, 17);
  assert.equal(item.counted, 20);
  assert.equal(differenceForItem(item), 3);
  assert.equal(item.costDifference, 7.5);
});

test("stock change summary reports reconciled variance additions, deductions and net value", () => {
  const summary = summarizeInventoryCountItems([
    {
      expectedStock: 10,
      counted: 15,
      isCounted: true,
      unitCost: 4,
      hasReliableReasonDetails: true,
      reasons: [{ reason: "Found Stock", quantity: 5 }]
    },
    {
      expectedStock: 10,
      counted: 7,
      isCounted: true,
      unitCost: 3,
      hasReliableReasonDetails: true,
      reasons: [
        { reason: "Loss", quantity: 1 },
        { reason: "Damage", quantity: 1 },
        { reason: "Expired", quantity: 1 }
      ]
    },
    {
      expectedStock: 10,
      counted: 10,
      isCounted: true,
      unitCost: 8,
      hasReliableReasonDetails: true,
      reasons: [
        { reason: "Found Stock", quantity: 5 },
        { reason: "Loss", quantity: 5 }
      ]
    }
  ]);

  assert.deepEqual(summary, {
    stockAdded: 10,
    stockRemoved: 8,
    unattributedNetChange: 0,
    unattributedItemCount: 0,
    netStockChange: 2,
    netStockValueChange: 11
  });
});

test("stock change summary attributes Counting Error baselines and Manual Correction targets once", () => {
  const summary = summarizeInventoryCountItems([
    {
      expectedStock: 10,
      counted: 10,
      isCounted: true,
      unitCost: 2,
      hasReliableReasonDetails: true,
      reasons: [
        { reason: "Counting Error", quantity: 12 },
        { reason: "Loss", quantity: 2 }
      ]
    },
    {
      expectedStock: 10,
      counted: 7,
      isCounted: true,
      unitCost: 3,
      hasReliableReasonDetails: true,
      reasons: [{ reason: "Manual Correction", quantity: 7 }]
    },
    {
      expectedStock: 10,
      counted: 10,
      isCounted: true,
      unitCost: 5,
      hasReliableReasonDetails: true,
      reasons: []
    }
  ]);

  assert.deepEqual(summary, {
    stockAdded: 2,
    stockRemoved: 5,
    unattributedNetChange: 0,
    unattributedItemCount: 0,
    netStockChange: -3,
    netStockValueChange: -9
  });
});

test("stock change summary keeps legacy and unreconciled variances unattributed", () => {
  const summary = summarizeInventoryCountItems([
    {
      expectedStock: 106,
      counted: 100,
      isCounted: true,
      unitCost: 8,
      hasReliableReasonDetails: false,
      reasons: [{ reason: "Loss", quantity: 6 }]
    },
    {
      expectedStock: 10,
      counted: 12,
      isCounted: true,
      unitCost: 2,
      hasReliableReasonDetails: true,
      reasons: [
        { reason: "Found Stock", quantity: 5 },
        { reason: "Loss", quantity: 1 }
      ]
    },
    {
      expectedStock: 10,
      counted: 10,
      isCounted: false,
      unitCost: 100,
      hasReliableReasonDetails: false,
      reasons: []
    }
  ]);

  assert.deepEqual(summary, {
    stockAdded: 0,
    stockRemoved: 0,
    unattributedNetChange: -4,
    unattributedItemCount: 2,
    netStockChange: -4,
    netStockValueChange: -44
  });
});

test("stock change summary aggregates repeated reason types and aliases without double-counting the variance", () => {
  const summary = summarizeInventoryCountItems([
    {
      expectedStock: 10,
      counted: 11,
      isCounted: true,
      unitCost: 2,
      hasReliableReasonDetails: true,
      reasons: [
        { reason: "Loss", quantity: 1 },
        { reason: "Loss/Missing", quantity: 1 },
        { reason: "Found Stock", quantity: 3 }
      ]
    }
  ]);

  assert.deepEqual(summary, {
    stockAdded: 3,
    stockRemoved: 2,
    unattributedNetChange: 0,
    unattributedItemCount: 0,
    netStockChange: 1,
    netStockValueChange: 2
  });
});

test("one through ten repeated reason rows project, validate, and summarize without losing entries", () => {
  for (const rowCount of [1, 2, 3, 5, 10]) {
    const reasonRows = Array.from({ length: rowCount }, (_, index) => ({
      reason: index % 2 ? "Damage" : "Found Stock",
      quantity: index % 2 ? 1 : 2,
      remarks: "Entry " + (index + 1)
    }));
    const item = normalizeCountItem({
      productId: 41,
      name: "Rice",
      expectedStock: 100,
      unitCost: 2.5,
      noExpiryDate: true,
      reasons: reasonRows
    });
    item.hasReliableReasonDetails = true;

    assert.doesNotThrow(() => validateInventoryCountReasons([item]));
    assert.equal(item.reasons.length, rowCount);
    assert.deepEqual(item.reasons.map(entry => entry.remarks), reasonRows.map(entry => entry.remarks));

    const reasonAdded = reasonRows.reduce((sum, entry) => sum + (entry.reason === "Found Stock" ? entry.quantity : 0), 0);
    const reasonRemoved = reasonRows.reduce((sum, entry) => sum + (entry.reason === "Damage" ? entry.quantity : 0), 0);
    const netChange = reasonAdded - reasonRemoved;
    const summary = summarizeInventoryCountItems([item]);
    assert.equal(item.counted, 100 + netChange);
    assert.equal(summary.stockAdded, reasonAdded);
    assert.equal(summary.stockRemoved, reasonRemoved);
    assert.equal(summary.netStockChange, netChange);
    assert.equal(summary.netStockValueChange, Math.round(netChange * 2.5 * 100) / 100);

    const editedRows = item.reasons.map((entry, index) => index === 0
      ? Object.assign({}, entry, { quantity: entry.quantity + 1, remarks: "Edited entry" })
      : entry);
    const editedItem = normalizeCountItem({
      productId: 41,
      name: "Rice",
      expectedStock: 100,
      unitCost: 2.5,
      reasons: editedRows
    });
    assert.equal(editedItem.reasons.length, rowCount);
    assert.equal(editedItem.reasons[0].remarks, "Edited entry");

    const removedItem = normalizeCountItem({
      productId: 41,
      name: "Rice",
      expectedStock: 100,
      unitCost: 2.5,
      reasons: editedItem.reasons.slice(1)
    });
    assert.equal(removedItem.reasons.length, rowCount - 1);
    assert.equal(removedItem.counted, 100 + editedRows.slice(1).reduce((sum, entry) =>
      sum + (entry.reason === "Found Stock" ? entry.quantity : -entry.quantity), 0));
  }
});

test("inventory count IC1021 summary uses signed reason movements while stock value uses actual variance", () => {
  const potato = normalizeCountItem({
    productId: 300,
    name: "Potato Fries",
    expectedStock: 85,
    counted: 90,
    isCounted: true,
    unitCost: 15,
    reasons: [
      { reason: "Damage", quantity: 10, adjustmentDirection: "increase" },
      { reason: "Counting Error", quantity: 100, adjustmentDirection: "increase" }
    ]
  });
  const curls = normalizeCountItem({
    productId: 301,
    name: "Oishi Spicy Seafood Curls",
    expectedStock: 100,
    counted: 88,
    isCounted: true,
    unitCost: 7,
    reasons: [{ reason: "Loss", quantity: 12, adjustmentDirection: "decrease" }]
  });
  const mangJuan = normalizeCountItem({
    productId: 302,
    name: "mang juan (g) sukang paombong 26g",
    expectedStock: 50,
    counted: 100,
    isCounted: true,
    unitCost: 8,
    reasons: [{ reason: "Found Stock", quantity: 50, adjustmentDirection: "increase" }]
  });
  [potato, curls, mangJuan].forEach(item => { item.hasReliableReasonDetails = true; });

  assert.equal(potato.counted, 90);
  assert.equal(differenceForItem(potato), 5);
  assert.deepEqual(summarizeInventoryCountItems([potato, curls, mangJuan]), {
    stockAdded: 65,
    stockRemoved: 22,
    unattributedNetChange: 0,
    unattributedItemCount: 0,
    netStockChange: 43,
    netStockValueChange: 391
  });
});

test("Counting Error target displays and summarizes only its signed variance from original stock", () => {
  const item = normalizeCountItem({
    productId: 41,
    name: "Rice",
    expectedStock: 80,
    counted: 100,
    isCounted: true,
    unitCost: 2.5,
    reasons: [{ reason: "Counting Error", quantity: 100 }]
  });
  item.hasReliableReasonDetails = true;

  assert.equal(reasonMovementForItem(item), 20);
  assert.equal(differenceForItem(item), 20);
  assert.deepEqual(summarizeInventoryCountItems([item]), {
    stockAdded: 20,
    stockRemoved: 0,
    unattributedNetChange: 0,
    unattributedItemCount: 0,
    netStockChange: 20,
    netStockValueChange: 50
  });
});

test("independent Counting Error and Loss movements remain separate when their net is zero", () => {
  const item = normalizeCountItem({
    productId: 41,
    name: "Rice",
    expectedStock: 80,
    unitCost: 2.5,
    noExpiryDate: true,
    reasons: [
      { reason: "Counting Error", quantity: 110, adjustmentDirection: "increase" },
      { reason: "Loss/Missing", quantity: 30, adjustmentDirection: "decrease", remarks: "Missing stock" }
    ]
  });
  item.hasReliableReasonDetails = true;

  assert.equal(item.counted, 80);
  assert.equal(reasonMovementForItem(item), 0);
  assert.doesNotThrow(() => validateInventoryCountReasons([item]));
  assert.deepEqual(summarizeInventoryCountItems([item]), {
    stockAdded: 30,
    stockRemoved: 30,
    unattributedNetChange: 0,
    unattributedItemCount: 0,
    netStockChange: 0,
    netStockValueChange: 0
  });
  assert.equal(item.reasons.length, 2);
  assert.equal(item.reasons[1].remarks, "Missing stock");
});

test("submitted counted stock must reconcile with saved reason movements", () => {
  assert.throws(() => normalizeCountItem({
    productId: 41,
    name: "Rice",
    expectedStock: 80,
    counted: 100,
    isCounted: true,
    reasons: [
      { reason: "Counting Error", quantity: 110 },
      { reason: "Loss", quantity: 30 }
    ]
  }), {
    status: 400,
    message: "Reason quantities do not reconcile with the final counted stock for Rice."
  });
});

test("reason summaries across 120 items include every item and are independent of pagination", () => {
  const items = Array.from({ length: 120 }, (_, index) => {
    const item = normalizeCountItem({
      productId: index + 1,
      name: "Item " + (index + 1),
      expectedStock: 80,
      unitCost: 2,
      reasons: [
        { reason: "Counting Error", quantity: 81 },
        { reason: "Loss", quantity: 1 }
      ]
    });
    item.hasReliableReasonDetails = true;
    return item;
  });

  const summary = summarizeInventoryCountItems(items);
  assert.equal(summary.stockAdded, 120);
  assert.equal(summary.stockRemoved, 120);
  assert.equal(summary.netStockChange, 0);
  assert.equal(summary.netStockValueChange, 0);
});

test("reason movement directions remain independent and reason net must reconcile with counted stock", () => {
  const balanced = normalizeCountItem({
    productId: 41,
    name: "Rice",
    expectedStock: 80,
    noExpiryDate: true,
    reasons: [
      { reason: "Counting Error", quantity: 110 },
      { reason: "Loss", quantity: 5 },
      { reason: "Damage", quantity: 25 }
    ]
  });
  balanced.hasReliableReasonDetails = true;
  assert.equal(balanced.counted, 80);
  assert.equal(reasonMovementForItem(balanced), 0);
  assert.equal(adjustmentDirectionForReason(balanced, balanced.reasons[0]), "increase");
  assert.equal(adjustmentDirectionForReason(balanced, balanced.reasons[1]), "decrease");
  assert.equal(adjustmentDirectionForReason(balanced, balanced.reasons[2]), "decrease");
  assert.doesNotThrow(() => validateInventoryCountReasons([balanced]));

  const repeatedErrors = normalizeCountItem({
    productId: 42,
    name: "Beans",
    expectedStock: 80,
    reasons: [
      { reason: "Counting Error", quantity: 100 },
      { reason: "Counting Error", quantity: 100 }
    ]
  });
  assert.throws(
    () => validateInventoryCountReasons([repeatedErrors]),
    { status: 400, message: "Only one Counting Error actual-count target is allowed for Beans." }
  );

  const source = fs.readFileSync(path.join(root, "backend/services/inventoryCountService.js"), "utf8");
  assert.match(source, /function adjustmentDirectionForReason\(item, entry\)/);
  assert.match(source, /entry\.adjustmentDirection = adjustmentDirectionForReason\(item, entry\)/);
  assert.doesNotMatch(source, /const direction = projectedStock >= item\.expectedStock[\s\S]*?item\.reasons\.forEach/);
});

test("Owner and Manager details display Counting Error as a signed variance, not its stock target", () => {
  const detailPages = [
    fs.readFileSync(path.join(root, "views/owner/inventory/inventory-count-details.html"), "utf8"),
    fs.readFileSync(path.join(root, "views/manager/inventory-management/inventory-count-details.html"), "utf8")
  ];

  for (const page of detailPages) {
    const formatNumber = value => Number(value || 0).toLocaleString("en-US");
    const formatVariance = value => (value > 0 ? "+" : "") + formatNumber(value) + " pcs";
    const formatReasonMovement = new Function(
      "formatNumber",
      "formatVariance",
      extractFunction(page, "formatReasonMovement") + "; return formatReasonMovement;"
    )(formatNumber, formatVariance);
    const item = { expectedStock: 80 };
    assert.equal(formatReasonMovement(item, { reason: "Counting Error", quantity: 100 }), "+20 pcs");
    assert.equal(formatReasonMovement(item, { reason: "Counting Error", quantity: 50 }), "-30 pcs");
    assert.equal(formatReasonMovement(item, { reason: "Loss", quantity: 30 }), "-30 pcs");
    assert.match(page, /formatReasonMovement\(item, entry\)/);
  }
});

test("Manual Correction targets are applied once and Counting Error remains a single actual-count target", () => {
  const manualCorrection = normalizeCountItem({
    productId: 41,
    name: "Rice",
    expectedStock: 10,
    unitCost: 3,
    reasons: [
      { reason: "Manual Correction", quantity: 2 },
      { reason: "Manual Correction", quantity: 3 }
    ]
  });
  manualCorrection.hasReliableReasonDetails = true;
  assert.equal(manualCorrection.counted, 5);
  assert.doesNotThrow(() => validateInventoryCountReasons([manualCorrection]));
  assert.deepEqual(
    (({ stockAdded, stockRemoved, netStockChange, netStockValueChange }) =>
      ({ stockAdded, stockRemoved, netStockChange, netStockValueChange }))(
      summarizeInventoryCountItems([manualCorrection])
    ),
    { stockAdded: 0, stockRemoved: 5, netStockChange: -5, netStockValueChange: -15 }
  );
  assert.throws(() => normalizeCountItem({
    productId: 41,
    name: "Rice",
    expectedStock: 0,
    reasons: [
      { reason: "Manual Correction", quantity: 999999999.999 },
      { reason: "Manual Correction", quantity: 1 }
    ]
  }), /invalid projected stock level/);

  const multipleCountingErrors = normalizeCountItem({
    productId: 42,
    name: "Beans",
    expectedStock: 10,
    reasons: [
      { reason: "Counting Error", quantity: 12 },
      { reason: "Counting Error", quantity: 13 }
    ]
  });
  assert.throws(
    () => validateInventoryCountReasons([multipleCountingErrors]),
    /Only one Counting Error actual-count target is allowed/
  );
});

test("owner and manager reason editors support repeated entries and persist every row", () => {
  const pages = [
    fs.readFileSync(path.join(root, "views/owner/inventory/inventory-counting.html"), "utf8"),
    fs.readFileSync(path.join(root, "views/manager/inventory-management/inventory-counting.html"), "utf8")
  ];
  const schema = fs.readFileSync(path.join(root, "database/schema.sql"), "utf8");
  const schemaService = fs.readFileSync(path.join(root, "backend/services/databaseSchemaService.js"), "utf8");
  const service = fs.readFileSync(path.join(root, "backend/services/inventoryCountService.js"), "utf8");

  for (const page of pages) {
    assert.match(page, /\.reason-entry-list\s*\{[^}]*overflow-x:\s*auto;[^}]*overflow-y:\s*auto;[^}]*max-height:\s*min\(45vh, 360px\);/s);
    assert.match(page, /\.reason-entry\s*\{[^}]*min-width:\s*860px;/s);
    assert.match(page, /\.reason-entry \.reason-remove-button\s*\{[^}]*align-self:\s*start;[^}]*margin-top:\s*24px;/s);
    assert.match(page, /reasonDraft\.push\(\{ reason: "", quantity: ""/);
    assert.match(page, /reasonDraft\.map\(function \(entry, index\)/);
    assert.match(page, /reasonDraft\.splice\(Number\([^)]*\), 1\)/);
    assert.doesNotMatch(page, /Each reason can only be added once/);
    assert.match(page, /reasons:\s*(?:savedReasons|reasons)/);
    assert.match(page, /function calculateProjectedStock\(currentStock, reasons\)[\s\S]*?entries\.reduce/);
    assert.match(page, /countingErrorSelected[\s\S]*entry\.reason !== reason/);
    assert.match(page, /Only one Counting Error actual-count target is allowed/);
    assert.doesNotMatch(page, /const adjustmentDirection = projected >=/);
    const script = page.slice(page.lastIndexOf("<script>") + 8, page.lastIndexOf("</script>"));
    assert.doesNotThrow(() => new Function(script));

    const calculateProjectedStock = new Function(
      "getReasonQuantityError",
      extractFunction(script, "calculateProjectedStock") + "; return calculateProjectedStock;"
    )(() => "");

    for (const rowCount of [1, 2, 3, 5, 10]) {
      const reasonDraft = Array.from({ length: rowCount }, (_, index) => ({
        reason: "Found Stock",
        quantity: "2",
        remarks: "Reason " + (index + 1)
      }));
      const reasonEntryList = {
        innerHTML: "",
        querySelectorAll: () => []
      };
      const renderReasonEntries = new Function(
        "reasonDraft",
        "reasonEntryList",
        "INVENTORY_COUNT_REASONS",
        "escapeHtml",
        "updateReasonQuantityErrors",
        "updateReasonExpirationVisibility",
        "countItems",
        "reasonItemIndex",
        "incomingStockQuantity",
        "ensureReasonStockBatches",
        "localDateToday",
        extractFunction(script, "renderReasonEntries") + "; return renderReasonEntries;"
      )(
        reasonDraft,
        reasonEntryList,
        ["Loss", "Damage", "Expired", "Counting Error", "Found Stock", "Manual Correction"],
        value => String(value ?? ""),
        () => {},
        () => {},
        [{ liveStock: 10 }],
        0,
        function (item, entry) {
          if (!entry || !["Found Stock", "Counting Error", "Manual Correction"].includes(entry.reason)) return 0;
          const quantity = Number(entry.quantity);
          if (!Number.isFinite(quantity) || quantity <= 0) return 0;
          return entry.reason === "Found Stock" ? quantity : Math.max(0, quantity - Number(item.liveStock || 0));
        },
        function (item, entry) {
          if (!entry.stockBatches) {
            entry.stockBatches = [{ quantity: "1", expirationDate: "", noExpiryDate: false }];
          }
        },
        () => "",
      );
      renderReasonEntries();
      assert.equal((reasonEntryList.innerHTML.match(/class="reason-entry(?:\s[^"]*)?"/g) || []).length, rowCount);
      assert.equal((reasonEntryList.innerHTML.match(/value="Found Stock" selected/g) || []).length, rowCount);
      assert.equal(calculateProjectedStock(100, reasonDraft), 100 + rowCount * 2);
    }

    assert.equal(calculateProjectedStock(10, [
      { reason: "Manual Correction", quantity: 2 },
      { reason: "Manual Correction", quantity: 3 }
    ]), 5);
    assert.throws(() => calculateProjectedStock(10, [
      { reason: "Counting Error", quantity: 12 },
      { reason: "Counting Error", quantity: 3 },
      { reason: "Loss", quantity: 2 }
    ]), /Only one Counting Error actual-count target is allowed/);
  }

  assert.doesNotMatch(schema, /UNIQUE KEY uq_inventory_count_item_reason/);
  assert.doesNotMatch(schemaService, /UNIQUE KEY uq_inventory_count_item_reason/);
  assert.match(schemaService, /SHOW INDEX FROM inventory_count_item_reasons[\s\S]*DROP INDEX uq_inventory_count_item_reason/);
  assert.ok(schemaService.indexOf("ADD INDEX idx_inventory_count_item_reasons_item") <
    schemaService.indexOf("DROP INDEX uq_inventory_count_item_reason"));
  assert.match(service, /for \(const reason of item\.reasons \|\| \[\]\)/);
  assert.match(service, /savedReasons\.push\(\{/);
  assert.match(service, /reasonsByItemId\.set\(itemId, savedReasons\)/);
  assert.match(service, /adjustmentDirectionForReason\(item, entry\)/);
  assert.match(service, /adjustment_direction, remarks/);
  assert.match(service, /reason\.adjustmentDirection \|\| "decrease"/);
  assert.match(service, /validateInventoryCountReasons\(count\.items\)/);
  assert.match(pages[0], /activeCount\.items = countItems/);
  assert.match(pages[1], /items:\s*updatedItems/);
});

test("loss, damage and expired quantities above current stock are rejected with the reason-specific message", () => {
  const cases = [
    ["Loss", "Quantity cannot exceed the available stock."],
    ["Damage", "Damaged quantity cannot exceed the available stock."],
    ["Expired", "Expired quantity cannot exceed the available stock."]
  ];

  for (const [reason, message] of cases) {
    assert.throws(
      () => calculateProjectedStock(24, [{ reason, quantity: 28 }]),
      new RegExp(message.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    );
  }
});

test("Damage and Expired quantities decrease projected sellable stock", () => {
  const item = normalizeCountItem({
    productId: 41,
    name: "Rice",
    expectedStock: 8,
    reasons: [{ reason: "Expired", quantity: 1, remarks: "" }]
  });

  test("Manual Correction sets a target stock including an explicit zero and retains cost variance", () => {
    const item = normalizeCountItem({
      productId: 41,
      name: "Rice",
      expectedStock: 8,
      unitCost: 2.5,
      reasons: [{ reason: "Manual Correction", quantity: 0 }]
    });

    assert.equal(item.isCounted, true);
    assert.equal(item.counted, 0);
    assert.equal(item.discrepancy, -8);
    assert.equal(item.costDifference, -20);
    assert.equal(calculateProjectedStock(8, [{ reason: "Manual Correction", quantity: 0 }]), 0);
    assert.throws(
      () => calculateProjectedStock(24, [{ reason: "Loss", quantity: 25 }]),
      /Quantity cannot exceed the available stock/
    );
    assert.throws(
      () => calculateProjectedStock(24, [{ reason: "Damage", quantity: 25 }]),
      /Damaged quantity cannot exceed the available stock/
    );
    assert.throws(
      () => calculateProjectedStock(24, [{ reason: "Expired", quantity: 25 }]),
      /Expired quantity cannot exceed the available stock/
    );
    assert.throws(
      () => validateInventoryCountReasons([{
        name: "Rice",
        expectedStock: 24,
        counted: 0,
        isCounted: true,
        reasons: [{ reason: "Loss", quantity: 25 }]
      }]),
      /Quantity cannot exceed the available stock/
    );
    assert.throws(
      () => calculateProjectedStock(24, [
        { reason: "Damage", quantity: 15 },
        { reason: "Expired", quantity: 10 }
      ]),
      /Combined Loss\/Missing, Damage, and Expired quantities exceed available stock/
    );
    assert.equal(calculateProjectedStock(24, [{ reason: "Loss", quantity: 24 }]), 0);
    assert.equal(calculateProjectedStock(24, [{ reason: "Found Stock", quantity: 3 }]), 27);
  });

  assert.equal(item.counted, 7);
  assert.equal(differenceForItem(item), -1);
  assert.doesNotThrow(() => validateInventoryCountReasons([item]));
});

test("reason types project stock consistently including corrected counting-error targets", () => {
  const missingAbsent = normalizeCountItem({
    productId: 42,
    name: "Beans",
    expectedStock: 10,
    reasons: [{ reason: "Loss", quantity: 3 }]
  });
  const overage = normalizeCountItem({
    productId: 43,
    name: "Tea",
    expectedStock: 10,
    noExpiryDate: true,
    reasons: [{ reason: "Found Stock", quantity: 1 }]
  });
  const multipleReasons = normalizeCountItem({
    productId: 44,
    name: "Sugar",
    expectedStock: 10,
    reasons: [
      { reason: "Loss", quantity: 0.5 },
      { reason: "Damage", quantity: 0.5 }
    ]
  });

  const countingError = normalizeCountItem({
    productId: 45,
    name: "Oil",
    expectedStock: 10,
    noExpiryDate: true,
    reasons: [{ reason: "Counting Error", quantity: 12, adjustmentDirection: "decrease" }]
  });
  const countingErrorDecrease = normalizeCountItem({
    productId: 46,
    name: "Flour",
    expectedStock: 24,
    reasons: [{ reason: "Counting Error", quantity: 20 }]
  });
  const zeroCountingErrorTarget = normalizeCountItem({
    productId: 47,
    name: "Coffee",
    expectedStock: 24,
    reasons: [{ reason: "Counting Error", quantity: 0 }]
  });

  assert.equal(differenceForItem(missingAbsent), -3);
  assert.equal(differenceForItem(overage), 1);
  assert.equal(multipleReasons.counted, 9);
  assert.equal(differenceForItem(multipleReasons), -1);
  assert.equal(countingError.counted, 12);
  assert.equal(countingError.discrepancy, 2);
  assert.equal(countingErrorDecrease.counted, 20);
  assert.equal(countingErrorDecrease.discrepancy, -4);
  assert.equal(zeroCountingErrorTarget.counted, 0);
  assert.equal(calculateProjectedStock(24, [{ reason: "Counting Error", quantity: 25 }]), 25);
  assert.equal(calculateProjectedStock(24, [{ reason: "Counting Error", quantity: 20 }]), 20);
  assert.equal(calculateProjectedStock(24, [{ reason: "Counting Error", quantity: 0 }]), 0);
  assert.throws(
    () => calculateProjectedStock(24, [{ reason: "Counting Error", quantity: 25 }, { reason: "Expired", quantity: 26 }]),
    /Expired quantity cannot exceed the available stock/
  );
  assert.doesNotThrow(() => validateInventoryCountReasons([
    missingAbsent,
    overage,
    multipleReasons,
    countingError,
    countingErrorDecrease,
    zeroCountingErrorTarget
  ]));
});

test("inventory count accepts repeated reasons but rejects invalid quantities and contradictory corrections", () => {
  const repeated = {
    name: "Rice",
    expectedStock: 8,
    noExpiryDate: true,
    reasons: [
      { reason: "Found Stock", quantity: 1 },
      { reason: "Found Stock", quantity: 2 }
    ]
  };
  const invalidQuantity = {
    name: "Rice",
    expectedStock: 8,
    reasons: [{ reason: "Loss", quantity: 0 }]
  };
  const contradictory = {
    name: "Rice",
    expectedStock: 8,
    reasons: [
      { reason: "Manual Correction", quantity: 6 },
      { reason: "Damage", quantity: 1 }
    ]
  };

  assert.doesNotThrow(() => validateInventoryCountReasons([repeated]));
  assert.throws(() => validateInventoryCountReasons([invalidQuantity]), /quantity greater than zero/);
  assert.throws(() => validateInventoryCountReasons([contradictory]), /cannot be combined/);
});

test("inventory count completion requires reasons for discrepancies but allows zero-discrepancy items", () => {
  assert.doesNotThrow(() => validateInventoryCountReasons([{
    name: "Rice",
    expectedStock: 8,
    counted: 0,
    isCounted: false,
    reasons: []
  }]));
  assert.throws(() => validateInventoryCountReasons([{
    name: "Rice",
    expectedStock: 8,
    counted: 6,
    isCounted: true,
    reasons: []
  }]), /Add at least one reason for Rice/);
  assert.doesNotThrow(() => validateInventoryCountReasons([{
    name: "Rice",
    expectedStock: 8,
    counted: 8,
    isCounted: true,
    reasons: []
  }]));
  assert.throws(() => validateInventoryCountReasons([{
    name: "Rice",
    expectedStock: 8,
    counted: 0,
    isCounted: true,
    reasons: []
  }]), /Add at least one reason/);
});

test("inventory count completion requires an adjustment quantity and valid reason details", () => {
  assert.throws(() => validateInventoryCountCompletion([{
    name: "Rice",
    expectedStock: 8,
    counted: 8,
    isCounted: false,
    reasons: []
  }]), /Adjustment Stock quantity for Rice/);

  assert.throws(() => validateInventoryCountCompletion([{
    name: "Rice",
    expectedStock: 8,
    counted: 6,
    isCounted: true,
    reasons: []
  }]), /Add at least one reason for Rice/);

  assert.doesNotThrow(() => validateInventoryCountCompletion([{
    name: "Rice",
    expectedStock: 8,
    counted: 8,
    isCounted: true,
    reasons: []
  }]));

  assert.doesNotThrow(() => validateInventoryCountCompletion([normalizeCountItem({
    productId: 41,
    name: "Rice",
    expectedStock: 8,
    reasons: [{ reason: "Loss", quantity: 2 }]
  })]));
});

test("inventory count stock increases require an expiration date or an explicit no-expiry choice", () => {
  const future = new Date();
  future.setDate(future.getDate() + 7);
  const expirationDate = new Date(future.getTime() - future.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
  const foundStock = {
    productId: 41,
    name: "Rice",
    expectedStock: 8,
    liveStock: 8,
    counted: 10,
    isCounted: true,
    reasons: [{ reason: "Found Stock", quantity: 2 }]
  };

  assert.throws(
    () => validateInventoryCountReasons([normalizeCountItem(foundStock)]),
    /Enter an expiration date or select No expiry for each added-stock batch of Rice/
  );
  assert.doesNotThrow(() => validateInventoryCountReasons([normalizeCountItem({
    ...foundStock,
    expirationDate,
    noExpiryDate: false
  })]));
  assert.doesNotThrow(() => validateInventoryCountReasons([normalizeCountItem({
    ...foundStock,
    noExpiryDate: true
  })]));
  const secondExpirationDate = new Date(future.getTime() + 24 * 60 * 60 * 1000 - future.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
  assert.doesNotThrow(() => validateInventoryCountReasons([normalizeCountItem({
    ...foundStock,
    counted: 38,
    reasons: [{
      reason: "Found Stock",
      quantity: 30,
      stockBatches: [
        { quantity: 10, expirationDate, noExpiryDate: false },
        { quantity: 20, expirationDate: secondExpirationDate, noExpiryDate: false }
      ]
    }]
  })]));
  assert.doesNotThrow(() => validateInventoryCountReasons([normalizeCountItem({
    productId: 41,
    name: "Rice",
    expectedStock: 80,
    liveStock: 80,
    counted: 110,
    isCounted: true,
    reasons: [{
      reason: "Counting Error",
      quantity: 110,
      stockBatches: [
        { quantity: 10, expirationDate, noExpiryDate: false },
        { quantity: 20, expirationDate: secondExpirationDate, noExpiryDate: false }
      ]
    }]
  })]));
  assert.doesNotThrow(() => validateInventoryCountReasons([normalizeCountItem({
    productId: 41,
    name: "Rice",
    expectedStock: 80,
    liveStock: 80,
    counted: 70,
    isCounted: true,
    reasons: [{ reason: "Counting Error", quantity: 70 }]
  })]));
  assert.throws(() => validateInventoryCountReasons([normalizeCountItem({
    ...foundStock,
    counted: 38,
    reasons: [{
      reason: "Found Stock",
      quantity: 30,
      stockBatches: [{ quantity: 10, expirationDate, noExpiryDate: false }]
    }]
  })]), /Added-stock batch quantities must total 30 for Rice/);
  assert.throws(
    () => normalizeCountItem({ ...foundStock, expirationDate: "2026-02-31" }),
    /Expiration date must be a valid calendar date/
  );
});

test("owner and manager count forms request expiration details for stock additions only", () => {
  const pages = [
    fs.readFileSync(path.join(root, "views/owner/inventory/inventory-counting.html"), "utf8"),
    fs.readFileSync(path.join(root, "views/manager/inventory-management/inventory-counting.html"), "utf8")
  ];

  for (const page of pages) {
    const incomingStockQuantity = new Function(
      extractFunction(page, "incomingStockQuantity") + "; return incomingStockQuantity;"
    )();
    const requiresExpirationForReasons = new Function(
      "incomingStockQuantity",
      extractFunction(page, "requiresExpirationForReasons") + "; return requiresExpirationForReasons;"
    )(incomingStockQuantity);
    const item = { liveStock: 10 };
    assert.equal(requiresExpirationForReasons(item, [{ reason: "Found Stock", quantity: 1 }]), true);
    assert.equal(requiresExpirationForReasons(item, [{ reason: "Counting Error", quantity: 11 }]), true);
    assert.equal(requiresExpirationForReasons(item, [{ reason: "Manual Correction", quantity: 11 }]), true);
    assert.equal(requiresExpirationForReasons(item, [{ reason: "Loss", quantity: 1 }]), false);
    assert.equal(requiresExpirationForReasons(item, [{ reason: "Counting Error", quantity: 9 }]), false);
  }
});

test("owner counting page exposes the reasons modal and item actions", () => {
  const page = fs.readFileSync(
    path.join(root, "views/owner/inventory/inventory-counting.html"),
    "utf8"
  );

  assert.match(page, /<th>Item<\/th>\s*<th data-stock-baseline-label>Current Stock<\/th>\s*<th data-stock-result-label>Adjustment Stock<\/th>\s*<th>Stock Change<\/th>\s*<th>Stock Value Change<\/th>\s*<th>Reason Details<\/th>\s*<th>Actions<\/th>/);
  assert.match(page, /Add Reasons/);
  assert.match(page, /<h2 id="manage-reasons-title">Stock Adjustment Details<\/h2>/);
  assert.match(page, /Current Stock/);
  assert.match(page, /Preview Stock/);
  assert.match(page, /Adjustment Stock/);
  assert.doesNotMatch(page, /Physical Count|reason-physical-count|data-physical-count/);
  assert.doesNotMatch(page, /class="counted-input"|id="count-quantity"/);
  assert.match(page, /Difference/);
  assert.match(page, /Save reason details to preview stock changes/);
  assert.match(page, /type="button">\+ Add Reason<\/button>/);
  assert.match(page, /Save Reasons/);
  assert.match(page, /data-stock-batch-field="expirationDate"/);
  assert.match(page, /data-reason-no-expiry/);
  assert.match(page, /data-add-stock-batch/);
  assert.match(page, /requiresExpirationForReasons/);
  assert.doesNotMatch(page, /class="reason-select"/);
  assert.match(page, /class="manage-reasons-modal-backdrop employee-modal-backdrop"[\s\S]*class="manage-reasons-modal modal-card"[\s\S]*class="modal-header"[\s\S]*class="modal-body manage-reasons-body"[\s\S]*class="modal-footer manage-reasons-actions"/);
  assert.match(page, /\.manage-reasons-modal-backdrop\s*\{[^}]*position:\s*fixed[^}]*inset:\s*0/s);
  assert.match(page, /\.manage-reasons-modal-backdrop\s*\{[^}]*display:\s*none[^}]*align-items:\s*center[^}]*justify-content:\s*center/s);
  assert.match(page, /\.manage-reasons-modal-backdrop\s*\{[^}]*z-index:\s*70040\s*!important/s);
  assert.match(page, /\.manage-reasons-modal-backdrop\.open\s*\{\s*display:\s*flex/s);
  assert.match(page, /\.manage-reasons-modal\s*\{[^}]*max-height:\s*calc\(100dvh - 32px\)[^}]*overflow:\s*hidden/s);
  assert.match(page, /width: min\(980px, calc\(100vw - 32px\)\)/);
  assert.match(page, /grid-template-columns: minmax\(150px, 1\.5fr\) minmax\(80px, 0\.7fr\) minmax\(160px, 2\.2fr\) max-content/);
  assert.match(page, /\.reason-entry \.reason-field\s*\{[^}]*grid-column:\s*1;/);
  assert.match(page, /\.reason-entry \.reason-expiration-fields\s*\{[^}]*grid-column:\s*1 \/ -1;[^}]*grid-row:\s*2;/);
  assert.match(page, /\.reason-entry \.remarks-field\s*\{[^}]*grid-column:\s*3;/);
  assert.match(page, /\.reason-entry \.reason-remove-button\s*\{[^}]*grid-column:\s*4;/);
  assert.match(page, /\.reason-entry:not\(\.has-expiration\)\s*\{[^}]*grid-template-columns:\s*minmax\(150px, 1\.5fr\) minmax\(80px, 0\.7fr\) minmax\(160px, 2\.2fr\) max-content;/);
  assert.match(page, /\.manage-reasons-body\s*\{[^}]*gap:\s*6px[^}]*padding:\s*12px 16px !important;/s);
  assert.match(page, /@media \(max-width: 760px\)[\s\S]*?\.reason-entry-list\s*\{\s*overflow-x: auto;\s*\}[\s\S]*?\.reason-entry\s*\{\s*min-width: 640px;/);
  assert.match(page, /\.reason-entry-list\s*\{[^}]*overflow-x:\s*auto;[^}]*padding-bottom:\s*6px;[^}]*scrollbar-width:\s*thin;/s);
  assert.match(page, /\.reason-entry \.quantity-field\s*\{[^}]*white-space: nowrap/s);
  assert.match(page, /\.reason-entry\s*\{[^}]*grid-template-rows:\s*auto auto auto;[^}]*column-gap:\s*8px;[^}]*row-gap:\s*2px;/s);
  assert.match(page, /\.reason-entry \.quantity-field\s*\{[^}]*grid-row:\s*1;/s);
  assert.match(page, /\.reason-quantity-error\s*\{[^}]*grid-column:\s*1 \/ -1;[^}]*grid-row:\s*3;[^}]*width:\s*max-content;[^}]*max-width:\s*100%;[^}]*white-space:\s*nowrap;/s);
  assert.match(page, /\.reason-entry input,\s*\.reason-entry select,\s*\.reason-entry textarea\s*\{[^}]*height: 38px;[^}]*min-height: 38px;/);
  assert.match(page, /\.reason-entry textarea\s*\{[^}]*height: 38px !important;[^}]*min-height: 38px !important;/);
  assert.match(page, /\.reason-entry \.quantity-field\s*\{[^}]*width: auto;[^}]*white-space: nowrap/);
  assert.match(page, /\.reason-entry\s*\{[^}]*align-items: start/s);
  assert.match(page, /\.reason-entry \.reason-remove-button\s*\{[^}]*align-self:\s*start;[^}]*margin-top:\s*24px;[^}]*grid-column:\s*4;[^}]*grid-row:\s*1;/s);
  assert.match(page, /\.reason-entry-list\s*\{[^}]*overflow-x:\s*auto;[^}]*overflow-y:\s*auto;[^}]*max-height:\s*min\(45vh, 360px\);/s);
  assert.match(page, /\.reason-entry\s*\{[^}]*min-width:\s*860px;/s);
  assert.match(page, /@media \(max-width: 480px\)[\s\S]*?\.owner-page \.counting-page \.reason-entry-list\s*\{\s*overflow-x: auto;\s*overflow-y: auto;\s*\}[\s\S]*?\.owner-page \.counting-page \.reason-entry\s*\{\s*min-width: 640px;/);
  assert.match(page, /\.count-table th:nth-child\(2\),\s*\.count-table td:nth-child\(2\)\s*\{\s*text-align: center;/);
  assert.match(page, /data-modal-stock-baseline-label/);
  assert.match(page, /data-modal-stock-result-label/);
  assert.match(page, /hasReasonData \? "Preview Stock" : "Current Stock"/);
  assert.match(page, /hasReasonData \? "Current Stock" : "Adjustment Stock"/);
  assert.match(page, /<div><span data-modal-stock-baseline-label>/);
  assert.match(page, /data-modal-projected-stock/);
  assert.match(page, /<div><span>Stock Change<\/span>/);
  assert.match(page, /data-modal-adjustment-value/);
  assert.match(page, /data-modal-adjustment-status/);
  assert.match(page, /function renderTable\(\)[\s\S]*?hasReasonData = countItems\.some[\s\S]*?stockBaselineLabel\.textContent = hasReasonData \? "Preview Stock" : "Current Stock"[\s\S]*?stockResultLabel\.textContent = hasReasonData \? "Current Stock" : "Adjustment Stock"/);
  assert.match(page, /Stock Value Change/);
  assert.match(page, /Pending application/);
  assert.match(page, /: "—"/);
  assert.match(page, /Target Stock/);
  assert.match(page, /Remarks \(Optional\)<textarea/);
  assert.match(page, /justify-content: space-between/);
  assert.match(page, /overscroll-behavior: contain/);
  assert.match(page, /reasonDraft\.push\(\{ reason: "", quantity: "", adjustmentDirection: "decrease", remarks: "" \}\)/);
  assert.match(page, /reasonDraft\.splice\(Number\(button\.dataset\.index\), 1\)/);
  assert.match(page, /data-reason-field="quantity"/);
  assert.match(page, /Target Stock/);
  assert.match(page, /Corrected Stock/);
  assert.doesNotMatch(page, /class="field direction-field"|data-reason-field="adjustmentDirection"/);
  assert.match(page, /escapeHtml\(entry\.remarks\)/);
  assert.match(page, /async function saveManageReasons\(\)[\s\S]*await persistActiveCount\(\)/);
  assert.match(page, /cancelReasonsButton\.addEventListener\("click", closeManageReasons\)/);
  const scriptStart = page.lastIndexOf("<script>") + "<script>".length;
  const scriptEnd = page.lastIndexOf("</script>");
  assert.doesNotThrow(() => new Function(page.slice(scriptStart, scriptEnd)));
});

test("reason row renderer lays out one, two, and multiple entries consistently", () => {
  const page = fs.readFileSync(
    path.join(root, "views/owner/inventory/inventory-counting.html"),
    "utf8"
  );
  const functionStart = page.indexOf("      function renderReasonEntries() {");
  const functionEnd = page.indexOf("\n      function closeManageReasons()", functionStart);
  assert.notEqual(functionStart, -1);
  assert.notEqual(functionEnd, -1);

  const renderReasonEntries = new Function(
    "reasonDraft",
    "reasonEntryList",
    "INVENTORY_COUNT_REASONS",
    "escapeHtml",
    "updateReasonQuantityErrors",
    "updateReasonExpirationVisibility",
    "countItems",
    "reasonItemIndex",
    "incomingStockQuantity",
    "ensureReasonStockBatches",
    "localDateToday",
    page.slice(functionStart, functionEnd) + "\nreturn renderReasonEntries;"
  );
  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
  const options = ["Loss", "Damage", "Expired", "Counting Error", "Found Stock", "Manual Correction"];
  const incomingStockQuantity = function (item, entry) {
    const quantity = Number(entry && entry.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0) return 0;
    if (entry.reason === "Found Stock") return quantity;
    if (entry.reason === "Counting Error" || entry.reason === "Manual Correction") {
      return Math.max(0, quantity - Number(item.liveStock || 0));
    }
    return 0;
  };
  const ensureReasonStockBatches = function (item, entry) {
    if (!entry || !["Found Stock", "Counting Error", "Manual Correction"].includes(entry.reason)) return;
    if (!Array.isArray(entry.stockBatches) || !entry.stockBatches.length) {
      const quantity = incomingStockQuantity(item, entry);
      entry.stockBatches = [{ quantity: quantity ? String(quantity) : "", expirationDate: "", noExpiryDate: false }];
    }
  };

  for (const rowCount of [1, 2, 5, 6]) {
    const reasonEntryList = { innerHTML: "", querySelectorAll: () => [], querySelector: () => null };
    const draft = Array.from({ length: rowCount }, (_, index) => ({
      reason: options[index],
      quantity: options[index] === "Manual Correction" ? "11" : String(index + 1),
      remarks: "Row " + (index + 1)
    }));
    renderReasonEntries(
      draft,
      reasonEntryList,
      options,
      escapeHtml,
      () => {},
      () => {},
      [{ liveStock: 10 }],
      0,
      incomingStockQuantity,
      ensureReasonStockBatches,
      () => ""
    )();

    assert.equal((reasonEntryList.innerHTML.match(/class="reason-entry(?:\s[^"]*)?"/g) || []).length, rowCount);
    const targetStockCount = options.slice(0, rowCount).filter(function (reason) {
      return reason === "Counting Error" || reason === "Manual Correction";
    }).length;
    assert.equal((reasonEntryList.innerHTML.match(/class="field quantity-field">Qty<input/g) || []).length, rowCount - targetStockCount);
    assert.doesNotMatch(reasonEntryList.innerHTML, /direction-field|Increase Stock|Decrease Stock/);
    assert.equal((reasonEntryList.innerHTML.match(/class="field remarks-field">Remarks \(Optional\)/g) || []).length, rowCount);
    assert.ok(reasonEntryList.innerHTML.includes("Row " + rowCount));
    assert.equal((reasonEntryList.innerHTML.match(/class="reason-entry has-expiration"/g) || []).length, rowCount >= 5 ? (rowCount === 6 ? 2 : 1) : 0);
    if (rowCount === 1) assert.match(reasonEntryList.innerHTML, /class="reason-entry"/);
  }

  const reasonEntryList = { innerHTML: "", querySelectorAll: () => [], querySelector: () => null };
  renderReasonEntries(
    [{ reason: "Manual Correction", quantity: "11", remarks: "" }],
    reasonEntryList,
    options,
    escapeHtml,
    () => {},
    () => {},
    [{ liveStock: 10 }],
    0,
    incomingStockQuantity,
    ensureReasonStockBatches,
    () => ""
  )();
  assert.match(reasonEntryList.innerHTML, /class="reason-entry has-expiration"/);
  assert.ok(reasonEntryList.innerHTML.indexOf("Target Stock") < reasonEntryList.innerHTML.indexOf("Exp Date"));
  assert.ok(reasonEntryList.innerHTML.indexOf("Exp Date") < reasonEntryList.innerHTML.indexOf("Remarks (Optional)"));
  assert.ok(reasonEntryList.innerHTML.indexOf("Exp Date") < reasonEntryList.innerHTML.indexOf("No expiry"));

  const foundStockRows = [
    { reason: "Found Stock", quantity: "10", remarks: "" },
    { reason: "Found Stock", quantity: "20", remarks: "" }
  ];
  renderReasonEntries(
    foundStockRows,
    reasonEntryList,
    options,
    escapeHtml,
    () => {},
    () => {},
    [{ liveStock: 10 }],
    0,
    incomingStockQuantity,
    ensureReasonStockBatches,
    () => ""
  )();
  assert.equal((reasonEntryList.innerHTML.match(/class="reason-entry has-expiration"/g) || []).length, 2);

  const countingError = [{ reason: "Counting Error", quantity: "40", remarks: "" }];
  renderReasonEntries(
    countingError,
    reasonEntryList,
    options,
    escapeHtml,
    () => {},
    () => {},
    [{ liveStock: 10 }],
    0,
    incomingStockQuantity,
    ensureReasonStockBatches,
    () => ""
  )();
  countingError[0].stockBatches[0].quantity = "10";
  countingError[0].stockBatches.push({ quantity: "20", expirationDate: "", noExpiryDate: false });
  renderReasonEntries(
    countingError,
    reasonEntryList,
    options,
    escapeHtml,
    () => {},
    () => {},
    [{ liveStock: 10 }],
    0,
    incomingStockQuantity,
    ensureReasonStockBatches,
    () => ""
  )();
  assert.match(reasonEntryList.innerHTML, /data-add-stock-batch/);
  assert.equal((reasonEntryList.innerHTML.match(/data-stock-batch-field="expirationDate"/g) || []).length, 2);
  assert.equal((reasonEntryList.innerHTML.match(/class="reason-stock-batch-title">Batch \d+<\/span>/g) || []).length, 2);
  assert.match(reasonEntryList.innerHTML, /class="reason-stock-batch-title">Batch 1<\/span>/);
  assert.match(reasonEntryList.innerHTML, /class="reason-stock-batch-title">Batch 2<\/span>/);
});

test("inventory count details restores status-aware actions and displays saved reason allocations", () => {
  const pages = [
    fs.readFileSync(path.join(root, "views/owner/inventory/inventory-count-details.html"), "utf8"),
    fs.readFileSync(path.join(root, "views/manager/inventory-management/inventory-count-details.html"), "utf8")
  ];

  for (const page of pages) {
    assert.doesNotMatch(page, /<input\b|<select\b|contenteditable\s*=/i);
    assert.match(page, /class="action-button count-stock-button" type="button">Count Stock<\/button>/);
    assert.match(page, /class="action-button edit-button" type="button">Edit<\/button>/);
    assert.match(page, /class="more-button"[\s\S]*?More/);
    assert.match(page, /(?:countStockButton|page\.querySelector\("\.count-stock-button"\))\.hidden = isCompleted \|\| !canView;/);
    assert.match(page, /<th>Reason Details<\/th>/);
    assert.match(page, /function renderReasonBreakdown\(item\)|function reasonBreakdownHtml\(item\)/);
    assert.match(page, /entry\.reason[\s\S]*entry\.quantity[\s\S]*entry\.remarks/);
    assert.match(page, /item\.isCounted !== false[\s\S]*Not counted/);
    assert.doesNotMatch(page, /<h3[^>]*>Stock Change Summary<\/h3>/);
    assert.match(page, /class="stock-change-summary" aria-label="Stock Change Summary"/);
    assert.match(page, /Total Stock Added[\s\S]*Total Stock Removed[\s\S]*Net Stock Change[\s\S]*Net Stock Value Change/);
    assert.match(page, /class="net-stock-change-row"/);
    assert.match(page, /data-stock-unattributed/);
    assert.doesNotMatch(page, /Total Stock Change|<td>Total: \$\{formatMoney/);
    assert.match(page, /function renderStockChangeSummary\(\)/);
    const scriptStart = page.lastIndexOf("<script>") + "<script>".length;
    const scriptEnd = page.lastIndexOf("</script>");
    assert.doesNotThrow(() => new Function(page.slice(scriptStart, scriptEnd)));
  }
});

test("reason persistence is linked to the count, count item, product, and branch", () => {
  const service = fs.readFileSync(
    path.join(root, "backend/services/inventoryCountService.js"),
    "utf8"
  );
  const schema = fs.readFileSync(
    path.join(root, "database/schema.sql"),
    "utf8"
  );

  assert.match(service, /INSERT INTO inventory_count_item_reasons\s*\(inventory_count_id, inventory_count_item_id, store_id, product_id, reason, quantity, adjustment_direction, remarks\)/);
  assert.match(service, /SELECT id AS reason_id, inventory_count_item_id, reason, quantity, adjustment_direction, remarks[\s\S]*WHERE inventory_count_id = \?/);
  assert.match(service, /hasReliableReasonDetails: false/);
  assert.match(service, /item\.hasReliableReasonDetails = true/);
  assert.match(service, /stockChangeSummary: summarizeInventoryCountItems\(items\)/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS inventory_count_item_reasons/);
  assert.match(schema, /FOREIGN KEY \(inventory_count_id\) REFERENCES inventory_counts\(id\) ON DELETE CASCADE/);
  assert.match(schema, /FOREIGN KEY \(inventory_count_item_id\) REFERENCES inventory_count_items\(id\) ON DELETE CASCADE/);
  assert.match(schema, /FOREIGN KEY \(store_id\) REFERENCES stores\(id\) ON DELETE SET NULL/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS inventory_count_item_reason_batches/);
  assert.match(schema, /FOREIGN KEY \(inventory_count_item_reason_id\) REFERENCES inventory_count_item_reasons\(id\) ON DELETE CASCADE/);
});

test("inventory count expiration choices persist and reach the stock batch", () => {
  const service = fs.readFileSync(
    path.join(root, "backend/services/inventoryCountService.js"),
    "utf8"
  );
  const schema = fs.readFileSync(
    path.join(root, "database/schema.sql"),
    "utf8"
  );
  const schemaService = fs.readFileSync(
    path.join(root, "backend/services/databaseSchemaService.js"),
    "utf8"
  );
  const productStock = fs.readFileSync(
    path.join(root, "backend/services/productStockService.js"),
    "utf8"
  );

  assert.match(schema, /expiration_date DATE DEFAULT NULL,\s*no_expiry TINYINT\(1\) NOT NULL DEFAULT 0/);
  assert.match(schemaService, /ADD COLUMN no_expiry TINYINT\(1\) NOT NULL DEFAULT 0/);
  assert.match(service, /counted_stock, is_counted, expiration_date, no_expiry, reason/);
  assert.match(service, /expirationDate: item\.expirationDate/);
  assert.match(service, /noExpiryDate: row\.no_expiry/);
  assert.match(service, /INSERT INTO inventory_count_item_reason_batches/);
  assert.match(service, /SELECT batches\.inventory_count_item_reason_id AS reason_id/);
  assert.match(productStock, /recordAllocatedStock\(Number\(entry\.quantity \|\| 0\), entry\.stockBatches\)/);
});
