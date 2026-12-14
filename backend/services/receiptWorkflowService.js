const pool = require("../config/database");
const {
  ensureCashierTransactionTables,
  ensureEmployeeTables,
  ensureInventoryAlertDispositionTables,
  ensureProductStoreAvailability
} = require("./databaseSchemaService");
const {
  calculateLoyaltyPointsForPurchase,
  ensureCustomerLoyaltyTables,
  expireCustomerPointsInTransaction
} = require("./customerLoyaltyService");
const { getLoyaltyConfiguration, loyaltyExpirationSql } = require("./loyaltyConfigurationService");
const { lockStoreStock, lockVariantStock, setStoreStock, setVariantStoreStock } = require("./productStockService");
const { ensureInventoryBatches, recordInventoryBatch, restoreInventoryBatchAllocations } = require("./inventoryBatchService");
const { notifySaleReturned, queueNotification, syncLowStockNotifications } = require("./notificationService");
const { accessibleStoreIds, noStoreAccess } = require("../utils/storeAccess");
const { httpError } = require("../utils/httpError");
const { isSecurityActionRequired } = require("./storeSecuritySettingsService");
const { evaluateApproverPinAuthorization } = require("./authorizationService");
const { AUTHORIZATION_ERRORS, authorizationError } = require("../utils/authorizationErrors");
const {
  nextTransactionNumber,
  normalizeReceiptNumber,
  receiptNumberWithoutNbspSql
} = require("./transactionNumberService");

const REFUND_AUTH_ACTION = "Refund Transaction";
const REFUND_AUTH_WINDOW_MINUTES = 30;

async function authorizeReceiptRefund(identifier, body, requester) {
  await ensureEmployeeTables();
  await ensureCashierTransactionTables();
  const transaction = await readTransaction(identifier, requester);
  if (transaction.status === "Refunded") throw httpError(400, "This receipt has already been fully refunded.");

  const username = normalizeLoginIdentifier(body && (body.username || body.email || body.identifier));
  const pin = clean(body && (body.pin || body.authorizationPin || body.authorization_pin || body.secret || body.password));
  const branch = {
    storeId: positiveId(transaction.store_id),
    storeName: clean(transaction.store_name)
  };
  if (!pin) {
    await logAuthorizationAttempt({
      actionType: REFUND_AUTH_ACTION,
      requester,
      branch,
      transactionReference: transaction.reference_number,
      status: "denied",
      failureReason: AUTHORIZATION_ERRORS.required.message
    });
    throw authorizationError("required");
  }

  const authorizationResult = await evaluateApproverPinAuthorization({
    pin,
    username,
    requester,
    storeId: transaction.store_id
  });
  if (!authorizationResult.approver) {
    await logAuthorizationAttempt({
      actionType: REFUND_AUTH_ACTION,
      requester,
      approver: authorizationResult.checkedApprover || null,
      branch,
      transactionReference: transaction.reference_number,
      status: "denied",
      failureReason: authorizationResult.failureReason || AUTHORIZATION_ERRORS.incorrectPin.message
    });
    throw authorizationError(authorizationResult.failureCode || "incorrectPin");
  }
  const approver = authorizationResult.approver;

  const logId = await logAuthorizationAttempt({
    actionType: REFUND_AUTH_ACTION,
    requester,
    approver,
    branch,
    transactionReference: transaction.reference_number,
    status: "approved"
  });

  return {
    authorization: {
      id: logId,
      actionType: REFUND_AUTH_ACTION,
      approvedBy: approver.full_name,
      approvedById: approver.id,
      approvedRole: titleRole(approver.role),
      branch: branch.storeName || "",
      branchId: branch.storeId || null,
      transactionReference: transaction.reference_number,
      receiptNumber: normalizeReceiptNumber(transaction.reference_number),
      receiptId: transaction.id,
      expiresInMinutes: REFUND_AUTH_WINDOW_MINUTES,
      createdAt: new Date().toISOString()
    }
  };
}

async function processReceiptRefund(identifier, body, requester) {
  await ensureProductStoreAvailability();
  await ensureCashierTransactionTables();
  await ensureInventoryBatches();
  await ensureCustomerLoyaltyTables();
  const reason = clean(body && (body.reason || body.refundReason || body.refund_reason));
  if (!reason) throw httpError(400, "Refund reason is required.");
  const refundType = normalizeRefundType(body && (body.refundType || body.refund_type));
  if (!refundType) throw httpError(400, "Select a refund type.");
  const authorizationId = positiveId(body && (body.authorizationId || body.authorization_id));

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const transaction = await lockTransaction(connection, identifier, requester);
    if (!["Completed", "Paid", "Partially Refunded"].includes(transaction.status)) {
      throw httpError(400, transaction.status === "Refunded"
        ? "This receipt has already been fully refunded."
        : "Only completed or paid receipts can be refunded.");
    }
    const authorizationRequired = await isSecurityActionRequired("refunds", transaction.store_id);
    const authorization = await resolveRefundAuthorization(connection, {
      authorizationId,
      authorizationRequired,
      transaction,
      requester
    });
    const items = await listTransactionItems(connection, transaction.id);
    const refundItems = normalizeRefundItems(refundType, body && (body.items || body.refundedItems || body.refunded_items), items);
    if (!refundItems.length) throw httpError(400, "Select at least one refundable item.");

    const refundReference = await uniqueRefundReference(connection);
    const transactionGross = money(items.reduce(function (sum, item) {
      return sum + Number(item.quantity || 0) * Number(item.unit_price || 0);
    }, 0));
    const grossRefundAmount = money(refundItems.reduce(function (sum, item) {
      return sum + Number(item.refundQuantity || 0) * Number(item.unit_price || 0);
    }, 0));
    const discountRefundAmount = transactionGross > 0
      ? money(Number(transaction.discount_amount || 0) * (grossRefundAmount / transactionGross))
      : 0;
    const refundAmount = money(Math.max(0, grossRefundAmount - discountRefundAmount));
    const inventoryAdjustments = [];
    let pendingInventoryReturnCount = 0;

    for (const item of refundItems) {
      if (await createPendingRefundReturn(connection, transaction, item, refundReference, reason)) {
        pendingInventoryReturnCount += 1;
      }
      const nextReturned = stock(Number(item.returned_quantity || 0) + Number(item.refundQuantity || 0));
      await connection.execute(
        "UPDATE cashier_transaction_items SET returned_quantity = ? WHERE id = ?",
        [nextReturned, item.id]
      );
      item.returned_quantity = nextReturned;
    }

    const refreshed = await listTransactionItems(connection, transaction.id);
    const allReturned = refreshed.every(function (item) {
      return Number(item.returned_quantity || 0) >= Number(item.quantity || 0);
    });
    const nextStatus = allReturned ? "Refunded" : "Partially Refunded";
    const cumulativeRefundAmount = money(Number(transaction.refund_amount || 0) + refundAmount);
    const loyaltyAdjustment = await applyRefundLoyaltyAdjustments(connection, transaction, {
      refundAmount,
      cumulativeRefundAmount,
      isFullRefund: allReturned,
      refundReference,
      refundedItems: refundItems
    });
    await connection.execute(
      `UPDATE cashier_transactions
       SET status = ?, refund_type = ?, refund_amount = refund_amount + ?, refund_reason = ?,
           refunded_at = CURRENT_TIMESTAMP, refunded_by = ?, refunded_by_name = ?,
           refund_authorized_by = ?, refund_authorized_by_name = ?, refund_authorized_role = ?
       WHERE id = ?`,
      [
        nextStatus,
        allReturned ? "Full" : "Partial",
        refundAmount,
        reason,
        positiveId(requester && requester.id),
        userDisplayName(requester),
        authorization.approved_by || null,
        authorization.approved_by_name || null,
        authorization.approved_role || null,
        transaction.id
      ]
    );

    await connection.execute(
      `INSERT INTO cashier_refund_audit_entries
       (refund_reference, original_receipt_id, receipt_number, transaction_id, refund_type,
       refunded_items_json, refund_amount, cashier_id, cashier_name, requested_by, requested_by_name,
        requested_by_role, authorized_by, authorized_by_name, authorized_role, store_id, store_name, refund_reason,
        inventory_adjustments_json, loyalty_adjustments_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        refundReference,
        transaction.id,
        transaction.reference_number,
        transaction.id,
        allReturned ? "Full" : "Partial",
        JSON.stringify(refundItems.map(function (item) {
          return {
            itemId: item.id,
            productId: item.product_id,
            productName: item.item_name,
            quantityRefunded: item.refundQuantity,
            unitPrice: Number(item.unit_price || 0),
            refundAmount: money(Number(item.refundQuantity || 0) * Number(item.unit_price || 0)),
            reason,
            refundReason: reason,
            refund_reason: reason
          };
        })),
        refundAmount,
        transaction.cashier_id || null,
        transaction.cashier_name || null,
        positiveId(requester && requester.id),
        userDisplayName(requester),
        clean(requester && (requester.role || requester.role_name || requester.roleName)),
        authorization.approved_by || null,
        authorization.approved_by_name || null,
        authorization.approved_role || null,
        transaction.store_id || null,
        transaction.store_name || null,
        reason,
        JSON.stringify(inventoryAdjustments),
        JSON.stringify(loyaltyAdjustment ? [loyaltyAdjustment] : [])
      ]
    );

    if (authorizationId) {
      await connection.execute(
        "UPDATE pos_authorization_audit_logs SET consumed_at = CURRENT_TIMESTAMP, consumed_by_reference = ? WHERE id = ?",
        [refundReference, authorizationId]
      );
    }

    await connection.commit();
    let refreshedReceipt = null;
    try {
      const { getReceiptDetail } = require("./receiptReportService");
      const detail = await getReceiptDetail(transaction.reference_number, requester);
      refreshedReceipt = detail && detail.receipt || null;
    } catch (refreshError) {
      console.error("[refund] receipt details refresh failed after refund commit", {
        refundReference,
        receiptNumber: normalizeReceiptNumber(transaction.reference_number),
        message: refreshError && refreshError.message || "Receipt details refresh failed.",
        stack: refreshError && refreshError.stack || ""
      });
    }
    const response = {
      message: (nextStatus === "Refunded" ? "Transaction fully refunded." : "Transaction partially refunded.") +
        (pendingInventoryReturnCount ? " Inventory items are pending inspection in Inventory Alerts." : ""),
      sale: {
        id: transaction.id,
        referenceNumber: normalizeReceiptNumber(transaction.reference_number),
        reference_number: normalizeReceiptNumber(transaction.reference_number),
        storeId: transaction.store_id,
        store_id: transaction.store_id,
        branchId: transaction.store_id,
        branch_id: transaction.store_id,
        storeName: transaction.store_name,
        store_name: transaction.store_name,
        branchName: transaction.store_name,
        branch_name: transaction.store_name,
        status: nextStatus,
        refundReference,
        refund_reference: refundReference,
        refundAmount,
        refund_amount: refundAmount
      },
      pendingInventoryReturnCount,
      refund: {
        reference: refundReference,
        receiptNumber: normalizeReceiptNumber(transaction.reference_number),
        transactionId: transaction.id,
        refundType: allReturned ? "Full" : "Partial",
        refundAmount,
        grossRefundAmount,
        discountRefundAmount,
        status: nextStatus,
        inventoryAdjustments,
        loyaltyAdjustment
      },
      receipt: refreshedReceipt
    };
    queueNotification(async function () {
      await notifySaleReturned(response, requester);
      await syncLowStockNotifications();
    });
    return response;
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

async function createPendingRefundReturn(connection, transaction, item, refundReference, reason) {
  const productId = positiveId(item.product_id);
  const variantId = positiveId(item.variant_id);
  if (!productId || (!variantId && !Number(item.track_stock || 0)) || Number(item.refundQuantity || 0) <= 0) return false;
  await connection.execute(
    `INSERT INTO cashier_refund_return_items
     (refund_reference, transaction_id, transaction_item_id, receipt_number, product_id, variant_id,
      item_name, variant_name, quantity_refunded, quantity_pending, stock_unit, store_id, store_name, refund_reason)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      refundReference,
      transaction.id,
      item.id,
      transaction.reference_number,
      productId,
      variantId || null,
      item.item_name,
      item.variant_name || null,
      item.refundQuantity,
      item.refundQuantity,
      item.stock_unit || "pcs",
      transaction.store_id,
      transaction.store_name,
      reason
    ]
  );
  return true;
}

async function listPendingRefundReturns(user) {
  await ensureCashierTransactionTables();
  await ensureInventoryBatches();
  if (noStoreAccess(user)) return [];
  const storeIds = accessibleStoreIds(user);
  const params = [];
  let storeFilter = "";
  if (storeIds.length) {
    storeFilter = " AND returned.store_id IN (" + storeIds.map(function () { return "?"; }).join(",") + ")";
    params.push(...storeIds);
  }
  const [rows] = await pool.execute(
    `SELECT returned.id, returned.refund_reference, returned.receipt_number, returned.product_id,
            returned.variant_id, returned.item_name, returned.variant_name,
            returned.quantity_refunded, returned.quantity_pending, returned.stock_unit,
            returned.store_id, COALESCE(stores.name, returned.store_name) AS store_name,
            returned.refund_reason, returned.created_at,
            COALESCE(
              GROUP_CONCAT(DISTINCT DATE_FORMAT(batches.expiration_date, '%Y-%m-%d')
                ORDER BY batches.expiration_date SEPARATOR ', '),
              DATE_FORMAT(products.expiration_date, '%Y-%m-%d')
            ) AS original_expiration_dates,
            MAX(CASE WHEN batches.expiration_date < CURRENT_DATE THEN 1 ELSE 0 END) AS has_expired_batch,
            MAX(CASE WHEN products.expiration_date < CURRENT_DATE THEN 1 ELSE 0 END) AS product_is_expired
     FROM cashier_refund_return_items AS returned
     LEFT JOIN stores ON stores.id = returned.store_id
     LEFT JOIN products ON products.id = returned.product_id
     LEFT JOIN inventory_batch_movements AS sold
       ON sold.reference_type = 'cashier_transaction_item'
      AND sold.reference_id = returned.transaction_item_id
      AND sold.movement_type = 'sale'
     LEFT JOIN inventory_batches AS batches ON batches.id = sold.batch_id
     WHERE returned.quantity_pending > 0 ${storeFilter}
     GROUP BY returned.id, returned.refund_reference, returned.receipt_number, returned.product_id,
              returned.variant_id, returned.item_name, returned.variant_name,
              returned.quantity_refunded, returned.quantity_pending, returned.stock_unit,
              returned.store_id, stores.name, returned.store_name, returned.refund_reason, returned.created_at,
              products.expiration_date
     ORDER BY returned.created_at DESC, returned.id DESC`,
    params
  );
  return rows.map(function (row) {
    return Object.assign({}, row, {
      id: Number(row.id),
      product_id: row.product_id === null ? null : Number(row.product_id),
      variant_id: row.variant_id === null ? null : Number(row.variant_id),
      quantity_refunded: Number(row.quantity_refunded || 0),
      quantity_pending: Number(row.quantity_pending || 0),
      store_id: Number(row.store_id || 0),
      is_expired: Number(row.has_expired_batch || 0) > 0 || Number(row.product_is_expired || 0) > 0
    });
  });
}

async function recordRefundReturnDisposition(body, user) {
  const input = body || {};
  const returnId = positiveId(input.returnId || input.return_id || input.sourceId || input.source_id);
  const requestId = clean(input.requestId);
  const action = clean(input.action).toLowerCase();
  const quantity = stock(input.quantity);
  const safetyConfirmed = input.safetyConfirmed === true;
  const reason = clean(input.reason);
  if (!returnId) throw httpError(400, "A valid refund return item is required.");
  if (!requestId || requestId.length > 64) throw httpError(400, "A valid action request ID is required.");
  if (!["salable", "damaged", "donation", "disposal"].includes(action)) throw httpError(400, "Select a valid refund item action.");
  if (!quantity) throw httpError(400, "Enter a valid quantity.");
  if ((action === "salable" || action === "donation") && !safetyConfirmed) {
    throw httpError(400, "Confirm the returned item was inspected and is safe for this action.");
  }
  if (action === "damaged" && !safetyConfirmed) {
    throw httpError(400, "Confirm the returned item was inspected and is damaged.");
  }
  await ensureCashierTransactionTables();
  await ensureInventoryBatches();
  await ensureInventoryAlertDispositionTables();
  if (noStoreAccess(user)) throw httpError(403, "You do not have access to this branch.");

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [existing] = await connection.execute(
      "SELECT id FROM inventory_alert_dispositions WHERE request_id = ? LIMIT 1",
      [requestId]
    );
    if (existing.length) {
      await connection.rollback();
      return { message: "This action was already recorded.", duplicate: true };
    }
    const [returnRows] = await connection.execute(
      `SELECT * FROM cashier_refund_return_items WHERE id = ? FOR UPDATE`,
      [returnId]
    );
    const returned = returnRows[0];
    if (!returned || Number(returned.quantity_pending || 0) <= 0) {
      throw httpError(409, "This refund return has already been fully processed.");
    }
    const storeId = Number(returned.store_id || 0);
    const storeIds = accessibleStoreIds(user);
    if (storeIds.length && !storeIds.includes(storeId)) throw httpError(403, "You do not have access to this branch.");
    if (quantity > Number(returned.quantity_pending || 0)) {
      throw httpError(400, "The quantity is higher than the pending returned quantity.");
    }
    validateRefundReturnQuantity(quantity, returned.stock_unit);
    const [expiryRows] = await connection.execute(
      `SELECT MAX(CASE WHEN batches.expiration_date IS NOT NULL AND batches.expiration_date < CURRENT_DATE THEN 1 ELSE 0 END) AS expired_batch,
              MAX(CASE WHEN products.expiration_date IS NOT NULL AND products.expiration_date < CURRENT_DATE THEN 1 ELSE 0 END) AS product_expired,
              MIN(batches.expiration_date) AS expiration_date
       FROM products
       LEFT JOIN inventory_batch_movements AS sold
         ON sold.movement_type = 'sale'
        AND sold.reference_type = 'cashier_transaction_item'
        AND sold.reference_id = ?
       LEFT JOIN inventory_batches AS batches ON batches.id = sold.batch_id
       WHERE products.id = ?
       LIMIT 1`,
      [returned.transaction_item_id, returned.product_id]
    );
    const expiry = expiryRows[0] || {};
    const returnedItemExpired = Number(expiry.expired_batch || 0) > 0 || Number(expiry.product_expired || 0) > 0;
    if (returnedItemExpired && action !== "disposal") {
      throw httpError(409, "Expired returned items can only be disposed; salable, damaged, and donation actions are unavailable.");
    }

    let stockBefore = null;
    let stockAfter = null;
    if (action === "salable") {
      const [transactionRows] = await connection.execute(
        `SELECT * FROM cashier_transactions WHERE id = ? AND store_id = ? LIMIT 1 FOR UPDATE`,
        [returned.transaction_id, storeId]
      );
      const transaction = transactionRows[0];
      const [itemRows] = await connection.execute(
        `SELECT cashier_transaction_items.*, products.track_stock, products.default_purchase_cost,
                products.cost, products.expiration_date, products.stock_unit
         FROM cashier_transaction_items
         LEFT JOIN products ON products.id = cashier_transaction_items.product_id
         WHERE cashier_transaction_items.id = ? AND cashier_transaction_items.transaction_id = ?
         LIMIT 1 FOR UPDATE`,
        [returned.transaction_item_id, returned.transaction_id]
      );
      const item = itemRows[0];
      if (!transaction || !item || !item.product_id) throw httpError(409, "The original inventory item is no longer available for this refund.");
      const product = {
        id: Number(item.product_id),
        name: item.item_name,
        default_purchase_cost: item.default_purchase_cost ?? item.unit_cost,
        cost: item.cost,
        expiration_date: item.expiration_date
      };
      const variantId = positiveId(item.variant_id);
      const storeStock = variantId
        ? await lockVariantStock(connection, product, variantId, storeId)
        : await lockStoreStock(connection, product, storeId, false);
      if (!storeStock) throw httpError(409, "The original product or variant is no longer registered in its refund branch.");
      stockBefore = Number(storeStock.inStock || 0);
      const restoredFromOriginalBatches = await restoreInventoryBatchAllocations(connection, item.id, quantity);
      stockAfter = variantId
        ? await setVariantStoreStock(connection, product, variantId, storeId, stock(stockBefore + quantity), {
          skipBatchSync: restoredFromOriginalBatches,
          unitCost: item.unit_cost,
          sourceType: "refund",
          sourceReference: returned.refund_reference
        })
        : await setStoreStock(connection, product, storeId, stock(stockBefore + quantity), false, {
          skipBatchSync: restoredFromOriginalBatches,
          unitCost: item.unit_cost,
          sourceType: "refund",
          sourceReference: returned.refund_reference
        });
      await connection.execute(
        `INSERT INTO inventory_history
         (product_id, variant_id, item_name, store_id, store_name, employee_id, employee_name, created_by,
          reason, notes, stock_before, adjustment, stock_after, unit_cost, reference)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Refund Return', ?, ?, ?, ?, ?, ?)`,
        [
          item.product_id,
          variantId || null,
          item.item_name,
          storeId,
          returned.store_name,
          positiveId(user && user.id) || null,
          userDisplayName(user),
          userDisplayName(user),
          ["Inspected and returned to salable stock", "Refund " + returned.refund_reference, reason].filter(Boolean).join(". "),
          stockBefore,
          quantity,
          stockAfter,
          storeStock.unitCost ?? item.unit_cost ?? item.default_purchase_cost ?? 0,
          returned.refund_reference
        ]
      );
    } else if (action === "damaged") {
      const [itemRows] = await connection.execute(
        `SELECT cashier_transaction_items.product_id, cashier_transaction_items.variant_id,
                cashier_transaction_items.item_name, cashier_transaction_items.variant_name,
                cashier_transaction_items.unit_cost, products.stock_unit,
                products.default_purchase_cost, products.cost
         FROM cashier_transaction_items
         LEFT JOIN products ON products.id = cashier_transaction_items.product_id
         WHERE cashier_transaction_items.id = ? AND cashier_transaction_items.transaction_id = ?
         LIMIT 1 FOR UPDATE`,
        [returned.transaction_item_id, returned.transaction_id]
      );
      const item = itemRows[0];
      if (!item || !item.product_id) throw httpError(409, "The original inventory item is no longer available for this refund.");
      const variantId = positiveId(item.variant_id);
      const product = {
        id: Number(item.product_id),
        name: item.item_name || returned.item_name,
        default_purchase_cost: item.default_purchase_cost ?? item.unit_cost,
        cost: item.cost
      };
      const storeStock = variantId
        ? await lockVariantStock(connection, product, variantId, storeId)
        : await lockStoreStock(connection, product, storeId, false);
      if (!storeStock) throw httpError(409, "The original product or variant is no longer registered in its refund branch.");
      stockBefore = Number(storeStock.inStock || 0);
      const batchId = await recordInventoryBatch(connection, {
        productId: item.product_id,
        variantId: variantId || null,
        storeId,
        quantity,
        unitCost: Number(item.unit_cost ?? storeStock.unitCost ?? item.default_purchase_cost ?? item.cost ?? 0),
        expirationDate: dateOnly(expiry.expiration_date) || null,
        stockCondition: "damaged",
        sourceType: "refund",
        sourceReference: returned.refund_reference
      });
      stockAfter = variantId
        ? await setVariantStoreStock(connection, product, variantId, storeId, stockBefore + quantity, { skipBatchSync: true })
        : await setStoreStock(connection, product, storeId, stockBefore + quantity, false, { skipBatchSync: true });
      await connection.execute(
        `INSERT INTO inventory_alert_damage_stock
         (source_type, source_id, product_id, variant_id, product_name, store_id, store_name,
          stock_unit, expiration_date, quantity_initial, quantity_remaining)
         VALUES ('Refund Batches', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          batchId,
          item.product_id,
          positiveId(item.variant_id) || null,
          item.variant_name && !String(item.item_name || "").toLowerCase().endsWith(" - " + String(item.variant_name).toLowerCase())
            ? String(item.item_name || returned.item_name) + " - " + String(item.variant_name)
            : item.item_name || returned.item_name,
          storeId,
          returned.store_name,
          item.stock_unit || returned.stock_unit || "pcs",
          dateOnly(expiry.expiration_date) || null,
          quantity,
          quantity
        ]
      );
      const productName = item.variant_name
        ? String(item.item_name || returned.item_name) + " - " + String(item.variant_name)
        : String(item.item_name || returned.item_name);
      await connection.execute(
        `INSERT INTO inventory_history
         (product_id, variant_id, item_name, store_id, store_name, employee_id, employee_name, created_by,
          reason, notes, stock_before, adjustment, stock_after, unit_cost, reference)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Refund Return', ?, ?, ?, ?, ?, ?)`,
        [
          item.product_id,
          variantId || null,
          productName,
          storeId,
          returned.store_name,
          positiveId(user && user.id) || null,
          userDisplayName(user),
          userDisplayName(user),
          ["Refund item inspected and recorded as damaged", "Refund " + returned.refund_reference, reason].filter(Boolean).join(". "),
          stockBefore,
          quantity,
          stockAfter,
          Number(item.unit_cost ?? storeStock.unitCost ?? item.default_purchase_cost ?? item.cost ?? 0),
          returned.refund_reference
        ]
      );
    }

    await connection.execute(
      `UPDATE cashier_refund_return_items
       SET quantity_pending = quantity_pending - ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND quantity_pending >= ?`,
      [quantity, returnId, quantity]
    );
    await connection.execute(
      `INSERT INTO inventory_alert_dispositions
       (request_id, alert_type, source_type, source_id, product_id, variant_id, product_name, store_id, store_name,
        action_type, quantity, stock_unit, reason, safety_confirmed, created_by)
       VALUES (?, 'refund-return', 'Cashier Refund', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        requestId,
        returnId,
        returned.product_id,
        returned.variant_id,
        returned.item_name,
        storeId,
        returned.store_name,
        action,
        quantity,
        returned.stock_unit || "pcs",
        reason || null,
        safetyConfirmed ? 1 : 0,
        userDisplayName(user)
      ]
    );
    await connection.commit();
    return {
      message: action === "salable"
        ? "Inspected refund item returned to salable stock."
        : action === "damaged"
          ? "Refund item recorded as damaged stock and excluded from sales."
        : action === "donation"
          ? "Refund item donation recorded."
          : "Refund item disposal recorded.",
      remainingQuantity: stock(Number(returned.quantity_pending || 0) - quantity),
      stockBefore,
      stockAfter
    };
  } catch (error) {
    await connection.rollback().catch(function () {});
    if (error && error.code === "ER_DUP_ENTRY") return { message: "This action was already recorded.", duplicate: true };
    throw error;
  } finally {
    connection.release();
  }
}

function validateRefundReturnQuantity(quantity, stockUnit) {
  if (!/^(kg|g|l|ml)$/i.test(String(stockUnit || "").trim()) && !Number.isInteger(quantity)) {
    throw httpError(400, "Enter a whole-number quantity for items measured in pieces.");
  }
}

function dateOnly(value) {
  if (!value) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

async function logReceiptReprint(identifier, requester) {
  await ensureCashierTransactionTables();
  const transaction = await readTransaction(identifier, requester);
  const [result] = await pool.execute(
    `INSERT INTO cashier_receipt_reprint_audit_logs
     (receipt_id, receipt_number, transaction_id, user_id, user_name, store_id, store_name)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      transaction.id,
      transaction.reference_number,
      transaction.id,
      positiveId(requester && requester.id),
      userDisplayName(requester),
      transaction.store_id || null,
      transaction.store_name || null
    ]
  );
  return {
    message: "Receipt reprint logged.",
    reprint: {
      id: result.insertId,
      receiptId: transaction.id,
      receiptNumber: normalizeReceiptNumber(transaction.reference_number),
      transactionId: transaction.id,
      user: userDisplayName(requester),
      branch: transaction.store_name || "",
      createdAt: new Date().toISOString()
    }
  };
}

async function readTransaction(identifier, user) {
  if (noStoreAccess(user)) throw httpError(403, "Unauthorized access.");
  const value = clean(identifier);
  if (!value) throw httpError(400, "Receipt id is required.");
  const byId = Number(value);
  const isId = Number.isInteger(byId) && byId > 0;
  const params = isId ? [byId] : [value, normalizeReceiptNumber(value)];
  const filters = [isId
    ? "cashier_transactions.id = ?"
    : "(cashier_transactions.reference_number = ? OR " + receiptNumberWithoutNbspSql("cashier_transactions.reference_number") + " = ?)"];
  applyAccessFilter(filters, params, user);
  const [rows] = await pool.execute(
    `SELECT * FROM cashier_transactions WHERE ${filters.join(" AND ")} LIMIT 1`,
    params
  );
  if (!rows[0]) throw httpError(404, "Receipt was not found.");
  return rows[0];
}

async function lockTransaction(connection, identifier, user) {
  if (noStoreAccess(user)) throw httpError(403, "Unauthorized access.");
  const value = clean(identifier);
  if (!value) throw httpError(400, "Receipt id is required.");
  const byId = Number(value);
  const isId = Number.isInteger(byId) && byId > 0;
  const params = isId ? [byId] : [value, normalizeReceiptNumber(value)];
  const filters = [isId
    ? "id = ?"
    : "(reference_number = ? OR " + receiptNumberWithoutNbspSql("reference_number") + " = ?)"];
  const [rows] = await connection.execute(
    `SELECT * FROM cashier_transactions WHERE ${filters.join(" AND ")} LIMIT 1 FOR UPDATE`,
    params
  );
  const transaction = rows[0];
  if (!transaction) throw httpError(404, "Receipt was not found.");
  const storeIds = accessibleStoreIds(user);
  if (storeIds.length && !storeIds.includes(Number(transaction.store_id))) {
    throw httpError(403, "Receipt belongs to another branch.");
  }
  return transaction;
}

function applyAccessFilter(filters, params, user) {
  const storeIds = accessibleStoreIds(user);
  if (!storeIds.length) return;
  filters.push("cashier_transactions.store_id IN (" + storeIds.map(() => "?").join(",") + ")");
  params.push(...storeIds);
}

async function listTransactionItems(connection, transactionId) {
  const [rows] = await connection.execute(
    `SELECT cashier_transaction_items.*, products.track_stock, products.sold_by, products.stock_unit,
            products.default_purchase_cost, products.cost, products.expiration_date
     FROM cashier_transaction_items
     LEFT JOIN products ON products.id = cashier_transaction_items.product_id
     WHERE cashier_transaction_items.transaction_id = ?
     ORDER BY cashier_transaction_items.id
     FOR UPDATE`,
    [transactionId]
  );
  return rows;
}

function normalizeRefundItems(refundType, requestedItems, saleItems) {
  const byItemId = new Map();
  saleItems.forEach(function (item) {
    byItemId.set(Number(item.id), item);
  });
  if (refundType === "full") {
    return saleItems.map(function (item) {
      const remaining = stock(Number(item.quantity || 0) - Number(item.returned_quantity || 0));
      return Object.assign({}, item, { refundQuantity: remaining });
    }).filter(function (item) {
      return item.refundQuantity > 0;
    });
  }
  return (Array.isArray(requestedItems) ? requestedItems : []).map(function (entry) {
    const itemId = positiveId(entry.itemId || entry.item_id || entry.id);
    const item = byItemId.get(itemId);
    if (!item) throw httpError(404, "Refunded item was not found in the receipt.");
    const requestedQuantity = stock(entry.quantity || entry.refundQuantity || entry.refund_quantity);
    if (requestedQuantity <= 0) return null;
    const remaining = stock(Number(item.quantity || 0) - Number(item.returned_quantity || 0));
    if (requestedQuantity > remaining) {
      throw httpError(400, "Refund quantity is higher than the remaining quantity for " + item.item_name + ".");
    }
    return Object.assign({}, item, { refundQuantity: requestedQuantity });
  }).filter(Boolean);
}

async function restoreRefundedStock(connection, transaction, item, quantity, requester, authorization, refundReference, reason, output) {
  const restoreQuantity = stock(quantity);
  const variantId = positiveId(item.variant_id);
  const isVariant = Boolean(variantId);
  if (restoreQuantity <= 0 || (!isVariant && !Number(item.track_stock || 0)) || !item.product_id) return;
  const product = {
    id: item.product_id,
    name: item.item_name,
    default_purchase_cost: item.default_purchase_cost ?? item.unit_cost,
    cost: item.cost,
    expiration_date: item.expiration_date
  };
  const storeStock = isVariant
    ? await lockVariantStock(connection, product, variantId, transaction.store_id)
    : await lockStoreStock(connection, product, transaction.store_id, false);
  if (!storeStock) throw httpError(409, "The original variant is no longer registered in its sale branch.");
  const stockBefore = Number(storeStock.inStock || 0);
  const restoredFromOriginalBatches = await restoreInventoryBatchAllocations(connection, item.id, restoreQuantity);
  const stockAfter = isVariant
    ? await setVariantStoreStock(
      connection,
      product,
      variantId,
      transaction.store_id,
      stock(stockBefore + restoreQuantity),
      { skipBatchSync: restoredFromOriginalBatches }
    )
    : await setStoreStock(
      connection,
      product,
      transaction.store_id,
      stock(stockBefore + restoreQuantity),
      false,
      { skipBatchSync: restoredFromOriginalBatches }
    );
  const authorizationNote = authorization.approved_by_name
    ? "Authorized by " + authorization.approved_by_name + ". "
    : "Authorization not required. ";
  await connection.execute(
    `INSERT INTO inventory_history
     (product_id, variant_id, item_name, store_id, store_name, employee_id, employee_name, created_by,
      reason, notes, stock_before, adjustment, stock_after, unit_cost, reference)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Refund', ?, ?, ?, ?, ?, ?)`,
    [
      item.product_id,
      isVariant ? variantId : null,
      item.item_name,
      transaction.store_id,
      transaction.store_name,
      positiveId(requester && requester.id),
      userDisplayName(requester),
      userDisplayName(requester),
      authorizationNote + reason,
      stockBefore,
      restoreQuantity,
      stockAfter,
      storeStock.unitCost ?? item.default_purchase_cost ?? item.unit_cost,
      refundReference
    ]
  );
  output.push({
    productId: item.product_id,
    productName: item.item_name,
    variantId: isVariant ? variantId : null,
    variantName: item.variant_name || "",
    quantity: restoreQuantity,
    stockBefore,
    stockAfter,
    branchId: transaction.store_id,
    branchName: transaction.store_name
  });
}

async function applyRefundLoyaltyAdjustments(connection, transaction, refundState) {
  const earnedPointsAdjustment = await reverseRefundedLoyaltyPoints(connection, transaction, refundState);
  const rewardPointRestorations = await restoreRefundedRewardPoints(connection, transaction, refundState);
  if (!earnedPointsAdjustment && !rewardPointRestorations.length) return null;
  return {
    earnedPointsAdjustment,
    earned_points_adjustment: earnedPointsAdjustment,
    rewardPointRestorations,
    reward_point_restorations: rewardPointRestorations
  };
}

async function reverseRefundedLoyaltyPoints(connection, transaction, refundState) {
  const accountId = positiveId(transaction.customer_account_id);
  const earned = positiveId(transaction.loyalty_points_earned);
  if (!accountId || !earned) return null;
  await expireCustomerPointsInTransaction(connection, accountId);
  const [accountRows] = await connection.execute(
    `SELECT id, user_id, points_balance
     FROM customer_loyalty_accounts_live
     WHERE id = ?
     FOR UPDATE`,
    [accountId]
  );
  const account = accountRows[0];
  if (!account) return null;
  const [ledgerRows] = await connection.execute(
    `SELECT COALESCE(SUM(CASE WHEN points_delta < 0 THEN -points_delta ELSE 0 END), 0) AS reversed_points
     FROM customer_loyalty_ledger_live
     WHERE customer_account_id = ?
       AND reference_type = 'refund'
       AND reference_id = ?`,
    [accountId, transaction.reference_number]
  );
  const alreadyReversed = positiveId(ledgerRows[0] && ledgerRows[0].reversed_points);
  const finalPurchaseAmount = money(Math.max(0, Number(transaction.total_amount || 0) - Number(refundState.cumulativeRefundAmount || 0)));
  const eligiblePointsAfterRefund = refundState.isFullRefund ? 0 : await calculateLoyaltyPointsForPurchase(finalPurchaseAmount);
  const target = refundLoyaltyReversalTarget(transaction, {
    eligiblePointsAfterRefund,
    alreadyReversed
  });
  const balance = positiveId(account.points_balance);
  if (target <= 0) return null;
  const balanceDeducted = Math.min(balance, target);
  const nextBalance = Math.max(0, balance - target);
  await connection.execute(
    "UPDATE customer_loyalty_accounts_live SET points_balance = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
    [nextBalance, accountId]
  );
  await connection.execute(
    `INSERT INTO customer_loyalty_ledger_live
     (customer_account_id, user_id, store_id, store_name, action, points_delta, balance_after,
      reference_type, reference_id, idempotency_key, note)
     VALUES (?, ?, ?, ?, 'adjusted', ?, ?, 'refund', ?, ?, ?)`,
    [
      accountId,
      account.user_id,
      transaction.store_id || null,
      transaction.store_name || null,
      -target,
      nextBalance,
      transaction.reference_number,
      ["refund", accountId, refundState.refundReference].join(":").slice(0, 190),
      "Refund " + refundState.refundReference
    ]
  );
  return {
    customerAccountId: accountId,
    pointsReversed: target,
    points_reversed: target,
    balanceDeducted,
    balance_deducted: balanceDeducted,
    balanceAfter: nextBalance,
    balance_after: nextBalance,
    eligiblePointsAfterRefund,
    eligible_points_after_refund: eligiblePointsAfterRefund,
    targetPointsToReverse: target,
    target_points_to_reverse: target,
    reference: refundState.refundReference
  };
}

async function restoreRefundedRewardPoints(connection, transaction, refundState) {
  const refundedRewardProductIds = refundedRewardProducts(refundState.refundedItems);
  if (!refundState.isFullRefund && !refundedRewardProductIds.size) return [];
  const [claimRows] = await connection.execute(
    `SELECT customer_reward_claims_live.id, customer_reward_claims_live.customer_account_id,
            customer_reward_claims_live.user_id, customer_reward_claims_live.reward_name,
            customer_reward_claims_live.points_used, customer_reward_claims_live.redemption_code,
            redeem_items.product_id
     FROM customer_reward_claims_live
     LEFT JOIN redeem_items ON redeem_items.id = customer_reward_claims_live.redeem_item_id
     WHERE transaction_id = ?
       AND status = 'claimed'
       AND points_used > 0
     FOR UPDATE`,
    [transaction.id]
  );
  const restoreExpiresAtSql = claimRows.length
    ? loyaltyExpirationSql(await getLoyaltyConfiguration())
    : "NULL";
  const restorations = [];
  for (const claim of claimRows) {
    if (!refundState.isFullRefund && !refundedRewardProductIds.has(Number(claim.product_id || 0))) continue;
    const accountId = positiveId(claim.customer_account_id);
    const pointsUsed = positiveId(claim.points_used);
    if (!accountId || !pointsUsed) continue;
    const idempotencyKey = ["reward-refund", accountId, claim.id].join(":").slice(0, 190);
    const [existingRows] = await connection.execute(
      `SELECT id, balance_after
       FROM customer_loyalty_ledger_live
       WHERE idempotency_key = ?
       LIMIT 1`,
      [idempotencyKey]
    );
    if (existingRows[0]) {
      restorations.push({
        claimId: Number(claim.id),
        claim_id: Number(claim.id),
        pointsRestored: 0,
        points_restored: 0,
        balanceAfter: Number(existingRows[0].balance_after || 0),
        balance_after: Number(existingRows[0].balance_after || 0),
        alreadyRestored: true,
        already_restored: true
      });
      continue;
    }
    const [accountRows] = await connection.execute(
      `SELECT id, user_id, points_balance
       FROM customer_loyalty_accounts_live
       WHERE id = ?
       FOR UPDATE`,
      [accountId]
    );
    const account = accountRows[0];
    if (!account) continue;
    const nextBalance = positiveId(account.points_balance) + pointsUsed;
    await connection.execute(
      "UPDATE customer_loyalty_accounts_live SET points_balance = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
      [nextBalance, accountId]
    );
    await connection.execute(
      `INSERT INTO customer_loyalty_ledger_live
       (customer_account_id, user_id, store_id, store_name, action, points_delta, expires_at, balance_after,
        reference_type, reference_id, idempotency_key, note)
       VALUES (?, ?, ?, ?, 'adjusted', ?, ${restoreExpiresAtSql}, ?, 'reward_refund', ?, ?, ?)`,
      [
        accountId,
        account.user_id,
        transaction.store_id || null,
        transaction.store_name || null,
        pointsUsed,
        nextBalance,
        transaction.reference_number,
        idempotencyKey,
        "Reward points restored by refund " + refundState.refundReference
      ]
    );
    await connection.execute(
      `UPDATE customer_reward_claims_live
       SET status = 'cancelled',
           cancelled_at = CURRENT_TIMESTAMP,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [claim.id]
    );
    restorations.push({
      claimId: Number(claim.id),
      claim_id: Number(claim.id),
      redemptionCode: claim.redemption_code || "",
      redemption_code: claim.redemption_code || "",
      rewardName: claim.reward_name || "",
      reward_name: claim.reward_name || "",
      pointsRestored: pointsUsed,
      points_restored: pointsUsed,
      balanceAfter: nextBalance,
      balance_after: nextBalance
    });
  }
  return restorations;
}

function refundedRewardProducts(items) {
  const ids = new Set();
  (Array.isArray(items) ? items : []).forEach(function (item) {
    const productId = positiveId(item && item.product_id);
    const category = String(item && item.category || "").trim().toLowerCase();
    const unitPrice = Number(item && item.unit_price || 0);
    if (productId && (category === "reward" || unitPrice === 0)) ids.add(productId);
  });
  return ids;
}

function refundLoyaltyReversalTarget(transaction, state) {
  const earned = positiveId(transaction && transaction.loyalty_points_earned);
  const eligiblePointsAfterRefund = positiveId(state && state.eligiblePointsAfterRefund);
  const alreadyReversed = positiveId(state && state.alreadyReversed);
  const targetTotalReversal = Math.max(0, earned - eligiblePointsAfterRefund);
  return Math.max(0, targetTotalReversal - alreadyReversed);
}

async function consumeRefundAuthorization(connection, authorizationId, transaction, requester) {
  const [rows] = await connection.execute(
    `SELECT *
     FROM pos_authorization_audit_logs
     WHERE id = ?
       AND action_type = ?
       AND authorization_status = 'approved'
       AND requested_by = ?
       AND created_at >= DATE_SUB(NOW(), INTERVAL ${REFUND_AUTH_WINDOW_MINUTES} MINUTE)
     LIMIT 1
     FOR UPDATE`,
    [authorizationId, REFUND_AUTH_ACTION, positiveId(requester && requester.id)]
  );
  const authorization = rows[0];
  if (!authorization) throw authorizationError("tokenInvalid");
  if (authorization.consumed_at) throw authorizationError("tokenInvalid");
  if (authorization.store_id && Number(authorization.store_id) !== Number(transaction.store_id)) {
    throw authorizationError("tokenInvalid");
  }
  const reference = clean(authorization.transaction_reference);
  const validReferences = new Set([String(transaction.id), clean(transaction.reference_number)]);
  if (reference && !validReferences.has(reference)) throw authorizationError("tokenInvalid");
  return authorization;
}

function refundWithoutAuthorization() {
  return {
    approved_by: null,
    approved_by_name: null,
    approved_role: null
  };
}

async function resolveRefundAuthorization(connection, options) {
  if (options.authorizationId) {
    return consumeRefundAuthorization(connection, options.authorizationId, options.transaction, options.requester);
  }
  if (!options.authorizationRequired) return refundWithoutAuthorization();
  if (requesterCanApproveRefund(options.requester)) {
    return refundAuthorizedByRequester(options.requester);
  }
  throw authorizationError(options.authorizationRequired ? "tokenInvalid" : "required");
}

function requesterCanApproveRefund(requester) {
  const role = String(requester && requester.role || "").trim().toLowerCase();
  return role === "owner" || role === "manager" || role === "admin";
}

function refundAuthorizedByRequester(requester) {
  return {
    approved_by: positiveId(requester && requester.id) || null,
    approved_by_name: userDisplayName(requester),
    approved_role: titleRole(requester && requester.role)
  };
}

async function logAuthorizationAttempt(details) {
  const approver = details.approver || {};
  const branch = details.branch || {};
  const [result] = await pool.execute(
    `INSERT INTO pos_authorization_audit_logs
     (action_type, approved_by, approved_by_name, approved_role, requested_by, requested_by_name,
      store_id, store_name, reason, transaction_reference, authorization_status, failure_reason)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      details.actionType,
      approver.id || null,
      approver.full_name || null,
      approver.role ? titleRole(approver.role) : null,
      positiveId(details.requester && details.requester.id),
      userDisplayName(details.requester),
      branch.storeId || null,
      branch.storeName || null,
      details.reason || null,
      details.transactionReference || null,
      details.status,
      details.failureReason || null
    ]
  );
  return result.insertId;
}

async function uniqueRefundReference(connection) {
  return nextTransactionNumber(connection, "RF");
}

function normalizeRefundType(value) {
  const normalized = String(value || "").trim().toLowerCase();
  if (normalized === "full" || normalized === "full refund") return "full";
  if (normalized === "partial" || normalized === "partial refund") return "partial";
  return "";
}

function normalizeLoginIdentifier(value) {
  return clean(value).toLowerCase();
}

function clean(value) {
  return String(value || "").trim();
}

function positiveId(value) {
  const number = Number(value || 0);
  return Number.isInteger(number) && number > 0 ? number : 0;
}

function stock(value) {
  const number = Number(value || 0);
  if (!Number.isFinite(number)) return 0;
  return Math.max(0, Math.round(number * 1000) / 1000);
}

function money(value) {
  const number = Number(value || 0);
  if (!Number.isFinite(number)) return 0;
  return Math.max(0, Math.round((number + Number.EPSILON) * 100) / 100);
}

function titleRole(role) {
  const value = String(role || "").toLowerCase();
  if (value === "owner") return "Owner";
  if (value === "manager") return "Manager";
  return value || "";
}

function userDisplayName(user) {
  return clean(user && (user.fullName || user.full_name || user.name || user.username || user.email)) || "System";
}

module.exports = {
  authorizeReceiptRefund,
  logReceiptReprint,
  listPendingRefundReturns,
  processReceiptRefund,
  recordRefundReturnDisposition,
  refundLoyaltyReversalTarget
};
