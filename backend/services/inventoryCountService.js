const pool = require("../config/database");
const { ensureInventoryCountTables } = require("./databaseSchemaService");
const {
  getCountableStock,
  lockStoreStock,
  lockVariantStock,
  setCountableStock
} = require("./productStockService");
const { ensureInventoryBatches } = require("./inventoryBatchService");
const { getEffectiveItemCost, moneyNumber, positiveCost, totalInventoryValue } = require("./inventoryCostService");
const { nullablePositiveInteger, nullableText } = require("../utils/dataHelpers");
const { httpError } = require("../utils/httpError");
const { accessibleStoreIds, isRestrictedUser, noStoreAccess } = require("../utils/storeAccess");
const INVENTORY_COUNT_REASONS = ["Loss", "Loss/Missing", "Damage", "Expired", "Counting Error", "Found Stock", "Manual Correction"];
const MAX_STOCK_QUANTITY = 999999999.999;

function formatDate(value) {
  if (!value) return "-";
  return new Date(value).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric"
  });
}

function normalizeExpirationDate(value) {
  const date = nullableText(value);
  if (!date) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw httpError(400, "Expiration date must be a valid calendar date.");
  }
  const parsed = new Date(date + "T00:00:00.000Z");
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw httpError(400, "Expiration date must be a valid calendar date.");
  }
  return date;
}

function normalizeCountItem(item) {
  const productId = nullablePositiveInteger(item.productId || item.product_id || item.id);
  const variantId = nullablePositiveInteger(item.variantId || item.variant_id);
  const name = nullableText(item.name || item.itemName || item.item_name);
  if (!productId || !name || (item.variantId !== undefined && item.variantId !== null && !variantId)) return null;
  const rawExpectedStock = Number(item.expectedStock ?? item.expected_stock ?? item.inStock ?? item.in_stock ?? 0);
  const rawLiveStock = Number(item.liveStock ?? item.live_stock ?? item.validatedStock ?? item.validated_stock ?? rawExpectedStock);
  const rawCounted = Number(item.counted ?? item.countedStock ?? item.counted_stock ?? 0);
  if (!Number.isFinite(rawExpectedStock) || rawExpectedStock < 0) throw httpError(400, "Expected stock must be a valid quantity for " + name + ".");
  if (!Number.isFinite(rawLiveStock) || rawLiveStock < 0) throw httpError(400, "Live stock must be a valid quantity for " + name + ".");
  if (!Number.isFinite(rawCounted) || rawCounted < 0) throw httpError(400, "Counted stock must be a valid quantity for " + name + ".");
  const expectedStock = stockNumber(rawExpectedStock);
  const liveStock = stockNumber(rawLiveStock);
  const unitCost = moneyNumber(item.unitCost ?? item.unit_cost ?? item.cost ?? 0);
  const hasCountedFlag = Object.prototype.hasOwnProperty.call(item, "isCounted") ||
    Object.prototype.hasOwnProperty.call(item, "is_counted");
  const hasCountedValue = ["counted", "countedStock", "counted_stock"].some(function (key) {
    return Object.prototype.hasOwnProperty.call(item, key);
  });
  const isCounted = hasCountedFlag
    ? item.isCounted === true || item.is_counted === true || item.isCounted === 1 || item.is_counted === 1
    : hasCountedValue;
  const hasReasons = Array.isArray(item.reasons) && item.reasons.length > 0;
  const submittedReasons = hasReasons
    ? item.reasons
    : [];
  const reasons = submittedReasons.map(function (entry) {
    return {
      reason: nullableText(entry && (entry.reason || entry.type)),
      quantity: entry && entry.quantity !== "" && entry.quantity !== null && entry.quantity !== undefined
        ? Number(entry.quantity)
        : NaN,
      adjustmentDirection: (nullableText(entry && (entry.adjustmentDirection || entry.adjustment_direction)) || "decrease").toLowerCase(),
      remarks: nullableText(entry && entry.remarks),
      stockBatches: Array.isArray(entry && entry.stockBatches)
        ? entry.stockBatches.map(function (batch) {
          return {
            quantity: batch && batch.quantity !== "" && batch.quantity !== null && batch.quantity !== undefined
              ? Number(batch.quantity)
              : NaN,
            expirationDate: normalizeExpirationDate(batch && (batch.expirationDate ?? batch.expiration_date)),
            noExpiryDate: batch && (batch.noExpiryDate === true || batch.noExpiryDate === 1 ||
              batch.no_expiry === true || batch.no_expiry === 1)
          };
        })
        : []
    };
  });
  const canonicalReasons = reasons.map(function (entry) {
    return Object.assign({}, entry, {
      reason: entry.reason === "Loss/Missing" ? "Loss" : entry.reason
    });
  });
  const projectedCounted = hasReasons
    ? calculateProjectedStock(liveStock, canonicalReasons)
    : (isCounted ? stockNumber(rawCounted) : liveStock);
  if (hasReasons && hasCountedValue && isCounted && stockNumber(rawCounted) !== projectedCounted) {
    throw httpError(400, "Reason quantities do not reconcile with the final counted stock for " + name + ".");
  }
  const counted = projectedCounted;
  const hasCounted = isCounted || canonicalReasons.length > 0;
  const discrepancy = hasCounted ? signedStockNumber(counted - liveStock) : 0;
  const reason = canonicalReasons.length ? canonicalReasons[0].reason : "";
  const expirationDate = normalizeExpirationDate(item.expirationDate ?? item.expiration_date);
  const noExpiryDate = item.noExpiryDate === true || item.noExpiryDate === 1 ||
    item.no_expiry === true || item.no_expiry === 1;
  for (const entry of canonicalReasons) {
    const requiresBatchDate = entry.reason === "Found Stock" ||
      ((entry.reason === "Counting Error" || entry.reason === "Manual Correction") &&
        Number(entry.quantity) > liveStock);
    if (!entry.stockBatches.length && requiresBatchDate && (expirationDate || noExpiryDate)) {
      const batchQuantity = entry.reason === "Found Stock"
        ? Number(entry.quantity)
        : Number(entry.quantity) - liveStock;
      entry.stockBatches.push({
        quantity: stockNumber(batchQuantity),
        expirationDate,
        noExpiryDate
      });
    }
  }
  return {
    productId,
    variantId,
    name,
    sku: nullableText(item.sku || item.productCode || item.product_code),
    category: nullableText(item.category),
    expectedStock,
    liveStock,
    counted,
    isCounted: hasCounted,
    expirationDate,
    noExpiryDate,
    reason,
    reasons: canonicalReasons,
    unitCost,
    discrepancy,
    costDifference: moneyNumber(discrepancy * unitCost)
  };
}

function liveStockForItem(item) {
  return stockNumber(item.liveStock ?? item.expectedStock ?? 0);
}

function stockNumber(value) {
  const number = Number(value || 0);
  if (!Number.isFinite(number)) return 0;
  return Math.max(0, Math.round(number * 1000) / 1000);
}

function signedStockNumber(value) {
  const number = Number(value || 0);
  if (!Number.isFinite(number)) return 0;
  return Math.round(number * 1000) / 1000;
}

function calculateProjectedStock(currentStock, reasons) {
  const current = stockNumber(currentStock);
  const entries = reasons || [];
  const manualCorrectionTarget = entries.reduce(function (total, entry) {
    return total + (entry.reason === "Manual Correction" ? Number(entry.quantity || 0) : 0);
  }, 0);
  if (entries.some(function (entry) { return entry.reason === "Manual Correction"; })) {
    if (!Number.isFinite(manualCorrectionTarget) || manualCorrectionTarget > MAX_STOCK_QUANTITY) {
      throw httpError(400, "Reason quantities produce an invalid projected stock level.");
    }
    return stockNumber(manualCorrectionTarget);
  }

  for (const entry of entries) {
    if (!["Loss", "Loss/Missing", "Damage", "Expired"].includes(entry.reason) ||
        Number(entry.quantity) <= current) continue;
    const message = entry.reason === "Damage"
      ? "Damaged quantity cannot exceed the available stock."
      : entry.reason === "Expired"
        ? "Expired quantity cannot exceed the available stock."
        : "Quantity cannot exceed the available stock.";
    throw httpError(400, message);
  }

  const hasCountingError = entries.some(function (entry) { return entry.reason === "Counting Error"; });
  const correctedStock = entries.reduce(function (total, entry) {
    return total + (entry.reason === "Counting Error" ? Number(entry.quantity || 0) : 0);
  }, 0);
  if (hasCountingError && (!Number.isFinite(correctedStock) || correctedStock > MAX_STOCK_QUANTITY)) {
    throw httpError(400, "Reason quantities produce an invalid projected stock level.");
  }
  const availableStock = hasCountingError ? stockNumber(correctedStock) : current;
  const deductions = entries.reduce(function (total, entry) {
    if (["Loss", "Loss/Missing", "Damage", "Expired"].includes(entry.reason)) {
      return total + Number(entry.quantity || 0);
    }
    return total;
  }, 0);
  const additions = entries.reduce(function (total, entry) {
    return total + (entry.reason === "Found Stock" ? Number(entry.quantity || 0) : 0);
  }, 0);
  if (deductions > availableStock + additions) {
    const deduction = entries.find(function (entry) {
      return ["Loss", "Loss/Missing", "Damage", "Expired"].includes(entry.reason);
    });
    const reason = deduction && (deduction.reason === "Loss" || deduction.reason === "Loss/Missing")
      ? "Loss/Missing"
      : (deduction && deduction.reason) || "Adjustment";
    const message = entries.filter(function (entry) {
        return ["Loss", "Loss/Missing", "Damage", "Expired"].includes(entry.reason);
      }).length > 1
      ? "Combined Loss/Missing, Damage, and Expired quantities exceed available stock. Stock cannot be negative."
      : reason + " quantity exceeds available stock. Stock cannot be negative.";
    throw httpError(400, message);
  }
  const projected = signedStockNumber(availableStock - deductions + additions);
  if (projected < 0 || projected > MAX_STOCK_QUANTITY) {
    throw httpError(400, "Reason quantities produce an invalid projected stock level.");
  }
  return projected;
}

function liveUnitCost(item, product) {
  return getEffectiveItemCost({
    submittedCost: item.unitCost ?? item.unit_cost,
    branchCost: product.store_unit_cost,
    productManualCost: product.default_purchase_cost,
    supplierCost: product.store_supplier_cost ?? product.cost
  });
}

async function refreshItemsFromCurrentInventory(connection, storeId, items, requireProduct, lockRows) {
  for (const item of items || []) {
    if (!item.productId) continue;
    const [productRows] = await connection.execute(
      `SELECT products.id, products.name, products.in_stock, products.cost, products.default_purchase_cost,
              product_store_inventory.store_id AS registered_store_id,
              product_store_inventory.in_stock AS store_in_stock,
              product_store_inventory.default_purchase_cost AS store_unit_cost,
              product_store_inventory.supplier_cost AS store_supplier_cost
       FROM products
       LEFT JOIN product_store_inventory
         ON product_store_inventory.product_id = products.id
        AND product_store_inventory.store_id = ?
       WHERE products.id = ?
       LIMIT 1${lockRows ? " FOR UPDATE" : ""}`,
      [storeId, item.productId]
    );
    const product = productRows[0];
    if (!product) {
      if (requireProduct) throw httpError(400, "Selected item was not found.");
      continue;
    }
    if (requireProduct && storeId && !product.registered_store_id) {
      throw httpError(400, "Selected item is not available in this branch inventory.");
    }

    let recordedStock = storeId ? stockNumber(product.store_in_stock) : stockNumber(product.in_stock);
    if (item.variantId) {
      const variantStock = storeId
        ? await lockVariantStock(connection, product, item.variantId, storeId)
        : null;
      if (!variantStock) throw httpError(400, "Selected variant is not available in this branch inventory.");
      recordedStock = stockNumber(variantStock.inStock);
    }
    const liveStock = storeId
      ? (await getCountableStock(connection, item.productId, storeId, item.variantId, recordedStock)).sellableStock
      : recordedStock;
    const unitCost = liveUnitCost(item, product);
    item.recordedStock = recordedStock;
    item.liveStock = liveStock;
    item.unitCost = unitCost;
    if (Array.isArray(item.reasons)) {
      item.counted = calculateProjectedStock(liveStock, item.reasons);
      item.isCounted = item.isCounted || item.reasons.length > 0;
    }
    item.discrepancy = item.isCounted
      ? signedStockNumber(Number(item.counted || 0) - liveStock)
      : 0;
    item.costDifference = moneyNumber(item.discrepancy * unitCost);
  }
  return items;
}

function applyCountStockSnapshots(items, snapshots) {
  const expectedByItemId = new Map((snapshots || []).map(function (snapshot) {
    return [String(snapshot.product_id) + ":" + String(snapshot.variant_id || 0), stockNumber(snapshot.expected_stock)];
  }));
  for (const item of items || []) {
    const itemId = String(Number(item.productId)) + ":" + String(Number(item.variantId || 0));
    item.expectedStock = expectedByItemId.has(itemId)
      ? expectedByItemId.get(itemId)
      : liveStockForItem(item);
    if (Array.isArray(item.reasons) && item.reasons.length) {
      item.counted = calculateProjectedStock(liveStockForItem(item), item.reasons);
      item.isCounted = true;
    }
    item.discrepancy = differenceForItem(item);
    item.costDifference = moneyNumber(item.discrepancy * Number(item.unitCost || 0));
  }
  return items;
}

async function loadCountStockSnapshots(connection, countId, lockRows) {
  const [rows] = await connection.execute(
    `SELECT product_id, variant_id, expected_stock, validated_stock
     FROM inventory_count_items
     WHERE inventory_count_id = ?${lockRows ? " FOR UPDATE" : ""}`,
    [countId]
  );
  return rows;
}

function countItemKey(item) {
  return String(Number(item.productId)) + ":" + String(Number(item.variantId || 0));
}

function assertLiveStockUnchanged(items, baselines, message) {
  for (const item of items || []) {
    const key = countItemKey(item);
    if (baselines.has(key) && baselines.get(key) !== liveStockForItem(item)) {
      throw httpError(409, message(item));
    }
  }
}

function initializeDraftCountItems(items) {
  (items || []).forEach(function (item) {
    item.counted = 0;
    item.isCounted = false;
    item.reason = "";
    item.reasons = [];
    item.discrepancy = 0;
    item.costDifference = moneyNumber(item.discrepancy * Number(item.unitCost || 0));
  });
  return items;
}

function normalizeCount(body) {
  const items = Array.isArray(body.items) ? body.items.map(function (item) {
    const normalized = normalizeCountItem(item);
    if (!normalized) {
      throw httpError(400, "Every inventory count item must include a valid product and item name.");
    }
    return normalized;
  }) : [];
  validateUniqueInventoryCountItems(items);
  return {
    storeId: nullablePositiveInteger(body.storeId || body.store_id),
    type: body.type === "Full" ? "Full" : "Partial",
    notes: nullableText(body.notes),
    items
  };
}

async function resolveMissingCountVariantIds(connection, items) {
  const unresolvedItems = (items || []).filter(function (item) {
    return item.productId && !item.variantId && item.name;
  });
  const productIds = Array.from(new Set(unresolvedItems.map(function (item) {
    return Number(item.productId);
  })));
  if (!productIds.length) return items;
  const productIdPlaceholders = productIds.map(function () { return "?"; }).join(", ");

  const [rows] = await connection.execute(
    `SELECT products.id AS product_id, products.name AS product_name, products.has_variants,
            product_variants.id AS variant_id, product_variants.variant_name
     FROM products
     LEFT JOIN product_variants ON product_variants.product_id = products.id
     WHERE products.id IN (${productIdPlaceholders})`,
    productIds
  );
  const productsById = new Map();
  (rows || []).forEach(function (row) {
    const productId = Number(row.product_id);
    const product = productsById.get(productId) || {
      hasVariants: Boolean(Number(row.has_variants)),
      variants: []
    };
    if (row.variant_id !== null && row.variant_id !== undefined) product.variants.push(row);
    productsById.set(productId, product);
  });

  unresolvedItems.forEach(function (item) {
    const product = productsById.get(Number(item.productId));
    if (!product) return;
    const matches = product.variants.filter(function (row) {
      return String(item.name).trim() ===
        String(row.product_name).trim() + " - " + String(row.variant_name).trim();
    });
    if (matches.length === 1) item.variantId = Number(matches[0].variant_id);
    else if (product.hasVariants) {
      throw httpError(400, "Select a specific variant for " + item.name + " before saving an inventory count.");
    }
  });
  return items;
}

function validateUniqueInventoryCountItems(items) {
  const itemIds = new Map();
  for (const item of items || []) {
    const itemId = String(Number(item.productId || item.product_id)) + ":" + String(Number(item.variantId || item.variant_id || 0));
    if (itemIds.has(itemId)) {
      const currentVariantId = Number(item.variantId || item.variant_id || 0);
      const previousVariantId = itemIds.get(itemId);
      throw httpError(400, currentVariantId || previousVariantId
        ? "A product variant can only be included once in an inventory count."
        : "A product can only be included once in an inventory count.");
    }
    itemIds.set(itemId, Number(item.variantId || item.variant_id || 0));
  }
}

function differenceForItem(item) {
  return item.isCounted
    ? signedStockNumber(Number(item.counted || 0) - liveStockForItem(item))
    : 0;
}

function reasonMovementForItem(item) {
  const reasons = Array.isArray(item.reasons) ? item.reasons : [];
  const liveStock = liveStockForItem(item);
  const manualCorrections = reasons.filter(function (entry) {
    return entry.reason === "Manual Correction";
  });
  if (manualCorrections.length) {
    const targetStock = manualCorrections.reduce(function (total, entry) {
      return total + Number(entry.quantity || 0);
    }, 0);
    return signedStockNumber(targetStock - liveStock);
  }

  const countingErrors = reasons.filter(function (entry) {
    return entry.reason === "Counting Error";
  });
  let movement = 0;
  if (countingErrors.length) {
    const correctedStock = countingErrors.reduce(function (total, entry) {
      return total + Number(entry.quantity || 0);
    }, 0);
    movement += signedStockNumber(correctedStock - liveStock);
  }
  for (const entry of reasons) {
    const quantity = Number(entry.quantity || 0);
    if (entry.reason === "Found Stock") movement += quantity;
    if (["Loss", "Loss/Missing", "Damage", "Expired"].includes(entry.reason)) movement -= quantity;
  }
  return signedStockNumber(movement);
}

function adjustmentDirectionForReason(item, entry) {
  const liveStock = liveStockForItem(item);
  if (entry.reason === "Manual Correction") {
    const targetStock = (item.reasons || []).reduce(function (total, reason) {
      return total + (reason.reason === "Manual Correction" ? Number(reason.quantity || 0) : 0);
    }, 0);
    return targetStock >= liveStock ? "increase" : "decrease";
  }
  if (entry.reason === "Counting Error") {
    return Number(entry.quantity || 0) >= liveStock ? "increase" : "decrease";
  }
  return entry.reason === "Found Stock" ? "increase" : "decrease";
}

function summarizeInventoryCountItems(items) {
  let stockAdded = 0;
  let stockRemoved = 0;
  let unattributedNetChange = 0;
  let unattributedItemCount = 0;
  let netStockValueChange = 0;

  for (const item of items || []) {
    if (!item.isCounted) continue;

    const netChange = differenceForItem(item);
    netStockValueChange += netChange * Number(item.unitCost || 0);
    const reasons = Array.isArray(item.reasons) ? item.reasons : [];
    const canonicalReasons = reasons.map(function (entry) {
      return entry.reason === "Loss/Missing" ? "Loss" : entry.reason;
    });
    const hasManualCorrectionConflict = canonicalReasons.includes("Manual Correction") &&
      canonicalReasons.some(function (reason) { return reason !== "Manual Correction"; });
    const hasUnsupportedReason = canonicalReasons.some(function (reason) {
      return !INVENTORY_COUNT_REASONS.includes(reason);
    });

    if (!item.hasReliableReasonDetails || !reasons.length ||
        hasManualCorrectionConflict || hasUnsupportedReason) {
      if (netChange !== 0 || (item.hasReliableReasonDetails && reasons.length)) {
        unattributedNetChange += netChange;
        unattributedItemCount += 1;
      }
      continue;
    }

    let itemAdded = 0;
    let itemRemoved = 0;
    const manualCorrections = reasons.filter(function (entry) {
      return entry.reason === "Manual Correction";
    });
    if (manualCorrections.length) {
      const targetStock = manualCorrections.reduce(function (total, entry) {
        return total + Number(entry.quantity || 0);
      }, 0);
      const targetChange = signedStockNumber(targetStock - liveStockForItem(item));
      if (targetChange > 0) itemAdded = targetChange;
      if (targetChange < 0) itemRemoved = Math.abs(targetChange);
    } else {
      const countingErrors = reasons.filter(function (entry) {
        return entry.reason === "Counting Error";
      });
      if (countingErrors.length) {
        const correctedStock = countingErrors.reduce(function (total, entry) {
          return total + Number(entry.quantity || 0);
        }, 0);
        const correctedBaselineChange = signedStockNumber(correctedStock - liveStockForItem(item));
        if (correctedBaselineChange > 0) itemAdded += correctedBaselineChange;
        if (correctedBaselineChange < 0) itemRemoved += Math.abs(correctedBaselineChange);
      }

      for (const entry of reasons) {
        const reason = entry.reason === "Loss/Missing" ? "Loss" : entry.reason;
        const quantity = Number(entry.quantity || 0);
        if (reason === "Found Stock") itemAdded += quantity;
        if (["Loss", "Damage", "Expired"].includes(reason)) itemRemoved += quantity;
      }
    }

    const attributedNetChange = reasonMovementForItem(item);
    if (attributedNetChange !== netChange) {
      unattributedNetChange += netChange;
      unattributedItemCount += 1;
      continue;
    }

    stockAdded += itemAdded;
    stockRemoved += itemRemoved;
  }

  stockAdded = signedStockNumber(stockAdded);
  stockRemoved = signedStockNumber(stockRemoved);
  unattributedNetChange = signedStockNumber(unattributedNetChange);
  return {
    stockAdded,
    stockRemoved,
    unattributedNetChange,
    unattributedItemCount,
    netStockChange: signedStockNumber(stockAdded - stockRemoved + unattributedNetChange),
    netStockValueChange: moneyNumber(netStockValueChange)
  };
}

function validateReasonEntries(items) {
  for (const item of items || []) {
    let hasManualCorrection = false;
    let hasNonManualReason = false;
    let countingErrorCount = 0;
    for (const entry of item.reasons || []) {
      if (!INVENTORY_COUNT_REASONS.includes(entry.reason)) {
        throw httpError(400, "Select a valid reason for " + item.name + ".");
      }
      const isManualCorrection = entry.reason === "Manual Correction";
      hasManualCorrection = hasManualCorrection || isManualCorrection;
      hasNonManualReason = hasNonManualReason || !isManualCorrection;
      if (entry.reason === "Counting Error") countingErrorCount += 1;
      const isStockTarget = isManualCorrection || entry.reason === "Counting Error";
      if (!Number.isFinite(entry.quantity) || entry.quantity < 0 ||
          (!isStockTarget && entry.quantity === 0) || entry.quantity > MAX_STOCK_QUANTITY ||
          Math.abs(entry.quantity * 1000 - Math.round(entry.quantity * 1000)) > 0.000001) {
        throw httpError(400, isStockTarget
            ? (isManualCorrection ? "Enter a valid target stock for " : "Enter a valid corrected stock target for ") + item.name + "."
          : "Enter a reason quantity greater than zero for " + item.name + ".");
      }
    }
    if (hasManualCorrection && hasNonManualReason) {
      throw httpError(400, "Manual Correction sets the final stock target and cannot be combined with other reasons for " + item.name + ".");
    }
    if (countingErrorCount > 1) {
      throw httpError(400, "Only one Counting Error actual-count target is allowed for " + item.name + ".");
    }
  }
}

function validateInventoryCountReasons(items) {
  validateReasonEntries(items);
  for (const item of items || []) {
    if (differenceForItem(item) !== 0 && !(item.reasons || []).length) {
      throw httpError(400, "Add at least one reason for " + item.name + " before completing this count.");
    }
    if ((item.reasons || []).length) {
      try {
        const projectedStock = calculateProjectedStock(liveStockForItem(item), item.reasons);
        const hasSavedCountedStock = Object.prototype.hasOwnProperty.call(item, "counted") &&
          item.isCounted !== false && item.isCounted !== 0;
        const finalStock = hasSavedCountedStock ? Number(item.counted || 0) : projectedStock;
        if (projectedStock !== finalStock ||
            reasonMovementForItem(item) !== signedStockNumber(finalStock - liveStockForItem(item))) {
          throw httpError(400, "Reason quantities do not reconcile with the final counted stock for " + item.name + ".");
        }
      } catch (error) {
        if (error.status) throw error;
        throw httpError(400, (error.message || "Invalid stock adjustment") + " for " + item.name + ".");
      }
    }
    for (const entry of item.reasons || []) {
      const requiredQuantity = incomingStockQuantity(item, entry);
      if (requiredQuantity > 0) validateReasonStockBatches(item, entry, requiredQuantity);
    }
  }
}

function incomingStockQuantity(item, entry) {
  if (entry.reason === "Found Stock") return Number(entry.quantity || 0);
  if (entry.reason === "Counting Error" || entry.reason === "Manual Correction") {
    return Math.max(0, Number(entry.quantity || 0) - liveStockForItem(item));
  }
  return 0;
}

function validateReasonStockBatches(item, entry, requiredQuantity) {
  const savedBatches = Array.isArray(entry.stockBatches) ? entry.stockBatches : [];
  const batches = savedBatches.length
    ? savedBatches
    : (item.expirationDate || item.noExpiryDate
      ? [{
        quantity: requiredQuantity,
        expirationDate: item.expirationDate || null,
        noExpiryDate: item.noExpiryDate === true || item.noExpiryDate === 1
      }]
      : []);
  if (!batches.length) {
    throw httpError(400, "Enter an expiration date or select No expiry for each added-stock batch of " + item.name + ".");
  }
  let allocatedQuantity = 0;
  for (const batch of batches) {
    const quantity = Number(batch.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > MAX_STOCK_QUANTITY ||
        Math.abs(quantity * 1000 - Math.round(quantity * 1000)) > 0.000001) {
      throw httpError(400, "Enter a valid added-stock batch quantity for " + item.name + ".");
    }
    if (batch.expirationDate && batch.noExpiryDate) {
      throw httpError(400, "Choose an expiration date or No expiry for each added-stock batch of " + item.name + ", not both.");
    }
    if (!batch.expirationDate && !batch.noExpiryDate) {
      throw httpError(400, "Enter an expiration date or select No expiry for each added-stock batch of " + item.name + ".");
    }
    if (batch.expirationDate && batch.expirationDate < new Date().toISOString().slice(0, 10)) {
      throw httpError(400, "Expiration date cannot be in the past for " + item.name + ".");
    }
    allocatedQuantity += quantity;
  }
  if (Math.abs(stockNumber(allocatedQuantity) - stockNumber(requiredQuantity)) > 0.000001) {
    throw httpError(400, "Added-stock batch quantities must total " + stockNumber(requiredQuantity) + " for " + item.name + ".");
  }
}

function requiresExpirationDate(item) {
  const reasons = item.reasons || [];
  const liveStock = liveStockForItem(item);
  if (reasons.some(function (entry) {
    return entry.reason === "Found Stock" && Number(entry.quantity) > 0;
  })) return true;
  const manualTarget = reasons.reduce(function (total, entry) {
    return total + (entry.reason === "Manual Correction" ? Number(entry.quantity || 0) : 0);
  }, 0);
  if (manualTarget > liveStock) return true;
  return reasons.some(function (entry) {
    return entry.reason === "Counting Error" && Number(entry.quantity) > liveStock;
  });
}

function validateInventoryCountCompletion(items) {
  for (const item of items || []) {
    if (!item.isCounted) {
      throw httpError(400, "Enter an Adjustment Stock quantity for " + item.name + " before completing this count.");
    }
  }
  validateInventoryCountReasons(items);
}

function mapCountRow(row) {
  return {
    id: Number(row.id),
    number: row.count_number,
    dateCreated: formatDate(row.created_at),
    dateCompleted: row.completed_at ? formatDate(row.completed_at) : "-",
    createdBy: row.created_by || "System",
    storeId: row.store_id === null ? null : Number(row.store_id),
    store: row.store_name || "",
    storeAddress: row.store_address || "",
    status: row.status,
    notes: row.notes || "",
    reason: row.reason || "",
    type: row.count_type
  };
}

function mapItemRow(row) {
  return {
    countItemId: Number(row.count_item_id),
    id: row.product_id === null ? null : Number(row.product_id),
    productId: row.product_id === null ? null : Number(row.product_id),
    variantId: row.variant_id === null || row.variant_id === undefined ? null : Number(row.variant_id),
    name: row.item_name,
    sku: row.sku || "",
    category: row.category || "",
    expectedStock: Number(row.expected_stock || 0),
    liveStock: Number(row.validated_stock ?? row.expected_stock ?? 0),
    counted: Number(row.counted_stock || 0),
    isCounted: Boolean(row.is_counted),
    expirationDate: row.expiration_date instanceof Date
      ? row.expiration_date.toISOString().slice(0, 10)
      : (row.expiration_date ? String(row.expiration_date).slice(0, 10) : null),
    noExpiryDate: row.no_expiry === true || row.no_expiry === 1,
    reason: row.reason || "",
    reasons: [],
    hasReliableReasonDetails: false,
    unitCost: Number(row.unit_cost || 0),
    discrepancy: Number(row.discrepancy_quantity || 0),
    costDifference: Number(row.cost_difference || 0)
  };
}

function applyAccessFilter(user) {
  if (noStoreAccess(user)) return { sql: "WHERE 1 = 0", params: [] };
  const ids = accessibleStoreIds(user);
  return ids.length ? { sql: "WHERE inventory_counts.store_id IN (?)", params: [ids] } : { sql: "", params: [] };
}

async function nextCountNumber(connection) {
  const [rows] = await connection.execute(
    "SELECT count_number FROM inventory_counts WHERE count_number LIKE 'IC%' ORDER BY id DESC LIMIT 1"
  );
  const last = rows[0] ? Number(String(rows[0].count_number).replace(/\D/g, "")) : 1000;
  return "IC" + String((Number.isFinite(last) ? last : 1000) + 1).padStart(4, "0");
}

async function listInventoryCounts(user) {
  await ensureInventoryCountTables();
  const filter = applyAccessFilter(user);
  const [rows] = await pool.query(
    `SELECT inventory_counts.id, inventory_counts.count_number, inventory_counts.store_id,
            CASE WHEN inventory_counts.status = 'In Progress'
                 THEN COALESCE(count_stores.name, inventory_counts.store_name)
                 ELSE inventory_counts.store_name
            END AS store_name,
            CASE WHEN inventory_counts.status = 'In Progress'
                 THEN CASE WHEN count_stores.id IS NULL THEN inventory_counts.store_address
                           ELSE CONCAT_WS(', ',
                             NULLIF(TRIM(count_stores.address), ''),
                             NULLIF(TRIM(count_stores.city), ''),
                             NULLIF(TRIM(count_stores.province), ''),
                             NULLIF(TRIM(count_stores.postal_code), ''),
                             NULLIF(TRIM(count_stores.country), ''))
                      END
                 ELSE inventory_counts.store_address
            END AS store_address,
            inventory_counts.count_type,
            inventory_counts.status, inventory_counts.notes, inventory_counts.created_by,
            inventory_counts.completed_at, inventory_counts.created_at,
            GROUP_CONCAT(DISTINCT
              CASE
                WHEN inventory_count_items.product_id IS NOT NULL
                 AND inventory_count_items.counted_stock <> inventory_count_items.validated_stock
                THEN COALESCE(NULLIF(inventory_count_items.reason, ''), IF(inventory_counts.status = 'Completed', 'Manual Correction', NULL))
                ELSE NULL
              END
              ORDER BY inventory_count_items.reason SEPARATOR ', '
            ) AS reason
     FROM inventory_counts
     LEFT JOIN stores AS count_stores ON count_stores.id = inventory_counts.store_id
     LEFT JOIN inventory_count_items ON inventory_count_items.inventory_count_id = inventory_counts.id
     ${filter.sql}
     GROUP BY inventory_counts.id, inventory_counts.count_number, inventory_counts.store_id,
              inventory_counts.store_name, inventory_counts.store_address,
              count_stores.id, count_stores.name, count_stores.address, count_stores.city,
              count_stores.province, count_stores.postal_code, count_stores.country,
              inventory_counts.count_type,
              inventory_counts.status, inventory_counts.notes, inventory_counts.created_by,
              inventory_counts.completed_at, inventory_counts.created_at
     ORDER BY inventory_counts.created_at DESC, inventory_counts.id DESC`,
    filter.params
  );
  return rows.map(mapCountRow);
}

async function getInventoryCount(identifier, user) {
  await ensureInventoryCountTables();
  const value = String(identifier || "").trim();
  if (!value) throw httpError(400, "Inventory count number is required.");

  const access = applyAccessFilter(user);
  const where = access.sql
    ? access.sql + " AND (inventory_counts.count_number = ? OR inventory_counts.id = ?)"
    : "WHERE inventory_counts.count_number = ? OR inventory_counts.id = ?";
  const [rows] = await pool.query(
    `SELECT inventory_counts.id, inventory_counts.count_number, inventory_counts.store_id,
            CASE WHEN inventory_counts.status = 'In Progress'
                 THEN COALESCE(count_stores.name, inventory_counts.store_name)
                 ELSE inventory_counts.store_name
            END AS store_name,
            CASE WHEN inventory_counts.status = 'In Progress'
                 THEN CASE WHEN count_stores.id IS NULL THEN inventory_counts.store_address
                           ELSE CONCAT_WS(', ',
                             NULLIF(TRIM(count_stores.address), ''),
                             NULLIF(TRIM(count_stores.city), ''),
                             NULLIF(TRIM(count_stores.province), ''),
                             NULLIF(TRIM(count_stores.postal_code), ''),
                             NULLIF(TRIM(count_stores.country), ''))
                      END
                 ELSE inventory_counts.store_address
            END AS store_address,
            inventory_counts.count_type, inventory_counts.status,
            inventory_counts.notes, inventory_counts.created_by,
            inventory_counts.completed_at, inventory_counts.created_at
     FROM inventory_counts
     LEFT JOIN stores AS count_stores ON count_stores.id = inventory_counts.store_id
     ${where}
     ORDER BY (inventory_counts.count_number = ?) DESC
     LIMIT 1`,
    access.params.concat(value, nullablePositiveInteger(value), value)
  );
  const count = rows[0];
  if (!count) throw httpError(404, "Inventory count was not found.");

  const items = await loadCountItems(pool, Number(count.id));
  if (count.status === "In Progress" && count.store_id && items.length) {
    await ensureInventoryBatches();
    await refreshItemsFromCurrentInventory(pool, Number(count.store_id), items, false, false);
  }
  return Object.assign(mapCountRow(count), {
    items,
    stockChangeSummary: summarizeInventoryCountItems(items)
  });
}

async function loadCountItems(executor, countId) {
  const [itemRows] = await executor.execute(
    `SELECT inventory_count_items.id AS count_item_id, inventory_count_items.product_id, inventory_count_items.variant_id,
            inventory_count_items.item_name,
            COALESCE(product_variants.barcode, products.barcode, inventory_count_items.sku) AS sku,
            inventory_count_items.category, inventory_count_items.expected_stock, inventory_count_items.validated_stock,
            inventory_count_items.counted_stock, inventory_count_items.is_counted,
            inventory_count_items.expiration_date, inventory_count_items.no_expiry, inventory_count_items.reason,
            inventory_count_items.unit_cost, inventory_count_items.discrepancy_quantity,
            inventory_count_items.cost_difference
     FROM inventory_count_items
     LEFT JOIN products ON products.id = inventory_count_items.product_id
     LEFT JOIN product_variants ON product_variants.id = inventory_count_items.variant_id
     WHERE inventory_count_items.inventory_count_id = ?
     ORDER BY inventory_count_items.id ASC`,
    [countId]
  );

  const items = itemRows.map(mapItemRow);
  const [reasonRows] = await executor.execute(
    `SELECT id AS reason_id, inventory_count_item_id, reason, quantity, adjustment_direction, remarks
     FROM inventory_count_item_reasons
     WHERE inventory_count_id = ?
     ORDER BY id ASC`,
    [countId]
  );
  const [batchRows] = await executor.execute(
    `SELECT batches.inventory_count_item_reason_id AS reason_id, batches.quantity,
            batches.expiration_date, batches.no_expiry
     FROM inventory_count_item_reason_batches AS batches
     JOIN inventory_count_item_reasons AS reasons
       ON reasons.id = batches.inventory_count_item_reason_id
     WHERE reasons.inventory_count_id = ?
     ORDER BY batches.id ASC`,
    [countId]
  );
  const batchesByReasonId = new Map();
  for (const row of batchRows) {
    const reasonId = Number(row.reason_id);
    const batches = batchesByReasonId.get(reasonId) || [];
    batches.push({
      quantity: Number(row.quantity || 0),
      expirationDate: row.expiration_date instanceof Date
        ? row.expiration_date.toISOString().slice(0, 10)
        : (row.expiration_date ? String(row.expiration_date).slice(0, 10) : null),
      noExpiryDate: row.no_expiry === true || row.no_expiry === 1
    });
    batchesByReasonId.set(reasonId, batches);
  }
  const reasonsByItemId = new Map();
  for (const row of reasonRows) {
    const itemId = Number(row.inventory_count_item_id);
    const savedReasons = reasonsByItemId.get(itemId) || [];
    savedReasons.push({
      reasonId: Number(row.reason_id),
      reason: row.reason,
      quantity: Number(row.quantity || 0),
      adjustmentDirection: row.adjustment_direction || "decrease",
      remarks: row.remarks || "",
      stockBatches: batchesByReasonId.get(Number(row.reason_id)) || []
    });
    reasonsByItemId.set(itemId, savedReasons);
  }
  for (const item of items) {
    const savedReasons = reasonsByItemId.get(item.countItemId);
    if (savedReasons && savedReasons.length) {
      item.reasons = savedReasons;
      item.reason = savedReasons[0].reason;
      item.hasReliableReasonDetails = true;
    } else if (item.reason) {
      item.reasons = [{
        reason: item.reason,
        quantity: Math.abs(differenceForItem(item)) || 1,
        remarks: ""
      }];
    }
  }
  return items;
}

async function removeInventoryCountItem(number, itemIdentifier, user) {
  const countItemId = nullablePositiveInteger(itemIdentifier);
  if (!countItemId) throw httpError(400, "A valid inventory count item is required.");

  const connection = await pool.getConnection();
  try {
    await ensureInventoryCountTables();
    await ensureInventoryBatches();
    const existing = await getInventoryCount(number, user);
    await connection.beginTransaction();
    const [countRows] = await connection.execute(
      "SELECT id, status FROM inventory_counts WHERE id = ? FOR UPDATE",
      [existing.id]
    );
    const lockedCount = countRows[0];
    if (!lockedCount) throw httpError(404, "Inventory count was not found.");
    if (lockedCount.status !== "In Progress") {
      throw httpError(409, "Only in-progress inventory counts can be edited.");
    }

    const [itemRows] = await connection.execute(
      `SELECT id FROM inventory_count_items
       WHERE id = ? AND inventory_count_id = ?
       LIMIT 1 FOR UPDATE`,
      [countItemId, existing.id]
    );
    if (!itemRows.length) throw httpError(404, "This item was not found in the selected inventory count.");

    await connection.execute(
      `DELETE FROM inventory_count_item_reasons
       WHERE inventory_count_id = ? AND inventory_count_item_id = ?`,
      [existing.id, countItemId]
    );
    await connection.execute(
      "DELETE FROM inventory_count_items WHERE id = ? AND inventory_count_id = ?",
      [countItemId, existing.id]
    );
    await connection.commit();
    return {
      message: "Inventory count item removed.",
      inventoryCount: await getInventoryCount(existing.number, user)
    };
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

async function createInventoryCount(body, user) {
  const connection = await pool.getConnection();
  try {
    await ensureInventoryCountTables();
    await ensureInventoryBatches();
    const count = normalizeCount(body || {});
    await resolveMissingCountVariantIds(connection, count.items);
    validateUniqueInventoryCountItems(count.items);
    if (!count.storeId) throw httpError(400, "Branch is required.");
    if (!count.items.length) throw httpError(400, "Add at least one item.");
    if (isRestrictedUser(user) && !accessibleStoreIds(user).includes(count.storeId)) {
      throw httpError(403, "You do not have access to the selected branch.");
    }

    await connection.beginTransaction();
    const [storeRows] = await connection.execute(
      "SELECT id, name, address, city, province, postal_code, country FROM stores WHERE id = ? LIMIT 1",
      [count.storeId]
    );
    const store = storeRows[0];
    if (!store) throw httpError(400, "Selected branch was not found.");
    await refreshItemsFromCurrentInventory(connection, count.storeId, count.items, true, false);
    count.items.forEach(function (item) {
      item.expectedStock = liveStockForItem(item);
    });
    initializeDraftCountItems(count.items);

    const number = await nextCountNumber(connection);
    const createdBy = nullableText(user?.fullName || user?.full_name || user?.username) || "System";
    const storeAddress = [store.address, store.city, store.province, store.postal_code, store.country].filter(Boolean).join(", ");
    const [result] = await connection.execute(
      `INSERT INTO inventory_counts
       (count_number, store_id, store_name, store_address, count_type, status, notes, created_by)
       VALUES (?, ?, ?, ?, ?, 'In Progress', ?, ?)`,
      [number, store.id, store.name, storeAddress, count.type, count.notes, createdBy]
    );

    await replaceItems(connection, result.insertId, store.id, count.items);
    await connection.commit();
    return { message: "Inventory count saved.", inventoryCount: await getInventoryCount(number, user) };
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

async function updateInventoryCount(number, body, user) {
  const connection = await pool.getConnection();
  try {
    await ensureInventoryCountTables();
    await ensureInventoryBatches();
    const existing = await getInventoryCount(number, user);
    if (!Array.isArray(body && body.items)) throw httpError(400, "Count items are required.");
    const count = normalizeCount(body || {});
    await resolveMissingCountVariantIds(connection, count.items);
    validateUniqueInventoryCountItems(count.items);
    if (!count.storeId) throw httpError(400, "Branch is required.");
    if (isRestrictedUser(user) && !accessibleStoreIds(user).includes(count.storeId)) {
      throw httpError(403, "You do not have access to the selected branch.");
    }

    await connection.beginTransaction();
    const [lockedCounts] = await connection.execute(
      "SELECT id, store_id, status FROM inventory_counts WHERE id = ? FOR UPDATE",
      [existing.id]
    );
    const lockedCount = lockedCounts[0];
    if (!lockedCount) throw httpError(404, "Inventory count was not found.");
    if (lockedCount.status !== "In Progress") throw httpError(409, "Only in-progress inventory counts can be edited.");
    const [storeRows] = await connection.execute(
      "SELECT id, name, address, city, province, postal_code, country FROM stores WHERE id = ? LIMIT 1",
      [count.storeId]
    );
    const store = storeRows[0];
    if (!store) throw httpError(400, "Selected branch was not found.");
    const submittedLiveStock = new Map(count.items.map(function (item) {
      return [countItemKey(item), liveStockForItem(item)];
    }));
    await refreshItemsFromCurrentInventory(connection, count.storeId, count.items, true, false);
    assertLiveStockUnchanged(count.items, submittedLiveStock, function (item) {
      return "Live stock changed for " + item.name + " after it was loaded. Refresh the count and review the latest Live Stock before saving.";
    });
    const snapshots = await loadCountStockSnapshots(connection, existing.id, true);
    applyCountStockSnapshots(count.items, snapshots);
    validateInventoryCountReasons(count.items);
    const storeAddress = [store.address, store.city, store.province, store.postal_code, store.country].filter(Boolean).join(", ");
    await replaceItems(connection, existing.id, store.id, count.items);
    await connection.execute(
      `UPDATE inventory_counts
       SET store_id = ?, store_name = ?, store_address = ?, count_type = ?, notes = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [store.id, store.name, storeAddress, count.type, count.notes, existing.id]
    );
    await connection.commit();
    return { message: "Inventory count updated.", inventoryCount: await getInventoryCount(existing.number, user) };
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

async function completeInventoryCount(number, body, user) {
  const connection = await pool.getConnection();
  try {
    await ensureInventoryCountTables();
    await ensureInventoryBatches();
    const existing = await getInventoryCount(number, user);
    await connection.beginTransaction();
    const [countRows] = await connection.execute(
      "SELECT id, store_id, status FROM inventory_counts WHERE id = ? FOR UPDATE",
      [existing.id]
    );
    if (!countRows[0]) throw httpError(404, "Inventory count was not found.");
    if (countRows[0].status === "Completed") {
      throw httpError(409, "Completed inventory counts cannot be completed again.");
    }
    const [existingAdjustmentRows] = await connection.execute(
      "SELECT id FROM stock_adjustments WHERE reference = ? LIMIT 1",
      [existing.number]
    );
    if (existingAdjustmentRows.length) throw httpError(409, "Inventory count adjustments were already applied.");
    const storeId = Number(countRows[0].store_id);
    const savedRows = await loadCountItems(connection, existing.id);
    if (!savedRows.length) throw httpError(400, "Add at least one counted item before completing this count.");
    const items = savedRows.map(function (row) {
      try {
        const item = normalizeCountItem(row);
        if (!item) throw httpError(400, "Item " + row.name + " is no longer available to this inventory count.");
        return item;
      } catch (error) {
        if (error.status) throw error;
        throw httpError(400, (error.message || "Invalid adjustment") + " for " + row.name + ".");
      }
    });
    await resolveMissingCountVariantIds(connection, items);
    validateUniqueInventoryCountItems(items);
    validateInventoryCountCompletion(items);
    const validatedStockByItemId = new Map(items.map(function (item) {
      return [countItemKey(item), liveStockForItem(item)];
    }));
    await refreshItemsFromCurrentInventory(connection, storeId, items, true, true);
    assertLiveStockUnchanged(items, validatedStockByItemId, function (item) {
      return "Live stock changed for " + item.name + " since this count was last reviewed. Refresh the count and review the latest Live Stock before completing.";
    });
    validateInventoryCountCompletion(items);
    await replaceItems(connection, existing.id, storeId, items);
    await applyCompletedCountAdjustments(connection, Object.assign({}, existing, { storeId }), items, user);
    await connection.execute(
      "UPDATE inventory_counts SET status = 'Completed', completed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
      [existing.id]
    );
    await connection.commit();
    return { message: "Inventory count completed.", inventoryCount: await getInventoryCount(existing.number, user) };
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

async function replaceItems(connection, countId, storeId, items) {
  await connection.execute("DELETE FROM inventory_count_items WHERE inventory_count_id = ?", [countId]);
  for (const item of items) {
    const projectedStock = item.reasons && item.reasons.length
      ? calculateProjectedStock(liveStockForItem(item), item.reasons)
      : item.counted;
    if (item.reasons && item.reasons.length) {
      item.reasons.forEach(function (entry) {
        entry.adjustmentDirection = adjustmentDirectionForReason(item, entry);
      });
    }
    const discrepancy = differenceForItem(item);
    const costDifference = moneyNumber(discrepancy * Number(item.unitCost || 0));
    const [result] = await connection.execute(
      `INSERT INTO inventory_count_items
       (inventory_count_id, product_id, variant_id, item_name, sku, category, expected_stock, validated_stock,
        counted_stock, is_counted, expiration_date, no_expiry, reason, unit_cost, discrepancy_quantity, cost_difference)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        countId,
        item.productId,
        item.variantId,
        item.name,
        item.sku,
        item.category,
        item.expectedStock,
        liveStockForItem(item),
        item.counted,
        item.isCounted ? 1 : 0,
        item.expirationDate,
        item.noExpiryDate ? 1 : 0,
        item.reason || "",
        item.unitCost,
        discrepancy,
        costDifference
      ]
    );
    for (const reason of item.reasons || []) {
      const [reasonResult] = await connection.execute(
        `INSERT INTO inventory_count_item_reasons
         (inventory_count_id, inventory_count_item_id, store_id, product_id, reason, quantity, adjustment_direction, remarks)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [countId, result.insertId, storeId, item.productId, reason.reason === "Loss/Missing" ? "Loss" : reason.reason, reason.quantity,
          reason.adjustmentDirection || "decrease", reason.remarks || null]
      );
      for (const batch of reason.stockBatches || []) {
        await connection.execute(
          `INSERT INTO inventory_count_item_reason_batches
           (inventory_count_item_reason_id, quantity, expiration_date, no_expiry)
           VALUES (?, ?, ?, ?)`,
          [reasonResult.insertId, batch.quantity, batch.expirationDate, batch.noExpiryDate ? 1 : 0]
        );
      }
    }
  }
}

function resolveUnitCost(item, product) {
  return getEffectiveItemCost({
    submittedCost: item.unitCost,
    branchCost: product.store_unit_cost,
    productManualCost: product.default_purchase_cost,
    supplierCost: product.store_supplier_cost ?? product.cost
  });
}

async function applyCompletedCountAdjustments(connection, existing, items, user) {
  const employeeId = nullablePositiveInteger(user?.id);
  const employeeName = nullableText(user?.fullName || user?.full_name || user?.username) || "System";
  const storeId = nullablePositiveInteger(existing.storeId || existing.store_id);
  const storeName = nullableText(existing.store || existing.storeName || existing.store_name);

  for (const item of items) {
    const counted = stockNumber(item.counted);
    const [productRows] = await connection.execute(
      `SELECT products.id, products.name, products.in_stock, products.cost, products.default_purchase_cost,
              product_store_inventory.default_purchase_cost AS store_unit_cost,
              product_store_inventory.supplier_cost AS store_supplier_cost
       FROM products
       LEFT JOIN product_store_inventory
         ON product_store_inventory.product_id = products.id
        AND product_store_inventory.store_id = ?
       WHERE products.id = ?
       FOR UPDATE`,
      [storeId || 0, item.productId]
    );
    const product = productRows[0];
    if (!product) continue;

    const storeStock = storeId
      ? (item.variantId
        ? await lockVariantStock(connection, product, item.variantId, storeId)
        : await lockStoreStock(connection, product, storeId, false))
      : null;
    if (item.variantId && !storeStock) throw httpError(400, "Selected variant is no longer available.");
    const recordedStock = storeStock ? stockNumber(storeStock.inStock) : stockNumber(product.in_stock);
    const currentStock = storeId
      ? (await getCountableStock(connection, item.productId, storeId, item.variantId, recordedStock)).sellableStock
      : recordedStock;
    if (currentStock !== liveStockForItem(item)) {
      throw httpError(409, "Live stock changed for " + item.name + " while this count was being completed. Review the count and try again.");
    }
    const stockMovement = signedStockNumber(counted - currentStock);
    const itemReason = nullableText(item.reason);
    const reason = "Inventory Count";
    const unitCost = resolveUnitCost(item, product);
    item.unitCost = unitCost;
    item.discrepancy = differenceForItem(item);
    item.costDifference = moneyNumber(item.discrepancy * unitCost);

    await connection.execute(
      `UPDATE inventory_count_items
       SET counted_stock = ?, unit_cost = ?, discrepancy_quantity = ?,
           cost_difference = ?, reason = ?, updated_at = CURRENT_TIMESTAMP
       WHERE inventory_count_id = ? AND product_id = ? AND variant_id <=> ?`,
      [
        counted,
        unitCost,
        item.discrepancy,
        item.costDifference,
        stockMovement ? itemReason : "",
        existing.id,
        item.productId,
        item.variantId
      ]
    );

    if (!item.isCounted || !stockMovement) continue;

    if (counted < 0) {
      throw httpError(400, "Final stock cannot be negative for " + (item.name || product.name) + ".");
    }

    if (storeId) {
      await setCountableStock(connection, product, storeId, counted, {
        variantId: item.variantId,
        unitCost,
        expirationDate: item.expirationDate,
        reasons: item.reasons,
        sourceType: "stock_adjustment",
        sourceReference: existing.number
      });
    } else {
      await connection.execute(
        "UPDATE products SET in_stock = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
        [counted, item.productId]
      );
    }

    await connection.execute(
      `INSERT INTO stock_adjustments
       (reference, product_id, variant_id, item_name, store_id, store_name, employee_id, employee_name, created_by,
        reason, quantity_adjustment, stock_before, stock_after, cost, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        existing.number,
        item.productId,
        item.variantId,
        item.name || product.name,
        storeId,
        storeName,
        employeeId,
        employeeName,
        employeeName,
        reason,
        stockMovement,
        currentStock,
        counted,
        unitCost,
        countAdjustmentNotes(item)
      ]
    );

    await connection.execute(
      `INSERT INTO inventory_history
       (product_id, variant_id, item_name, store_id, store_name, employee_id, employee_name, created_by, reason, notes, stock_before, adjustment, stock_after, unit_cost, reference)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        item.productId,
        item.variantId,
        item.name || product.name,
        storeId,
        storeName,
        employeeId,
        employeeName,
        employeeName,
        reason,
        countAdjustmentNotes(item),
        currentStock,
        stockMovement,
        counted,
        unitCost,
        existing.number
      ]
    );
  }
}

function countAdjustmentNotes(item) {
  const parts = [];
  const discrepancy = differenceForItem(item);
  const costDifference = moneyNumber(discrepancy * Number(item.unitCost || 0));
  (item.reasons || []).forEach(function (entry) {
    const reason = nullableText(entry.reason);
    const remarks = nullableText(entry.remarks);
    if (reason) parts.push(reason + ": " + entry.quantity);
    if (remarks) parts.push(remarks);
  });
  parts.push("Original system stock snapshot: " + stockNumber(item.expectedStock));
  parts.push("Live stock: " + liveStockForItem(item));
  parts.push("Adjustment stock: " + stockNumber(item.counted));
  if (requiresExpirationDate(item)) {
    parts.push("Expiration date: " + (item.expirationDate || "none"));
  }
  parts.push("Stock change: " + discrepancy);
  parts.push("Stock value change: PHP " + costDifference.toFixed(2));
  return parts.join(". ");
}

module.exports = {
  calculateProjectedStock,
  completeInventoryCount,
  validateInventoryCountCompletion,
  applyCountStockSnapshots,
  assertLiveStockUnchanged,
  createInventoryCount,
  differenceForItem,
  reasonMovementForItem,
  adjustmentDirectionForReason,
  getInventoryCount,
  listInventoryCounts,
  normalizeCountItem,
  resolveMissingCountVariantIds,
  removeInventoryCountItem,
  summarizeInventoryCountItems,
  updateInventoryCount,
  validateUniqueInventoryCountItems,
  validateInventoryCountReasons
};
