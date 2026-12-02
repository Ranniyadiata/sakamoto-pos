const pool = require("../config/database");
const { ensureCashierTransactionTables } = require("./databaseSchemaService");
const { ensureCustomerLoyaltyTables } = require("./customerLoyaltyService");
const { getStoreConfiguration, receiptRetentionMonths } = require("./storeConfigurationService");
const { accessibleStoreIds, assignedStoreIds, hasAllBranchAccess, noStoreAccess } = require("../utils/storeAccess");
const { buildReportDateTimeFilter } = require("./reportFilterService");
const {
  closedReceiptStatuses,
  money,
  receiptStatusPlaceholders,
  taxFromInclusiveNet,
  taxProfileForTransaction
} = require("./reportCalculationService");
const {
  normalizeReceiptNumber,
  receiptNumberWithoutNbspSql
} = require("./transactionNumberService");

async function listReceiptReport(query, user) {
  await ensureCashierTransactionTables();
  await ensureCustomerLoyaltyTables();
  if (noStoreAccess(user)) return emptyReport();

  const cashierStoreId = String(user && user.role || "").toLowerCase() === "cashier"
    ? resolveCashierStoreId(user)
    : 0;
  const filters = ["cashier_transactions.status IN (" + receiptStatusPlaceholders() + ")"];
  const params = closedReceiptStatuses();
  applyAccessFilter(filters, params, user);
  applyQueryFilters(filters, params, cashierStoreId
    ? Object.assign({}, query || {}, { storeId: cashierStoreId, storeIds: "", store_ids: "" })
    : query || {});

  const where = filters.length ? "WHERE " + filters.join(" AND ") : "";
  const [countRows] = await pool.execute(
    `SELECT COUNT(DISTINCT cashier_transactions.id) AS total_receipts
     FROM cashier_transactions
     LEFT JOIN customer_loyalty_accounts_live customer_accounts
       ON customer_accounts.id = cashier_transactions.customer_account_id
       OR (cashier_transactions.customer_account_id IS NULL AND customer_accounts.customer_code = cashier_transactions.customer_code)
     LEFT JOIN users customer_users ON customer_users.id = COALESCE(cashier_transactions.customer_user_id, customer_accounts.user_id)
     JOIN cashier_transaction_items ON cashier_transaction_items.transaction_id = cashier_transactions.id
     ${where}`,
    params
  );
  if (query && query.summaryOnly) {
    const report = emptyReport();
    report.summary.totalReceipts = Number(countRows[0] && countRows[0].total_receipts || 0);
    return report;
  }
  const [rows] = await pool.execute(
    `SELECT cashier_transactions.id, cashier_transactions.reference_number,
            cashier_transactions.store_id, cashier_transactions.store_name,
            cashier_transactions.cashier_id, cashier_transactions.cashier_name,
            cashier_transactions.customer_user_id, cashier_transactions.customer_account_id,
            cashier_transactions.customer_code, cashier_transactions.loyalty_points_earned,
            customer_users.full_name AS customer_full_name,
            customer_users.email AS customer_email,
            customer_users.phone AS customer_phone,
            customer_accounts.id AS resolved_customer_account_id,
            customer_accounts.customer_code AS resolved_customer_code,
            cashier_transactions.status, cashier_transactions.payment_method,
            cashier_transactions.payment_status,
            cashier_transactions.client_transaction_id,
            cashier_transactions.temporary_offline_reference,
            cashier_transactions.transaction_type,
            cashier_transactions.payment_provider, cashier_transactions.payment_reference, cashier_transactions.wallet_provider,
            cashier_transactions.wallet_reference_number,
            cashier_transactions.amount_received,
            cashier_transactions.amount_paid, cashier_transactions.discount_amount,
            cashier_transactions.discount_id, cashier_transactions.discount_name,
            cashier_transactions.discount_type, cashier_transactions.discount_value,
            cashier_transactions.receipt_profile_json, cashier_transactions.tax_profile_json,
            cashier_transactions.refund_type, cashier_transactions.refund_amount AS stored_refund_amount,
            cashier_transactions.refund_reason, cashier_transactions.refunded_at,
            cashier_transactions.refunded_by_name, cashier_transactions.refund_authorized_by_name,
            cashier_transactions.refund_authorized_role,
            cashier_transactions.total_amount,
            cashier_transactions.created_at,
            COALESCE(transaction_financials.gross_sales, 0) AS gross_sales,
            COALESCE(transaction_financials.refund_amount, 0) AS gross_refund_amount
     FROM cashier_transactions
     LEFT JOIN customer_loyalty_accounts_live customer_accounts
       ON customer_accounts.id = cashier_transactions.customer_account_id
       OR (cashier_transactions.customer_account_id IS NULL AND customer_accounts.customer_code = cashier_transactions.customer_code)
     LEFT JOIN users customer_users ON customer_users.id = COALESCE(cashier_transactions.customer_user_id, customer_accounts.user_id)
     JOIN (
       SELECT transaction_id,
              SUM(CASE WHEN line_type = 'sale' THEN quantity * unit_price ELSE 0 END) AS gross_sales,
              SUM(CASE WHEN line_type = 'sale' THEN returned_quantity * unit_price ELSE 0 END) AS refund_amount
       FROM cashier_transaction_items
       GROUP BY transaction_id
     ) transaction_financials ON transaction_financials.transaction_id = cashier_transactions.id
     ${where}
     ${receiptOrderBy(query || {})}
     LIMIT 500`,
    params
  );

  const taxSettings = await loadTaxSettings();
  const receipts = rows.map(function (row) {
    return mapReceiptRow(row, taxSettings);
  });
  const summary = summarizeReceipts(receipts);
  summary.totalReceipts = Number(countRows[0] && countRows[0].total_receipts || 0);
  const filterOptions = await listFilterOptions(user, cashierStoreId || Number(query && (query.storeId || query.store_id) || 0));
  return {
    receipts,
    summary,
    filters: filterOptions
  };
}

async function getReceiptDetail(identifier, user) {
  await ensureCashierTransactionTables();
  await ensureCustomerLoyaltyTables();
  const isCustomer = String(user && user.role || "").toLowerCase() === "customer";
  const customerUserId = Number(user && user.id || 0);
  if (isCustomer && (!Number.isInteger(customerUserId) || customerUserId <= 0)) throw notFound();
  if (!isCustomer && noStoreAccess(user)) throw notFound();
  const normalizedReference = receiptNumberWithoutNbspSql("cashier_transactions.reference_number");
  const filters = [
    "(cashier_transactions.id = ? OR cashier_transactions.reference_number = ? OR " +
      normalizedReference + " = ?)"
  ];
  const params = [identifier, identifier, normalizeReceiptNumber(identifier)];
  if (isCustomer) {
    const settingsResult = await getStoreConfiguration("settings", null);
    const retentionMonths = receiptRetentionMonths(settingsResult && settingsResult.settings);
    filters.push("cashier_transactions.status IN ('Completed', 'Paid', 'Partially Refunded', 'Refunded')");
    filters.push("DATE_ADD(cashier_transactions.created_at, INTERVAL ? MONTH) > CURRENT_TIMESTAMP");
    params.push(retentionMonths);
    filters.push(`(
      cashier_transactions.customer_user_id = ?
      OR (
        cashier_transactions.customer_user_id IS NULL
        AND EXISTS (
          SELECT 1 FROM customer_loyalty_accounts_live receipt_customer
          WHERE receipt_customer.user_id = ?
            AND receipt_customer.id = cashier_transactions.customer_account_id
        )
      )
      OR (
        cashier_transactions.customer_user_id IS NULL
        AND cashier_transactions.customer_account_id IS NULL
        AND EXISTS (
          SELECT 1 FROM customer_loyalty_accounts_live receipt_customer
          WHERE receipt_customer.user_id = ?
            AND receipt_customer.customer_code = cashier_transactions.customer_code
        )
      )
    )`);
    params.push(customerUserId, customerUserId, customerUserId);
  } else {
    applyAccessFilter(filters, params, user);
  }
  const [rows] = await pool.execute(
    `SELECT cashier_transactions.*, customer_users.full_name AS customer_full_name,
            customer_users.email AS customer_email,
            customer_users.phone AS customer_phone,
            customer_accounts.id AS resolved_customer_account_id,
            customer_accounts.customer_code AS resolved_customer_code
     FROM cashier_transactions
     LEFT JOIN customer_loyalty_accounts_live customer_accounts
       ON customer_accounts.id = cashier_transactions.customer_account_id
       OR (cashier_transactions.customer_account_id IS NULL AND customer_accounts.customer_code = cashier_transactions.customer_code)
     LEFT JOIN users customer_users ON customer_users.id = COALESCE(cashier_transactions.customer_user_id, customer_accounts.user_id)
     WHERE ${filters.join(" AND ")}
     LIMIT 1`,
    params
  );
  const transaction = rows[0];
  if (!transaction) throw notFound();
  const [items] = await pool.execute(
    `SELECT id, product_id, variant_id, variant_name, item_name, quantity, returned_quantity, unit_price,
            unit_cost, stock_before, stock_after, line_type, reward_claim_id, redemption_code
     FROM cashier_transaction_items
     WHERE transaction_id = ?
     ORDER BY id`,
    [transaction.id]
  );
  const [refundRows] = await pool.execute(
    `SELECT refund_audit.refund_reference, refund_audit.refund_type,
            refund_audit.refunded_items_json, refund_audit.refund_amount,
            refund_audit.cashier_name, refund_audit.authorized_by_name,
            refund_audit.authorized_role, refund_audit.requested_by_name,
            COALESCE(refund_audit.requested_by_role, requester_roles.name, '') AS requested_by_role,
            refund_audit.refund_reason, refund_audit.inventory_adjustments_json,
            refund_audit.loyalty_adjustments_json, refund_audit.created_at
     FROM cashier_refund_audit_entries refund_audit
     LEFT JOIN users requester_users ON requester_users.id = refund_audit.requested_by
     LEFT JOIN roles requester_roles ON requester_roles.id = requester_users.role_id
     WHERE refund_audit.original_receipt_id = ?
     ORDER BY refund_audit.created_at ASC, refund_audit.id ASC`,
    [transaction.id]
  );
  const [reprintRows] = await pool.execute(
    `SELECT id, user_name, store_name, created_at
     FROM cashier_receipt_reprint_audit_logs
     WHERE receipt_id = ?
     ORDER BY created_at DESC, id DESC`,
    [transaction.id]
  );
  return {
    receipt: Object.assign(mapReceiptRow(Object.assign({}, transaction, {
      stored_refund_amount: transaction.refund_amount,
      gross_sales: items.reduce(function (sum, item) {
        return sum + Number(item.quantity || 0) * Number(item.unit_price || 0);
      }, 0),
      gross_refund_amount: items.reduce(function (sum, item) {
        return sum + Number(item.returned_quantity || 0) * Number(item.unit_price || 0);
      }, 0)
    }), isCustomer ? {} : await loadTaxSettings()), {
      items: items.map(mapReceiptItem),
      refunds: refundRows.map(mapRefundAuditRow),
      refundHistory: refundRows.map(mapRefundAuditRow),
      refund_history: refundRows.map(mapRefundAuditRow),
      reprints: reprintRows.map(function (row) {
        return {
          id: row.id,
          userName: row.user_name || "",
          user_name: row.user_name || "",
          storeName: row.store_name || "",
          store_name: row.store_name || "",
          createdAt: row.created_at,
          created_at: row.created_at
        };
      })
    })
  };
}

async function loadTaxSettings() {
  const result = await getStoreConfiguration("tax-info", null);
  return result.settings || {};
}

function applyAccessFilter(filters, params, user) {
  const storeIds = receiptAccessStoreIds(user);
  if (!storeIds.length) return;
  filters.push("cashier_transactions.store_id IN (" + storeIds.map(() => "?").join(",") + ")");
  params.push(...storeIds);
}

function receiptAccessStoreIds(user) {
  const role = String(user && user.role || "").toLowerCase();
  if (role === "cashier" && !user.availableAllStores && !user.available_all_stores &&
      !user.allBranchAccess && !user.all_branch_access) {
    return Array.from(new Set(assignedStoreIds(user)));
  }
  return accessibleStoreIds(user);
}

function resolveCashierStoreId(user) {
  const authorizedStoreIds = assignedStoreIds(user);
  const allBranchAccess = hasAllBranchAccess(user);
  const activeStoreId = Number(
    user.activeBranchId || user.active_branch_id || user.branchId || user.branch_id ||
    user.storeId || user.store_id || 0
  );
  const selectedStoreId = activeStoreId || (authorizedStoreIds.length === 1 ? authorizedStoreIds[0] : 0);

  if (!Number.isInteger(selectedStoreId) || selectedStoreId <= 0) {
    throw httpError(400, "Select a branch before viewing receipt history.");
  }
  if (!allBranchAccess && !authorizedStoreIds.includes(selectedStoreId)) {
    throw httpError(403, "You are not assigned to this branch.");
  }
  if (allBranchAccess && !authorizedStoreIds.includes(selectedStoreId)) {
    throw httpError(403, "This branch is not available to your account.");
  }
  return selectedStoreId;
}

function parseStoreIds(value) {
  const values = Array.isArray(value) ? value : String(value || "").split(",");
  return Array.from(new Set(values.map(Number).filter(function (id) {
    return Number.isInteger(id) && id > 0;
  })));
}

function applyQueryFilters(filters, params, query) {
  const requestedStoreIds = parseStoreIds(query.storeIds || query.store_ids);
  const storeId = Number(query.storeId || query.store_id || 0);
  const employeeId = Number(query.employeeId || query.employee_id || 0);
  const search = clean(query.search);
  const dateTimeFilter = buildReportDateTimeFilter(query, "cashier_transactions.created_at");
  filters.push(...dateTimeFilter.filters);
  params.push(...dateTimeFilter.params);
  if (requestedStoreIds.length) {
    filters.push("cashier_transactions.store_id IN (" + requestedStoreIds.map(() => "?").join(",") + ")");
    params.push(...requestedStoreIds);
  } else if (Number.isInteger(storeId) && storeId > 0) {
    filters.push("cashier_transactions.store_id = ?");
    params.push(storeId);
  }
  if (Number.isInteger(employeeId) && employeeId > 0) {
    filters.push("cashier_transactions.cashier_id = ?");
    params.push(employeeId);
  }
  if (search) {
    const term = "%" + search + "%";
    const searchFields = [
      "CAST(cashier_transactions.id AS CHAR)",
      receiptNumberWithoutNbspSql("cashier_transactions.reference_number"),
      "cashier_transactions.store_name",
      "cashier_transactions.status",
      "cashier_transactions.payment_method",
      "cashier_transactions.payment_status",
      "cashier_transactions.payment_provider",
      "cashier_transactions.payment_reference",
      "cashier_transactions.wallet_provider",
      "cashier_transactions.wallet_reference_number",
      "cashier_transactions.gcash_reference_number",
      "CAST(cashier_transactions.total_amount AS CHAR)",
      "DATE_FORMAT(cashier_transactions.created_at, '%Y-%m-%d')",
      "DATE_FORMAT(cashier_transactions.created_at, '%m/%d/%Y')",
      "customer_users.full_name",
      "customer_users.email",
      "customer_users.phone",
      "customer_accounts.customer_code",
      "cashier_transactions.customer_code"
    ];
    filters.push("(" + searchFields.map(function (field) {
      return field + " LIKE ?";
    }).join(" OR ") + ")");
    params.push(...searchFields.map(function () {
      return term;
    }));
  }
}

function receiptOrderBy(query) {
  const sort = String(query.sort || query.order || "").trim().toLowerCase();
  if (sort === "oldest" || sort === "asc") return "ORDER BY cashier_transactions.created_at ASC, cashier_transactions.id ASC";
  return "ORDER BY cashier_transactions.created_at DESC, cashier_transactions.id DESC";
}

function mapReceiptRow(row, taxSettings) {
  const walletReference = clean(row.wallet_reference_number || row.payment_reference);
  const storedPaymentMethod = clean(row.payment_method);
  const paymentProvider = clean(row.payment_provider || row.wallet_provider);
  const walletProvider = clean(row.wallet_provider);
  const paymentMethod = paymentDisplayLabel(storedPaymentMethod, paymentProvider);
  const paymentMethodType = paymentMethodTypeLabel(storedPaymentMethod || paymentProvider);
  const amountReceived = Number(row.amount_received || 0);
  const amountPaid = Number(row.amount_paid || 0);
  const totalAmount = Number(row.total_amount || 0);
  const customerName = clean(row.customer_full_name);
  const customerCode = clean(row.resolved_customer_code || row.customer_code);
  const customerEmail = clean(row.customer_email);
  const customerPhone = clean(row.customer_phone);
  const hasLoyaltyCustomer = Boolean(row.resolved_customer_account_id || row.customer_user_id || customerName || customerCode);
  const grossSales = money(row.gross_sales || (Number(row.total_amount || 0) + Number(row.discount_amount || 0)));
  const grossRefundAmount = money(row.gross_refund_amount || row.refund_amount || 0);
  const discountRefundAmount = grossSales > 0 ? money(Number(row.discount_amount || 0) * (grossRefundAmount / grossSales)) : 0;
  const calculatedRefundAmount = money(Math.max(0, grossRefundAmount - discountRefundAmount));
  const storedRefundAmount = money(row.stored_refund_amount);
  const refundAmount = storedRefundAmount > 0 ? storedRefundAmount : calculatedRefundAmount;
  const netSales = money(Math.max(0, grossSales - Number(row.discount_amount || 0) - refundAmount));
  const remainingAmount = money(Math.max(0, Number(row.total_amount || 0) - refundAmount));
  const taxProfile = taxProfileForTransaction(row, taxSettings);
  const vatAmount = taxFromInclusiveNet(netSales, taxProfile);
  const status = row.status || "Completed";
  const transactionType = transactionTypeLabel(row.transaction_type);
  const clientTransactionId = clean(row.client_transaction_id);
  const temporaryOfflineReference = clean(row.temporary_offline_reference);
  const offlineOrigin = Boolean(temporaryOfflineReference);
  return {
    id: row.id,
    transactionId: row.id,
    transaction_id: row.id,
    receiptNumber: normalizeReceiptNumber(row.reference_number),
    receipt_number: normalizeReceiptNumber(row.reference_number),
    clientTransactionId,
    client_transaction_id: clientTransactionId,
    temporaryOfflineReference,
    temporary_offline_reference: temporaryOfflineReference,
    offlineOrigin,
    offline_origin: offlineOrigin,
    syncStatus: offlineOrigin ? "Synced" : "",
    sync_status: offlineOrigin ? "Synced" : "",
    dateTime: row.created_at,
    date_time: row.created_at,
    storeId: row.store_id,
    store_id: row.store_id,
    branchId: row.store_id,
    branch_id: row.store_id,
    storeName: row.store_name || "Unassigned Branch",
    store_name: row.store_name || "Unassigned Branch",
    branchName: row.store_name || "Unassigned Branch",
    branch_name: row.store_name || "Unassigned Branch",
    cashierId: row.cashier_id,
    cashierName: row.cashier_name || "Unknown",
    customerId: customerCode,
    customer_id: customerCode,
    customerName,
    customer_name: customerName,
    customerCode,
    customer_code: customerCode,
    customerEmail,
    customer_email: customerEmail,
    customerPhone,
    customer_phone: customerPhone,
    hasLoyaltyCustomer,
    has_loyalty_customer: hasLoyaltyCustomer,
    loyaltyMemberStatus: hasLoyaltyCustomer ? "Member" : "—",
    loyalty_member_status: hasLoyaltyCustomer ? "Member" : "—",
    transactionType,
    transaction_type: transactionType,
    transactionKind: transactionType,
    transaction_kind: transactionType,
    receiptStatus: status,
    receipt_status: status,
    status,
    paymentMethod,
    payment_method: paymentMethod,
    paymentStatus: clean(row.payment_status),
    payment_status: clean(row.payment_status),
    paymentMethodType,
    payment_method_type: paymentMethodType,
    paymentType: paymentMethodType,
    payment_type: paymentMethodType,
    paymentProvider: paymentProvider || paymentMethod || "",
    payment_provider: paymentProvider || paymentMethod || "",
    walletProvider: walletProvider || "",
    wallet_provider: walletProvider || "",
    referenceNumber: walletReference || "N/A",
    amountReceived,
    amountPaid,
    changeAmount: paymentMethodType === "Cash" ? Math.max(0, amountReceived - totalAmount) : 0,
    change_amount: paymentMethodType === "Cash" ? Math.max(0, amountReceived - totalAmount) : 0,
    grossSales,
    subtotalAmount: grossSales,
    subtotal_amount: grossSales,
    discountAmount: money(row.discount_amount || 0),
    discountId: row.discount_id,
    discountName: row.discount_name || "",
    discountType: row.discount_type || "",
    discountValue: row.discount_value === null || row.discount_value === undefined ? null : Number(row.discount_value),
    receiptProfile: parseJsonObject(row.receipt_profile_json),
    taxProfile,
    tax_profile: taxProfile,
    totalAmount: Number(row.total_amount || 0),
    originalTotalAmount: Number(row.total_amount || 0),
    original_total_amount: Number(row.total_amount || 0),
    remainingAmount,
    remaining_amount: remainingAmount,
    remainingBalance: remainingAmount,
    remaining_balance: remainingAmount,
    vatAmount,
    vat_amount: vatAmount,
    taxAmount: vatAmount,
    tax_amount: vatAmount,
    loyaltyPoints: Number(row.loyalty_points_earned || 0),
    loyalty_points: Number(row.loyalty_points_earned || 0),
    loyaltyPointsEarned: Number(row.loyalty_points_earned || 0),
    loyalty_points_earned: Number(row.loyalty_points_earned || 0),
    refundAmount,
    refund_amount: refundAmount,
    grossRefundAmount,
    gross_refund_amount: grossRefundAmount,
    discountRefundAmount,
    discount_refund_amount: discountRefundAmount,
    netSales,
    net_sales: netSales,
    refundType: row.refund_type || "",
    refund_type: row.refund_type || "",
    refundReason: row.refund_reason || "",
    refund_reason: row.refund_reason || "",
    refundedAt: row.refunded_at || null,
    refunded_at: row.refunded_at || null,
    refundedBy: row.refunded_by_name || "",
    refunded_by: row.refunded_by_name || "",
    authorizedBy: row.refund_authorized_by_name || "",
    authorized_by: row.refund_authorized_by_name || "",
    authorizedRole: row.refund_authorized_role || "",
    authorized_role: row.refund_authorized_role || ""
  };
}

function mapReceiptItem(item) {
  const quantity = Number(item.quantity || 0);
  const returnedQuantity = Number(item.returned_quantity || 0);
  const unitPrice = Number(item.unit_price || 0);
  const lineType = String(item.line_type || "sale").toLowerCase() === "redemption" ? "redemption" : "sale";
  const type = lineType === "redemption" ? "Redemption" : "Sale";
  return {
    id: item.id,
    productId: item.product_id,
    product_id: item.product_id,
    variantId: item.variant_id === null || item.variant_id === undefined ? null : Number(item.variant_id),
    variant_id: item.variant_id === null || item.variant_id === undefined ? null : Number(item.variant_id),
    variantName: item.variant_name || "",
    variant_name: item.variant_name || "",
    name: item.item_name,
    itemName: item.item_name,
    item_name: item.item_name,
    type,
    lineType,
    line_type: lineType,
    rewardClaimId: item.reward_claim_id === null || item.reward_claim_id === undefined ? null : Number(item.reward_claim_id),
    reward_claim_id: item.reward_claim_id === null || item.reward_claim_id === undefined ? null : Number(item.reward_claim_id),
    redemptionCode: item.redemption_code || "",
    redemption_code: item.redemption_code || "",
    quantity,
    returnedQuantity,
    returned_quantity: returnedQuantity,
    refundableQuantity: Math.max(0, quantity - returnedQuantity),
    refundable_quantity: Math.max(0, quantity - returnedQuantity),
    unitPrice,
    unit_price: unitPrice,
    unitCost: Number(item.unit_cost || 0),
    unit_cost: Number(item.unit_cost || 0),
    lineTotal: quantity * unitPrice,
    line_total: quantity * unitPrice,
    refundedTotal: returnedQuantity * unitPrice,
    refunded_total: returnedQuantity * unitPrice,
    refundAmount: returnedQuantity * unitPrice
  };
}

function transactionTypeLabel(value) {
  const key = String(value || "sale").trim().toLowerCase();
  if (key === "redemption") return "Redemption";
  if (key === "mixed") return "Mixed";
  return "Sale";
}

function mapRefundAuditRow(row) {
  const reason = row.refund_reason || "";
  const processedBy = row.requested_by_name || row.cashier_name || "";
  const processedRole = row.requested_by_role ||
    (processedBy && row.cashier_name && processedBy === row.cashier_name ? "cashier" : "");
  const items = parseJsonArray(row.refunded_items_json).map(function (item) {
    return Object.assign({}, item, {
      reason: item.reason || item.refundReason || item.refund_reason || reason,
      refundReason: item.refundReason || item.refund_reason || item.reason || reason,
      refund_reason: item.refund_reason || item.refundReason || item.reason || reason
    });
  });
  return {
    reference: row.refund_reference,
    refundReference: row.refund_reference,
    refund_reference: row.refund_reference,
    refundType: row.refund_type,
    refund_type: row.refund_type,
    items,
    refundedItems: items,
    refunded_items: items,
    refundAmount: Number(row.refund_amount || 0),
    refund_amount: Number(row.refund_amount || 0),
    authorizedBy: row.authorized_by_name || "",
    authorized_by: row.authorized_by_name || "",
    authorizedRole: row.authorized_role || "",
    authorized_role: row.authorized_role || "",
    requestedBy: row.requested_by_name || "",
    requested_by: row.requested_by_name || "",
    processedBy,
    processed_by: processedBy,
    processedRole,
    processed_role: processedRole,
    cashierName: row.cashier_name || "",
    cashier_name: row.cashier_name || "",
    reason: row.refund_reason || "",
    refundReason: row.refund_reason || "",
    refund_reason: row.refund_reason || "",
    inventoryAdjustments: parseJsonArray(row.inventory_adjustments_json),
    inventory_adjustments: parseJsonArray(row.inventory_adjustments_json),
    loyaltyAdjustments: parseJsonArray(row.loyalty_adjustments_json),
    loyalty_adjustments: parseJsonArray(row.loyalty_adjustments_json),
    createdAt: row.created_at,
    created_at: row.created_at
  };
}

function summarizeReceipts(receipts) {
  return receipts.reduce(function (summary, receipt) {
    summary.totalReceipts += 1;
    if (!["Voided", "Cancelled"].includes(receipt.transactionType)) summary.totalSalesAmount += receipt.netSales;
    summary.totalRefundAmount += receipt.refundAmount;
    summary.grossSales += receipt.grossSales;
    summary.discounts += receipt.discountAmount;
    summary.netSales += receipt.netSales;
    return summary;
  }, { totalReceipts: 0, totalSalesAmount: 0, totalRefundAmount: 0, grossSales: 0, discounts: 0, netSales: 0 });
}

function uniqueOptions(rows, idKey, labelKey) {
  const seen = new Map();
  rows.forEach(function (row) {
    const id = Number(row[idKey] || 0);
    const label = clean(row[labelKey]);
    if (id > 0 && label && !seen.has(id)) seen.set(id, { id, name: label });
  });
  return Array.from(seen.values()).sort(function (a, b) {
    return a.name.localeCompare(b.name);
  });
}

async function listFilterOptions(user, selectedStoreId) {
  const storeIds = receiptAccessStoreIds(user);
  const storeFilters = ["is_active = 1"];
  const storeParams = [];
  if (storeIds.length) {
    storeFilters.push("id IN (" + storeIds.map(() => "?").join(",") + ")");
    storeParams.push(...storeIds);
  }

  const [stores] = await pool.execute(
    "SELECT id, name FROM stores" + (storeFilters.length ? " WHERE " + storeFilters.join(" AND ") : "") + " ORDER BY name",
    storeParams
  );

  const employeeFilters = ["users.is_active = 1", "roles.name = 'cashier'"];
  const employeeParams = [];
  const employeeJoin = "JOIN roles ON roles.id = users.role_id LEFT JOIN user_stores ON user_stores.user_id = users.id";
  const scopedIds = Number.isInteger(selectedStoreId) && selectedStoreId > 0 &&
    (!storeIds.length || storeIds.includes(selectedStoreId))
    ? [selectedStoreId]
    : storeIds;
  if (scopedIds.length) {
    employeeFilters.push("(users.available_all_stores = 1 OR user_stores.store_id IN (" + scopedIds.map(() => "?").join(",") + "))");
    employeeParams.push(...scopedIds);
  }
  const [employees] = await pool.execute(
    `SELECT DISTINCT users.id, COALESCE(users.full_name, users.username) AS name
     FROM users
     ${employeeJoin}
     WHERE ${employeeFilters.join(" AND ")}
     ORDER BY name`,
    employeeParams
  );

  return {
    stores: stores.map(function (row) { return { id: row.id, name: row.name }; }),
    employees: employees.map(function (row) { return { id: row.id, name: row.name }; }),
    selectedStoreId: Number(selectedStoreId) || 0,
    showStoreFilter: String(user && user.role || "").toLowerCase() === "cashier" &&
      (hasAllBranchAccess(user) || assignedStoreIds(user).length > 1)
  };
}

function clean(value) {
  return String(value || "").trim();
}

function paymentDisplayLabel(method, provider) {
  const storedMethod = clean(method);
  const storedProvider = clean(provider);
  const key = paymentMethodKey(storedMethod);
  const providerKey = paymentMethodKey(storedProvider);

  if (key === "cash") return "Cash";
  if (isWalletPaymentMethod(storedMethod) || isWalletPaymentMethod(storedProvider)) {
    return storedProvider && !isWalletPaymentMethod(storedProvider) ? storedProvider : "Digital Wallet";
  }
  if (isCardPaymentMethod(storedMethod) || isCardPaymentMethod(storedProvider)) {
    if (storedProvider && !isCardPaymentMethod(storedProvider)) return storedProvider;
    if (storedMethod && !isCardPaymentMethod(storedMethod)) return storedMethod;
    return "Card";
  }
  if (storedProvider && !["", "cash"].includes(providerKey)) return storedProvider;
  return storedMethod || "Cash";
}

function paymentMethodTypeLabel(value) {
  const storedMethod = clean(value);
  const key = paymentMethodKey(storedMethod);
  if (key === "cash") return "Cash";
  if (isWalletPaymentMethod(storedMethod)) return "Digital Wallet";
  if (isCardPaymentMethod(storedMethod)) return "Card";
  if (key === "gcash" || key === "maya" || key === "gotyme") return "Digital Wallet";
  if (key === "visa" || key === "mastercard") return "Card";
  return storedMethod || "Cash";
}

function paymentMethodKey(value) {
  return String(value || "").trim().toLowerCase().replace(/[\s_-]+/g, "");
}

function isWalletPaymentMethod(value) {
  return ["ewallet", "digitalwallet", "wallet"].includes(paymentMethodKey(value));
}

function isCardPaymentMethod(value) {
  return ["card", "creditcard", "debitcard"].includes(paymentMethodKey(value));
}

function parseJsonObject(value) {
  if (!value) return {};
  if (typeof value === "object" && !Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(String(value));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch (error) {
    return {};
  }
}

function parseJsonArray(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(String(value));
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    return [];
  }
}

function emptyReport() {
  return {
    receipts: [],
    summary: { totalReceipts: 0, totalSalesAmount: 0, totalRefundAmount: 0, grossSales: 0, discounts: 0, netSales: 0 },
    filters: { stores: [], employees: [] }
  };
}

function notFound() {
  const error = new Error("Receipt was not found.");
  error.status = 404;
  return error;
}

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

module.exports = {
  listReceiptReport,
  getReceiptDetail,
  resolveCashierStoreId,
  paymentMethodTypeLabel,
  __test: {
    mapReceiptRow,
    paymentMethodTypeLabel
  }
};
