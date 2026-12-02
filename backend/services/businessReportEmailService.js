const pool = require("../config/database");
const {
  ensureCashierTransactionTables,
  ensureEmployeeTables,
  ensureNotificationTables,
  ensureProductStoreAvailability,
  ensureTransferOrderTables
} = require("./databaseSchemaService");
const { listLoyaltyActivityReport } = require("./loyaltyReportService");
const { listSalesByItemReport } = require("./salesByItemReportService");
const { listSalesSummaryReport } = require("./salesSummaryReportService");
const { money, reportableSaleStatuses } = require("./reportCalculationService");
const { sendBusinessReportEmail: deliverBusinessReportEmail } = require("./emailService");
const {
  getMonthlyBusinessIntelligence,
  getWeeklyBusinessIntelligence
} = require("./businessIntelligenceService");
const { accessibleStoreIds, noStoreAccess } = require("../utils/storeAccess");
const { httpError } = require("../utils/httpError");

const BUSINESS_REPORT_TYPES = [
  {
    key: "daily_sales_summary",
    label: "Daily Sales Summary Email",
    period: "daily",
    description: "Revenue, transactions, inventory, refunds, voids, transfers, and loyalty activity for today."
  },
  {
    key: "weekly_business_summary",
    label: "Weekly Business Summary Email",
    period: "weekly",
    description: "A seven-day business summary across sales, inventory, transfers, and loyalty."
  },
  {
    key: "monthly_executive_report",
    label: "Monthly Executive Report Email",
    period: "monthly",
    description: "Month-to-date executive report across sales, operations, inventory, and loyalty."
  }
];
const BUSINESS_REPORT_TYPE_BY_KEY = new Map(BUSINESS_REPORT_TYPES.map(function (type) {
  return [type.key, type];
}));

async function getBusinessReportEmailPreferences(user) {
  requireReportSettingsUser(user);
  await ensureNotificationTables();
  return {
    reportTypes: BUSINESS_REPORT_TYPES.map(reportTypeResponse),
    preferences: await getBusinessReportPreferenceMap(user),
    branches: await reportPreferenceBranches(user),
    defaultEnabled: false
  };
}

async function saveBusinessReportEmailPreferences(user, body) {
  const userId = requireReportSettingsUser(user);
  const source = body && typeof body === "object" && !Array.isArray(body) ? body : {};
  const submitted = source.preferences && typeof source.preferences === "object" && !Array.isArray(source.preferences)
    ? source.preferences
    : source;

  await ensureNotificationTables();
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await connection.execute(
      `DELETE FROM user_business_report_email_preferences WHERE user_id = ?`,
      [userId]
    );
    const values = [];
    for (const type of BUSINESS_REPORT_TYPES) {
      if (!hasOwn(submitted, type.key)) continue;
      values.push([userId, type.key, normalizeEnabled(submitted[type.key]) ? 1 : 0]);
    }
    if (values.length) {
      await connection.query(
        `INSERT INTO user_business_report_email_preferences (user_id, report_key, enabled) VALUES ?`,
        [values]
      );
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
  return getBusinessReportEmailPreferences(user);
}

async function sendBusinessReportEmailNow(user, reportKey, options) {
  const userId = requireReportSettingsUser(user);
  const type = BUSINESS_REPORT_TYPE_BY_KEY.get(clean(reportKey));
  if (!type) throw httpError(404, "Business report type was not found.");

  await ensureNotificationTables();
  const preferences = await getBusinessReportPreferenceMap(user);
  if (!preferences[type.key]) {
    return {
      ok: false,
      skipped: true,
      message: type.label + " is disabled for your account."
    };
  }

  let report;
  if (type.period === "daily") {
    const scope = await resolveReportBranchScope(user, options || {});
    if (!scope.storeIds.length) {
      return {
        ok: false,
        skipped: true,
        message: "No authorized branches were available for this report."
      };
    }
    report = await buildBusinessReport(type, user, scope, options || {});
  } else {
    report = await buildBusinessReport(type, user, null, options || {});
  }
  const delivery = await deliverBusinessReportEmail(report, {
    email: user.email,
    name: user.fullName || user.full_name || user.username || user.email
  }, user);
  return {
    ok: Boolean(delivery && delivery.ok),
    skipped: Boolean(delivery && delivery.skipped),
    message: delivery && delivery.skipped ? "No valid email recipient was found." : type.label + " sent.",
    report
  };
}

async function buildBusinessReport(type, user, scope, options) {
  if (type.period === "weekly" || type.period === "monthly") {
    const intelligence = type.period === "weekly"
      ? await getWeeklyBusinessIntelligence(options || {}, user)
      : await getMonthlyBusinessIntelligence(options || {}, user);
    return businessReportFromIntelligence(type, intelligence);
  }

  await ensureBusinessReportDataTables();
  const period = reportPeriod(type, options || {});
  const scopedUser = scopedUserForBranches(user, scope.storeIds);
  const reportQuery = {
    startDate: period.startDate,
    endDate: period.endDate
  };
  if (scope.selectedStoreId) reportQuery.storeId = scope.selectedStoreId;

  const [
    salesSummary,
    salesByItem,
    transactionSummary,
    inventoryStatus,
    refundVoidSummary,
    transferActivity,
    loyaltyActivity
  ] = await Promise.all([
    listSalesSummaryReport(reportQuery, scopedUser),
    listSalesByItemReport(reportQuery, scopedUser),
    buildTransactionSummary(period, scope),
    buildInventoryStatus(scope),
    buildRefundVoidSummary(period, scope),
    buildTransferActivity(period, scope),
    buildLoyaltyActivity(period, scopedUser, scope.selectedStoreId)
  ]);

  const summary = salesSummary && salesSummary.summary ? salesSummary.summary : {};
  return {
    key: type.key,
    title: type.label,
    subject: "Sakamoto POS " + type.label + " - " + period.label,
    period: type.period,
    periodLabel: period.label,
    startDate: period.startDate,
    endDate: period.endDate,
    branches: scope.branches,
    branchLabel: branchLabel(scope.branches),
    generatedAt: new Date().toISOString(),
    summary: {
      revenue: money(summary.netSales || 0),
      grossSales: money(summary.grossSales || 0),
      discounts: money(summary.discounts || 0),
      transactions: Number(transactionSummary.transactions || 0)
    },
    topSellingProducts: topSellingProducts(salesByItem && salesByItem.rows),
    lowStockProducts: inventoryStatus.lowStockProducts,
    outOfStockProducts: inventoryStatus.outOfStockProducts,
    refunds: refundVoidSummary.refunds,
    voids: refundVoidSummary.voids,
    transferActivity,
    loyaltyActivity
  };
}

function businessReportFromIntelligence(type, intelligence) {
  const totals = intelligence.totals || {};
  const refunds = intelligence.refundTrends && intelligence.refundTrends.summary || {};
  const transferSummary = intelligence.transferActivity && intelligence.transferActivity.summary || {};
  const loyaltySummary = intelligence.loyaltyActivity || intelligence.loyaltyProgramStatistics || {};
  return {
    key: type.key,
    title: type.label,
    subject: "Sakamoto POS " + type.label + " - " + intelligence.periodLabel,
    period: type.period,
    periodLabel: intelligence.periodLabel,
    startDate: intelligence.startDate,
    endDate: intelligence.endDate,
    branches: intelligence.access && intelligence.access.branches || [],
    branchLabel: intelligence.access && intelligence.access.scopeLabel || "Authorized branches",
    generatedAt: new Date().toISOString(),
    summary: {
      revenue: money(totals.revenue || 0),
      grossSales: money(totals.grossRevenue || totals.revenue || 0),
      discounts: money(totals.discounts || 0),
      transactions: Number(totals.transactions || 0)
    },
    topSellingProducts: intelligence.bestSellingProducts || intelligence.topSellingProducts || [],
    bestSellingProducts: intelligence.bestSellingProducts || intelligence.topSellingProducts || [],
    slowMovingProducts: intelligence.slowMovingProducts || [],
    lowStockProducts: [],
    outOfStockProducts: [],
    topCategories: intelligence.topCategories || [],
    branchRankings: intelligence.branchRankings || [],
    refunds: {
      count: Number(refunds.count || 0),
      amount: money(refunds.amount || 0)
    },
    voids: intelligence.voids || { count: 0, amount: 0 },
    transferActivity: transferSummary,
    loyaltyActivity: loyaltySummary,
    inventoryMovementSummary: intelligence.inventoryMovementSummary || null,
    intelligence
  };
}

async function ensureBusinessReportDataTables() {
  await ensureEmployeeTables();
  await ensureCashierTransactionTables();
  await ensureProductStoreAvailability();
  await ensureTransferOrderTables();
}

async function buildTransactionSummary(period, scope) {
  const statuses = reportableSaleStatuses();
  const filters = [
    "cashier_transactions.status IN (" + statuses.map(() => "?").join(",") + ")"
  ];
  const params = statuses.slice();
  appendDateFilters(filters, params, "cashier_transactions.created_at", period);
  appendBranchFilter(filters, params, "cashier_transactions.store_id", scope.storeIds);
  const [rows] = await pool.execute(
    `SELECT COUNT(DISTINCT cashier_transactions.id) AS transactions,
            COALESCE(SUM(cashier_transactions.total_amount), 0) AS total_amount,
            COALESCE(SUM(cashier_transactions.discount_amount), 0) AS discount_amount,
            COALESCE(SUM(cashier_transactions.refund_amount), 0) AS refund_amount,
            COALESCE(SUM(cashier_transactions.loyalty_points_earned), 0) AS loyalty_points_earned
     FROM cashier_transactions
     WHERE ${filters.join(" AND ")}`,
    params
  );
  const row = rows[0] || {};
  return {
    transactions: Number(row.transactions || 0),
    totalAmount: money(row.total_amount || 0),
    discounts: money(row.discount_amount || 0),
    refundAmount: money(row.refund_amount || 0),
    loyaltyPointsEarned: Number(row.loyalty_points_earned || 0)
  };
}

async function buildInventoryStatus(scope) {
  const baseFilters = [
    "products.track_stock = 1",
    "products.is_available = 1"
  ];
  const baseParams = [];
  appendBranchFilter(baseFilters, baseParams, "product_store_inventory.store_id", scope.storeIds);

  const [lowRows] = await pool.execute(
    `SELECT products.id, products.name, products.product_code,
            product_store_inventory.store_id,
            stores.name AS store_name,
            product_store_inventory.in_stock,
            product_store_inventory.low_stock
     FROM product_store_inventory
     JOIN products ON products.id = product_store_inventory.product_id
     LEFT JOIN stores ON stores.id = product_store_inventory.store_id
     WHERE ${baseFilters.concat([
       "product_store_inventory.low_stock > 0",
       "product_store_inventory.in_stock > 0",
       "product_store_inventory.in_stock <= product_store_inventory.low_stock"
     ]).join(" AND ")}
     ORDER BY product_store_inventory.in_stock ASC, products.name ASC
     LIMIT 12`,
    baseParams
  );
  const [outRows] = await pool.execute(
    `SELECT products.id, products.name, products.product_code,
            product_store_inventory.store_id,
            stores.name AS store_name,
            product_store_inventory.in_stock,
            product_store_inventory.low_stock
     FROM product_store_inventory
     JOIN products ON products.id = product_store_inventory.product_id
     LEFT JOIN stores ON stores.id = product_store_inventory.store_id
     WHERE ${baseFilters.concat(["product_store_inventory.in_stock <= 0"]).join(" AND ")}
     ORDER BY products.name ASC
     LIMIT 12`,
    baseParams
  );
  return {
    lowStockProducts: lowRows.map(mapInventoryProduct),
    outOfStockProducts: outRows.map(mapInventoryProduct)
  };
}

async function buildRefundVoidSummary(period, scope) {
  const refundFilters = [];
  const refundParams = [];
  appendDateFilters(refundFilters, refundParams, "cashier_refund_audit_entries.created_at", period);
  appendBranchFilter(refundFilters, refundParams, "cashier_refund_audit_entries.store_id", scope.storeIds);
  const [refundRows] = await pool.execute(
    `SELECT COUNT(*) AS count, COALESCE(SUM(refund_amount), 0) AS amount
     FROM cashier_refund_audit_entries
     WHERE ${refundFilters.join(" AND ")}`,
    refundParams
  );

  const saleVoidFilters = [];
  const saleVoidParams = [];
  appendDateFilters(saleVoidFilters, saleVoidParams, "pos_void_sale_audit_logs.created_at", period);
  appendBranchFilter(saleVoidFilters, saleVoidParams, "pos_void_sale_audit_logs.store_id", scope.storeIds);
  const [saleVoidRows] = await pool.execute(
    `SELECT COUNT(*) AS count, COALESCE(SUM(final_amount), 0) AS amount
     FROM pos_void_sale_audit_logs
     WHERE ${saleVoidFilters.join(" AND ")}`,
    saleVoidParams
  );

  const itemVoidFilters = [];
  const itemVoidParams = [];
  appendDateFilters(itemVoidFilters, itemVoidParams, "pos_void_item_audit_logs.created_at", period);
  appendBranchFilter(itemVoidFilters, itemVoidParams, "pos_void_item_audit_logs.store_id", scope.storeIds);
  const [itemVoidRows] = await pool.execute(
    `SELECT COUNT(*) AS count, COALESCE(SUM(total_amount_voided), 0) AS amount
     FROM pos_void_item_audit_logs
     WHERE ${itemVoidFilters.join(" AND ")}`,
    itemVoidParams
  );

  const refunds = refundRows[0] || {};
  const saleVoids = saleVoidRows[0] || {};
  const itemVoids = itemVoidRows[0] || {};
  return {
    refunds: {
      count: Number(refunds.count || 0),
      amount: money(refunds.amount || 0)
    },
    voids: {
      count: Number(saleVoids.count || 0) + Number(itemVoids.count || 0),
      saleCount: Number(saleVoids.count || 0),
      itemCount: Number(itemVoids.count || 0),
      amount: money(Number(saleVoids.amount || 0) + Number(itemVoids.amount || 0))
    }
  };
}

async function buildTransferActivity(period, scope) {
  const dateFilters = [];
  const params = [];
  appendDateFilters(dateFilters, params, "transfer_orders.created_at", period);
  const sourcePlaceholders = scope.storeIds.map(() => "?").join(",");
  const branchSql = "(transfer_orders.source_store_id IN (" + sourcePlaceholders + ") OR transfer_orders.destination_store_id IN (" + sourcePlaceholders + "))";
  params.push(...scope.storeIds, ...scope.storeIds);
  const [rows] = await pool.execute(
    `SELECT COUNT(*) AS total_transfers,
            COALESCE(SUM(CASE WHEN transfer_orders.status IN ('completed', 'completed_with_issues', 'resolved') THEN 1 ELSE 0 END), 0) AS completed_transfers,
            COALESCE(SUM(CASE WHEN transfer_orders.status = 'rejected' THEN 1 ELSE 0 END), 0) AS rejected_transfers,
            COALESCE(SUM(CASE WHEN transfer_orders.status IN ('pending_approval', 'approved', 'partially_received') THEN 1 ELSE 0 END), 0) AS open_transfers,
            COALESCE(SUM(item_totals.total_quantity), 0) AS total_quantity,
            COALESCE(SUM(item_totals.good_quantity), 0) AS good_quantity,
            COALESCE(SUM(item_totals.damaged_quantity), 0) AS damaged_quantity,
            COALESCE(SUM(item_totals.missing_quantity), 0) AS missing_quantity,
            COALESCE(SUM(item_totals.good_quantity + item_totals.damaged_quantity), 0) AS total_received_quantity
     FROM transfer_orders
     LEFT JOIN (
       SELECT transfer_order_id,
              SUM(quantity) AS total_quantity,
              SUM(received_quantity) AS good_quantity,
              SUM(damaged_quantity) AS damaged_quantity,
              SUM(missing_quantity) AS missing_quantity
       FROM transfer_order_items
       GROUP BY transfer_order_id
     ) item_totals ON item_totals.transfer_order_id = transfer_orders.id
     WHERE ${dateFilters.concat([branchSql]).join(" AND ")}`,
    params
  );
  const row = rows[0] || {};
  return {
    totalTransfers: Number(row.total_transfers || 0),
    completedTransfers: Number(row.completed_transfers || 0),
    rejectedTransfers: Number(row.rejected_transfers || 0),
    openTransfers: Number(row.open_transfers || 0),
    totalQuantity: Number(row.total_quantity || 0),
    sentQuantity: Number(row.total_quantity || 0),
    receivedQuantity: Number(row.good_quantity || 0),
    goodQuantity: Number(row.good_quantity || 0),
    damagedQuantity: Number(row.damaged_quantity || 0),
    missingQuantity: Number(row.missing_quantity || 0),
    totalReceivedQuantity: Number(row.total_received_quantity || 0)
  };
}

async function buildLoyaltyActivity(period, scopedUser, selectedStoreId) {
  const query = {
    startDate: period.startDate,
    endDate: period.endDate
  };
  if (selectedStoreId) query.storeId = selectedStoreId;
  const report = await listLoyaltyActivityReport(query, scopedUser);
  const summary = report && report.summary ? report.summary : {};
  const activities = Array.isArray(report && report.activities) ? report.activities : [];
  return {
    totalActivity: Number(summary.totalActivity || 0),
    pointsEarned: Number(summary.pointsEarned || 0),
    pointsRedeemed: Number(summary.pointsRedeemed || 0),
    netPoints: Number(summary.netPoints || 0),
    manualAdjustments: activities.filter(function (activity) {
      return String(activity.action || "").toLowerCase() === "adjusted";
    }).reduce(function (sum, activity) {
      return sum + Number(activity.pointsDelta || 0);
    }, 0)
  };
}

async function resolveReportBranchScope(user, options) {
  if (noStoreAccess(user)) throw httpError(403, "No authorized branches were available for this report.");
  const branches = await reportPreferenceBranches(user);
  const branchIds = branches.map(function (branch) { return Number(branch.id); }).filter(Boolean);
  const requestedStoreId = positiveId(options.storeId || options.store_id || options.branchId || options.branch_id);
  if (requestedStoreId) {
    if (!branchIds.includes(requestedStoreId)) {
      throw httpError(403, "You are not authorized to send reports for this branch.");
    }
    return {
      selectedStoreId: requestedStoreId,
      storeIds: [requestedStoreId],
      branches: branches.filter(function (branch) { return Number(branch.id) === requestedStoreId; })
    };
  }
  return {
    selectedStoreId: null,
    storeIds: branchIds,
    branches
  };
}

async function reportPreferenceBranches(user) {
  await ensureNotificationTables();
  if (noStoreAccess(user)) return [];
  const ids = accessibleStoreIds(user);
  if (!ids.length) {
    const [rows] = await pool.execute("SELECT id, name FROM stores WHERE is_active = 1 ORDER BY name ASC, id ASC");
    return rows.map(mapBranchRow);
  }
  const placeholders = ids.map(() => "?").join(",");
  const [rows] = await pool.execute(
    "SELECT id, name FROM stores WHERE id IN (" + placeholders + ") AND is_active = 1 ORDER BY name ASC, id ASC",
    ids
  );
  return rows.map(mapBranchRow);
}

async function getBusinessReportPreferenceMap(user) {
  const userId = requireReportSettingsUser(user);
  await ensureNotificationTables();
  const preferences = {};
  BUSINESS_REPORT_TYPES.forEach(function (type) {
    preferences[type.key] = false;
  });
  const keys = BUSINESS_REPORT_TYPES.map(function (type) { return type.key; });
  const [rows] = await pool.execute(
    "SELECT report_key, enabled FROM user_business_report_email_preferences WHERE user_id = ? AND report_key IN (" + keys.map(() => "?").join(",") + ")",
    [userId].concat(keys)
  );
  rows.forEach(function (row) {
    if (hasOwn(preferences, row.report_key)) preferences[row.report_key] = Boolean(row.enabled);
  });
  return preferences;
}

function appendDateFilters(filters, params, column, period) {
  filters.push("DATE(" + column + ") >= ?");
  params.push(period.startDate);
  filters.push("DATE(" + column + ") <= ?");
  params.push(period.endDate);
}

function appendBranchFilter(filters, params, column, storeIds) {
  if (!Array.isArray(storeIds) || !storeIds.length) {
    filters.push("1 = 0");
    return;
  }
  filters.push(column + " IN (" + storeIds.map(() => "?").join(",") + ")");
  params.push(...storeIds);
}

function scopedUserForBranches(user, storeIds) {
  const ids = Array.from(new Set((storeIds || []).map(Number).filter(function (id) {
    return Number.isInteger(id) && id > 0;
  })));
  return Object.assign({}, user, {
    role: "manager",
    availableAllStores: false,
    available_all_stores: false,
    allBranchAccess: false,
    all_branch_access: false,
    assignedStoreIds: ids,
    assigned_store_ids: ids,
    accessibleBranches: ids,
    accessible_branches: ids,
    storeIds: ids,
    store_ids: ids,
    branchIds: ids,
    branch_ids: ids
  });
}

function reportPeriod(type, options) {
  const today = parseDate(options.date || options.reportDate || options.report_date || options.endDate || options.end_date) || new Date();
  const end = startOfDay(today);
  let start = startOfDay(today);
  if (type.period === "weekly") {
    start = addDays(end, -6);
  } else if (type.period === "monthly") {
    start = new Date(end.getFullYear(), end.getMonth(), 1);
  }
  return {
    startDate: sqlDate(start),
    endDate: sqlDate(end),
    label: displayDate(start) + (sqlDate(start) === sqlDate(end) ? "" : " to " + displayDate(end))
  };
}

function reportTypeResponse(type) {
  return {
    key: type.key,
    label: type.label,
    period: type.period,
    description: type.description,
    defaultEnabled: false
  };
}

function topSellingProducts(rows) {
  return (Array.isArray(rows) ? rows : []).slice(0, 10).map(function (row) {
    return {
      name: row.item || row.name || "Unknown item",
      type: row.type || "Sale",
      sku: row.sku || "",
      category: row.category || "",
      quantity: Number(row.itemsSold || 0),
      revenue: money(row.netSales || 0)
    };
  });
}

function mapInventoryProduct(row) {
  return {
    id: Number(row.id || 0),
    name: row.name || "Unknown item",
    sku: row.product_code || "",
    branchId: Number(row.store_id || 0),
    branch: row.store_name || "Branch " + row.store_id,
    inStock: Number(row.in_stock || 0),
    lowStock: Number(row.low_stock || 0)
  };
}

function mapBranchRow(row) {
  return {
    id: Number(row.id),
    name: row.name || "Branch " + row.id
  };
}

function branchLabel(branches) {
  const names = (Array.isArray(branches) ? branches : []).map(function (branch) {
    return branch.name || "Branch " + branch.id;
  }).filter(Boolean);
  if (!names.length) return "No assigned branches";
  return names.join(", ");
}

function requireReportSettingsUser(user) {
  const id = Number(user && user.id || 0);
  if (!Number.isInteger(id) || id <= 0) throw httpError(400, "Valid user is required.");
  const role = String(user && user.role || "").toLowerCase();
  if (!["owner", "admin", "manager"].includes(role)) throw httpError(403, "Business report email preferences are not available for this role.");
  return id;
}

function normalizeEnabled(value) {
  if (value === true || value === 1) return true;
  const text = clean(value).toLowerCase();
  return text === "true" || text === "1" || text === "enabled" || text === "on";
}

function positiveId(value) {
  const id = Number(value || 0);
  return Number.isInteger(id) && id > 0 ? id : 0;
}

function hasOwn(object, key) {
  return Object.prototype.hasOwnProperty.call(object || {}, key);
}

function clean(value) {
  return String(value || "").trim();
}

function parseDate(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function startOfDay(value) {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate());
}

function addDays(value, days) {
  const date = new Date(value);
  date.setDate(date.getDate() + days);
  return date;
}

function sqlDate(value) {
  return [
    value.getFullYear(),
    String(value.getMonth() + 1).padStart(2, "0"),
    String(value.getDate()).padStart(2, "0")
  ].join("-");
}

function displayDate(value) {
  return value.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric"
  });
}

module.exports = {
  BUSINESS_REPORT_TYPES,
  buildBusinessReport,
  getBusinessReportEmailPreferences,
  saveBusinessReportEmailPreferences,
  sendBusinessReportEmailNow
};
