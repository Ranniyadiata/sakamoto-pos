const { randomBytes } = require("node:crypto");
const pool = require("../config/database");
const { ensureManualPurchaseTables, ensureManualPurchaseListTables, ensureInventoryHistoryTable, ensureStockAdjustmentsTable } = require("./databaseSchemaService");
const {
  lockStoreStock,
  lockVariantStock,
  setStoreSellingPrice,
  setStoreStock,
  setVariantStoreStock,
  setStoreUnitCost
} = require("./productStockService");
const { ensureInventoryBatches, recordInventoryBatch } = require("./inventoryBatchService");
const { nullableDate, nullableNumber, nullablePositiveInteger, nullableText } = require("../utils/dataHelpers");
const { httpError } = require("../utils/httpError");
const { accessibleStoreIds, hasAllBranchAccess, noStoreAccess } = require("../utils/storeAccess");
const { assertActiveBranch } = require("../utils/branchStatus");
const { queueNotification, syncLowStockNotifications } = require("./notificationService");

function isBranchRestrictedUser(user) {
  return !hasAllBranchAccess(user);
}

function localDateString() {
  const now = new Date();
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0")
  ].join("-");
}

function normalizeOptionalVariantId(value) {
  if (value === undefined || value === null || value === "") return null;
  const variantId = nullablePositiveInteger(value);
  if (!variantId) throw httpError(400, "Select a valid product variant.");
  return variantId;
}

function normalizeManualPurchaseItem(item) {
  const productId = nullablePositiveInteger(item.productId || item.product_id);
  const variantId = normalizeOptionalVariantId(item.variantId ?? item.variant_id);
  const quantity = nullableNumber(item.quantity);
  const unitCost = nullableNumber(item.unitCost ?? item.unit_cost);
  const rawSellingPrice = item.sellingPrice ?? item.selling_price;
  const sellingPrice = rawSellingPrice === undefined || rawSellingPrice === null || rawSellingPrice === ""
    ? null
    : nullableNumber(rawSellingPrice);
  const expirationDate = item.expirationDate || item.expiration_date
    ? nullableDate(item.expirationDate || item.expiration_date)
    : null;
  if (!productId) throw httpError(400, "Select a valid product for every purchase line.");
  if (quantity === null || quantity <= 0 || quantity > 999999999.999) {
    throw httpError(400, "Purchase quantity must be greater than zero.");
  }
  if (unitCost === null || unitCost < 0 || unitCost > 99999999.99) {
    throw httpError(400, "Enter a valid unit cost for every purchase line.");
  }
  if (rawSellingPrice !== undefined && rawSellingPrice !== null && rawSellingPrice !== "" &&
    (sellingPrice === null || sellingPrice < 0 || sellingPrice > 99999999.99)) {
    throw httpError(400, "Enter a valid selling price for every purchase line.");
  }
  if ((item.expirationDate || item.expiration_date) && !expirationDate) {
    throw httpError(400, "Enter a valid batch expiration date.");
  }
  const rawBatches = Array.isArray(item.batches) ? item.batches : [{
    quantity,
    unitCost,
    expirationDate,
    stockCondition: item.stockCondition || "sellable"
  }];
  if (!rawBatches.length) throw httpError(400, "Enter at least one purchased batch.");
  const batches = rawBatches.map(function (batch) {
    if (!batch || typeof batch !== "object") throw httpError(400, "Enter valid batch details.");
    const batchQuantity = nullableNumber(batch.quantity);
    const batchUnitCost = nullableNumber(batch.unitCost ?? batch.unit_cost);
    const rawExpirationDate = batch.expirationDate || batch.expiration_date;
    const batchExpirationDate = rawExpirationDate ? nullableDate(rawExpirationDate) : null;
    const stockCondition = String(batch.stockCondition || "sellable").trim().toLowerCase();
    if (batchQuantity === null || batchQuantity <= 0 || batchQuantity > 999999999.999) {
      throw httpError(400, "Batch quantity must be greater than zero.");
    }
    if (batchUnitCost === null || batchUnitCost < 0 || batchUnitCost > 99999999.99) {
      throw httpError(400, "Enter a valid actual unit cost for every batch.");
    }
    if (rawExpirationDate && !batchExpirationDate) {
      throw httpError(400, "Enter a valid batch expiration date.");
    }
    if (!["sellable", "damaged", "expired"].includes(stockCondition)) {
      throw httpError(400, "Select a valid item condition for every batch.");
    }
    if (stockCondition === "expired" && (!batchExpirationDate || batchExpirationDate >= localDateString())) {
      throw httpError(400, "Enter an expiration date before today for expired items.");
    }
    return {
      quantity: batchQuantity,
      unitCost: batchUnitCost,
      expirationDate: batchExpirationDate,
      stockCondition
    };
  });
  const batchQuantity = batches.reduce(function (sum, batch) { return sum + batch.quantity; }, 0);
  if (Math.abs(batchQuantity - quantity) > 0.001) {
    throw httpError(400, "The batch quantities must equal the purchased quantity.");
  }
  const batchCost = batches.reduce(function (sum, batch) { return sum + batch.quantity * batch.unitCost; }, 0);
  const weightedUnitCost = Math.round(batchCost / batchQuantity * 100) / 100;
  if (Math.abs(weightedUnitCost - unitCost) > 0.01) {
    throw httpError(400, "The item cost must match the weighted batch cost.");
  }
  return {
    productId,
    variantId,
    quantity: batchQuantity,
    unitCost: weightedUnitCost,
    sellingPrice,
    expirationDate: batches.length === 1 ? batches[0].expirationDate : null,
    batches
  };
}

function dateOnly(value) {
  if (!value) return null;
  if (value instanceof Date) {
    return [
      value.getFullYear(),
      String(value.getMonth() + 1).padStart(2, "0"),
      String(value.getDate()).padStart(2, "0")
    ].join("-");
  }
  return String(value).slice(0, 10);
}

async function getManualPurchaseReceiptDraft(id, user) {
  await ensureManualPurchaseTables();
  await ensureManualPurchaseListTables();
  const purchaseListId = nullablePositiveInteger(id);
  if (!purchaseListId) throw httpError(400, "A valid purchase list is required.");
  const [listRows] = await pool.execute(
    "SELECT id, store_id, status FROM manual_purchases WHERE id = ?",
    [purchaseListId]
  );
  const list = listRows[0];
  if (!list || !["planned", "partially_purchased", "purchased"].includes(list.status)) {
    throw httpError(404, "The planned purchase list was not found.");
  }
  const storeId = Number(list.store_id);
  if (isBranchRestrictedUser(user) && !accessibleStoreIds(user).includes(storeId)) {
    throw httpError(403, "Unauthorized access");
  }
  const [rows] = await pool.execute(
    `SELECT product_id, variant_id, quantity, expiration_date, unit_cost, selling_price, stock_condition
     FROM manual_purchase_receipt_drafts
     WHERE purchase_list_id = ?
     ORDER BY product_id, variant_id, batch_index`,
    [purchaseListId]
  );
  const draftsByItem = new Map();
  rows.forEach(function (row) {
    const productId = Number(row.product_id);
    const variantId = row.variant_id === null || row.variant_id === undefined ? null : Number(row.variant_id);
    const key = itemIdentityKey(productId, variantId);
    if (!draftsByItem.has(key)) {
      draftsByItem.set(key, {
        productId,
        variantId,
        sellingPrice: Number(row.selling_price),
        batches: []
      });
    }
    draftsByItem.get(key).batches.push({
      quantity: Number(row.quantity),
      expirationDate: dateOnly(row.expiration_date) || "",
      unitCost: Number(row.unit_cost),
      stockCondition: row.stock_condition || "sellable"
    });
  });
  return { items: Array.from(draftsByItem.values()) };
}

function itemIdentityKey(productId, variantId) {
  return String(productId) + "::" + (variantId === null || variantId === undefined ? "product" : String(variantId));
}

async function saveManualPurchaseReceiptDraft(id, productIdValue, body, user) {
  await ensureManualPurchaseTables();
  await ensureManualPurchaseListTables();
  const purchaseListId = nullablePositiveInteger(id);
  const productId = nullablePositiveInteger(productIdValue);
  const variantId = normalizeOptionalVariantId(body && (body.variantId ?? body.variant_id));
  if (!purchaseListId) throw httpError(400, "A valid purchase list is required.");
  if (!productId) throw httpError(400, "A valid product is required.");
  const rawBatches = Array.isArray(body && body.batches) ? body.batches : [];
  if (!rawBatches.length) throw httpError(400, "Enter at least one batch quantity.");
  const draftQuantity = rawBatches.reduce(function (sum, batch) {
    return sum + Number(batch && batch.quantity);
  }, 0);
  const draftAmount = rawBatches.reduce(function (sum, batch) {
    return sum + Number(batch && batch.quantity) * Number(batch && (batch.unitCost ?? batch.unit_cost));
  }, 0);
  const draftUnitCost = draftAmount / draftQuantity;
  const normalized = normalizeManualPurchaseItem({
    productId,
    variantId,
    quantity: draftQuantity,
    unitCost: draftUnitCost,
    sellingPrice: body && (body.sellingPrice ?? body.selling_price),
    batches: rawBatches
  });
  if (normalized.sellingPrice === null) {
    throw httpError(400, "Enter a valid selling price for this item.");
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [listRows] = await connection.execute(
      "SELECT id, store_id, status, actual_purchase_id FROM manual_purchases WHERE id = ? FOR UPDATE",
      [purchaseListId]
    );
    const list = listRows[0];
    if (!list || !["planned", "partially_purchased", "purchased"].includes(list.status)) {
      throw httpError(404, "The planned purchase list was not found.");
    }
    if (isBranchRestrictedUser(user) && !accessibleStoreIds(user).includes(Number(list.store_id))) {
      throw httpError(403, "Unauthorized access");
    }
    const [plannedRows] = await connection.execute(
      `SELECT items.quantity,
              COALESCE((
                SELECT SUM(actual_items.quantity)
                FROM manual_purchases AS actual
                JOIN manual_purchase_items AS actual_items ON actual_items.manual_purchase_id = actual.id
                WHERE (actual.purchase_list_id = ? OR actual.id = ?)
                  AND actual.status = 'completed'
                  AND actual_items.product_id = items.product_id
                  AND (actual_items.variant_id <=> items.variant_id)
              ), 0) AS purchased_quantity
       FROM manual_purchase_items AS items
       WHERE items.manual_purchase_id = ? AND items.product_id = ?
         AND (items.variant_id <=> ?)
       LIMIT 1 FOR UPDATE`,
      [purchaseListId, Number(list.actual_purchase_id || 0), purchaseListId, productId, variantId]
    );
    const plannedItem = plannedRows[0];
    if (!plannedItem) throw httpError(404, "The product and variant are not part of this purchase list.");
    const remainingQuantity = Math.max(0,
      Number(plannedItem.quantity) - Number(plannedItem.purchased_quantity || 0));
    if (remainingQuantity <= 0) throw httpError(409, "This product has no remaining planned quantity.");
    if (normalized.quantity > remainingQuantity + 0.0001) {
      throw httpError(400, "Batch quantity exceeds the remaining planned quantity of " + remainingQuantity + ".");
    }
    await connection.execute(
      "DELETE FROM manual_purchase_receipt_drafts WHERE purchase_list_id = ? AND product_id = ? AND (variant_id <=> ?)",
      [purchaseListId, productId, variantId]
    );
    for (const [batchIndex, batch] of normalized.batches.entries()) {
      await connection.execute(
        `INSERT INTO manual_purchase_receipt_drafts
         (purchase_list_id, product_id, variant_id, batch_index, quantity, expiration_date, unit_cost, selling_price, stock_condition)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          purchaseListId,
          productId,
          variantId,
          batchIndex,
          batch.quantity,
          batch.expirationDate,
          batch.unitCost,
          normalized.sellingPrice,
          batch.stockCondition
        ]
      );
    }
    await connection.commit();
    return {
      productId,
      variantId,
      sellingPrice: normalized.sellingPrice,
      batches: normalized.batches,
      message: "Manual purchase batches saved as a draft."
    };
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

async function createManualPurchase(input, user) {
  const rawPurchaseListId = input.purchaseListId ?? input.purchase_list_id;
  const purchaseListId = nullablePositiveInteger(rawPurchaseListId);
  if (rawPurchaseListId !== undefined && rawPurchaseListId !== null && rawPurchaseListId !== "" && !purchaseListId) {
    throw httpError(400, "A valid planned purchase list is required.");
  }
  await ensureManualPurchaseTables();
  await ensureManualPurchaseListTables();
  await ensureInventoryBatches();
  await ensureInventoryHistoryTable();
  await ensureStockAdjustmentsTable();

  const storeId = nullablePositiveInteger(input.storeId || input.store_id);
  const merchantName = nullableText(input.merchantName || input.merchant_name);
  const purchaseDate = nullableDate(input.purchaseDate || input.purchase_date);
  const receiptReference = nullableText(input.receiptReference || input.receipt_reference);
  const notes = nullableText(input.notes);
  const items = Array.isArray(input.items) ? input.items.map(normalizeManualPurchaseItem) : [];
  if (!storeId) throw httpError(400, "Select a branch.");
  if (!merchantName) throw httpError(400, "Enter the grocery or merchant name.");
  if (!purchaseDate) throw httpError(400, "Enter a valid purchase date.");
  if (!items.length) throw httpError(400, "Add at least one purchased item.");
  if (isBranchRestrictedUser(user) && !accessibleStoreIds(user).includes(storeId)) {
    throw httpError(403, "Unauthorized access");
  }

  const connection = await pool.getConnection();
  let plannedQuantitiesByItem = null;
  let alreadyPurchasedByItem = new Map();
  try {
    await connection.beginTransaction();
    const store = await assertActiveBranch(storeId, { connection });
    if (purchaseListId) {
      const [listRows] = await connection.execute(
        `SELECT id, store_id, status FROM manual_purchases WHERE id = ? FOR UPDATE`,
        [purchaseListId]
      );
      const list = listRows[0];
      if (!list) throw httpError(404, "The planned purchase list was not found.");
      if (Number(list.store_id) !== storeId) throw httpError(400, "The actual purchase branch must match the planned list branch.");
      if (!["planned", "partially_purchased", "purchased"].includes(list.status)) {
        throw httpError(409, "This purchase list has already been completed or cancelled.");
      }
      const [plannedRows] = await connection.execute(
        "SELECT product_id, variant_id, quantity FROM manual_purchase_items WHERE manual_purchase_id = ?",
        [purchaseListId]
      );
      const plannedItemKeys = new Set(plannedRows.map(function (row) {
        return itemIdentityKey(
          Number(row.product_id),
          row.variant_id === null || row.variant_id === undefined ? null : Number(row.variant_id)
        );
      }));
      plannedQuantitiesByItem = new Map(plannedRows.map(function (row) {
        return [
          itemIdentityKey(
            Number(row.product_id),
            row.variant_id === null || row.variant_id === undefined ? null : Number(row.variant_id)
          ),
          Number(row.quantity || 0)
        ];
      }));
      if (items.some(function (item) {
        return !plannedItemKeys.has(itemIdentityKey(item.productId, item.variantId));
      })) {
        throw httpError(400, "The actual purchase contains a product or variant that is not in the planned purchase list.");
      }
      const [previousActualRows] = await connection.execute(
        `SELECT actual_items.product_id, actual_items.variant_id, actual_items.quantity
         FROM manual_purchases AS actual
         JOIN manual_purchase_items AS actual_items ON actual_items.manual_purchase_id = actual.id
         WHERE actual.purchase_list_id = ? OR actual.id = ?`,
        [purchaseListId, Number(list.actual_purchase_id || 0)]
      );
      alreadyPurchasedByItem = previousActualRows.reduce(function (totals, row) {
        const key = itemIdentityKey(
          Number(row.product_id),
          row.variant_id === null || row.variant_id === undefined ? null : Number(row.variant_id)
        );
        totals.set(key, (totals.get(key) || 0) + Number(row.quantity || 0));
        return totals;
      }, new Map());
      const hasRemainingPlannedQuantity = Array.from(plannedQuantitiesByItem).some(function ([key, plannedQuantity]) {
        return (alreadyPurchasedByItem.get(key) || 0) + 0.0001 < plannedQuantity;
      });
      if (list.status === "purchased" && !hasRemainingPlannedQuantity) {
        throw httpError(409, "This purchase list has already been completed.");
      }
      if (list.status === "purchased" && hasRemainingPlannedQuantity) {
        await connection.execute(
          "UPDATE manual_purchases SET status = 'partially_purchased' WHERE id = ? AND status = 'purchased'",
          [purchaseListId]
        );
      }
    }
    const employeeId = nullablePositiveInteger(user && user.id);
    const employeeName = nullableText(user && (user.fullName || user.full_name || user.username)) || "System";
    const purchaseTotal = items.reduce(function (sum, item) {
      return sum + item.quantity * item.unitCost;
    }, 0);
    const [purchaseResult] = await connection.execute(
      `INSERT INTO manual_purchases
         (purchase_number, store_id, store_name, purchase_date, merchant_name, receipt_reference,
          notes, subtotal, created_by_user_id, created_by_name, status, purchase_list_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?)`,
      ["MP-PENDING-" + randomBytes(8).toString("hex"), storeId, store.name, purchaseDate, merchantName, receiptReference, notes, purchaseTotal, employeeId, employeeName, purchaseListId]
    );
    const purchaseId = Number(purchaseResult.insertId);
    const purchaseNumber = "MP-" + String(purchaseDate).replace(/-/g, "") + "-" + String(purchaseId).padStart(6, "0");
    await connection.execute("UPDATE manual_purchases SET purchase_number = ? WHERE id = ?", [purchaseNumber, purchaseId]);

    const savedItems = [];
    for (const item of items) {
      const [productRows] = await connection.execute(
        `SELECT id, name, in_stock, cost, default_purchase_cost, expiration_date, has_variants
         FROM products WHERE id = ? FOR UPDATE`,
        [item.productId]
      );
      const product = productRows[0];
      if (!product) throw httpError(404, "A selected product was not found.");
      if (!purchaseListId && Number(product.has_variants) === 1 && !item.variantId) {
        throw httpError(400, "Select a variant for " + product.name + ".");
      }
      if (product.expiration_date && item.batches.some(function (batch) { return !batch.expirationDate; })) {
        throw httpError(400, "Enter the printed expiry date for " + product.name + " before adding this batch.");
      }
      const variantStock = item.variantId
        ? await lockVariantStock(connection, product, item.variantId, storeId)
        : null;
      if (item.variantId && !variantStock) {
        throw httpError(400, "The selected variant is not registered at this branch.");
      }
      const storeStock = variantStock || await lockStoreStock(connection, product, storeId, false);
      const stockBefore = Number(storeStock.inStock || 0);
      const batchIds = [];
      for (const batch of item.batches) {
        batchIds.push(await recordInventoryBatch(connection, {
          productId: item.productId,
          variantId: item.variantId,
          storeId,
          quantity: batch.quantity,
          unitCost: batch.unitCost,
          expirationDate: batch.expirationDate,
          stockCondition: batch.stockCondition,
          sourceType: "manual_purchase",
          sourceReference: purchaseNumber,
          receivedAt: purchaseDate
        }));
      }
      const receivedQuantity = item.quantity;
      const stockAfter = Number((stockBefore + receivedQuantity).toFixed(3));
      await setStoreUnitCost(connection, item.productId, storeId, item.unitCost);
      if (item.variantId && item.sellingPrice !== null) {
        await connection.execute(
          "UPDATE product_variants SET selling_price = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND product_id = ?",
          [item.sellingPrice, item.variantId, item.productId]
        );
      } else if (item.sellingPrice !== null) {
        await setStoreSellingPrice(connection, item.productId, storeId, item.sellingPrice);
      }
      if (item.variantId) {
        await setVariantStoreStock(connection, product, item.variantId, storeId, stockAfter, { skipBatchSync: true });
      } else {
        await setStoreStock(connection, product, storeId, stockAfter, false, { skipBatchSync: true });
      }

      await connection.execute(
        `INSERT INTO manual_purchase_items
           (manual_purchase_id, product_id, variant_id, item_name, quantity, unit_cost, selling_price, line_total, expiration_date, inventory_batch_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [purchaseId, item.productId, item.variantId, product.name, item.quantity, item.unitCost, item.sellingPrice, item.quantity * item.unitCost, item.expirationDate, batchIds.length === 1 ? batchIds[0] : null]
      );
      await connection.execute(
        `INSERT INTO stock_adjustments
           (reference, product_id, variant_id, item_name, store_id, store_name, employee_id, employee_name, created_by,
            reason, quantity_adjustment, stock_before, stock_after, cost, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Receive Items', ?, ?, ?, ?, ?)`,
        [
          purchaseNumber, item.productId, item.variantId, product.name, storeId, store.name, employeeId,
          employeeName, employeeName, receivedQuantity, stockBefore, stockAfter, item.unitCost,
          "Manual purchase from " + merchantName +
            (item.batches.some(function (batch) { return batch.stockCondition !== "sellable"; }) ? " (damaged/expired quantities are physically received but excluded from sellable stock)" : "") +
            (receiptReference ? " (Receipt: " + receiptReference + ")" : "")
        ]
      );
      await connection.execute(
        `INSERT INTO inventory_history
           (product_id, variant_id, item_name, store_id, store_name, employee_id, employee_name, created_by,
            reason, notes, stock_before, adjustment, stock_after, unit_cost, reference)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Receive Items', ?, ?, ?, ?, ?, ?)`,
        [
          item.productId, item.variantId, product.name, storeId, store.name, employeeId, employeeName, employeeName,
          "Manual purchase from " + merchantName, stockBefore, receivedQuantity, stockAfter, item.unitCost, purchaseNumber
        ]
      );
      savedItems.push({
        productId: item.productId,
        variantId: item.variantId,
        variantName: variantStock ? variantStock.variantName : null,
        productName: product.name,
        quantity: item.quantity,
        unitCost: item.unitCost,
        sellingPrice: item.sellingPrice,
        expirationDate: item.expirationDate,
        batchId: batchIds.length === 1 ? batchIds[0] : null,
        batches: item.batches
      });
    }

    if (purchaseListId) {
      const purchasedQuantitiesByItem = new Map(alreadyPurchasedByItem);
      items.forEach(function (item) {
        const key = itemIdentityKey(item.productId, item.variantId);
        purchasedQuantitiesByItem.set(key, (purchasedQuantitiesByItem.get(key) || 0) + item.quantity);
      });
      const allPlannedItemsPurchased = Array.from(plannedQuantitiesByItem).every(function ([key, plannedQuantity]) {
        return (purchasedQuantitiesByItem.get(key) || 0) >= plannedQuantity;
      });
      await connection.execute(
        `UPDATE manual_purchases
         SET status = ?, actual_purchase_id = ?
         WHERE id = ? AND status IN ('planned', 'partially_purchased')`,
        [allPlannedItemsPurchased ? "purchased" : "partially_purchased", purchaseId, purchaseListId]
      );
      for (const item of items) {
        await connection.execute(
          "DELETE FROM manual_purchase_receipt_drafts WHERE purchase_list_id = ? AND product_id = ? AND (variant_id <=> ?)",
          [purchaseListId, item.productId, item.variantId]
        );
      }
    }

    await connection.commit();
    queueNotification(async function () {
      await syncLowStockNotifications();
    });
    return {
      message: "Manual purchase recorded and stock updated.",
      id: purchaseId,
      purchaseNumber,
      storeId,
      storeName: store.name,
      merchantName,
      purchaseDate,
      receiptReference,
      subtotal: purchaseTotal,
      items: savedItems
    };
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

async function listManualPurchases(user) {
  await ensureManualPurchaseTables();
  await ensureManualPurchaseListTables();
  if (user && noStoreAccess(user)) return [];
  const storeIds = user ? accessibleStoreIds(user) : [];
  const filters = [];
  const params = [];
  if (storeIds.length) {
    filters.push("manual_purchases.store_id IN (?)");
    params.push(storeIds);
  }
  const where = filters.length ? "WHERE " + filters.join(" AND ") : "";
  const [purchases] = await pool.query(
    `SELECT manual_purchases.*,
            COALESCE(
              manual_purchases.purchase_list_id,
              (
                SELECT plans.id
                FROM manual_purchases AS plans
                WHERE plans.actual_purchase_id = manual_purchases.id
                  AND plans.status IN ('planned', 'partially_purchased', 'purchased', 'cancelled')
                LIMIT 1
              ),
              manual_purchases.id
            ) AS details_list_id,
            COUNT(manual_purchase_items.id) AS item_count,
            COALESCE(SUM(manual_purchase_items.quantity), 0) AS total_quantity
     FROM manual_purchases
     LEFT JOIN manual_purchase_items ON manual_purchase_items.manual_purchase_id = manual_purchases.id
     ${where ? where + " AND " : "WHERE "}manual_purchases.status = 'completed'
     GROUP BY manual_purchases.id
     ORDER BY manual_purchases.purchase_date DESC, manual_purchases.id DESC`,
    params
  );
  if (!purchases.length) return [];
  const ids = purchases.map(function (purchase) { return Number(purchase.id); });
  const [items] = await pool.query(
    `SELECT manual_purchase_items.manual_purchase_id, manual_purchase_items.product_id,
            manual_purchase_items.variant_id, product_variants.variant_name,
            manual_purchase_items.item_name, manual_purchase_items.quantity,
            manual_purchase_items.unit_cost, manual_purchase_items.selling_price,
            manual_purchase_items.line_total, manual_purchase_items.expiration_date,
            manual_purchase_items.inventory_batch_id
     FROM manual_purchase_items
     LEFT JOIN product_variants ON product_variants.id = manual_purchase_items.variant_id
     WHERE manual_purchase_items.manual_purchase_id IN (?)
     ORDER BY manual_purchase_items.id ASC`,
    [ids]
  );
  const itemsByPurchase = new Map();
  items.forEach(function (item) {
    const purchaseId = Number(item.manual_purchase_id);
    if (!itemsByPurchase.has(purchaseId)) itemsByPurchase.set(purchaseId, []);
    itemsByPurchase.get(purchaseId).push({
      productId: Number(item.product_id),
      variantId: item.variant_id === null || item.variant_id === undefined ? null : Number(item.variant_id),
      variantName: item.variant_name || null,
      productName: item.item_name,
      quantity: Number(item.quantity),
      unitCost: Number(item.unit_cost),
      sellingPrice: item.selling_price === null ? null : Number(item.selling_price),
      lineTotal: Number(item.line_total),
      expirationDate: dateOnly(item.expiration_date),
      batchId: item.inventory_batch_id === null ? null : Number(item.inventory_batch_id)
    });
  });
  const [batchConditionRows] = await pool.query(
    `SELECT actual.id AS manual_purchase_id,
            COALESCE(SUM(CASE WHEN batches.stock_condition = 'damaged' THEN batches.quantity_received ELSE 0 END), 0) AS damaged_quantity,
            COALESCE(SUM(CASE WHEN batches.stock_condition = 'expired' THEN batches.quantity_received ELSE 0 END), 0) AS expired_quantity
     FROM manual_purchases AS actual
     JOIN manual_purchase_items AS actual_items ON actual_items.manual_purchase_id = actual.id
     JOIN inventory_batches AS batches
       ON batches.product_id = actual_items.product_id
      AND batches.store_id = actual.store_id
      AND (batches.variant_id <=> actual_items.variant_id)
      AND (
        (actual_items.inventory_batch_id IS NOT NULL AND batches.id = actual_items.inventory_batch_id)
        OR (
          actual_items.inventory_batch_id IS NULL
          AND batches.source_type = 'manual_purchase'
          AND batches.source_reference = actual.purchase_number
        )
      )
     WHERE actual.id IN (?)
     GROUP BY actual.id`,
    [ids]
  );
  const batchConditionsByPurchaseId = new Map(batchConditionRows.map(function (row) {
    return [Number(row.manual_purchase_id), {
      damagedQuantity: Number(row.damaged_quantity || 0),
      expiredQuantity: Number(row.expired_quantity || 0)
    }];
  }));
  return purchases.map(function (purchase) {
    const batchConditions = batchConditionsByPurchaseId.get(Number(purchase.id)) || {
      damagedQuantity: 0,
      expiredQuantity: 0
    };
    return {
      id: Number(purchase.id),
      listId: Number(purchase.details_list_id),
      purchaseNumber: purchase.purchase_number,
      status: purchase.status,
      damagedQuantity: batchConditions.damagedQuantity,
      expiredQuantity: batchConditions.expiredQuantity,
      storeId: Number(purchase.store_id),
      storeName: purchase.store_name,
      purchaseDate: dateOnly(purchase.purchase_date),
      merchantName: purchase.merchant_name,
      receiptReference: purchase.receipt_reference,
      notes: purchase.notes,
      subtotal: Number(purchase.subtotal),
      itemCount: Number(purchase.item_count),
      totalQuantity: Number(purchase.total_quantity),
      createdBy: purchase.created_by_name,
      createdAt: purchase.created_at,
      items: itemsByPurchase.get(Number(purchase.id)) || []
    };
  });
}

module.exports = {
  createManualPurchase,
  getManualPurchaseReceiptDraft,
  listManualPurchases,
  saveManualPurchaseReceiptDraft,
  normalizeManualPurchaseItem
};
