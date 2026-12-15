const crypto = require("crypto");
const pool = require("../config/database");
const {
  ensureCashierTransactionTables,
  ensureEmployeeTables
} = require("./databaseSchemaService");
const { ensureCustomerLoyaltyTables } = require("./customerLoyaltyService");
const {
  approverAssignedStoreIds,
  approverHasAllBranchAccess,
  resolveAuthorizedApproverByPin
} = require("./authorizationService");
const { getStoreConfiguration } = require("./storeConfigurationService");
const env = require("../config/env");
const { nullablePositiveInteger, nullableText } = require("../utils/dataHelpers");
const { httpError } = require("../utils/httpError");
const { authorizationError } = require("../utils/authorizationErrors");
const { normalizeReceiptNumber } = require("./transactionNumberService");
const {
  lineMetrics,
  money,
  reportableSaleStatuses,
  taxFromInclusiveNet,
  taxProfileForTransaction
} = require("./reportCalculationService");

const ACTION_VIEW_SHIFT_SUMMARY = "View Shift Summary";
const ACCESS_TOKEN_TTL_MS = 30 * 60 * 1000;

async function authorizeCashierShiftSummary(body, cashier) {
  await ensureShiftSummaryDependencies();

  const payload = body || {};
  const branch = await currentCashierBranch(cashier || {});
  await validateCashierBranchAccess(cashier, branch.storeId);
  const usernameText = nullableText(payload.username || payload.email || payload.identifier || payload.usernameOrEmail || payload.username_or_email);
  const username = usernameText ? usernameText.toLowerCase() : null;
  const pin = nullableText(payload.pin || payload.authorizationPin || payload.authorization_pin || payload.secret || payload.pinOrPassword || payload.pin_or_password);

  if (!pin) throw authorizationError("required");
  if (cashierRole(cashier) !== "cashier") {
    throw httpError(403, "Shift Summary is available for cashier sessions only.");
  }

  const approver = await resolveAuthorizedApproverByPin({
    pin,
    username,
    requester: cashier || null,
    storeId: branch.storeId
  });
  const shiftWindow = defaultShiftWindow();
  const authorizationId = await logShiftSummaryAuthorization({
    approver,
    cashier,
    branch,
    shiftWindow
  });
  const accessToken = createAccessToken({
    authorizationId,
    cashierId: nullablePositiveInteger(cashier.id),
    cashierName: cashierDisplayName(cashier),
    authorizerId: approver.id,
    authorizerName: approver.full_name,
    authorizerRole: titleRole(approver.role),
    authorizedStoreId: branch.storeId,
    authorizedStoreName: branch.storeName,
    issuedAt: Date.now()
  });

  return {
    accessToken,
    access_token: accessToken,
    expiresInSeconds: Math.floor(ACCESS_TOKEN_TTL_MS / 1000),
    expires_in_seconds: Math.floor(ACCESS_TOKEN_TTL_MS / 1000),
    authorization: {
      id: authorizationId,
      action: ACTION_VIEW_SHIFT_SUMMARY,
      authorizedBy: approver.full_name,
      authorized_by: approver.full_name,
      authorizerId: approver.id,
      authorizerRole: titleRole(approver.role),
      authorizer_role: titleRole(approver.role),
      cashierId: nullablePositiveInteger(cashier.id),
      cashierName: auditCashierName(cashier),
      branchId: branch.storeId,
      branchName: branch.storeName,
      shiftStartTime: shiftWindow.start ? shiftWindow.start.toISOString() : null,
      shiftEndTime: shiftWindow.end ? shiftWindow.end.toISOString() : null,
      createdAt: new Date().toISOString()
    }
  };
}

async function getAuthorizedShiftSummaryReport(query, cashier) {
  await ensureShiftSummaryDependencies();
  if (cashierRole(cashier) !== "cashier") {
    throw httpError(403, "Shift Summary is available for cashier sessions only.");
  }
  const tokenValue = nullableText(query && (query.accessToken || query.access_token || query.token));
  const token = await validateTokenContext(tokenValue, cashier, query || {});
  return buildShiftSummaryReport({ cashier, token, query: query || {} });
}

async function ensureShiftSummaryDependencies() {
  await ensureEmployeeTables();
  await ensureCashierTransactionTables();
  await ensureCustomerLoyaltyTables();
}

async function currentCashierBranch(cashier) {
  const storeId = nullablePositiveInteger(
    cashier.activeBranchId || cashier.active_branch_id ||
    cashier.branchId || cashier.branch_id ||
    cashier.storeId || cashier.store_id
  );
  if (!storeId) throw authorizationError("required");

  let storeName = nullableText(
    cashier.activeBranchName || cashier.active_branch_name ||
    cashier.branchName || cashier.branch_name ||
    cashier.storeName || cashier.store_name
  );
  if (!storeName) {
    const [rows] = await pool.execute("SELECT name FROM stores WHERE id = ? LIMIT 1", [storeId]);
    storeName = rows[0] && rows[0].name || "";
  }
  return { storeId, storeName };
}

async function validateCashierBranchAccess(cashier, storeId) {
  const cashierId = nullablePositiveInteger(cashier && cashier.id);
  if (!cashierId) throw httpError(403, "This cashier session is no longer active.");
  const account = await loadActiveBranchAccessUser(cashierId);
  if (!account || account.role !== "cashier") {
    throw httpError(403, "This cashier session is no longer active.");
  }
  if (!userCanAccessStore(account, storeId)) {
    throw httpError(403, "This cashier cannot access the selected branch.");
  }
  await requireActiveStore(storeId);
}

function defaultShiftWindow() {
  const now = new Date();
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  return { start, end: now, closedAt: null };
}

function cashierRole(cashier) {
  return String(cashier && (cashier.role || cashier.roleName || cashier.role_name || cashier.userRole || cashier.user_role) || "").toLowerCase();
}

async function logShiftSummaryAuthorization(details) {
  const approver = details.approver || {};
  const cashier = details.cashier || {};
  const branch = details.branch || {};
  const shiftWindow = details.shiftWindow || {};
  const detailJson = JSON.stringify({
    action: ACTION_VIEW_SHIFT_SUMMARY,
    shiftStartTime: shiftWindow.start ? shiftWindow.start.toISOString() : null,
    shiftEndTime: shiftWindow.closedAt,
    cashierId: nullablePositiveInteger(cashier.id),
    cashierName: cashierDisplayName(cashier),
    branchId: branch.storeId || null,
    branch: branch.storeName || ""
  });
  const [result] = await pool.execute(
    `INSERT INTO pos_authorization_audit_logs
     (action_type, approved_by, approved_by_name, approved_role, requested_by, requested_by_name,
      store_id, store_name, reason, detail_json, transaction_reference, authorization_status, failure_reason)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved', NULL)`,
    [
      ACTION_VIEW_SHIFT_SUMMARY,
      approver.id || null,
      approver.full_name || null,
      titleRole(approver.role),
      nullablePositiveInteger(cashier.id),
      cashierDisplayName(cashier),
      branch.storeId || null,
      branch.storeName || null,
      null,
      detailJson,
      shiftReference(cashier, branch, shiftWindow)
    ]
  );
  return result.insertId;
}

async function buildShiftSummaryReport(context) {
  const cashier = context.cashier || {};
  const token = context.token || {};
  const cashierId = nullablePositiveInteger(cashier.id);
  if (!cashierId) throw httpError(400, "Cashier session is missing a valid user id.");
  const storeId = nullablePositiveInteger(token.authorizedStoreId);
  if (!storeId) throw httpError(403, "Shift Summary authorization is invalid.");
  const filters = await resolveReportFilters(context.query || {}, {
    allStores: false,
    all_stores: false,
    canSelectStore: false,
    can_select_store: false,
    fixedStoreId: storeId,
    fixed_store_id: storeId,
    allowedStoreIds: [storeId]
  });
  const taxSettings = await loadTaxSettings();

  const transactionWhere = [
    "cashier_transactions.cashier_id = ?",
    "cashier_transactions.status IN (" + reportableSaleStatuses().map(() => "?").join(",") + ")",
    "cashier_transactions.created_at >= ?",
    "cashier_transactions.created_at <= ?"
  ];
  const transactionParams = [cashierId].concat(reportableSaleStatuses(), [filters.start, filters.end]);
  appendStoreSql(transactionWhere, transactionParams, "cashier_transactions.store_id", filters.storeIds);

  const transactionBucket = bucketExpression("cashier_transactions", filters);
  const [itemRows] = await pool.execute(
    `SELECT ${transactionBucket} AS sale_bucket,
            DATE(cashier_transactions.created_at) AS sale_date,
            cashier_transactions.store_id,
            cashier_transactions.tax_profile_json,
            cashier_transactions.id AS transaction_id,
            cashier_transactions.discount_amount,
            cashier_transaction_items.quantity,
            cashier_transaction_items.returned_quantity,
            cashier_transaction_items.unit_price,
            COALESCE(NULLIF(cashier_transaction_items.unit_cost, 0),
                     product_store_inventory.default_purchase_cost,
                     product_store_inventory.supplier_cost,
                     products.default_purchase_cost,
                     products.cost, 0) AS unit_cost,
            transaction_totals.gross_amount AS transaction_gross
     FROM cashier_transactions
     JOIN cashier_transaction_items ON cashier_transaction_items.transaction_id = cashier_transactions.id
     LEFT JOIN products ON products.id = cashier_transaction_items.product_id
     LEFT JOIN product_store_inventory
       ON product_store_inventory.product_id = cashier_transaction_items.product_id
      AND product_store_inventory.store_id = cashier_transactions.store_id
     JOIN (
      SELECT transaction_id, SUM(CASE WHEN line_type = 'sale' THEN quantity * unit_price ELSE 0 END) AS gross_amount
       FROM cashier_transaction_items
       GROUP BY transaction_id
     ) transaction_totals ON transaction_totals.transaction_id = cashier_transactions.id
     WHERE ${transactionWhere.join(" AND ")}
     ORDER BY cashier_transactions.created_at`,
    transactionParams
  );

  const paymentWhere = transactionWhere.slice();
  const paymentParams = transactionParams.slice();
  const [paymentRows] = await pool.execute(
    `SELECT ${transactionBucket} AS sale_bucket,
            DATE(cashier_transactions.created_at) AS sale_date,
            COUNT(*) AS total_transactions,
            COALESCE(SUM(CASE WHEN LOWER(COALESCE(payment_method, '')) = 'cash' THEN total_amount ELSE 0 END), 0) AS cash_payments,
            COALESCE(SUM(CASE WHEN LOWER(COALESCE(payment_method, '')) <> 'cash' THEN total_amount ELSE 0 END), 0) AS digital_payments,
            COALESCE(SUM(loyalty_points_earned), 0) AS loyalty_points_earned,
            MIN(created_at) AS first_transaction_at,
            MAX(created_at) AS last_transaction_at
     FROM cashier_transactions
     WHERE ${paymentWhere.join(" AND ")}
     GROUP BY sale_bucket, sale_date
     ORDER BY sale_bucket`,
    paymentParams
  );

  const voidItemRows = await groupedAuditRows("pos_void_item_audit_logs", "quantity_voided", "total_amount_voided", cashierId, filters);
  const voidSaleRows = await groupedAuditRows("pos_void_sale_audit_logs", "1", "final_amount", cashierId, filters);
  const refundRows = await groupedAuditRows("cashier_refund_audit_entries", "1", "refund_amount", cashierId, filters);
  const redemptionRows = await groupedRedemptionRows(cashierId, filters);
  const detailRows = await transactionDetailRows(cashierId, filters, taxSettings);

  const rows = mergeDailyRows(itemRows, paymentRows, voidItemRows, voidSaleRows, refundRows, redemptionRows, filters, taxSettings);
  const summary = summarizeReportRows(rows);
  const storeLabel = selectedStoreLabel(filters);
  const firstTransactionAt = firstValue(paymentRows, "first_transaction_at");
  const lastTransactionAt = lastValue(paymentRows, "last_transaction_at");

  summary.authorizationId = token.authorizationId || null;
  summary.authorization_id = token.authorizationId || null;
  summary.shiftStartTime = filters.start.toISOString();
  summary.shift_start_time = filters.start.toISOString();
  summary.shiftEndTime = filters.end.toISOString();
  summary.shift_end_time = filters.end.toISOString();
  summary.branch = storeLabel;
  summary.branchId = filters.selectedStoreId || null;
  summary.branch_id = filters.selectedStoreId || null;
  summary.cashierName = cashierDisplayName(cashier);
  summary.cashier_name = cashierDisplayName(cashier);
  summary.cashierId = cashierId;
  summary.cashier_id = cashierId;
  summary.firstTransactionAt = firstTransactionAt ? new Date(firstTransactionAt).toISOString() : null;
  summary.first_transaction_at = summary.firstTransactionAt;
  summary.lastTransactionAt = lastTransactionAt ? new Date(lastTransactionAt).toISOString() : null;
  summary.last_transaction_at = summary.lastTransactionAt;

  return {
    summary,
    rows: detailRows,
    series: rows.map(function (row) {
      return {
        date: row.date,
        bucket: row.bucket,
        interval: filters.chartInterval,
        grossSales: row.grossSales,
        netSales: row.netSales,
        totalTransactions: row.totalTransactions,
        refunds: row.refunds,
        discounts: row.discounts,
        voidedItems: row.voidedItems,
        voidedSales: row.voidedSales,
        cashPayments: row.cashPayments,
        digitalPayments: row.digitalPayments,
        loyaltyRedemptions: row.loyaltyRedemptions,
        loyaltyPointsEarned: row.loyaltyPointsEarned
      };
    }),
    filters: {
      startDate: filters.startDate,
      start_date: filters.startDate,
      endDate: filters.endDate,
      end_date: filters.endDate,
      canSelectStore: Boolean(filters.canSelectStore),
      can_select_store: Boolean(filters.canSelectStore),
      selectedStoreId: filters.selectedStoreId || "",
      selected_store_id: filters.selectedStoreId || "",
      chartInterval: filters.chartInterval,
      chart_interval: filters.chartInterval,
      stores: filters.stores
    }
  };
}

async function loadTaxSettings() {
  const result = await getStoreConfiguration("tax-info", null);
  return result.settings || {};
}

async function resolveReportFilters(query, scope) {
  const today = formatSqlDate(new Date());
  const startDate = validDate(query.startDate || query.start_date) || today;
  const endDate = validDate(query.endDate || query.end_date) || startDate;
  const orderedStart = startDate <= endDate ? startDate : endDate;
  const orderedEnd = startDate <= endDate ? endDate : startDate;
  const start = new Date(orderedStart + "T00:00:00");
  const end = new Date(orderedEnd + "T23:59:59.999");
  const startHour = validReportHour(query.startHour ?? query.start_hour);
  const endHour = validReportHour(query.endHour ?? query.end_hour);
  if (startHour !== null && endHour !== null) {
    start.setHours(Math.min(startHour, endHour), 0, 0, 0);
    end.setHours(Math.max(startHour, endHour), 59, 59, 999);
  }
  const reportScope = scope || {};
  const stores = await scopedStores(reportScope);
  const selectedStoreId = resolveSelectedStoreId(query.storeId || query.store_id || query.branchId || query.branch_id, reportScope);
  const storeIds = selectedStoreId ? [selectedStoreId] : storeIdsForScope(reportScope, stores);
  const chartInterval = resolveChartInterval(query.chartInterval || query.chart_interval || query.timeFilter || query.time_filter);

  return {
    start,
    end,
    startDate: orderedStart,
    endDate: orderedEnd,
    selectedStoreId,
    storeIds,
    chartInterval,
    startHour,
    endHour,
    canSelectStore: Boolean(reportScope.canSelectStore || reportScope.can_select_store),
    stores
  };
}

function validReportHour(value) {
  if (value === null || value === undefined || value === "") return null;
  const hour = Number(value);
  return Number.isInteger(hour) && hour >= 0 && hour <= 23 ? hour : null;
}

function resolveChartInterval(value) {
  const text = String(value || "").trim().toLowerCase();
  if (text === "hour" || text === "hourly" || text === "hourlyview") return "hour";
  return "day";
}

function resolveSelectedStoreId(value, scope) {
  if (scope.fixedStoreId || scope.fixed_store_id) return Number(scope.fixedStoreId || scope.fixed_store_id);
  const requested = nullablePositiveInteger(value);
  if (!requested) return null;
  if (scope.allStores || scope.all_stores) return requested;
  const allowed = scope.allowedStoreIds || [];
  if (!allowed.includes(requested)) throw httpError(403, "This cashier cannot access the selected branch.");
  return requested;
}

function storeIdsForScope(scope, stores) {
  if (scope.allStores || scope.all_stores) return [];
  if (scope.fixedStoreId || scope.fixed_store_id) return [Number(scope.fixedStoreId || scope.fixed_store_id)];
  const ids = scope.allowedStoreIds || [];
  if (ids.length) return ids;
  return (stores || []).map(function (store) { return Number(store.id); }).filter(Boolean);
}

async function scopedStores(scope) {
  if (scope.allStores || scope.all_stores) {
    const [rows] = await pool.execute("SELECT id, name FROM stores ORDER BY name");
    return rows.map(storeOption);
  }
  const ids = scope.allowedStoreIds || [];
  if (!ids.length) return [];
  const [rows] = await pool.execute(
    "SELECT id, name FROM stores WHERE id IN (" + ids.map(() => "?").join(",") + ") ORDER BY name",
    ids
  );
  return rows.map(storeOption);
}

function appendStoreSql(where, params, column, storeIds) {
  if (!storeIds || !storeIds.length) return;
  where.push(column + " IN (" + storeIds.map(() => "?").join(",") + ")");
  params.push(...storeIds);
}

function bucketExpression(tableAlias, filters) {
  const column = tableAlias ? tableAlias + ".created_at" : "created_at";
  return filters && filters.chartInterval === "hour"
    ? "DATE_FORMAT(" + column + ", '%Y-%m-%d %H:00:00')"
    : "DATE(" + column + ")";
}

function bucketKey(row, filters) {
  const interval = filters && filters.chartInterval || "day";
  const value = row && (row.sale_bucket || row.sale_date);
  if (!value) return "";
  if (interval === "hour") return formatSqlDateTimeHour(value);
  return formatSqlDate(value);
}

async function groupedAuditRows(table, countColumn, amountColumn, cashierId, filters) {
  const where = ["cashier_id = ?", "created_at >= ?", "created_at <= ?"];
  const params = [cashierId, filters.start, filters.end];
  appendStoreSql(where, params, "store_id", filters.storeIds);
  const bucket = bucketExpression("", filters);
  const [rows] = await pool.execute(
    `SELECT ${bucket} AS sale_bucket,
            DATE(created_at) AS sale_date,
            COALESCE(SUM(${countColumn}), 0) AS count_value,
            COALESCE(SUM(${amountColumn}), 0) AS amount_value
     FROM ${table}
     WHERE ${where.join(" AND ")}
     GROUP BY sale_bucket, sale_date
     ORDER BY sale_bucket`,
    params
  );
  return rows;
}

async function groupedRedemptionRows(cashierId, filters) {
  const where = ["action = 'redeemed'", "cashier_id = ?", "created_at >= ?", "created_at <= ?"];
  const params = [cashierId, filters.start, filters.end];
  appendStoreSql(where, params, "store_id", filters.storeIds);
  const bucket = bucketExpression("", filters);
  const [rows] = await pool.execute(
    `SELECT ${bucket} AS sale_bucket,
            DATE(created_at) AS sale_date,
            COUNT(*) AS count_value,
            COALESCE(SUM(ABS(points_delta)), 0) AS amount_value
     FROM customer_loyalty_ledger_live
     WHERE ${where.join(" AND ")}
     GROUP BY sale_bucket, sale_date
     ORDER BY sale_bucket`,
    params
  );
  return rows;
}

async function transactionDetailRows(cashierId, filters, taxSettings) {
  const where = [
    "cashier_transactions.cashier_id = ?",
    "cashier_transactions.status IN (" + reportableSaleStatuses().map(() => "?").join(",") + ")",
    "cashier_transactions.created_at >= ?",
    "cashier_transactions.created_at <= ?"
  ];
  const params = [cashierId].concat(reportableSaleStatuses(), [filters.start, filters.end]);
  appendStoreSql(where, params, "cashier_transactions.store_id", filters.storeIds);
  const [rows] = await pool.execute(
    `SELECT cashier_transactions.created_at,
            cashier_transactions.reference_number,
            cashier_transactions.status,
            cashier_transactions.payment_method,
            cashier_transactions.payment_provider,
            cashier_transactions.discount_amount,
            cashier_transactions.total_amount,
            cashier_transactions.store_id,
            cashier_transactions.tax_profile_json,
            COALESCE(SUM(CASE WHEN cashier_transaction_items.line_type = 'sale' THEN cashier_transaction_items.quantity * cashier_transaction_items.unit_price ELSE 0 END), 0) AS gross_amount
     FROM cashier_transactions
     LEFT JOIN cashier_transaction_items ON cashier_transaction_items.transaction_id = cashier_transactions.id
     WHERE ${where.join(" AND ")}
     GROUP BY cashier_transactions.id
     ORDER BY cashier_transactions.created_at DESC`,
    params
  );

  return rows.map(function (row) {
    const net = money(row.total_amount);
    const taxProfile = taxProfileForTransaction(row, taxSettings);
    return {
      time: row.created_at ? new Date(row.created_at).toISOString() : null,
      receiptNumber: normalizeReceiptNumber(row.reference_number),
      receipt_number: normalizeReceiptNumber(row.reference_number),
      transactionType: row.status || "",
      transaction_type: row.status || "",
      paymentMethod: paymentMethodLabel(row),
      payment_method: paymentMethodLabel(row),
      grossAmount: money(row.gross_amount),
      gross_amount: money(row.gross_amount),
      discount: money(row.discount_amount),
      tax: taxFromInclusiveNet(net, taxProfile),
      netAmount: net,
      net_amount: net
    };
  });
}

function mergeDailyRows(itemRows, paymentRows, voidItemRows, voidSaleRows, refundRows, redemptionRows, filters, taxSettings) {
  const daily = new Map();
  itemRows.forEach(function (item) {
    const row = dailyRow(daily, bucketKey(item, filters), filters);
    const metrics = lineMetrics(item, { taxSettings });
    row.grossSales += metrics.grossSales;
    row.refunds += metrics.refunds;
    row.discounts += metrics.discounts;
    row.netSales += metrics.netSales;
    row.taxes += metrics.taxes;
  });
  paymentRows.forEach(function (payment) {
    const row = dailyRow(daily, bucketKey(payment, filters), filters);
    row.totalTransactions += Number(payment.total_transactions || 0);
    row.cashPayments += Number(payment.cash_payments || 0);
    row.digitalPayments += Number(payment.digital_payments || 0);
    row.loyaltyPointsEarned += Number(payment.loyalty_points_earned || 0);
  });
  voidItemRows.forEach(function (voidItem) {
    const row = dailyRow(daily, bucketKey(voidItem, filters), filters);
    row.voidedItems += Number(voidItem.count_value || 0);
    row.voidedItemAmount += Number(voidItem.amount_value || 0);
  });
  voidSaleRows.forEach(function (voidSale) {
    const row = dailyRow(daily, bucketKey(voidSale, filters), filters);
    row.voidedSales += Number(voidSale.amount_value || 0);
    row.voidedSaleCount += Number(voidSale.count_value || 0);
  });
  refundRows.forEach(function (refund) {
    const row = dailyRow(daily, bucketKey(refund, filters), filters);
    row.refundCount += Number(refund.count_value || 0);
  });
  redemptionRows.forEach(function (redemption) {
    const row = dailyRow(daily, bucketKey(redemption, filters), filters);
    row.loyaltyRedemptions += Number(redemption.amount_value || 0);
    row.loyaltyRedemptionCount += Number(redemption.count_value || 0);
  });

  return Array.from(daily.values()).map(finalizeShiftRow).sort(function (a, b) {
    return a.bucket.localeCompare(b.bucket);
  });
}

function dailyRow(daily, bucket, filters) {
  const key = bucket || "";
  if (!daily.has(key)) daily.set(key, emptyShiftRow(key, filters));
  return daily.get(key);
}

function emptyShiftRow(bucket, filters) {
  const interval = filters && filters.chartInterval || "day";
  return {
    date: interval === "hour" ? String(bucket || "").slice(0, 10) : bucket,
    bucket,
    interval,
    grossSales: 0,
    netSales: 0,
    taxes: 0,
    totalTransactions: 0,
    refunds: 0,
    discounts: 0,
    voidedItems: 0,
    voidedItemAmount: 0,
    voidedSales: 0,
    voidedSaleCount: 0,
    cashPayments: 0,
    digitalPayments: 0,
    loyaltyRedemptions: 0,
    loyaltyRedemptionCount: 0,
    loyaltyPointsEarned: 0,
    refundCount: 0
  };
}

function finalizeShiftRow(row) {
  row.grossSales = money(row.grossSales);
  row.refunds = money(row.refunds);
  row.discounts = money(row.discounts);
  row.netSales = money(row.netSales);
  row.taxes = money(row.taxes);
  row.voidedItemAmount = money(row.voidedItemAmount);
  row.voidedSales = money(row.voidedSales);
  row.cashPayments = money(row.cashPayments);
  row.digitalPayments = money(row.digitalPayments);
  row.loyaltyRedemptions = Math.round(Number(row.loyaltyRedemptions || 0));
  row.loyaltyPointsEarned = Math.round(Number(row.loyaltyPointsEarned || 0));
  return row;
}

function summarizeReportRows(rows) {
  const totals = rows.reduce(function (summary, row) {
    Object.keys(emptyShiftRow("")).forEach(function (key) {
      if (key !== "date" && key !== "bucket" && key !== "interval") summary[key] += Number(row[key] || 0);
    });
    return summary;
  }, emptyShiftRow(""));
  const totalAmountCollected = Math.max(0, totals.cashPayments + totals.digitalPayments - totals.refunds);
  return {
    grossSales: money(totals.grossSales),
    gross_sales: money(totals.grossSales),
    netSales: money(totals.netSales),
    net_sales: money(totals.netSales),
    totalSales: money(totals.netSales),
    total_sales: money(totals.netSales),
    taxes: money(totals.taxes),
    taxAmount: money(totals.taxes),
    tax_amount: money(totals.taxes),
    totalTransactions: Math.round(totals.totalTransactions),
    total_transactions: Math.round(totals.totalTransactions),
    refunds: money(totals.refunds),
    totalRefunds: money(totals.refunds),
    total_refunds: money(totals.refunds),
    discounts: money(totals.discounts),
    totalDiscounts: money(totals.discounts),
    total_discounts: money(totals.discounts),
    voidedItems: Number(totals.voidedItems || 0),
    totalVoidedItems: Number(totals.voidedItems || 0),
    total_voided_items: Number(totals.voidedItems || 0),
    totalVoidedItemsAmount: money(totals.voidedItemAmount),
    total_voided_items_amount: money(totals.voidedItemAmount),
    voidedSales: money(totals.voidedSales),
    totalVoidedSales: Number(totals.voidedSaleCount || 0),
    total_voided_sales: Number(totals.voidedSaleCount || 0),
    totalVoidedSalesAmount: money(totals.voidedSales),
    total_voided_sales_amount: money(totals.voidedSales),
    cashPayments: money(totals.cashPayments),
    cash_payments: money(totals.cashPayments),
    digitalPayments: money(totals.digitalPayments),
    digital_payments: money(totals.digitalPayments),
    loyaltyRedemptions: Math.round(totals.loyaltyRedemptions),
    loyalty_redemptions: Math.round(totals.loyaltyRedemptions),
    loyaltyPointsEarned: Math.round(totals.loyaltyPointsEarned),
    loyalty_points_earned: Math.round(totals.loyaltyPointsEarned),
    totalAmountCollected: money(totalAmountCollected),
    total_amount_collected: money(totalAmountCollected)
  };
}

function createAccessToken(context) {
  const claims = Object.assign({}, context, {
    expiresAt: Date.now() + ACCESS_TOKEN_TTL_MS
  });
  const encodedClaims = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const signature = crypto.createHmac("sha256", shiftSummaryTokenSecret()).update(encodedClaims).digest("base64url");
  return encodedClaims + "." + signature;
}

async function validateTokenContext(tokenValue, cashier, query) {
  const token = decodeAccessToken(tokenValue);
  if (!token) throw authorizationError("tokenInvalid");
  if (Date.now() >= Number(token.expiresAt || 0)) {
    throw authorizationError("tokenInvalid");
  }
  const cashierId = nullablePositiveInteger(cashier && cashier.id);
  if (!cashierId || cashierId !== Number(token.cashierId)) {
    throw authorizationError("tokenInvalid");
  }
  const storeId = nullablePositiveInteger(token.authorizedStoreId);
  if (!storeId) throw authorizationError("tokenInvalid");
  const requestedStoreId = requestedReportStoreId(query);
  if (requestedStoreId && requestedStoreId !== storeId) {
    throw authorizationError("tokenInvalid");
  }

  const activeBranchId = nullablePositiveInteger(
    cashier && (cashier.activeBranchId || cashier.active_branch_id ||
      cashier.branchId || cashier.branch_id || cashier.storeId || cashier.store_id)
  );
  if (activeBranchId && activeBranchId !== storeId) {
    throw authorizationError("tokenInvalid");
  }

  const currentCashier = await loadActiveBranchAccessUser(cashierId);
  if (!currentCashier) {
    throw authorizationError("accountInactive");
  }
  if (currentCashier.role !== "cashier") {
    throw authorizationError("unauthorizedRole");
  }
  if (!userCanAccessStore(currentCashier, storeId)) {
    throw httpError(403, "This cashier is no longer authorized for the selected branch.");
  }

  const authorizerId = nullablePositiveInteger(token.authorizerId);
  const currentApprover = authorizerId ? await loadActiveBranchAccessUser(authorizerId) : null;
  const tokenRole = String(token.authorizerRole || "").toLowerCase();
  if (!currentApprover) {
    throw authorizationError("accountInactive");
  }
  if (!["owner", "manager"].includes(currentApprover.role) || currentApprover.role !== tokenRole) {
    throw authorizationError("unauthorizedRole");
  }
  if (!approverHasAllBranchAccess(currentApprover) &&
      !approverAssignedStoreIds(currentApprover).includes(storeId)) {
    throw authorizationError("unauthorizedBranch");
  }
  await requireActiveStore(storeId);
  return token;
}

function requestedReportStoreId(query) {
  const raw = query && (
    query.storeId !== undefined ? query.storeId :
      query.store_id !== undefined ? query.store_id :
        query.branchId !== undefined ? query.branchId : query.branch_id
  );
  if (raw === undefined || raw === null || String(raw).trim() === "") return null;
  const parsed = nullablePositiveInteger(raw);
  if (!parsed) throw authorizationError("tokenInvalid");
  return parsed;
}

async function loadActiveBranchAccessUser(userId) {
  const [rows] = await pool.execute(
    `SELECT users.id,
            LOWER(roles.name) AS role,
            users.available_all_stores AS available_all_stores,
            GROUP_CONCAT(DISTINCT stores.id ORDER BY stores.id) AS store_ids
     FROM users
     JOIN roles ON roles.id = users.role_id
     LEFT JOIN user_stores ON user_stores.user_id = users.id
     LEFT JOIN stores ON stores.id = user_stores.store_id AND stores.is_active = 1
     WHERE users.id = ?
       AND users.is_active = 1
       AND users.is_activated = 1
     GROUP BY users.id, roles.name, users.available_all_stores
     LIMIT 1`,
    [userId]
  );
  const row = rows[0];
  if (!row) return null;
  return {
    id: Number(row.id),
    role: String(row.role || "").toLowerCase(),
    available_all_stores: row.available_all_stores,
    store_ids: row.store_ids || ""
  };
}

function userCanAccessStore(user, storeId) {
  if (Number(user && user.available_all_stores) === 1) return true;
  return approverAssignedStoreIds(user).includes(Number(storeId));
}

async function requireActiveStore(storeId) {
  const [rows] = await pool.execute(
    "SELECT id FROM stores WHERE id = ? AND is_active = 1 LIMIT 1",
    [storeId]
  );
  if (!rows.length) throw httpError(403, "The selected branch is no longer active.");
}

function decodeAccessToken(tokenValue) {
  const parts = String(tokenValue || "").split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  try {
    const expected = crypto.createHmac("sha256", shiftSummaryTokenSecret()).update(parts[0]).digest();
    const received = Buffer.from(parts[1], "base64url");
    if (received.length !== expected.length || !crypto.timingSafeEqual(received, expected)) return null;
    const claims = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    return claims && typeof claims === "object" && !Array.isArray(claims) ? claims : null;
  } catch (error) {
    return null;
  }
}

function shiftSummaryTokenSecret() {
  const secret = String(env.offlineApproval && env.offlineApproval.signingSecret || "");
  if (secret.length >= 32) return secret;
  if (env.isProduction) throw new Error("OFFLINE_APPROVAL_SIGNING_SECRET must be configured to authorize Shift Summary access.");
  return secret || "local-only-shift-summary-token-signing-secret";
}

function selectedStoreLabel(filters) {
  if (!filters.selectedStoreId) return "All Branches";
  const match = (filters.stores || []).find(function (store) {
    return Number(store.id) === Number(filters.selectedStoreId);
  });
  return match ? match.name : "Branch " + filters.selectedStoreId;
}

function storeOption(row) {
  return { id: Number(row.id), name: row.name || ("Branch " + row.id) };
}

function firstValue(rows, key) {
  const sorted = (rows || []).filter(function (row) { return row[key]; }).sort(function (a, b) {
    return new Date(a[key]) - new Date(b[key]);
  });
  return sorted[0] && sorted[0][key] || null;
}

function lastValue(rows, key) {
  const sorted = (rows || []).filter(function (row) { return row[key]; }).sort(function (a, b) {
    return new Date(a[key]) - new Date(b[key]);
  });
  return sorted.length ? sorted[sorted.length - 1][key] : null;
}

function paymentMethodLabel(row) {
  const method = nullableText(row.payment_method);
  const provider = nullableText(row.payment_provider);
  if (!method && !provider) return "-";
  return [method, provider].filter(Boolean).join(" - ");
}

function shiftReference(cashier, branch, shiftWindow) {
  const date = shiftWindow && shiftWindow.start ? shiftWindow.start.toISOString().slice(0, 10).replace(/-/g, "") : "";
  return ["SHIFT", nullablePositiveInteger(cashier && cashier.id) || "cashier", branch && branch.storeId || "branch", date].join("-");
}

function cashierDisplayName(user) {
  return nullableText(user && (user.fullName || user.full_name || user.name || user.username || user.email)) || "Cashier";
}

function auditCashierName(user) {
  const name = nullableText(user && (user.fullName || user.full_name || user.name || user.username || user.email));
  if (name) return name;
  const id = nullablePositiveInteger(user && user.id);
  return id ? "Cashier #" + id : "Cashier";
}

function titleRole(role) {
  const value = String(role || "").toLowerCase();
  if (value === "owner") return "Owner";
  if (value === "manager") return "Manager";
  return value || "";
}

function validDate(value) {
  const text = String(value || "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : "";
}

function formatSqlDate(value) {
  if (!value) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function formatSqlDateTimeHour(value) {
  if (!value) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 13).replace("T", " ") + ":00:00";
  const text = String(value).replace("T", " ");
  if (/^\d{4}-\d{2}-\d{2} \d{2}/.test(text)) return text.slice(0, 13) + ":00:00";
  return formatSqlDate(value) + " 00:00:00";
}

module.exports = {
  ACTION_VIEW_SHIFT_SUMMARY,
  authorizeCashierShiftSummary,
  getAuthorizedShiftSummaryReport
};
