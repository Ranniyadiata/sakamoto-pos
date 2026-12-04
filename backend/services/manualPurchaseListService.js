const { randomBytes } = require("node:crypto");
const PDFDocument = require("pdfkit");
const pool = require("../config/database");
const {
  ensureManualPurchaseTables,
  ensureManualPurchaseListTables,
  ensureSupplierReturnClaimTables
} = require("./databaseSchemaService");
const { nullablePositiveInteger, nullableText } = require("../utils/dataHelpers");
const { httpError } = require("../utils/httpError");
const { accessibleStoreIds, noStoreAccess } = require("../utils/storeAccess");
const { assertActiveBranch } = require("../utils/branchStatus");

function assertStoreAccess(user, storeId) {
  if (!user) return;
  const storeIds = accessibleStoreIds(user);
  if (noStoreAccess(user) || (storeIds.length && !storeIds.includes(storeId))) {
    throw httpError(403, "Unauthorized access");
  }
}

function normalizeListId(value) {
  const id = nullablePositiveInteger(value);
  if (!id) throw httpError(400, "A valid purchase list is required.");
  return id;
}

function normalizeOptionalVariantId(value) {
  if (value === undefined || value === null || value === "") return null;
  const variantId = nullablePositiveInteger(value);
  if (!variantId) throw httpError(400, "Select a valid product variant.");
  return variantId;
}

function calculateManualPurchaseReceiptSummary(items, returnedQuantity, supplierRefundsByIssue) {
  const refunds = supplierRefundsByIssue || {};
  const totals = (items || []).reduce(function (summary, item) {
    const plannedQuantity = Number(item.plannedQuantity || 0);
    const plannedUnitCost = Number(item.unitCost || 0);
    const actualQuantity = Number(item.actualQuantity || 0);
    const actualAmount = Number(item.actualAmount || 0);
    const damagedQuantity = Number(item.damagedQuantity || 0);
    const expiredQuantity = Number(item.expiredQuantity || 0);
    const actualUnitCost = actualQuantity > 0
      ? actualAmount / actualQuantity
      : Number(item.actualUnitCost || 0);

    summary.initialPlannedCost += plannedQuantity * plannedUnitCost;
    summary.finalPurchaseCost += actualAmount;
    summary.sellableItemsValue += Math.max(0, actualQuantity - damagedQuantity - expiredQuantity) * actualUnitCost;
    summary.damagedItemsValue += damagedQuantity * actualUnitCost;
    summary.expiredItemsValue += expiredQuantity * actualUnitCost;
    summary.totalPhysicalQuantity += actualQuantity;
    return summary;
  }, {
    initialPlannedCost: 0,
    finalPurchaseCost: 0,
    sellableItemsValue: 0,
    damagedItemsValue: 0,
    expiredItemsValue: 0,
    totalPhysicalQuantity: 0
  });
  const roundPeso = function (value) {
    return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
  };
  totals.initialPlannedCost = roundPeso(totals.initialPlannedCost);
  totals.finalPurchaseCost = roundPeso(totals.finalPurchaseCost);
  totals.sellableItemsValue = roundPeso(totals.sellableItemsValue);
  totals.damagedItemsValue = roundPeso(totals.damagedItemsValue);
  totals.expiredItemsValue = roundPeso(totals.expiredItemsValue);
  totals.damagedRefundAmount = roundPeso(refunds.damaged || 0);
  totals.expiredRefundAmount = roundPeso(refunds.expired || 0);
  totals.totalRefundAmount = roundPeso(totals.damagedRefundAmount + totals.expiredRefundAmount);
  totals.totalExceptionItemsValue = roundPeso(totals.damagedItemsValue + totals.expiredItemsValue);
  totals.totalPhysicalQuantity = Math.round(totals.totalPhysicalQuantity * 1000) / 1000;
  totals.returnedToLocalGroceryQuantity = Math.round(Number(returnedQuantity || 0) * 1000) / 1000;
  totals.totalPurchaseValue = Math.max(0,
    roundPeso(totals.finalPurchaseCost - totals.totalRefundAmount));
  return totals;
}

function normalizeListItems(value) {
  if (!Array.isArray(value) || !value.length) {
    throw httpError(400, "Add at least one item to the purchase list.");
  }
  const items = value.map(function (item) {
    if (!item || typeof item !== "object") {
      throw httpError(400, "Every purchase list line must contain a valid product and quantity.");
    }
    const productId = nullablePositiveInteger(item.productId || item.product_id);
    const variantId = normalizeOptionalVariantId(item.variantId ?? item.variant_id);
    const plannedQuantity = Number(item.plannedQuantity ?? item.planned_quantity);
    const rawUnitCost = item.unitCost ?? item.unit_cost;
    const unitCost = rawUnitCost === null || rawUnitCost === undefined || rawUnitCost === ""
      ? null
      : Number(rawUnitCost);
    if (!productId) throw httpError(400, "Select a valid product for every purchase list line.");
    const storedQuantity = Number(plannedQuantity.toFixed(3));
    if (!Number.isFinite(plannedQuantity) || plannedQuantity <= 0 || storedQuantity <= 0 || plannedQuantity > 999999999.999) {
      throw httpError(400, "Enter a valid planned quantity for every purchase list line.");
    }
    if (unitCost === null || !Number.isFinite(unitCost) || unitCost < 0 || unitCost > 99999999.99) {
      throw httpError(400, "Enter a valid suggested unit cost for every purchase list line.");
    }
    return { productId, variantId, plannedQuantity: storedQuantity, unitCost: Number(unitCost.toFixed(2)) };
  });
  if (new Set(items.map(function (item) { return itemIdentityKey(item.productId, item.variantId); })).size !== items.length) {
    throw httpError(400, "Each product and variant can only appear once in a purchase list.");
  }
  return items;
}

function itemIdentityKey(productId, variantId) {
  return String(productId) + "::" + (variantId === null || variantId === undefined ? "product" : String(variantId));
}

function variantIdOrNull(value) {
  return value === null || value === undefined ? null : Number(value);
}

function aggregateActualPurchaseItems(rows) {
  return (rows || []).reduce(function (totals, item) {
    const key = itemIdentityKey(Number(item.product_id), variantIdOrNull(item.variant_id));
    const quantity = Number(item.quantity || 0);
    const cost = Number(item.unit_cost || 0);
    const itemTotals = totals.get(key) || { quantity: 0, amount: 0 };
    itemTotals.quantity += quantity;
    itemTotals.amount += quantity * cost;
    totals.set(key, itemTotals);
    return totals;
  }, new Map());
}

function productAvailableForListItem(product, item, storeId) {
  if (!product) return false;
  if (item.variantId !== null) return true;
  return Number(product.is_available) === 1 &&
    (Number(product.available_all_stores) === 1 || Number(product.inventory_store_id) === storeId);
}

function variantAvailableForListItem(variant, item, storeId) {
  return Boolean(variant) &&
    Number(variant.product_id) === item.productId &&
    Number(variant.store_id) === storeId &&
    Number(variant.is_available) === 1;
}

function normalizeGroupedAllocations(value) {
  if (!Array.isArray(value) || value.length < 2) {
    throw httpError(400, "Select at least two branches for a grouped purchase list.");
  }
  const allocations = value.map(function (allocation) {
    const storeId = nullablePositiveInteger(allocation && (allocation.storeId || allocation.store_id));
    if (!storeId) throw httpError(400, "Select a valid branch for every allocation.");
    return { storeId, items: normalizeListItems(allocation.items) };
  });
  if (new Set(allocations.map(function (allocation) { return allocation.storeId; })).size !== allocations.length) {
    throw httpError(400, "Each branch can only appear once in a grouped purchase list.");
  }
  return allocations;
}

async function getEligibleProducts(connection, storeId, items) {
  const productIds = items.map(function (item) { return item.productId; });
  const [rows] = await connection.execute(
    `SELECT products.id, products.name,
            products.is_available, products.available_all_stores,
            product_store_inventory.store_id AS inventory_store_id,
            COALESCE(product_store_inventory.in_stock, products.in_stock, 0) AS current_stock,
            COALESCE(product_store_inventory.low_stock, products.low_stock, 0) AS reorder_point,
            COALESCE(product_store_inventory.optimal_stock, products.optimal_stock, 0) AS optimal_stock
     FROM products
     LEFT JOIN product_store_inventory
       ON product_store_inventory.product_id = products.id
      AND product_store_inventory.store_id = ?
     WHERE products.id IN (${productIds.map(function () { return "?"; }).join(", ")})`,
    [storeId].concat(productIds)
  );
  const productsById = new Map(rows.map(function (product) { return [Number(product.id), product]; }));
  if (items.some(function (item) {
    return !productAvailableForListItem(productsById.get(item.productId), item, storeId);
  })) {
    throw httpError(400, "One or more selected products are unavailable at this branch.");
  }
  const variantItems = items.filter(function (item) { return item.variantId !== null; });
  let variantsById = new Map();
  if (variantItems.length) {
    const variantIds = variantItems.map(function (item) { return item.variantId; });
    const [variantRows] = await connection.execute(
      `SELECT variants.id, variants.product_id, variants.variant_name,
              variant_inventory.store_id, variant_inventory.is_available
       FROM product_variants AS variants
       LEFT JOIN product_variant_store_inventory AS variant_inventory
         ON variant_inventory.variant_id = variants.id AND variant_inventory.store_id = ?
       WHERE variants.id IN (${variantIds.map(function () { return "?"; }).join(", ")})`,
      [storeId].concat(variantIds)
    );
    variantsById = new Map(variantRows.map(function (variant) { return [Number(variant.id), variant]; }));
    if (variantItems.some(function (item) {
      return !variantAvailableForListItem(variantsById.get(item.variantId), item, storeId);
    })) {
      throw httpError(400, "One or more selected variants are unavailable at this branch.");
    }
  }
  return items.map(function (item) {
    const product = productsById.get(item.productId);
    const variant = item.variantId === null ? null : variantsById.get(item.variantId);
    const currentStock = Number(product.current_stock || 0);
    const reorderPoint = Number(product.reorder_point || 0);
    const optimalStock = Number(product.optimal_stock || 0);
    return {
      productId: item.productId,
      variantId: item.variantId,
      variantName: variant ? variant.variant_name : null,
      productName: product.name,
      plannedQuantity: item.plannedQuantity,
      currentStock,
      reorderPoint,
      optimalStock,
      unitCost: item.unitCost
    };
  });
}

async function insertListItems(connection, listId, items) {
  for (const item of items) {
    await connection.execute(
      `INSERT INTO manual_purchase_items
         (manual_purchase_id, product_id, variant_id, item_name, quantity, unit_cost, selling_price,
          line_total, expiration_date, inventory_batch_id, current_stock, reorder_point,
          optimal_stock)
       VALUES (?, ?, ?, ?, ?, ?, NULL, ?, NULL, NULL, ?, ?, ?)`,
      [
        listId,
        item.productId,
        item.variantId,
        item.productName,
        item.plannedQuantity,
        item.unitCost,
        Number((item.plannedQuantity * item.unitCost).toFixed(2)),
        item.currentStock,
        item.reorderPoint,
        item.optimalStock
      ]
    );
  }
}

async function insertPurchaseList(connection, storeId, items, user, notes, groupId) {
  const store = await assertActiveBranch(storeId, { connection });
  const savedItems = await getEligibleProducts(connection, storeId, items);
  const creatorId = nullablePositiveInteger(user && user.id);
  const creatorName = nullableText(user && (user.fullName || user.full_name || user.username)) || "System";
  const now = new Date();
  const createdDate = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0")
  ].join("-");
  const [result] = await connection.execute(
    `INSERT INTO manual_purchases
       (purchase_number, store_id, store_name, purchase_date, merchant_name, notes, subtotal,
        created_by_user_id, created_by_name, status, group_id)
     VALUES (?, ?, ?, ?, 'Purchase List', ?, 0, ?, ?, 'planned', ?)`,
    ["MPL-PENDING-" + randomBytes(8).toString("hex"), storeId, store.name, createdDate, notes, creatorId, creatorName, groupId]
  );
  const listId = Number(result.insertId);
  const listNumber = "MPL-" + String(createdDate).replace(/-/g, "") + "-" + String(listId).padStart(6, "0");
  await connection.execute("UPDATE manual_purchases SET purchase_number = ? WHERE id = ?", [listNumber, listId]);
  await insertListItems(connection, listId, savedItems);
  return listId;
}

async function listManualPurchaseLists(user) {
  await ensureManualPurchaseTables();
  await ensureManualPurchaseListTables();
  if (user && noStoreAccess(user)) return [];
  const storeIds = user ? accessibleStoreIds(user) : [];
  const conditions = ["plans.status IN ('planned', 'partially_purchased', 'purchased')"];
  const params = [];
  if (storeIds.length) {
    conditions.push("plans.store_id IN (?)");
    params.push(storeIds);
  }
  const [rows] = await pool.query(
    `SELECT plans.id
     FROM manual_purchases AS plans
     WHERE ${conditions.join(" AND ")}
     ORDER BY plans.created_at DESC, plans.id DESC`,
    params
  );
  const lists = [];
  for (const row of rows) {
    lists.push(await getManualPurchaseList(row.id, user));
  }
  return lists;
}

async function createManualPurchaseList(input, user) {
  await ensureManualPurchaseTables();
  await ensureManualPurchaseListTables();
  const storeId = nullablePositiveInteger(input.storeId || input.store_id);
  if (!storeId) throw httpError(400, "Select a branch.");
  assertStoreAccess(user, storeId);
  const items = normalizeListItems(input.items);
  const notes = nullableText(input.notes);
  const connection = await pool.getConnection();
  let listId;
  try {
    await connection.beginTransaction();
    listId = await insertPurchaseList(connection, storeId, items, user, notes, null);
    await connection.commit();
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
  return getManualPurchaseList(listId, user);
}

async function createGroupedManualPurchaseList(input, user) {
  await ensureManualPurchaseTables();
  await ensureManualPurchaseListTables();
  const allocations = normalizeGroupedAllocations(input.allocations);
  allocations.forEach(function (allocation) {
    assertStoreAccess(user, allocation.storeId);
  });
  const notes = nullableText(input.notes);
  const connection = await pool.getConnection();
  let groupId;
  try {
    await connection.beginTransaction();
    const creatorId = nullablePositiveInteger(user && user.id);
    const creatorName = nullableText(user && (user.fullName || user.full_name || user.username)) || "System";
    const [groupResult] = await connection.execute(
      `INSERT INTO manual_purchase_list_groups
         (group_number, notes, created_by_user_id, created_by_name)
       VALUES (?, ?, ?, ?)`,
      ["MPLG-PENDING-" + randomBytes(8).toString("hex"), notes, creatorId, creatorName]
    );
    groupId = Number(groupResult.insertId);
    const now = new Date();
    const createdDate = [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, "0"),
      String(now.getDate()).padStart(2, "0")
    ].join("");
    const groupNumber = "MPLG-" + createdDate + "-" + String(groupId).padStart(6, "0");
    await connection.execute(
      "UPDATE manual_purchase_list_groups SET group_number = ? WHERE id = ?",
      [groupNumber, groupId]
    );
    for (const allocation of allocations) {
      await insertPurchaseList(connection, allocation.storeId, allocation.items, user, notes, groupId);
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
  return getManualPurchaseListGroup(groupId, user);
}

async function updateManualPurchaseList(id, input, user) {
  await ensureManualPurchaseTables();
  await ensureManualPurchaseListTables();
  const listId = normalizeListId(id);
  const items = normalizeListItems(input.items);
  const notes = nullableText(input.notes);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [listRows] = await connection.execute(
      "SELECT id, store_id, status FROM manual_purchases WHERE id = ? FOR UPDATE",
      [listId]
    );
    const list = listRows[0];
    if (!list || !["planned"].includes(list.status)) {
      throw httpError(404, "The planned purchase list was not found or can no longer be edited.");
    }
    const storeId = Number(list.store_id);
    assertStoreAccess(user, storeId);
    const savedItems = await getEligibleProducts(connection, storeId, items);
    await connection.execute("DELETE FROM manual_purchase_items WHERE manual_purchase_id = ?", [listId]);
    await insertListItems(connection, listId, savedItems);
    await connection.execute("UPDATE manual_purchases SET notes = ? WHERE id = ?", [notes, listId]);
    await connection.commit();
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
  return getManualPurchaseList(listId, user);
}

async function getManualPurchaseList(id, user) {
  await ensureManualPurchaseTables();
  await ensureManualPurchaseListTables();
  await ensureSupplierReturnClaimTables();
  const listId = normalizeListId(id);
  if (user && noStoreAccess(user)) throw httpError(404, "The purchase list was not found.");
  const storeIds = user ? accessibleStoreIds(user) : [];
  const conditions = ["plans.id = ?", "plans.status IN ('planned', 'partially_purchased', 'purchased', 'completed')"];
  const params = [listId];
  if (storeIds.length) {
    conditions.push("plans.store_id IN (?)");
    params.push(storeIds);
  }
  const [rows] = await pool.query(
    `SELECT plans.*, purchase_groups.group_number, actual.purchase_number AS actual_purchase_number
     FROM manual_purchases AS plans
     LEFT JOIN manual_purchase_list_groups AS purchase_groups ON purchase_groups.id = plans.group_id
     LEFT JOIN manual_purchases AS actual ON actual.id = plans.actual_purchase_id
     WHERE ${conditions.join(" AND ")}
     LIMIT 1`,
    params
  );
  const row = rows[0];
  if (!row) throw httpError(404, "The purchase list was not found.");
  const [itemRows] = await pool.execute(
    `SELECT items.product_id, items.variant_id, variants.variant_name,
            items.item_name, items.quantity, items.unit_cost, items.current_stock,
            items.reorder_point, items.optimal_stock
     FROM manual_purchase_items AS items
     LEFT JOIN product_variants AS variants ON variants.id = items.variant_id
     WHERE items.manual_purchase_id = ?
     ORDER BY items.id ASC`,
    [listId]
  );
  const actualPurchaseByItem = new Map();
  const actualBatchConditionByItem = new Map();
  if (row.status === "completed" || (row.actual_purchase_id !== null && row.actual_purchase_id !== undefined)) {
    const actualPurchaseId = row.status === "completed" ? listId : Number(row.actual_purchase_id || 0);
    const [actualItemRows] = await pool.execute(
      `SELECT actual_items.product_id, actual_items.variant_id, actual_items.quantity, actual_items.unit_cost
       FROM manual_purchase_items AS actual_items
       JOIN manual_purchases AS actual ON actual.id = actual_items.manual_purchase_id
       WHERE actual.purchase_list_id = ? OR actual.id = ?
       ORDER BY actual_items.id ASC`,
      [listId, actualPurchaseId]
    );
    aggregateActualPurchaseItems(actualItemRows).forEach(function (totals, key) {
      actualPurchaseByItem.set(key, totals);
    });
    const [conditionRows] = await pool.execute(
      `SELECT actual_items.product_id, actual_items.variant_id,
              batches.stock_condition, SUM(batches.quantity_received) AS quantity
       FROM manual_purchases AS actual
       JOIN manual_purchase_items AS actual_items ON actual_items.manual_purchase_id = actual.id
       JOIN inventory_batches AS batches
         ON batches.product_id = actual_items.product_id
        AND batches.store_id = actual.store_id
        AND (batches.variant_id <=> actual_items.variant_id)
        AND (
          batches.id = actual_items.inventory_batch_id
          OR (
            batches.source_type = 'manual_purchase'
            AND batches.source_reference = actual.purchase_number
          )
        )
       WHERE actual.purchase_list_id = ? OR actual.id = ?
       GROUP BY actual_items.product_id, actual_items.variant_id, batches.stock_condition`,
      [listId, actualPurchaseId]
    );
    conditionRows.forEach(function (conditionRow) {
      const key = itemIdentityKey(
        Number(conditionRow.product_id),
        variantIdOrNull(conditionRow.variant_id)
      );
      const quantities = actualBatchConditionByItem.get(key) || {
        damagedQuantity: 0,
        expiredQuantity: 0
      };
      const quantity = Number(conditionRow.quantity || 0);
      if (conditionRow.stock_condition === "damaged") quantities.damagedQuantity += quantity;
      if (conditionRow.stock_condition === "expired") quantities.expiredQuantity += quantity;
      actualBatchConditionByItem.set(key, quantities);
    });
  }
  const actualPurchaseId = row.status === "completed" ? listId : Number(row.actual_purchase_id || 0);
  let returnedToLocalGroceryQuantity = 0;
  const supplierRefundsByIssue = { damaged: 0, expired: 0 };
  if (row.status === "completed" || actualPurchaseId > 0) {
    const [returnedRows] = await pool.execute(
      `SELECT claims.issue_type,
              COALESCE(SUM(CASE
                WHEN claims.status = 'returned'
                  OR (claims.status IN ('refunded', 'replaced') AND claims.response_completed_at IS NOT NULL)
                THEN claims.quantity ELSE 0
              END), 0) AS returned_quantity,
              COALESCE(SUM(CASE
                WHEN claims.status = 'refunded'
                  AND claims.response_completed_at IS NOT NULL
                  AND claims.refund_amount IS NOT NULL
                THEN claims.refund_amount ELSE 0
              END), 0) AS refunded_amount
       FROM supplier_return_claims AS claims
       JOIN manual_purchases AS actual
         ON actual.purchase_number = claims.purchase_reference
        AND actual.store_id = claims.store_id
       WHERE (actual.purchase_list_id = ? OR actual.id = ?)
         AND claims.source_type = 'manual_purchase_batch'
         AND claims.issue_type IN ('damaged', 'expired')
       GROUP BY claims.issue_type`,
      [listId, actualPurchaseId]
    );
    returnedRows.forEach(function (claimSummary) {
      returnedToLocalGroceryQuantity += Number(claimSummary.returned_quantity || 0);
      if (Object.prototype.hasOwnProperty.call(supplierRefundsByIssue, claimSummary.issue_type)) {
        supplierRefundsByIssue[claimSummary.issue_type] = Number(claimSummary.refunded_amount || 0);
      }
    });
  }
  const items = itemRows.map(function (item) {
    const key = itemIdentityKey(
      Number(item.product_id),
      variantIdOrNull(item.variant_id)
    );
    const actual = actualPurchaseByItem.get(key);
    const actualConditions = actualBatchConditionByItem.get(key);
    const plannedQuantity = Number(item.quantity);
    const actualQuantity = Number(actual && actual.quantity || 0);
    return {
      productId: Number(item.product_id),
      variantId: variantIdOrNull(item.variant_id),
      variantName: item.variant_name || null,
      productName: item.item_name,
      plannedQuantity,
      actualQuantity,
      damagedQuantity: Number(actualConditions && actualConditions.damagedQuantity || 0),
      expiredQuantity: Number(actualConditions && actualConditions.expiredQuantity || 0),
      remainingQuantity: Math.max(0, plannedQuantity - actualQuantity),
      unitCost: Number(item.unit_cost),
      actualUnitCost: actualPurchaseByItem.has(key)
        ? Number((actual.amount / actual.quantity).toFixed(2))
        : null,
      actualAmount: actualPurchaseByItem.has(key)
        ? Number(actual.amount.toFixed(2))
        : null,
      currentStock: Number(item.current_stock || 0),
      reorderPoint: Number(item.reorder_point || 0),
      optimalStock: Number(item.optimal_stock || 0)
    };
  });
  const receiptSummary = calculateManualPurchaseReceiptSummary(
    items,
    returnedToLocalGroceryQuantity,
    supplierRefundsByIssue
  );
  if (row.status === "completed" && (row.purchase_list_id === null || row.purchase_list_id === undefined)) {
    receiptSummary.initialPlannedCost = null;
  }
  const hasRemainingPlannedQuantity = items.some(function (item) {
    return item.remainingQuantity > 0;
  });
  return {
    id: Number(row.id),
    listNumber: row.purchase_number,
    storeId: Number(row.store_id),
    storeName: row.store_name,
    status: row.status === "purchased" && hasRemainingPlannedQuantity
      ? "partially_purchased"
      : row.status,
    notes: row.notes,
    createdBy: row.created_by_name,
    createdAt: row.created_at,
    actualPurchaseId: row.actual_purchase_id === null ? null : Number(row.actual_purchase_id),
    actualPurchaseNumber: row.actual_purchase_number,
    groupId: row.group_id === null || row.group_id === undefined ? null : Number(row.group_id),
    groupNumber: row.group_number || null,
    totalPlannedQuantity: itemRows.reduce(function (total, item) { return total + Number(item.quantity || 0); }, 0),
    totalActualQuantity: itemRows.reduce(function (total, item) {
      const key = itemIdentityKey(
        Number(item.product_id),
        variantIdOrNull(item.variant_id)
      );
      const actual = actualPurchaseByItem.get(key);
      return total + Number(actual && actual.quantity || 0);
    }, 0),
    returnedToLocalGroceryQuantity,
    receiptSummary,
    items
  };
}

async function getManualPurchaseListGroup(id, user) {
  await ensureManualPurchaseTables();
  await ensureManualPurchaseListTables();
  const groupId = normalizeListId(id);
  if (user && noStoreAccess(user)) throw httpError(404, "The grouped purchase list was not found.");
  const [groups] = await pool.execute(
    "SELECT id, group_number, notes, created_by_name, created_at FROM manual_purchase_list_groups WHERE id = ?",
    [groupId]
  );
  const group = groups[0];
  if (!group) throw httpError(404, "The grouped purchase list was not found.");
  const storeIds = user ? accessibleStoreIds(user) : [];
  const storeCondition = storeIds.length ? " AND store_id IN (?)" : "";
  const params = storeIds.length ? [groupId, storeIds] : [groupId];
  const [rows] = await pool.query(
    "SELECT id FROM manual_purchases WHERE group_id = ? AND status IN ('planned', 'partially_purchased', 'purchased')" + storeCondition + " ORDER BY store_name, id",
    params
  );
  const lists = [];
  for (const row of rows) lists.push(await getManualPurchaseList(row.id, user));
  if (!lists.length) throw httpError(404, "The grouped purchase list was not found.");
  return {
    id: Number(group.id),
    groupNumber: group.group_number,
    notes: group.notes,
    createdBy: group.created_by_name,
    createdAt: group.created_at,
    branchCount: lists.length,
    totalPlannedQuantity: lists.reduce(function (total, list) { return total + list.totalPlannedQuantity; }, 0),
    estimatedCost: lists.reduce(function (total, list) {
      return total + list.items.reduce(function (branchTotal, item) {
        return branchTotal + item.plannedQuantity * item.unitCost;
      }, 0);
    }, 0),
    receiptSummary: calculateManualPurchaseReceiptSummary(
      lists.flatMap(function (list) { return list.items; }),
      lists.reduce(function (total, list) {
        return total + Number(list.returnedToLocalGroceryQuantity || 0);
      }, 0),
      {
        damaged: lists.reduce(function (total, list) {
          return total + Number(list.receiptSummary.damagedRefundAmount || 0);
        }, 0),
        expired: lists.reduce(function (total, list) {
          return total + Number(list.receiptSummary.expiredRefundAmount || 0);
        }, 0)
      }
    ),
    lists
  };
}

async function downloadManualPurchaseListPdf(id, user) {
  const list = await getManualPurchaseList(id, user);
  const document = new PDFDocument({ size: "A4", layout: "landscape", margin: 42 });
  const chunks = [];
  const bufferPromise = new Promise(function (resolve, reject) {
    document.on("data", function (chunk) { chunks.push(chunk); });
    document.on("end", function () { resolve(Buffer.concat(chunks)); });
    document.on("error", reject);
  });
  const columns = [
    { title: "ITEM", width: 180, align: "left" },
    { title: "FINAL QTY PURCHASED", width: 90, align: "center" },
    { title: "QTY TO BUY", width: 75, align: "center" },
    { title: "INITIAL UNIT COST", width: 95, align: "right" },
    { title: "ACTUAL PRICE", width: 95, align: "right" },
    { title: "INITIAL AMOUNT", width: 105, align: "right" },
    { title: "FINAL AMOUNT", width: 105, align: "right" }
  ];
  const tableWidth = columns.reduce(function (total, column) { return total + column.width; }, 0);
  const left = document.page.margins.left;
  const right = document.page.width - document.page.margins.right;
  const bottom = document.page.height - document.page.margins.bottom;
  const createdDate = list.createdAt instanceof Date
    ? [
      list.createdAt.getFullYear(),
      String(list.createdAt.getMonth() + 1).padStart(2, "0"),
      String(list.createdAt.getDate()).padStart(2, "0")
    ].join("-")
    : String(list.createdAt || "").slice(0, 10);
  const dateParts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(createdDate);
  const formattedCreatedDate = dateParts
    ? new Date(Number(dateParts[1]), Number(dateParts[2]) - 1, Number(dateParts[3]))
      .toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" })
    : "N/A";
  let tableY;

  function drawDocumentHeader(isContinuation) {
    let y = document.page.margins.top;
    document.font("Helvetica-Bold").fontSize(isContinuation ? 16 : 21).fillColor("#111827")
      .text(isContinuation ? "Purchase List (continued)" : "Purchase List", left, y, { width: tableWidth });
    y += isContinuation ? 29 : 36;
    if (!isContinuation) {
      document.font("Helvetica-Bold").fontSize(9).fillColor("#111827")
        .text("LIST NO.:", left, y, { continued: true });
      document.font("Helvetica").text(" " + list.listNumber);
      document.font("Helvetica-Bold").fontSize(9)
        .text("BRANCH:", left + 350, y, { continued: true });
      document.font("Helvetica").text(" " + (list.storeName || "—"));
      y += 17;
      document.font("Helvetica-Bold").fontSize(9)
        .text("CREATED:", left, y, { continued: true });
      document.font("Helvetica").text(" " + formattedCreatedDate);
      document.font("Helvetica-Bold").fontSize(9)
        .text("STATUS:", left + 350, y, { continued: true });
      document.font("Helvetica").text(" " + String(list.status || "planned").toUpperCase());
      y += 17;
      document.font("Helvetica-Bold").fontSize(9)
        .text("CREATED BY:", left, y, { continued: true });
      document.font("Helvetica").text(" " + (list.createdBy || "—"));
      document.font("Helvetica-Bold").fontSize(9)
        .text("TOTAL QTY TO BUY:", left + 350, y, { continued: true });
      document.font("Helvetica").text(" " + String(list.totalPlannedQuantity));
      y += 17;
      if (list.actualPurchaseNumber) {
        document.font("Helvetica-Bold").fontSize(9)
          .text("RECORDED ACTUAL PURCHASE:", left, y, { continued: true });
        document.font("Helvetica").text(" " + list.actualPurchaseNumber);
        y += 17;
      }
    }
    y += 12;
    document.font("Helvetica-Bold").fontSize(11).fillColor("#111827")
      .text(isContinuation ? "ITEMS (CONTINUED)" : "ITEMS", left, y);
    y += 18;
    drawItemsHeader(y);
    tableY = y + 24;
  }

  function drawContinuationTitle() {
    document.font("Helvetica-Bold").fontSize(16).fillColor("#111827")
      .text("Purchase List (continued)", left, document.page.margins.top, { width: tableWidth });
  }

  function drawItemsHeader(y) {
    document.font("Helvetica-Bold").fontSize(7.5).fillColor("#111827");
    let x = left;
    columns.forEach(function (column) {
      if (column.title === "FINAL QTY PURCHASED") {
        document.text("FINAL QTY", x + 3, y - 2, {
          width: column.width - 6,
          align: column.align,
          lineBreak: false
        });
        document.text("PURCHASED", x + 3, y + 6, {
          width: column.width - 6,
          align: column.align,
          lineBreak: false
        });
      } else {
        document.text(column.title, x + 3, y, {
          width: column.width - 6,
          align: column.align,
          lineBreak: false
        });
      }
      x += column.width;
    });
    document.moveTo(left, y + 19).lineTo(right, y + 19).lineWidth(0.8).strokeColor("#374151").stroke();
  }

  function drawItem(item) {
    const values = [
      item.productName + (item.variantName ? "\nVariant: " + item.variantName : ""),
      Number(item.actualQuantity || 0) > 0 ? String(item.actualQuantity) : "",
      String(item.plannedQuantity),
      "PHP " + Number(item.unitCost).toFixed(2),
      item.actualUnitCost === null || item.actualUnitCost === undefined
        ? ""
        : "PHP " + Number(item.actualUnitCost).toFixed(2),
      "PHP " + (Number(item.plannedQuantity || 0) * Number(item.unitCost || 0)).toFixed(2),
      item.actualAmount === null || item.actualAmount === undefined
        ? ""
        : "PHP " + Number(item.actualAmount).toFixed(2)
    ];
    const rowHeight = Math.max(24, document.heightOfString(values[0], {
      width: columns[0].width - 8,
      fontSize: 9
    }) + 10);
    if (tableY + rowHeight > bottom - 100) {
      document.addPage();
      drawDocumentHeader(true);
    }
    let x = left;
    values.forEach(function (value, index) {
      const column = columns[index];
      document.font("Helvetica").fontSize(9).fillColor("#111827")
        .text(value, x + 3, tableY + 6, {
          width: column.width - 6,
          height: rowHeight - 8,
          align: column.align,
          lineBreak: index === 0
        });
      x += column.width;
    });
    tableY += rowHeight;
    document.moveTo(left, tableY).lineTo(right, tableY).lineWidth(0.5).strokeColor("#d1d5db").stroke();
  }

  drawDocumentHeader(false);
  list.items.forEach(function (item) {
    drawItem(item);
  });
  const itemCount = list.items.length;
  const plannedCost = list.items.reduce(function (total, item) {
    return total + Number(item.plannedQuantity || 0) * Number(item.unitCost || 0);
  }, 0);
  const summaryRows = [
    ["Items", String(itemCount)],
    ["Total Qty to Buy", String(list.totalPlannedQuantity)],
    ["Final Qty Purchased", Number(list.totalActualQuantity || 0) > 0 ? String(list.totalActualQuantity) : ""],
    ["Final Purchase Cost", Number(list.totalActualQuantity || 0) > 0 ? "PHP " + Number(list.receiptSummary.finalPurchaseCost || 0).toFixed(2) : ""],
    ["Estimated Planned Cost", "PHP " + plannedCost.toFixed(2)]
  ];
  const summaryHeight = 18 + summaryRows.length * 20;
  if (tableY + summaryHeight > bottom) {
    document.addPage();
    drawContinuationTitle();
    tableY = document.page.margins.top + 48;
  }
  tableY += 10;
  document.font("Helvetica-Bold").fontSize(10).fillColor("#111827")
    .text("SUMMARY", left, tableY);
  document.font("Helvetica-Bold").fontSize(9)
    .text("RESULT", right - 120, tableY, { width: 120, align: "right" });
  tableY += 8;
  document.moveTo(left, tableY + 7).lineTo(right, tableY + 7).lineWidth(0.8).strokeColor("#374151").stroke();
  tableY += 15;
  summaryRows.forEach(function (row) {
    document.font("Helvetica-Bold").fontSize(9).fillColor("#111827");
    document.text(row[0], left, tableY, { width: tableWidth - 180 });
    document.font(row[0] === "Estimated Planned Cost" ? "Helvetica-Bold" : "Helvetica").fontSize(9)
      .text(row[1], right - 160, tableY, {
      width: 160,
      align: "right"
    });
    tableY += 20;
    document.moveTo(left, tableY - 5).lineTo(right, tableY - 5).lineWidth(0.4).strokeColor("#d1d5db").stroke();
  });
  if (list.notes) {
    const noteHeight = document.heightOfString("Notes: " + list.notes, { width: tableWidth, fontSize: 9 }) + 18;
    if (tableY + noteHeight > bottom) {
      document.addPage();
      drawContinuationTitle();
      tableY = document.page.margins.top + 48;
    }
    tableY += 8;
    document.font("Helvetica-Bold").fontSize(9).fillColor("#111827").text("NOTES", left, tableY);
    document.font("Helvetica").fontSize(9).fillColor("#111827").text(list.notes, left, tableY + 14, {
      width: tableWidth
    });
  }
  document.end();
  const buffer = await bufferPromise;
  return {
    filename: (String(list.listNumber).replace(/[^a-zA-Z0-9_-]/g, "") || "purchase-list") + ".pdf",
    mimeType: "application/pdf",
    size: buffer.length,
    buffer
  };
}

module.exports = {
  calculateManualPurchaseReceiptSummary,
  aggregateActualPurchaseItems,
  normalizeListItems,
  createGroupedManualPurchaseList,
  createManualPurchaseList,
  downloadManualPurchaseListPdf,
  getManualPurchaseListGroup,
  getManualPurchaseList,
  listManualPurchaseLists,
  updateManualPurchaseList
};
