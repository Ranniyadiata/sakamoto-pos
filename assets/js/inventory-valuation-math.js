(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SakamotoInventoryValuationMath = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
  function quantityOf(batch) {
    const value = Number(batch.stock ?? batch.quantityRemaining ?? batch.quantity_remaining ?? 0);
    return Number.isFinite(value) && value > 0 ? value : 0;
  }

  function costOf(batch) {
    const value = Number(batch.unitCost ?? batch.unit_cost ?? 0);
    return Number.isFinite(value) && value >= 0 ? value : 0;
  }

  function inventoryValue(batches, fallbackStock, fallbackCost, unavailable) {
    if (unavailable) return null;
    const activeBatches = (batches || []).filter(function (batch) {
      return quantityOf(batch) > 0;
    });
    if (!activeBatches.length) {
      const stock = Number(fallbackStock || 0);
      const cost = Number(fallbackCost || 0);
      return Math.max(0, Number.isFinite(stock) ? stock : 0) *
        Math.max(0, Number.isFinite(cost) ? cost : 0);
    }
    return activeBatches.reduce(function (total, batch) {
      return total + quantityOf(batch) * costOf(batch);
    }, 0);
  }

  function summarizeStock(batches, stock, today, cutoff) {
    let batchQuantity = 0;
    let sellableQuantity = 0;
    let expiredQuantity = 0;
    let damagedQuantity = 0;
    let nearExpiryQuantity = 0;

    (batches || []).forEach(function (batch) {
      const quantity = quantityOf(batch);
      if (!quantity) return;
      batchQuantity += quantity;
      const condition = String(batch.stockCondition || batch.stock_condition || "sellable").toLowerCase();
      if (condition === "damaged") {
        damagedQuantity += quantity;
        return;
      }

      const expiryDate = String(batch.expirationDate || batch.expiration_date || "").slice(0, 10);
      if (condition === "expired" || (expiryDate && expiryDate < today)) {
        expiredQuantity += quantity;
        return;
      }

      sellableQuantity += quantity;
      if (expiryDate && expiryDate <= cutoff) nearExpiryQuantity += quantity;
    });

    const onHandStock = Number(stock || 0);
    const unbatchedQuantity = Math.max(0, onHandStock - batchQuantity);
    sellableQuantity += unbatchedQuantity;

    return {
      sellableQuantity,
      expiredQuantity,
      damagedQuantity,
      nearExpiryQuantity
    };
  }

  return { inventoryValue, summarizeStock };
});
