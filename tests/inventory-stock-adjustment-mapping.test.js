const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  mapInventoryHistoryAdjustmentRow,
  mapStockAdjustmentDetailRow,
  mapStockAdjustmentRow
} = require("../backend/services/inventoryService");
const inventoryServiceSource = fs.readFileSync(
  path.join(__dirname, "../backend/services/inventoryService.js"),
  "utf8"
);

test("inventory-count adjustment rows map legacy final-stock values to signed movement", () => {
  const legacy = mapStockAdjustmentRow({
    id: 1,
    reason: "Inventory Count",
    quantity_adjustment: 210,
    stock_before: 200,
    stock_after: 210,
    cost: 2
  });
  const current = mapStockAdjustmentRow({
    id: 2,
    reason: "Inventory Count",
    quantity_adjustment: -10,
    stock_before: 110,
    stock_after: 100,
    cost: 2
  });

  assert.equal(legacy.quantityAdjustment, 10);
  assert.equal(legacy.valueImpact, 20);
  assert.equal(current.quantityAdjustment, -10);
  assert.equal(current.valueImpact, -20);
});

test("inventory-count history and detail rows report the stock delta", () => {
  const history = mapInventoryHistoryAdjustmentRow({
    id: 3,
    reason: "Inventory Count",
    adjustment: 10,
    stock_after: 210,
    unit_cost: 2
  });
  const detail = mapStockAdjustmentDetailRow({
    id: 4,
    product_id: 42,
    item_name: "Test item",
    reason: "Inventory Count",
    quantity_adjustment: 210,
    stock_before: 200,
    stock_after: 210,
    cost: 2
  });

  assert.equal(history.quantityAdjustment, 10);
  assert.equal(history.stockBefore, 200);
  assert.equal(history.valueImpact, 20);
  assert.equal(detail.quantityAdjustment, 10);
  assert.equal(detail.stockBefore, 200);
  assert.equal(detail.valueImpact, 20);
});

test("non-count stock adjustment quantities retain their stored movement", () => {
  const row = mapStockAdjustmentRow({
    id: 5,
    reason: "Damage",
    quantity_adjustment: -3,
    stock_before: 10,
    stock_after: 7,
    cost: 4
  });

  assert.equal(row.quantityAdjustment, -3);
  assert.equal(row.valueImpact, -12);
});

test("stock adjustment movement follows the previous-to-current stock change", () => {
  const listRow = mapStockAdjustmentRow({
    id: 6,
    reason: "Receiving Correction",
    quantity_adjustment: -4,
    stock_before: 74,
    stock_after: 80,
    cost: 8
  });
  const detailRow = mapStockAdjustmentDetailRow({
    id: 7,
    reason: "Receiving Correction",
    quantity_adjustment: -4,
    stock_before: 74,
    stock_after: 80,
    cost: 8
  });

  assert.equal(listRow.quantityAdjustment, 6);
  assert.equal(listRow.valueImpact, 48);
  assert.equal(detailRow.quantityAdjustment, 6);
  assert.equal(detailRow.stockBefore, 74);
  assert.equal(detailRow.stockAfter, 80);
  assert.equal(detailRow.valueImpact, 48);
});

test("stock adjustment list rows expose completion information for history columns", () => {
  const countLinked = mapStockAdjustmentRow({
    id: 8,
    reference: "IC1048",
    notes: "Damage. Count discrepancy: -10.000. Cost difference: -150.00",
    created_at: "2026-12-02T09:00:00.000Z",
    adjustment_status: "Completed",
    adjustment_completed_at: "2026-12-02T09:05:00.000Z"
  });
  const directAdjustment = mapStockAdjustmentRow({
    id: 9,
    reference: "SA-20261202-0001",
    notes: "Actual adjustment notes",
    created_at: "2026-12-02T09:10:00.000Z"
  });
  const historyAdjustment = mapInventoryHistoryAdjustmentRow({
    id: 10,
    reference: "IC1049",
    notes: "Damage. Count discrepancy: -5.000. Cost difference: -25.00",
    created_at: "2026-12-02T09:15:00.000Z",
    adjustment_status: "Completed",
    adjustment_completed_at: "2026-12-02T09:20:00.000Z"
  });

  assert.equal(countLinked.status, "Completed");
  assert.equal(countLinked.completedAt, "2026-12-02T09:05:00.000Z");
  assert.equal(directAdjustment.status, "Completed");
  assert.equal(directAdjustment.completedAt, "2026-12-02T09:10:00.000Z");
  assert.equal(directAdjustment.notes, "Actual adjustment notes");
  assert.equal(historyAdjustment.status, "Completed");
  assert.equal(historyAdjustment.completedAt, "2026-12-02T09:20:00.000Z");
  assert.equal(countLinked.notes, "");
  assert.equal(historyAdjustment.notes, "");
});

test("stock adjustment list excludes records linked to inventory counts", () => {
  const listFunction = inventoryServiceSource.match(/async function listStockAdjustments\(user, query\) \{[\s\S]*?\n\}/);
  assert.ok(listFunction);
  assert.match(listFunction[0], /adjustmentFilters\.push\("inventory_counts\.id IS NULL"\)/);
  assert.match(listFunction[0], /WHERE inventory_counts\.id IS NULL/);
  assert.doesNotMatch(listFunction[0], /'Receive Items', 'Inventory Count'/);
});
