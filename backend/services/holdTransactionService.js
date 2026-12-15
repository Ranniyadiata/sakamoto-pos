const pool = require("../config/database");
const {
  ensureCashierTransactionTables,
  ensureProductStoreAvailability,
  ensureProductVariantTables
} = require("./databaseSchemaService");
const { ensureCustomerLoyaltyTables, lookupCustomerByQr } = require("./customerLoyaltyService");
const { accessibleStoreIds, noStoreAccess } = require("../utils/storeAccess");
const { httpError } = require("../utils/httpError");
const { assertActiveBranch } = require("../utils/branchStatus");
const { nextTransactionNumber } = require("./transactionNumberService");

const HOLD_STATUS = "On Hold";

async function saveHoldTransaction(body, user) {
  await ensureProductStoreAvailability();
  await ensureProductVariantTables();
  await ensureCashierTransactionTables();
  await ensureCustomerLoyaltyTables();

  const cashierId = nullablePositiveId(user && user.id);
  if (!cashierId) throw httpError(401, "Authentication is required.");

  const draft = normalizeHoldDraft(body || {});
  if (!draft.cart.length) throw httpError(400, "Add at least one item before holding the transaction.");
  const customer = await resolveHoldCustomer(draft.attachedCustomer || body.customer || body.attachedCustomer || body);

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const storeId = resolveHoldStoreId(body || {}, draft, user || {});
    const branch = await assertActiveBranch(storeId, { connection });
    const storeName = branch.name || await storeNameFor(connection, storeId);
    const catalog = await loadHoldProducts(connection, draft.cart, storeId);
    const holdItems = normalizeHoldItems(draft.cart, catalog.products, catalog.variants, storeName);
    if (!holdItems.length) throw httpError(400, "Add at least one valid item before holding the transaction.");

    const totals = holdTotals(holdItems, draft);
    const discount = normalizeHoldDiscount(draft.selectedDiscount || body.selectedDiscount || {}, draft.discount);
    const payment = normalizeHoldPayment(draft, body || {});
    const payload = sanitizeHoldPayload(Object.assign({}, draft, {
      cart: holdItems.map(function (item) {
        return {
          product: item.product,
          quantity: item.quantity
        };
      }),
      discount: totals.discountAmount,
      selectedDiscount: discount.snapshot,
      paymentMethod: payment.paymentMethodKey,
      amountReceived: payment.amountReceived,
      attachedCustomer: customer.payload,
      heldAt: new Date().toISOString()
    }), customer.payload);

    const existingIdentifier = nullableText(body.heldTransactionId || body.held_transaction_id || draft.heldTransactionId || draft.held_transaction_id);
    let transactionId = null;
    let referenceNumber = "";
    if (existingIdentifier) {
      const existing = await lockCashierHold(connection, existingIdentifier, user);
      transactionId = existing.id;
      referenceNumber = existing.reference_number;
      await connection.execute("DELETE FROM cashier_transaction_items WHERE transaction_id = ?", [transactionId]);
      await connection.execute(
        `UPDATE cashier_transactions
         SET store_id = ?, store_name = ?, cashier_id = ?, cashier_name = ?,
             customer_user_id = ?, customer_account_id = ?, customer_code = ?,
             loyalty_points_earned = 0, status = ?,
             payment_method = ?, payment_provider = ?, payment_reference = ?, wallet_provider = ?,
             wallet_reference_number = ?, gcash_reference_number = ?, gcash_sender_name = ?,
             payment_notes = ?, amount_received = ?, amount_paid = 0,
             discount_amount = ?, discount_id = ?, discount_name = ?, discount_type = ?,
             discount_value = ?, receipt_profile_json = NULL, tax_profile_json = NULL,
             hold_payload_json = ?, total_amount = ?, resumed_at = NULL, updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [
          storeId,
          storeName,
          cashierId,
          employeeName(user),
          customer.userId,
          customer.accountId,
          customer.code,
          HOLD_STATUS,
          payment.paymentMethod,
          payment.paymentProvider,
          payment.paymentReference,
          payment.walletProvider,
          payment.walletReferenceNumber,
          payment.gcashReferenceNumber,
          payment.gcashSenderName,
          payment.paymentNotes,
          payment.amountReceivedNumber,
          totals.discountAmount,
          discount.id,
          discount.name,
          discount.type,
          discount.value,
          JSON.stringify(payload),
          totals.totalAmount,
          transactionId
        ]
      );
    } else {
      referenceNumber = await uniqueHoldReference(connection);
      const [result] = await connection.execute(
        `INSERT INTO cashier_transactions
         (reference_number, store_id, store_name, cashier_id, cashier_name, status,
          customer_user_id, customer_account_id, customer_code, loyalty_points_earned,
          payment_method, payment_provider, payment_reference, wallet_provider,
          wallet_reference_number, gcash_reference_number, gcash_sender_name, payment_notes,
          amount_received, amount_paid, discount_amount, discount_id, discount_name,
          discount_type, discount_value, receipt_profile_json, tax_profile_json,
          hold_payload_json, total_amount)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, NULL, NULL, ?, ?)`,
        [
          referenceNumber,
          storeId,
          storeName,
          cashierId,
          employeeName(user),
          HOLD_STATUS,
          customer.userId,
          customer.accountId,
          customer.code,
          payment.paymentMethod,
          payment.paymentProvider,
          payment.paymentReference,
          payment.walletProvider,
          payment.walletReferenceNumber,
          payment.gcashReferenceNumber,
          payment.gcashSenderName,
          payment.paymentNotes,
          payment.amountReceivedNumber,
          totals.discountAmount,
          discount.id,
          discount.name,
          discount.type,
          discount.value,
          JSON.stringify(payload),
          totals.totalAmount
        ]
      );
      transactionId = result.insertId;
    }

    await insertHoldItems(connection, transactionId, holdItems);
    const hold = await readHoldById(connection, transactionId, user);
    const itemRows = await readHoldItems(connection, transactionId);
    await connection.commit();
    return {
      message: "Transaction held.",
      holdTransaction: serializeHold(hold, { includeDraft: true, itemRows })
    };
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

async function listHoldTransactions(query, user) {
  await ensureCashierTransactionTables();
  await ensureCustomerLoyaltyTables();
  const cashierId = nullablePositiveId(user && user.id);
  if (!cashierId) throw httpError(401, "Authentication is required.");

  const params = [HOLD_STATUS, cashierId];
  const filters = [
    "cashier_transactions.status = ?",
    "cashier_transactions.cashier_id = ?"
  ];
  const allowedStoreIds = holdAccessibleStoreIds(user);
  if (allowedStoreIds.length) {
    filters.push("cashier_transactions.store_id IN (" + allowedStoreIds.map(function () { return "?"; }).join(", ") + ")");
    params.push(...allowedStoreIds);
  }
  const dateFrom = dateText(query && (query.dateFrom || query.date_from || query.from));
  const dateTo = dateText(query && (query.dateTo || query.date_to || query.to));
  if (dateFrom) {
    filters.push("cashier_transactions.created_at >= ?");
    params.push(dateFrom + " 00:00:00");
  }
  if (dateTo) {
    filters.push("cashier_transactions.created_at <= ?");
    params.push(dateTo + " 23:59:59");
  }

  const sortDirection = String(query && query.sort || "").toLowerCase() === "oldest" ? "ASC" : "DESC";
  const [rows] = await pool.execute(
    `SELECT cashier_transactions.*,
            COALESCE(hold_stores.name, cashier_transactions.store_name) AS resolved_store_name,
            customer_user.full_name AS customer_full_name,
            customer_user.email AS customer_email,
            customer_account.id AS resolved_customer_account_id,
            customer_account.customer_code AS resolved_customer_code,
            customer_account.qr_payload AS customer_qr_payload,
            customer_account.points_balance AS customer_points_balance,
            COALESCE(item_summary.item_quantity, 0) AS item_quantity,
            COALESCE(item_summary.item_lines, 0) AS item_lines
     FROM cashier_transactions
     LEFT JOIN stores AS hold_stores ON hold_stores.id = cashier_transactions.store_id
     LEFT JOIN customer_loyalty_accounts_live AS customer_account
       ON customer_account.id = cashier_transactions.customer_account_id
       OR (cashier_transactions.customer_account_id IS NULL AND customer_account.customer_code = cashier_transactions.customer_code)
     LEFT JOIN users AS customer_user ON customer_user.id = COALESCE(cashier_transactions.customer_user_id, customer_account.user_id)
     LEFT JOIN (
       SELECT transaction_id, SUM(quantity) AS item_quantity, COUNT(*) AS item_lines
       FROM cashier_transaction_items
       GROUP BY transaction_id
     ) AS item_summary ON item_summary.transaction_id = cashier_transactions.id
     WHERE ${filters.join(" AND ")}
     ORDER BY cashier_transactions.created_at ${sortDirection}
     LIMIT 500`,
    params
  );

  const search = String(query && query.search || "").trim().toLowerCase();
  const holds = rows.map(function (row) {
    return serializeHold(row, { includeDraft: false });
  }).filter(function (hold) {
    if (!search) return true;
    return String(hold.id).toLowerCase().includes(search) ||
      String(hold.referenceNumber || "").toLowerCase().includes(search) ||
      String(hold.customerName || "").toLowerCase().includes(search);
  });

  return {
    holdTransactions: holds,
    count: holds.length
  };
}

async function getHoldTransaction(identifier, user) {
  await ensureCashierTransactionTables();
  await ensureCustomerLoyaltyTables();
  const connection = await pool.getConnection();
  try {
    const hold = await readHoldByIdentifier(connection, identifier, user);
    const itemRows = await readHoldItems(connection, hold.id);
    return {
      holdTransaction: serializeHold(hold, { includeDraft: true, itemRows })
    };
  } finally {
    connection.release();
  }
}

async function resumeHoldTransaction(identifier, user) {
  await ensureCashierTransactionTables();
  await ensureCustomerLoyaltyTables();
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const cashierId = nullablePositiveId(user && user.id);
    const [cashierHolds] = await connection.execute(
      `SELECT *
       FROM cashier_transactions
       WHERE cashier_id = ?
         AND status = ?
       ORDER BY id
       FOR UPDATE`,
      [cashierId, HOLD_STATUS]
    );
    const requested = nullableText(identifier);
    if (!requested) throw httpError(400, "Hold transaction id is required.");
    const hold = cashierHolds.find(function (row) {
      return String(row.id) === requested || String(row.reference_number) === requested;
    });
    if (!hold) throw httpError(404, "Hold transaction was not found.");
    if (isCompletedHold(hold)) throw httpError(409, "This held transaction has already been completed.");
    assertHoldStoreAccess(hold, user);
    const activeHold = cashierHolds.find(function (row) {
      return !isCompletedHold(row) && row.resumed_at && Number(row.id) !== Number(hold.id);
    });
    if (activeHold) {
      throw httpError(409, "Complete or hold the currently resumed transaction before resuming another.");
    }
    await connection.execute(
      `UPDATE cashier_transactions
       SET resumed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND status = ?`,
      [hold.id, HOLD_STATUS]
    );
    const resumed = await readHoldById(connection, hold.id, user);
    const itemRows = await readHoldItems(connection, hold.id);
    await connection.commit();
    return {
      message: "Hold transaction resumed.",
      holdTransaction: serializeHold(resumed, { includeDraft: true, itemRows })
    };
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

async function getActiveHoldTransaction(user) {
  await ensureCashierTransactionTables();
  await ensureCustomerLoyaltyTables();
  const cashierId = nullablePositiveId(user && user.id);
  if (!cashierId) throw httpError(401, "Authentication is required.");
  const connection = await pool.getConnection();
  try {
    const allowedStoreIds = holdAccessibleStoreIds(user);
    const storeFilter = allowedStoreIds.length
      ? " AND cashier_transactions.store_id IN (" + allowedStoreIds.map(function () { return "?"; }).join(", ") + ")"
      : "";
    const params = [...allowedStoreIds, HOLD_STATUS, cashierId];
    const [rows] = await connection.execute(
      holdSelectSql("cashier_transactions.resumed_at IS NOT NULL" + storeFilter),
      params
    );
    if (!rows[0]) return { holdTransaction: null };
    const itemRows = await readHoldItems(connection, rows[0].id);
    return {
      holdTransaction: serializeHold(rows[0], { includeDraft: true, itemRows })
    };
  } finally {
    connection.release();
  }
}

async function deleteHoldTransaction(identifier, user) {
  await ensureCashierTransactionTables();
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const hold = await lockCashierHold(connection, identifier, user);
    await connection.execute("DELETE FROM cashier_transactions WHERE id = ? AND status = ?", [hold.id, HOLD_STATUS]);
    await connection.commit();
    return {
      message: "Hold transaction deleted.",
      holdTransaction: {
        id: hold.id,
        referenceNumber: hold.reference_number
      }
    };
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

async function deleteHeldTransactionForCompletedSale(connection, identifier, user) {
  const value = nullableText(identifier);
  if (!value) return null;
  const hold = await lockCashierHold(connection, value, user);
  const payload = parseJson(hold.hold_payload_json);
  payload.completedAt = new Date().toISOString();
  await connection.execute(
    `UPDATE cashier_transactions
     SET hold_payload_json = ?, resumed_at = NULL, updated_at = CURRENT_TIMESTAMP
     WHERE id = ? AND status = ?`,
    [JSON.stringify(payload), hold.id, HOLD_STATUS]
  );
  return {
    id: hold.id,
    referenceNumber: hold.reference_number,
    storeId: hold.store_id
  };
}

async function setCompletedHoldReceiptReference(connection, hold, receiptReference) {
  if (!hold || !hold.id || !nullableText(receiptReference)) return;
  const [rows] = await connection.execute(
    "SELECT hold_payload_json FROM cashier_transactions WHERE id = ? AND status = ? FOR UPDATE",
    [hold.id, HOLD_STATUS]
  );
  if (!rows[0]) return;
  const payload = parseJson(rows[0].hold_payload_json);
  if (!payload.completedAt) return;
  payload.completedReceiptReference = nullableText(receiptReference);
  await connection.execute(
    "UPDATE cashier_transactions SET hold_payload_json = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status = ?",
    [JSON.stringify(payload), hold.id, HOLD_STATUS]
  );
}

function normalizeHoldDraft(body) {
  const draft = body.draft || body.payload || body.hold || body;
  const cart = Array.isArray(draft.cart) ? draft.cart : Array.isArray(draft.items) ? draft.items : [];
  return Object.assign({}, draft, {
    cart: cart.map(normalizeHoldCartEntry).filter(Boolean),
    selectedDiscount: draft.selectedDiscount || draft.selected_discount || body.selectedDiscount || null,
    attachedCustomer: draft.attachedCustomer || draft.attached_customer || body.attachedCustomer || body.customer || null,
    paymentMethod: draft.paymentMethod || draft.payment_method || body.paymentMethod || body.payment_method || "cash",
    amountReceived: draft.amountReceived ?? draft.amount_received ?? body.amountReceived ?? body.amount_received ?? "0.00"
  });
}

function normalizeHoldCartEntry(entry) {
  const product = entry && (entry.product || entry);
  const productId = nullablePositiveId(entry && (entry.productId || entry.product_id) || product && product.id);
  const variantId = nullablePositiveId(entry && (entry.variantId || entry.variant_id) ||
    product && (product.variantId || product.variant_id));
  const quantity = roundStock(entry && entry.quantity);
  if (!productId || quantity <= 0) return null;
  return {
    productId,
    variantId,
    quantity,
    product: Object.assign({}, product || {}, { id: productId })
  };
}

async function loadHoldProducts(connection, cart, storeId) {
  const ids = Array.from(new Set(cart.map(function (item) { return item.productId; }).filter(Boolean)));
  if (!ids.length) return { products: new Map(), variants: new Map() };
  const placeholders = ids.map(function () { return "?"; }).join(",");
  const [rows] = await connection.execute(
    `SELECT id, name, category, price, cost, default_purchase_cost, is_available, has_variants
     FROM products
     WHERE id IN (${placeholders})`,
    ids
  );
  const variantIds = Array.from(new Set(cart.map(function (item) {
    return Number(item.variantId || 0);
  }).filter(function (id) {
    return Number.isInteger(id) && id > 0;
  })));
  const variants = new Map();
  if (variantIds.length) {
    const variantPlaceholders = variantIds.map(function () { return "?"; }).join(",");
    const [variantRows] = await connection.execute(
      `SELECT product_variants.id, product_variants.product_id, product_variants.variant_name
       FROM product_variants
       INNER JOIN product_variant_store_inventory
         ON product_variant_store_inventory.variant_id = product_variants.id
        AND product_variant_store_inventory.store_id = ?
       WHERE product_variants.id IN (${variantPlaceholders})
         AND product_variants.product_id IN (${placeholders})
       FOR UPDATE`,
      [storeId].concat(variantIds, ids)
    );
    variantRows.forEach(function (row) {
      variants.set(Number(row.product_id) + ":" + Number(row.id), row);
    });
  }
  return {
    products: new Map(rows.map(function (row) {
      return [Number(row.id), row];
    })),
    variants
  };
}

function normalizeHoldItems(cart, productMap, variantMap, storeName) {
  return cart.map(function (entry) {
    const product = productMap.get(entry.productId);
    if (!product) throw httpError(404, "A cart item was not found.");
    const savedProduct = entry.product || {};
    const variantId = Number(entry.variantId || 0);
    const variant = variantId > 0
      ? variantMap.get(Number(product.id) + ":" + variantId)
      : null;
    if (variantId > 0) {
      const variantName = variant && variant.variant_name ||
        savedProduct.variantName || savedProduct.variant_name || ("Variant " + variantId);
      if (!Number(product.has_variants) || !Number(product.is_available || 0) || !variant) {
        throw httpError(
          400,
          product.name + " - " + variantName + " is not available for sale at " + (storeName || "the active branch") + "."
        );
      }
    } else {
      if (Number(product.has_variants)) {
        throw httpError(400, "Select a variant for " + product.name + " before holding the transaction.");
      }
      if (!Number(product.is_available || 0)) {
        throw httpError(400, product.name + " is not available for sale.");
      }
    }
    const price = roundMoney(savedProduct.price ?? savedProduct.unitPrice ?? product.price);
    return {
      productId: entry.productId,
      quantity: entry.quantity,
      unitPrice: price,
      unitCost: roundMoney(product.default_purchase_cost ?? product.cost),
      product: Object.assign({}, product, savedProduct, {
        id: entry.productId,
        name: savedProduct.name || product.name,
        category: savedProduct.category || product.category,
        price,
        variantId: variantId || savedProduct.variantId || savedProduct.variant_id || null,
        variantName: savedProduct.variantName || savedProduct.variant_name ||
          (variant && variant.variant_name) || ""
      })
    };
  });
}

function holdTotals(items, draft) {
  const subtotal = roundMoney(items.reduce(function (sum, item) {
    return sum + Number(item.unitPrice || 0) * Number(item.quantity || 0);
  }, 0));
  const selectedDiscountAmount = draft.selectedDiscount && draft.selectedDiscount.amount;
  const rawDiscount = Number(draft.discount ?? draft.discountAmount ?? draft.discount_amount ?? selectedDiscountAmount ?? 0);
  const discountAmount = Math.min(subtotal, Math.max(0, roundMoney(rawDiscount)));
  return {
    subtotal,
    discountAmount,
    totalAmount: roundMoney(Math.max(0, subtotal - discountAmount))
  };
}

function normalizeHoldDiscount(snapshot, discountAmount) {
  const source = snapshot || {};
  const amount = Math.max(0, roundMoney(discountAmount ?? source.amount));
  return {
    id: nullablePositiveId(source.id || source.discountId || source.discount_id),
    name: nullableText(source.name || source.discountName || source.discount_name),
    type: nullableText(source.type || source.discountType || source.discount_type),
    value: source.value === undefined || source.value === null || source.value === "" ? null : roundMoney(source.value),
    snapshot: {
      id: nullablePositiveId(source.id || source.discountId || source.discount_id),
      name: nullableText(source.name || source.discountName || source.discount_name) || "",
      type: nullableText(source.type || source.discountType || source.discount_type) || "",
      value: source.value === undefined || source.value === null || source.value === "" ? null : Number(source.value),
      restricted: Boolean(source.restricted || source.restrictedAccess || source.restricted_access),
      authorizationId: nullablePositiveId(source.authorizationId || source.authorization_id || source.discountAuthorizationId || source.discount_authorization_id),
      amount
    }
  };
}

async function resolveHoldCustomer(customer) {
  const source = customer && typeof customer === "object" ? customer : {};
  const lookupValue = nullableText(
    source.qrPayload ||
    source.qr_payload ||
    source.customerId ||
    source.customer_id ||
    source.customerCode ||
    source.customer_code ||
    source.code
  );
  if (!lookupValue) return emptyHoldCustomer();
  return normalizeHoldCustomer(await lookupCustomerByQr(lookupValue));
}

function normalizeHoldCustomer(customer) {
  const source = customer || {};
  const userId = nullablePositiveId(source.id || source.userId || source.user_id);
  const accountId = nullablePositiveId(source.loyaltyId || source.loyalty_id || source.customerAccountId || source.customer_account_id);
  const code = nullableText(source.customerId || source.customer_id || source.customerCode || source.customer_code || source.code);
  if (!accountId || !code) return emptyHoldCustomer();
  const fullName = nullableText(source.fullName || source.full_name || source.name);
  const pointsBalance = Number(source.pointsBalance ?? source.points_balance ?? 0);
  const payload = {
    id: userId,
    userId,
    user_id: userId,
    loyaltyId: accountId,
    loyalty_id: accountId,
    customerAccountId: accountId,
    customer_account_id: accountId,
    customerId: code,
    customer_id: code,
    customerCode: code,
    customer_code: code,
    fullName: fullName || "",
    full_name: fullName || "",
    email: nullableText(source.email) || "",
    mobile: nullableText(source.mobile || source.phone) || "",
    phone: nullableText(source.phone || source.mobile) || "",
    pointsBalance: Number.isFinite(pointsBalance) ? pointsBalance : 0,
    points_balance: Number.isFinite(pointsBalance) ? pointsBalance : 0
  };
  const qrPayload = nullableText(source.qrPayload || source.qr_payload);
  if (qrPayload) {
    payload.qrPayload = qrPayload;
    payload.qr_payload = qrPayload;
  }
  return {
    userId,
    accountId,
    code,
    payload
  };
}

function emptyHoldCustomer() {
  return {
    userId: null,
    accountId: null,
    code: null,
    payload: null
  };
}

function sanitizeHoldPayload(payload, attachedCustomer) {
  const next = Object.assign({}, payload || {});
  delete next.customer;
  delete next.customerName;
  delete next.customer_name;
  delete next.attached_customer;
  next.attachedCustomer = attachedCustomer || null;
  return next;
}

function normalizeHoldPayment(draft, body) {
  const rawMethod = nullableText(draft.paymentMethod || body.paymentMethod || body.payment_method) || "cash";
  const paymentMethodKey = paymentMethodStorageKey(rawMethod);
  const provider = nullableText(draft.paymentProvider || body.paymentProvider || body.payment_provider || body.provider);
  const walletProvider = nullableText(draft.walletProvider || body.walletProvider || body.wallet_provider || (paymentMethodKey === "ewallet" ? provider : null));
  const reference = nullableText(draft.paymentReference || body.paymentReference || body.payment_reference || body.reference);
  const amountReceived = draft.amountReceived ?? body.amountReceived ?? body.amount_received ?? "0.00";
  return {
    paymentMethodKey,
    paymentMethod: paymentMethodKey === "cash" ? "Cash" : paymentMethodKey === "ewallet" ? "Digital Wallet" : rawMethod,
    paymentProvider: provider,
    paymentReference: reference,
    walletProvider,
    walletReferenceNumber: nullableText(draft.walletReferenceNumber || body.walletReferenceNumber || body.wallet_reference_number || reference),
    gcashReferenceNumber: nullableText(draft.gcashReferenceNumber || body.gcashReferenceNumber || body.gcash_reference_number || reference),
    gcashSenderName: nullableText(draft.gcashSenderName || body.gcashSenderName || body.gcash_sender_name),
    paymentNotes: nullableText(draft.paymentNotes || body.paymentNotes || body.payment_notes),
    amountReceived,
    amountReceivedNumber: roundMoney(amountReceived)
  };
}

function paymentMethodStorageKey(value) {
  const key = String(value || "").trim().toLowerCase().replace(/[\s_-]+/g, "");
  if (key === "ewallet" || key === "digitalwallet" || key === "wallet" || key === "gcash") return "ewallet";
  return key === "cash" ? "cash" : String(value || "cash").trim();
}

async function insertHoldItems(connection, transactionId, holdItems) {
  for (const item of holdItems) {
    await connection.execute(
      `INSERT INTO cashier_transaction_items
       (transaction_id, product_id, item_name, category, quantity, unit_price, unit_cost, stock_before, stock_after)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0)`,
      [
        transactionId,
        item.productId,
        item.product.name || "Item",
        item.product.category || null,
        item.quantity,
        item.unitPrice,
        item.unitCost
      ]
    );
  }
}

async function readHoldById(connection, id, user) {
  const [rows] = await connection.execute(
    holdSelectSql("cashier_transactions.id = ?"),
    [id, HOLD_STATUS, nullablePositiveId(user && user.id)]
  );
  if (!rows[0]) throw httpError(404, "Hold transaction was not found.");
  if (isCompletedHold(rows[0])) throw httpError(409, "This held transaction has already been completed.");
  assertHoldStoreAccess(rows[0], user);
  return rows[0];
}

async function readHoldByIdentifier(connection, identifier, user) {
  const value = nullableText(identifier);
  if (!value) throw httpError(400, "Hold transaction id is required.");
  const byId = Number(value);
  const condition = Number.isInteger(byId) && byId > 0 ? "cashier_transactions.id = ?" : "cashier_transactions.reference_number = ?";
  const [rows] = await connection.execute(
    holdSelectSql(condition),
    [Number.isInteger(byId) && byId > 0 ? byId : value, HOLD_STATUS, nullablePositiveId(user && user.id)]
  );
  if (!rows[0]) throw httpError(404, "Hold transaction was not found.");
  if (isCompletedHold(rows[0])) throw httpError(409, "This held transaction has already been completed.");
  assertHoldStoreAccess(rows[0], user);
  return rows[0];
}

async function lockCashierHold(connection, identifier, user) {
  const value = nullableText(identifier);
  if (!value) throw httpError(400, "Hold transaction id is required.");
  const cashierId = nullablePositiveId(user && user.id);
  const byId = Number(value);
  const [rows] = await connection.execute(
    `SELECT *
     FROM cashier_transactions
     WHERE ${Number.isInteger(byId) && byId > 0 ? "id = ?" : "reference_number = ?"}
       AND status = ?
       AND cashier_id = ?
     LIMIT 1
     FOR UPDATE`,
    [Number.isInteger(byId) && byId > 0 ? byId : value, HOLD_STATUS, cashierId]
  );
  if (!rows[0]) throw httpError(404, "Hold transaction was not found.");
  if (isCompletedHold(rows[0])) throw httpError(409, "This held transaction has already been completed.");
  assertHoldStoreAccess(rows[0], user);
  return rows[0];
}

function holdSelectSql(identifierCondition) {
  return `SELECT cashier_transactions.*,
                 COALESCE(hold_stores.name, cashier_transactions.store_name) AS resolved_store_name,
                 customer_user.full_name AS customer_full_name,
                 customer_user.email AS customer_email,
                 customer_account.id AS resolved_customer_account_id,
                 customer_account.customer_code AS resolved_customer_code,
                 customer_account.qr_payload AS customer_qr_payload,
                 customer_account.points_balance AS customer_points_balance,
                 COALESCE(item_summary.item_quantity, 0) AS item_quantity,
                 COALESCE(item_summary.item_lines, 0) AS item_lines
          FROM cashier_transactions
          LEFT JOIN stores AS hold_stores ON hold_stores.id = cashier_transactions.store_id
          LEFT JOIN customer_loyalty_accounts_live AS customer_account
            ON customer_account.id = cashier_transactions.customer_account_id
            OR (cashier_transactions.customer_account_id IS NULL AND customer_account.customer_code = cashier_transactions.customer_code)
          LEFT JOIN users AS customer_user ON customer_user.id = COALESCE(cashier_transactions.customer_user_id, customer_account.user_id)
          LEFT JOIN (
            SELECT transaction_id, SUM(quantity) AS item_quantity, COUNT(*) AS item_lines
            FROM cashier_transaction_items
            GROUP BY transaction_id
          ) AS item_summary ON item_summary.transaction_id = cashier_transactions.id
          WHERE ${identifierCondition}
            AND cashier_transactions.status = ?
            AND cashier_transactions.cashier_id = ?
          LIMIT 1`;
}

function serializeHold(row, options) {
  const payload = parseJson(row.hold_payload_json);
  const completedAt = nullableText(payload.completedAt || payload.completed_at);
  const resumedAt = toIso(row.resumed_at);
  const customer = holdCustomerSnapshot(row);
  const customerName = customer ? nullableText(customer.fullName) : null;
  const hold = {
    id: row.id,
    referenceNumber: row.reference_number,
    reference_number: row.reference_number,
    createdAt: toIso(row.created_at),
    created_at: toIso(row.created_at),
    itemCount: Number(row.item_quantity || 0),
    itemLines: Number(row.item_lines || 0),
    totalAmount: roundMoney(row.total_amount),
    total_amount: roundMoney(row.total_amount),
    storeId: nullablePositiveId(row.store_id),
    store_id: nullablePositiveId(row.store_id),
    branchId: nullablePositiveId(row.store_id),
    branch_id: nullablePositiveId(row.store_id),
    storeName: nullableText(row.resolved_store_name === null || row.resolved_store_name === undefined ? row.store_name : row.resolved_store_name) || "",
    store_name: nullableText(row.resolved_store_name === null || row.resolved_store_name === undefined ? row.store_name : row.resolved_store_name) || "",
    branchName: nullableText(row.resolved_store_name === null || row.resolved_store_name === undefined ? row.store_name : row.resolved_store_name) || "",
    branch_name: nullableText(row.resolved_store_name === null || row.resolved_store_name === undefined ? row.store_name : row.resolved_store_name) || "",
    customerName: customerName || "—",
    customer_name: customerName || "—",
    customerCode: customer ? customer.customerId : "",
    customer_code: customer ? customer.customerId : "",
    hasLoyaltyCustomer: Boolean(customer),
    has_loyalty_customer: Boolean(customer),
    resumedAt,
    resumed_at: resumedAt,
    completedAt: completedAt ? toIso(completedAt) : "",
    completed_at: completedAt ? toIso(completedAt) : "",
    completedReceiptReference: nullableText(payload.completedReceiptReference || payload.completed_receipt_reference) || "",
    status: completedAt ? "Completed" : resumedAt ? "In Progress" : HOLD_STATUS
  };
  if (options && options.includeDraft) {
    hold.draft = fallbackDraft(payload, row, options.itemRows);
  }
  return hold;
}

function fallbackDraft(payload, row, itemRows) {
  const attachedCustomer = holdCustomerSnapshot(row);
  const savedCart = payload && Array.isArray(payload.cart) && payload.cart.length
    ? payload.cart
    : holdCartFromItemRows(itemRows);
  const draft = Object.assign({}, payload && typeof payload === "object" ? payload : {}, {
    cart: savedCart,
    discount: roundMoney(row.discount_amount),
    selectedDiscount: payload && payload.selectedDiscount || {
      id: row.discount_id || null,
      name: row.discount_name || "",
      type: row.discount_type || "",
      value: row.discount_value === null || row.discount_value === undefined ? null : Number(row.discount_value),
      amount: roundMoney(row.discount_amount)
    },
    subtotalAmount: roundMoney(savedCart.reduce(function (sum, entry) {
      const product = entry && entry.product || {};
      return sum + Number(product.price || product.unitPrice || 0) * Number(entry && entry.quantity || 0);
    }, 0)),
    totalAmount: roundMoney(row.total_amount),
    paymentMethod: payload && payload.paymentMethod || paymentMethodStorageKey(row.payment_method),
    amountReceived: String((payload && payload.amountReceived) ?? row.amount_received ?? "0.00"),
    attachedCustomer,
    heldTransactionId: row.id,
    heldTransactionReference: row.reference_number
  });
  return sanitizeHoldPayload(draft, attachedCustomer);
}

function holdCartFromItemRows(itemRows) {
  return (Array.isArray(itemRows) ? itemRows : []).map(function (item) {
    const productId = nullablePositiveId(item.product_id || item.productId);
    const quantity = roundStock(item.quantity);
    if (!productId || quantity <= 0) return null;
    const unitPrice = roundMoney(item.unit_price ?? item.unitPrice);
    return {
      product: {
        id: productId,
        name: nullableText(item.item_name || item.itemName) || "Item",
        category: nullableText(item.category) || "",
        price: unitPrice,
        unitPrice
      },
      quantity
    };
  }).filter(Boolean);
}

async function readHoldItems(connection, transactionId) {
  const [rows] = await connection.execute(
    `SELECT product_id, item_name, category, quantity, unit_price, unit_cost
     FROM cashier_transaction_items
     WHERE transaction_id = ?
     ORDER BY id`,
    [transactionId]
  );
  return rows;
}

function holdCustomerSnapshot(row) {
  const accountId = nullablePositiveId(row.resolved_customer_account_id);
  const code = nullableText(row.resolved_customer_code || row.customer_code);
  if (!accountId || !code) return null;
  const userId = nullablePositiveId(row.customer_user_id);
  const fullName = nullableText(row.customer_full_name);
  const pointsBalance = Number(row.customer_points_balance || 0);
  const customer = {
    id: userId,
    userId,
    user_id: userId,
    loyaltyId: accountId,
    loyalty_id: accountId,
    customerAccountId: accountId,
    customer_account_id: accountId,
    customerId: code,
    customer_id: code,
    customerCode: code,
    customer_code: code,
    fullName: fullName || "",
    full_name: fullName || "",
    email: nullableText(row.customer_email) || "",
    pointsBalance: Number.isFinite(pointsBalance) ? pointsBalance : 0,
    points_balance: Number.isFinite(pointsBalance) ? pointsBalance : 0
  };
  const qrPayload = nullableText(row.customer_qr_payload);
  if (qrPayload) {
    customer.qrPayload = qrPayload;
    customer.qr_payload = qrPayload;
  }
  return customer;
}

async function storeNameFor(connection, storeId) {
  const [rows] = await connection.execute("SELECT name FROM stores WHERE id = ? LIMIT 1", [storeId]);
  if (!rows[0]) throw httpError(400, "Selected branch was not found.");
  return rows[0].name || null;
}

function resolveHoldStoreId(body, draft, user) {
  const requested = nullablePositiveId(
    body.storeId || body.store_id || body.branchId || body.branch_id ||
    draft.storeId || draft.store_id || draft.branchId || draft.branch_id
  );
  const allowed = accessibleStoreIds(user);
  if (allowed.length) {
    if (requested) {
      if (!allowed.includes(requested)) throw httpError(403, "This cashier cannot hold sales for the selected branch.");
      return requested;
    }
    if (allowed.length === 1) return allowed[0];
    throw httpError(400, "Select a branch before holding the sale.");
  }
  if (requested) return requested;
  const fallback = nullablePositiveId(user.branchId || user.branch_id || user.storeId || user.store_id);
  if (fallback) return fallback;
  throw httpError(400, "Cashier holds require an assigned branch.");
}

function holdAccessibleStoreIds(user) {
  if (noStoreAccess(user)) {
    throw httpError(403, "Select an active branch before accessing hold transactions.");
  }
  return accessibleStoreIds(user);
}

function assertHoldStoreAccess(row, user) {
  const allowed = holdAccessibleStoreIds(user);
  if (!allowed.length) return;
  const rowStoreId = nullablePositiveId(row && row.store_id);
  if (!rowStoreId || !allowed.includes(rowStoreId)) {
    throw httpError(404, "Hold transaction was not found.");
  }
}

async function uniqueHoldReference(connection) {
  return nextTransactionNumber(connection, "HOLD");
}

function dateText(value) {
  const text = String(value || "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : "";
}

function parseJson(value) {
  try {
    return JSON.parse(value || "{}") || {};
  } catch (error) {
    return {};
  }
}

function isCompletedHold(row) {
  const payload = parseJson(row && row.hold_payload_json);
  return Boolean(nullableText(payload.completedAt || payload.completed_at));
}

function toIso(value) {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

function employeeName(user) {
  return nullableText(user && (user.fullName || user.full_name || user.username)) || "Cashier";
}

function nullablePositiveId(value) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
}

function nullableText(value) {
  const text = String(value === undefined || value === null ? "" : value).trim();
  return text || null;
}

function roundMoney(value) {
  const number = Number(value || 0);
  return Number.isFinite(number) ? Math.max(0, Math.round(number * 100) / 100) : 0;
}

function roundStock(value) {
  const number = Number(value || 0);
  return Number.isFinite(number) ? Math.max(0, Math.round(number * 1000) / 1000) : 0;
}

module.exports = {
  __test: {
    fallbackDraft,
    holdCartFromItemRows,
    normalizeHoldDraft,
    normalizeHoldItems
  },
  HOLD_STATUS,
  deleteHeldTransactionForCompletedSale,
  deleteHoldTransaction,
  getActiveHoldTransaction,
  getHoldTransaction,
  listHoldTransactions,
  resumeHoldTransaction,
  saveHoldTransaction,
  setCompletedHoldReceiptReference
};
