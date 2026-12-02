const { getEffectiveItemCost } = require("./inventoryCostService");
const inventoryBatchService = require("./inventoryBatchService");
const { httpError } = require("../utils/httpError");

function stockNumber(value) {
  const number = Number(value || 0);
  if (!Number.isFinite(number)) return 0;
  return Math.max(0, Math.round(number * 1000) / 1000);
}

async function productBranchDefaults(connection, product, storeId) {
  const productId = Number(product?.id || 0);
  if (!productId) return { inStock: 0, lowStock: 0, optimalStock: 0, unitCost: null, price: null };

  const hasDefaults = product
    && (product.low_stock !== undefined || product.lowStock !== undefined)
    && (product.optimal_stock !== undefined || product.optimalStock !== undefined)
    && (product.default_purchase_cost !== undefined || product.defaultPurchaseCost !== undefined || product.cost !== undefined)
    && (product.in_stock !== undefined || product.inStock !== undefined);
  if (hasDefaults) {
    return {
      inStock: stockNumber(product.in_stock ?? product.inStock),
      lowStock: stockNumber(product.low_stock ?? product.lowStock),
      optimalStock: stockNumber(product.optimal_stock ?? product.optimalStock),
      price: product.price ?? product.productPrice ?? product.product_price ?? null,
      unitCost: getEffectiveItemCost({
        branchCost: product.default_purchase_cost ?? product.defaultPurchaseCost,
        productManualCost: product.default_purchase_cost ?? product.defaultPurchaseCost,
        supplierCost: product.supplier_cost ?? product.supplierCost ?? product.cost
      }) || null
    };
  }

  const [rows] = await connection.execute(
    `SELECT products.in_stock, products.low_stock, products.optimal_stock, products.price,
            products.default_purchase_cost, products.cost,
            product_store_inventory.supplier_cost AS branch_supplier_cost,
            product_store_inventory.default_purchase_cost AS branch_default_purchase_cost,
            product_store_inventory.price AS branch_price
     FROM products
     LEFT JOIN product_store_inventory
       ON product_store_inventory.product_id = products.id
      AND product_store_inventory.store_id = ?
     WHERE products.id = ?
     LIMIT 1`,
    [storeId, productId]
  );
  const row = rows[0] || {};
  return {
    inStock: stockNumber(row.in_stock),
    lowStock: stockNumber(row.low_stock),
    optimalStock: stockNumber(row.optimal_stock),
    price: row.branch_price ?? row.price ?? null,
    unitCost: getEffectiveItemCost({
      branchCost: row.branch_default_purchase_cost,
      productManualCost: row.default_purchase_cost,
      supplierCost: row.branch_supplier_cost ?? row.cost
    }) || null
  };
}

async function ensureBranchProductRegistration(connection, product, storeId, options) {
  const productId = Number(product?.id || 0);
  const branchId = Number(storeId || 0);
  if (!productId || !branchId) return { registered: false, inStock: 0, unitCost: null };

  const defaults = await productBranchDefaults(connection, product, branchId);
  const initialStock = stockNumber(options?.initialStock ?? 0);
  const [storeResult] = await connection.execute(
    "INSERT IGNORE INTO product_stores (product_id, store_id) VALUES (?, ?)",
    [productId, branchId]
  );
  const [inventoryResult] = await connection.execute(
    `INSERT INTO product_store_inventory
     (product_id, store_id, in_stock, low_stock, optimal_stock, price, supplier_cost, default_purchase_cost)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE product_id = product_id`,
    [productId, branchId, initialStock, defaults.lowStock, defaults.optimalStock, defaults.price, null, defaults.unitCost]
  );
  const [rows] = await connection.execute(
    `SELECT store_id, in_stock, default_purchase_cost
     FROM product_store_inventory
     WHERE product_id = ? AND store_id = ?
     LIMIT 1`,
    [productId, branchId]
  );
  const row = rows[0] || {};
  return {
    registered: Number(storeResult.affectedRows || 0) > 0 || Number(inventoryResult.affectedRows || 0) === 1,
    inStock: stockNumber(row.in_stock),
    unitCost: getEffectiveItemCost({ branchCost: row.default_purchase_cost, productManualCost: defaults.unitCost }) || null
  };
}

async function lockStoreStock(connection, product, storeId, seedIfUnallocated) {
  const [rows] = await connection.execute(
    "SELECT store_id, in_stock, default_purchase_cost, supplier_cost FROM product_store_inventory WHERE product_id = ? AND store_id = ? FOR UPDATE",
    [product.id, storeId]
  );
  const existing = rows[0];
  if (existing) {
    await connection.execute(
      "INSERT IGNORE INTO product_stores (product_id, store_id) VALUES (?, ?)",
      [product.id, storeId]
    );
    return {
      inStock: stockNumber(existing.in_stock),
      unitCost: getEffectiveItemCost({
        branchCost: existing.default_purchase_cost,
        productManualCost: product.default_purchase_cost ?? product.defaultPurchaseCost,
        supplierCost: existing.supplier_cost ?? product.supplier_cost ?? product.supplierCost ?? product.cost
      }) || null,
      inventoryRecord: existing,
      allocated: true
    };
  }

  const initialStock = seedIfUnallocated && !rows.length ? stockNumber(product.in_stock ?? product.inStock) : 0;
  const registration = await ensureBranchProductRegistration(connection, product, storeId, { initialStock });
  return { inStock: registration.inStock, unitCost: registration.unitCost, inventoryRecord: null, allocated: false, registered: registration.registered };
}

async function setStoreStock(connection, product, storeId, nextStock, seedIfUnallocated, options) {
  const current = await lockStoreStock(connection, product, storeId, seedIfUnallocated);
  const stockAfter = stockNumber(nextStock);
  const change = Number((stockAfter - current.inStock).toFixed(3));
  if (!options?.skipBatchSync && change !== 0) {
    await inventoryBatchService.ensureInventoryBatches();
    if (change > 0) {
      await inventoryBatchService.recordInventoryBatch(connection, {
        productId: product.id,
        variantId: options?.variantId,
        storeId,
        quantity: change,
        unitCost: options?.unitCost ?? current.unitCost ?? product.default_purchase_cost ?? product.cost ?? 0,
        expirationDate: options?.expirationDate ?? product.expiration_date ?? null,
        stockCondition: options?.stockCondition || "sellable",
        sourceType: options?.sourceType || "stock_adjustment",
        sourceReference: options?.sourceReference || null
      });
    } else {
      await inventoryBatchService.consumeInventoryBatches(connection, {
        productId: product.id,
        storeId,
        quantity: Math.abs(change),
        variantId: options?.variantId,
        batchId: options?.batchId,
        sellableOnly: false
      });
    }
  }
  await connection.execute(
    "UPDATE product_store_inventory SET in_stock = ?, updated_at = CURRENT_TIMESTAMP WHERE product_id = ? AND store_id = ?",
    [stockAfter, product.id, storeId]
  );
  await syncProductStockTotal(connection, product.id);
  return stockAfter;
}

async function lockVariantStock(connection, product, variantId, storeId) {
  const [variantRows] = await connection.execute(
    `SELECT id, variant_name FROM product_variants
     WHERE id = ? AND product_id = ? LIMIT 1`,
    [variantId, product.id]
  );
  const row = variantRows[0];
  if (!row) return null;
  const [existingStockRows] = await connection.execute(
    `SELECT variant_id FROM product_variant_store_inventory
     WHERE variant_id = ? AND store_id = ? LIMIT 1`,
    [variantId, storeId]
  );
  if (!existingStockRows.length) return null;
  const parentStock = await lockStoreStock(connection, product, storeId, false);
  const [lockedVariantRows] = await connection.execute(
    `SELECT id, variant_name FROM product_variants
     WHERE id = ? AND product_id = ? LIMIT 1 FOR UPDATE`,
    [variantId, product.id]
  );
  if (!lockedVariantRows.length) return null;
  const [stockRows] = await connection.execute(
    `SELECT in_stock FROM product_variant_store_inventory
     WHERE variant_id = ? AND store_id = ? FOR UPDATE`,
    [variantId, storeId]
  );
  if (!stockRows.length) return null;
  return {
    variantId: Number(lockedVariantRows[0].id),
    variantName: lockedVariantRows[0].variant_name,
    inStock: stockNumber(stockRows[0]?.in_stock),
    unitCost: parentStock.unitCost
  };
}

async function setVariantStoreStock(connection, product, variantId, storeId, nextStock, options) {
  const current = await lockVariantStock(connection, product, variantId, storeId);
  if (!current) return null;
  if (!options?.skipBatchSync) {
    await inventoryBatchService.ensureInventoryBatches();
    await allocateUnassignedBatchesToSoleVariant(connection, product.id, variantId, storeId);
  }
  const stockAfter = stockNumber(nextStock);
  await connection.execute(
    `UPDATE product_variant_store_inventory
     SET in_stock = ?, updated_at = CURRENT_TIMESTAMP
     WHERE variant_id = ? AND store_id = ?`,
    [stockAfter, variantId, storeId]
  );
  const [totals] = await connection.execute(
    `SELECT COALESCE(SUM(in_stock), 0) AS in_stock
     FROM product_variant_store_inventory
     WHERE variant_id IN (SELECT id FROM product_variants WHERE product_id = ?)
       AND store_id = ?`,
    [product.id, storeId]
  );
  await setStoreStock(
    connection,
    product,
    storeId,
    stockNumber(totals[0]?.in_stock),
    false,
    Object.assign({}, options || {}, { variantId })
  );
  return stockAfter;
}

async function getCountableStock(connection, productId, storeId, variantId, fallbackStock) {
  const product = Number(productId);
  const store = Number(storeId);
  const variant = Number(variantId || 0);
  let batchScope = "variant_id IS NULL";
  const params = [product, store];
  if (variant > 0) {
    const [variantCounts] = await connection.execute(
      `SELECT COUNT(*) AS variant_count,
              SUM(CASE WHEN variant_id = ? THEN 1 ELSE 0 END) AS selected_variant_count
       FROM product_variant_store_inventory
       WHERE store_id = ?
         AND variant_id IN (SELECT id FROM product_variants WHERE product_id = ?)`,
      [variant, store, product]
    );
    const isSoleVariant = Number(variantCounts[0]?.variant_count || 0) === 1 &&
      Number(variantCounts[0]?.selected_variant_count || 0) === 1;
    batchScope = isSoleVariant ? "(variant_id = ? OR variant_id IS NULL)" : "variant_id = ?";
    params.push(variant);
  }
  const [rows] = await connection.execute(
    `SELECT COUNT(*) AS batch_count,
            COALESCE(SUM(quantity_remaining), 0) AS total_stock,
            COALESCE(SUM(CASE
              WHEN stock_condition = 'sellable'
               AND (expiration_date IS NULL OR expiration_date >= CURRENT_DATE)
              THEN quantity_remaining ELSE 0 END), 0) AS sellable_stock
     FROM inventory_batches
     WHERE product_id = ? AND store_id = ? AND ${batchScope}`,
    params
  );
  const row = rows[0] || {};
  const totalStock = stockNumber(row.total_stock);
  const hasBatches = totalStock > 0;
  return {
    hasBatches,
    totalStock,
    sellableStock: hasBatches ? stockNumber(row.sellable_stock) : stockNumber(fallbackStock),
    excludedStock: hasBatches ? stockNumber(totalStock - Number(row.sellable_stock || 0)) : 0
  };
}

async function setCountableStock(connection, product, storeId, nextStock, options) {
  const variantId = Number(options?.variantId || 0) || null;
  const current = variantId
    ? await lockVariantStock(connection, product, variantId, storeId)
    : await lockStoreStock(connection, product, storeId, false);
  if (!current) {
    if (variantId) return null;
    throw httpError(409, "Branch inventory could not be locked for the inventory count.");
  }

  await inventoryBatchService.ensureInventoryBatches();
  if (variantId) {
    await allocateUnassignedBatchesToSoleVariant(connection, product.id, variantId, storeId);
  }

  let batchTotals = await getCountableStock(
    connection,
    product.id,
    storeId,
    variantId,
    current.inStock
  );
  if (!batchTotals.hasBatches && current.inStock > 0) {
    await inventoryBatchService.recordInventoryBatch(connection, {
      productId: product.id,
      variantId,
      storeId,
      quantity: current.inStock,
      unitCost: options?.unitCost ?? current.unitCost ?? product.default_purchase_cost ?? product.cost ?? 0,
      sourceType: "legacy",
      sourceReference: "INVENTORY-COUNT-BASELINE",
      stockCondition: "sellable"
    });
    batchTotals = await getCountableStock(connection, product.id, storeId, variantId, current.inStock);
  }

  const targetSellableStock = stockNumber(nextStock);
  const recordQuantity = async function (quantity, stockCondition, expirationDate) {
    if (quantity <= 0) return;
    await inventoryBatchService.recordInventoryBatch(connection, {
      productId: product.id,
      variantId,
      storeId,
      quantity,
      unitCost: options?.unitCost ?? current.unitCost ?? product.default_purchase_cost ?? product.cost ?? 0,
      expirationDate: expirationDate || options?.expirationDate || null,
      stockCondition: stockCondition || "sellable",
      sourceType: stockCondition
        ? "inventory_count"
        : (options?.sourceType || "stock_adjustment"),
      sourceReference: options?.sourceReference || null
    });
  };
  const consumeSellable = async function (quantity) {
    if (quantity <= 0) return [];
    return inventoryBatchService.consumeInventoryBatches(connection, {
      productId: product.id,
      storeId,
      quantity,
      variantId,
      strictVariant: Boolean(variantId),
      sellableOnly: true
    });
  };
  const recordAllocatedStock = async function (quantity, allocations) {
    if (quantity <= 0) return;
    if (!Array.isArray(allocations) || !allocations.length) {
      await recordQuantity(quantity, null, options?.expirationDate);
      return;
    }
    const allocatedQuantity = allocations.reduce(function (total, allocation) {
      return total + Number(allocation.quantity || 0);
    }, 0);
    if (Math.abs(stockNumber(allocatedQuantity) - stockNumber(quantity)) > 0.000001) {
      throw httpError(400, "Added-stock batch quantities must match the inventory count increase.");
    }
    for (const allocation of allocations) {
      await recordQuantity(
        Number(allocation.quantity || 0),
        null,
        allocation.expirationDate
      );
    }
  };
  const changeSellableTo = async function (target, allocations) {
    const change = Number((stockNumber(target) - batchTotals.sellableStock).toFixed(3));
    if (change > 0) await recordAllocatedStock(change, allocations);
    if (change < 0) await consumeSellable(Math.abs(change));
    batchTotals = await getCountableStock(connection, product.id, storeId, variantId, current.inStock);
  };
  const reasons = Array.isArray(options?.reasons) ? options.reasons : [];
  const manualCorrection = reasons.find(function (entry) {
    return entry.reason === "Manual Correction";
  });
  if (manualCorrection) {
    await changeSellableTo(targetSellableStock, manualCorrection.stockBatches);
  } else if (reasons.length) {
    const countingError = reasons.find(function (entry) {
      return entry.reason === "Counting Error";
    });
    if (countingError) await changeSellableTo(Number(countingError.quantity || 0), countingError.stockBatches);
    for (const entry of reasons) {
      if (entry.reason === "Found Stock") {
        await recordAllocatedStock(Number(entry.quantity || 0), entry.stockBatches);
      }
    }
    for (const entry of reasons) {
      const quantity = Number(entry.quantity || 0);
      if (entry.reason === "Loss" || entry.reason === "Loss/Missing") {
        await consumeSellable(quantity);
      } else if (entry.reason === "Damage" || entry.reason === "Expired") {
        const condition = entry.reason === "Damage" ? "damaged" : "expired";
        const allocations = await consumeSellable(quantity);
        for (const allocation of allocations) {
          await inventoryBatchService.recordInventoryBatch(connection, {
            productId: product.id,
            variantId,
            storeId,
            quantity: allocation.quantity,
            unitCost: allocation.unitCost,
            expirationDate: allocation.expirationDate,
            stockCondition: condition,
            sourceType: "inventory_count",
            sourceReference: options?.sourceReference || null
          });
        }
      }
    }
    batchTotals = await getCountableStock(connection, product.id, storeId, variantId, current.inStock);
    if (batchTotals.sellableStock !== targetSellableStock) {
      throw httpError(409, "Inventory count reasons could not be reconciled with salable branch stock.");
    }
  } else {
    await changeSellableTo(targetSellableStock);
  }

  batchTotals = await getCountableStock(connection, product.id, storeId, variantId, current.inStock);
  const stockAfter = batchTotals.totalStock;
  if (variantId) {
    await connection.execute(
      `UPDATE product_variant_store_inventory
       SET in_stock = ?, updated_at = CURRENT_TIMESTAMP
       WHERE variant_id = ? AND store_id = ?`,
      [stockAfter, variantId, storeId]
    );
    const [totals] = await connection.execute(
      `SELECT COALESCE(SUM(in_stock), 0) AS in_stock
       FROM product_variant_store_inventory
       WHERE variant_id IN (SELECT id FROM product_variants WHERE product_id = ?)
         AND store_id = ?`,
      [product.id, storeId]
    );
    await setStoreStock(
      connection,
      product,
      storeId,
      stockNumber(totals[0]?.in_stock),
      false,
      { skipBatchSync: true }
    );
    return stockAfter;
  }

  await setStoreStock(connection, product, storeId, stockAfter, false, { skipBatchSync: true });
  return stockAfter;
}

async function allocateUnassignedBatchesToSoleVariant(connection, productId, variantId, storeId) {
  const [rows] = await connection.execute(
    `SELECT COUNT(*) AS variant_count,
            SUM(CASE WHEN product_variant_store_inventory.variant_id = ? THEN 1 ELSE 0 END) AS selected_variant_count
     FROM product_variants
     JOIN product_variant_store_inventory
       ON product_variant_store_inventory.variant_id = product_variants.id
     WHERE product_variants.product_id = ?
       AND product_variant_store_inventory.store_id = ?`,
    [variantId, productId, storeId]
  );
  const variantCount = Number(rows[0]?.variant_count || 0);
  const selectedVariantCount = Number(rows[0]?.selected_variant_count || 0);
  if (variantCount !== 1 || selectedVariantCount !== 1) return false;

  await connection.execute(
    `UPDATE inventory_batches
     SET variant_id = ?, updated_at = CURRENT_TIMESTAMP
     WHERE product_id = ? AND store_id = ? AND variant_id IS NULL AND quantity_remaining > 0`,
    [variantId, productId, storeId]
  );
  return true;
}

async function setStoreUnitCost(connection, productId, storeId, unitCost) {
  const cost = Math.max(0, Math.round(Number(unitCost || 0) * 100) / 100);
  await ensureBranchProductRegistration(connection, { id: productId }, storeId);
  await connection.execute(
    "UPDATE product_store_inventory SET default_purchase_cost = ?, updated_at = CURRENT_TIMESTAMP WHERE product_id = ? AND store_id = ?",
    [cost, productId, storeId]
  );
  return cost;
}

async function setStoreSellingPrice(connection, productId, storeId, sellingPrice) {
  const price = Math.round(Number(sellingPrice || 0) * 100) / 100;
  await ensureBranchProductRegistration(connection, { id: productId }, storeId);
  await connection.execute(
    "UPDATE product_store_inventory SET price = ?, updated_at = CURRENT_TIMESTAMP WHERE product_id = ? AND store_id = ?",
    [price, productId, storeId]
  );
  return price;
}

async function syncProductStockTotal(connection, productId) {
  const [rows] = await connection.execute(
    "SELECT COALESCE(SUM(in_stock), 0) AS in_stock FROM product_store_inventory WHERE product_id = ?",
    [productId]
  );
  const stockAfter = stockNumber(rows[0]?.in_stock);
  await connection.execute(
    "UPDATE products SET in_stock = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
    [stockAfter, productId]
  );
  return stockAfter;
}

module.exports = {
  ensureBranchProductRegistration,
  allocateUnassignedBatchesToSoleVariant,
  getCountableStock,
  lockVariantStock,
  lockStoreStock,
  setCountableStock,
  setVariantStoreStock,
  setStoreStock,
  setStoreSellingPrice,
  setStoreUnitCost,
  stockNumber,
  syncProductStockTotal
};
