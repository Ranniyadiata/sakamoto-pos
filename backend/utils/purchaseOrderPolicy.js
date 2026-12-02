function arePurchaseOrderQuantitiesLocked(supplierSentAt, items) {
  return Boolean(supplierSentAt) || (Array.isArray(items) && items.some(function (item) {
    return Number(item && (item.received_quantity ?? item.receivedQuantity) || 0) > 0;
  }));
}

function hasPurchaseOrderQuantityChanges(existingItems, submittedItems) {
  if (!Array.isArray(existingItems) || !Array.isArray(submittedItems) ||
      existingItems.length !== submittedItems.length) {
    return true;
  }

  const submittedById = new Map();
  for (const item of submittedItems) {
    const id = Number(item && item.id || 0);
    if (!Number.isInteger(id) || id <= 0 || submittedById.has(id)) return true;
    submittedById.set(id, item);
  }

  return existingItems.some(function (existingItem) {
    const id = Number(existingItem.id);
    const submittedItem = submittedById.get(id);
    return !submittedItem || Number(submittedItem.quantity) !== Number(existingItem.quantity);
  });
}

module.exports = {
  arePurchaseOrderQuantitiesLocked,
  hasPurchaseOrderQuantityChanges
};
