function moneyNumber(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.round(number * 100) / 100;
}

function positiveCost(value) {
  const cost = Math.max(0, moneyNumber(value));
  return cost > 0 ? cost : null;
}

function getEffectiveItemCost(values) {
  const source = values || {};
  return positiveCost(source.submittedCost) ??
    positiveCost(source.branchCost) ??
    positiveCost(source.productManualCost) ??
    positiveCost(source.supplierCost) ??
    positiveCost(source.latestInventoryCost) ??
    positiveCost(source.fallbackCost) ??
    0;
}

function totalInventoryValue(quantity, itemCost) {
  const qty = Number(quantity || 0);
  return moneyNumber((Number.isFinite(qty) ? qty : 0) * Math.max(0, moneyNumber(itemCost)));
}

function effectiveItemCostSql(unitCostExpression) {
  const unitCost = unitCostExpression || "NULL";
  return `COALESCE(NULLIF(${unitCost}, 0), product_store_inventory.default_purchase_cost, product_store_inventory.supplier_cost, products.default_purchase_cost, products.cost, latest_inventory_cost.unit_cost, 0)`;
}

function latestInventoryCostJoin(tableName) {
  return `LEFT JOIN (
       SELECT inventory_history.product_id, inventory_history.store_id, inventory_history.unit_cost
       FROM inventory_history
       JOIN (
         SELECT product_id, store_id, MAX(id) AS id
         FROM inventory_history
         WHERE unit_cost IS NOT NULL AND unit_cost > 0
         GROUP BY product_id, store_id
       ) latest_inventory_cost_id
         ON latest_inventory_cost_id.id = inventory_history.id
     ) latest_inventory_cost
       ON latest_inventory_cost.product_id = ${tableName}.product_id
      AND latest_inventory_cost.store_id = ${tableName}.store_id`;
}

async function latestInventoryUnitCost(connection, productId, storeId) {
  const [rows] = await connection.execute(
    `SELECT unit_cost
     FROM inventory_history
     WHERE product_id = ?
       AND store_id = ?
       AND unit_cost IS NOT NULL
       AND unit_cost > 0
     ORDER BY created_at DESC, id DESC
     LIMIT 1`,
    [productId, storeId]
  );
  return positiveCost(rows[0]?.unit_cost) ?? 0;
}

module.exports = {
  effectiveItemCostSql,
  getEffectiveItemCost,
  latestInventoryCostJoin,
  latestInventoryUnitCost,
  moneyNumber,
  positiveCost,
  totalInventoryValue
};
