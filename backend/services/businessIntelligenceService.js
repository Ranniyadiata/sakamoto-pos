const pool = require("../config/database");
const {
  ensureCashierTransactionTables,
  ensureEmployeeTables,
  ensureInventoryHistoryTable,
  ensureProductStoreAvailability,
  ensureTransferOrderTables
} = require("./databaseSchemaService");
const { ensureCustomerLoyaltyTables } = require("./customerLoyaltyService");
const { money, reportableSaleStatuses } = require("./reportCalculationService");
const { listTaxReport } = require("./taxReportService");
const { listSalesSummaryReport } = require("./salesSummaryReportService");
const { accessibleStoreIds } = require("../utils/storeAccess");
const { httpError } = require("../utils/httpError");

async function getWeeklyBusinessIntelligence(query, user) {
  return buildBusinessIntelligenceReport("weekly", query || {}, user || null);
}

async function getMonthlyBusinessIntelligence(query, user) {
  return buildBusinessIntelligenceReport("monthly", query || {}, user || null);
}

async function buildBusinessForecast(query, user, options) {
  const startedAt = Date.now();
  await ensureBusinessIntelligenceTables();
  const scope = await resolveBusinessIntelligenceScope(user, query || {});
  const requestedHistoryPeriod = historicalForecastPeriod(query || {});
  const targetPeriod = forecastTargetPeriod(options && options.target, options && options.message, requestedHistoryPeriod);
  const historyPeriod = excludeForecastTargetFromHistory(requestedHistoryPeriod, targetPeriod);

  const [
    salesSummaryReport,
    branchRevenue,
    productDemand,
    slowMovingProducts,
    trafficSeries,
    taxReport
  ] = await Promise.all([
    listSalesSummaryReport(Object.assign({}, query || {}, {
      startDate: historyPeriod.startDate,
      endDate: historyPeriod.endDate
    }), user),
    queryForecastBranchRevenue(historyPeriod, scope, user, query || {}),
    queryForecastProductDemand(historyPeriod, scope, 12),
    querySlowMovingProducts(historyPeriod, scope, 12),
    queryCustomerTrafficSeries(historyPeriod, scope),
    listTaxReport(Object.assign({}, query || {}, {
      startDate: historyPeriod.startDate,
      endDate: historyPeriod.endDate
    }), user)
  ]);
  const revenueSeries = salesSummaryRevenueSeries(historyPeriod, salesSummaryReport);

  const salesForecast = forecastFromDailySeries(revenueSeries, "revenue", targetPeriod.days);
  const trafficForecast = forecastFromDailySeries(trafficSeries, "transactions", targetPeriod.days);
  const taxForecast = forecastAmount(Number(taxReport && taxReport.summary && (taxReport.summary.taxAmount || taxReport.summary.taxes) || 0), historyPeriod.days, targetPeriod.days, salesForecast.growthRate);
  const branches = forecastBranches(branchRevenue, historyPeriod.days, targetPeriod.days);
  const demand = forecastInventoryDemand(productDemand, historyPeriod.days, targetPeriod.days);
  const validation = validateForecast({
    salesForecast,
    historyPeriod,
    targetPeriod,
    salesSummaryReport,
    revenueSeries
  });
  if (validation.adjustedProjectedTotal !== null) {
    salesForecast.projectedTotal = validation.adjustedProjectedTotal;
    salesForecast.confidence = lowerConfidence(salesForecast.confidence);
  }

  const forecast = {
    kind: "business_forecast",
    generatedAt: new Date().toISOString(),
    branchScope: {
      role: scope.role,
      scopeLabel: scope.label,
      branchIds: scope.branchIds.slice(),
      branches: scope.branches.slice(),
      canCompareBranches: Boolean(scope.canCompareBranches)
    },
    actualHistoricalData: {
      startDate: historyPeriod.startDate,
      endDate: historyPeriod.endDate,
      days: historyPeriod.days,
      totalSales: salesForecast.actualTotal,
      sourceOfTruth: "salesSummaryReportService.listSalesSummaryReport.summary.netSales",
      sourceOfTruthTotal: money(salesSummaryReport && salesSummaryReport.summary && salesSummaryReport.summary.netSales || 0),
      totalTransactions: trafficForecast.actualTotal,
      totalTax: money(taxReport && taxReport.summary && (taxReport.summary.taxAmount || taxReport.summary.taxes) || 0),
      dailyAverageSales: salesForecast.dailyAverage,
      dailyAverageTransactions: trafficForecast.dailyAverage,
      movingAverage7DaySales: salesForecast.movingAverage,
      salesGrowthRate: salesForecast.growthRate,
      weekdayAverages: weekdayAverages(revenueSeries),
      weekendAverageSales: weekendAverage(revenueSeries, "revenue"),
      weekdayAverageSales: nonWeekendAverage(revenueSeries, "revenue")
    },
    forecastTarget: {
      startDate: targetPeriod.startDate,
      endDate: targetPeriod.endDate,
      days: targetPeriod.days,
      label: targetPeriod.label
    },
    aiGeneratedForecasts: {
      sales: rangeForecast(salesForecast.projectedTotal, salesForecast.confidence),
      revenueByEndOfPeriod: rangeForecast(salesForecast.projectedTotal, salesForecast.confidence),
      taxCollection: rangeForecast(taxForecast.projectedTotal, salesForecast.confidence),
      customerTraffic: {
        predictedTransactions: quantityRange(trafficForecast.projectedTotal, trafficForecast.confidence),
        confidence: trafficForecast.confidence
      },
      topBranch: branches[0] || null,
      branchSales: branches,
      inventoryDemand: demand.slice(0, 10),
      reorderNextWeek: demand.filter(function (item) { return item.reorderRecommended; }).slice(0, 10),
      likelyStockouts: demand.filter(function (item) { return item.stockoutRisk === "High" || item.stockoutRisk === "Medium"; }).slice(0, 10),
      possibleSlowMoving: slowMovingProducts.slice(0, 10).map(function (item) {
        return Object.assign({}, item, {
          forecastType: "slow_moving_risk",
          reason: "Historical unit sales are low compared with stock on hand."
        });
      })
    },
    confidence: combinedConfidence([salesForecast.confidence, trafficForecast.confidence]),
    keyFactors: forecastFactors(salesForecast, revenueSeries, demand),
    assumptions: [
      "Forecasts use summarized POS history only, not raw transaction tables.",
      "Future sales patterns are assumed to follow recent daily averages, 7-day moving average, trend, and weekday/weekend behavior.",
      "Inventory demand assumes current stock remains unchanged except for predicted sales unless new purchases or transfers are received.",
      "Tax collection follows the recent tax-to-sales relationship from the Taxes report."
    ],
    recommendedActions: recommendedForecastActions(demand, salesForecast),
    confidenceExplanation: confidenceExplanation(salesForecast, trafficForecast, revenueSeries, historyPeriod),
    validation
  };
  forecast.forecastAudit = {
    historicalInputPeriod: {
      startDate: historyPeriod.startDate,
      endDate: historyPeriod.endDate,
      days: historyPeriod.days,
      adjustedToExcludeTarget: historyPeriod.startDate !== requestedHistoryPeriod.startDate || historyPeriod.endDate !== requestedHistoryPeriod.endDate,
      requestedStartDate: requestedHistoryPeriod.startDate,
      requestedEndDate: requestedHistoryPeriod.endDate
    },
    forecastTargetPeriod: {
      startDate: targetPeriod.startDate,
      endDate: targetPeriod.endDate,
      days: targetPeriod.days
    },
    historicalRecordsUsed: {
      days: revenueSeries.length,
      salesDays: revenueSeries.filter(function (row) { return Number(row.revenue || 0) > 0; }).length,
      transactions: trafficForecast.actualTotal,
      products: productDemand.length,
      branches: branchRevenue.length
    },
    excludedTargetRecords: {
      targetStartDate: targetPeriod.startDate,
      targetEndDate: targetPeriod.endDate,
      excludedFromHistoricalQueries: true
    },
    forecastAlgorithm: "daily_average_plus_7_day_moving_average_with_trend_and_weekday_weekend_features",
    analyticsEngine: "salesSummaryReportService.listSalesSummaryReport",
    validationStatus: validation.status,
    validationIssues: validation.issues.slice(),
    executionTimeMs: Date.now() - startedAt
  };
  return forecast;
}

async function buildBusinessIntelligenceReport(periodType, query, user) {
  await ensureBusinessIntelligenceTables();
  const scope = await resolveBusinessIntelligenceScope(user, query || {});
  const period = intelligencePeriod(periodType, query || {});
  const previousPeriod = periodType === "monthly" ? previousMonthlyPeriod(period) : previousRollingPeriod(period);

  const [
    branchRevenue,
    previousRevenue,
    revenueSeries,
    bestSellingProducts,
    slowMovingProducts,
    topCategories,
    refundTrends,
    voidSummary,
    transferActivity,
    loyaltyActivity,
    inventoryMovement
  ] = await Promise.all([
    queryBranchRevenue(period, scope),
    queryRevenueTotal(previousPeriod, scope),
    queryRevenueSeries(period, scope),
    queryProductSales(period, scope, 10),
    querySlowMovingProducts(period, scope, 10),
    queryTopCategories(period, scope, 10),
    queryRefundTrends(period, scope),
    queryVoidSummary(period, scope),
    queryTransferActivity(period, scope),
    queryLoyaltyActivity(period, scope),
    queryInventoryMovement(period, scope)
  ]);

  const totals = summarizeBranchRevenue(branchRevenue);
  const branchRankings = rankedBranches(branchRevenue);
  const showBranchComparisons = Boolean(scope.canCompareBranches);
  const base = {
    period: periodType,
    startDate: period.startDate,
    endDate: period.endDate,
    periodLabel: period.label,
    generatedAt: new Date().toISOString(),
    access: {
      role: scope.role,
      presentation: scope.presentation,
      branchIds: scope.branchIds.slice(),
      branches: scope.branches.slice(),
      canCompareBranches: showBranchComparisons,
      scopeLabel: scope.label
    },
    totals,
    revenueSeries,
    refundTrends,
    transferActivity: {
      summary: transferActivity.summary,
      byBranch: showBranchComparisons ? transferActivity.byBranch : []
    },
    loyaltyActivity: loyaltyActivity.summary,
    loyaltyProgramStatistics: loyaltyActivity.summary,
    branchSummary: branchRankings[0] || null,
    branchPerformance: showBranchComparisons ? branchRankings : [],
    branchRankings: showBranchComparisons ? branchRankings : [],
    voids: voidSummary
  };

  if (periodType === "weekly") {
    return Object.assign(base, {
      weeklyRevenue: {
        amount: totals.revenue,
        transactions: totals.transactions,
        previousAmount: previousRevenue.revenue,
        growthPercentage: growthPercentage(totals.revenue, previousRevenue.revenue),
        series: revenueSeries
      },
      bestSellingProducts,
      slowMovingProducts
    });
  }

  return Object.assign(base, {
    monthlyRevenue: {
      amount: totals.revenue,
      transactions: totals.transactions,
      previousAmount: previousRevenue.revenue,
      growthPercentage: growthPercentage(totals.revenue, previousRevenue.revenue),
      series: revenueSeries
    },
    revenueGrowthPercentage: growthPercentage(totals.revenue, previousRevenue.revenue),
    topPerformingBranch: showBranchComparisons ? branchRankings[0] || null : null,
    lowestPerformingBranch: showBranchComparisons ? branchRankings[branchRankings.length - 1] || null : null,
    topCategories,
    topSellingProducts: bestSellingProducts,
    inventoryMovementSummary: inventoryMovement.summary,
    inventoryMovementByReason: inventoryMovement.byReason
  });
}

async function ensureBusinessIntelligenceTables() {
  await ensureEmployeeTables();
  await ensureInventoryHistoryTable();
  await ensureCashierTransactionTables();
  await ensureProductStoreAvailability();
  await ensureTransferOrderTables();
  await ensureCustomerLoyaltyTables();
}

async function resolveBusinessIntelligenceScope(user, query) {
  const id = userId(user);
  const role = clean(user && user.role).toLowerCase();
  if (!id) throw httpError(400, "Valid user is required.");
  if (!["owner", "admin", "manager"].includes(role)) {
    throw httpError(403, "Business intelligence reports are not available for this role.");
  }

  const isOwner = role === "owner" || role === "admin";
  let branches = role === "admin" ? await activeBranches() : await authorizedBranches(user);
  if (!branches.length) throw httpError(403, "No authorized branches were available for this report.");

  const requestedStoreId = positiveId(query.storeId || query.store_id || query.branchId || query.branch_id);
  if (requestedStoreId) {
    if (!branches.some(function (branch) { return Number(branch.id) === requestedStoreId; })) {
      throw httpError(403, "You are not authorized to view business intelligence for this branch.");
    }
    branches = branches.filter(function (branch) { return Number(branch.id) === requestedStoreId; });
  }

  const branchIds = branches.map(function (branch) { return Number(branch.id); }).filter(Boolean);
  const presentation = isOwner
    ? "owner"
    : branchIds.length > 1 ? "multi_branch_manager" : "single_branch_manager";
  return {
    role,
    presentation,
    isOwner,
    branches,
    branchIds,
    canCompareBranches: branchIds.length > 1,
    label: branchLabel(branches)
  };
}

async function authorizedBranches(user) {
  const ids = await authorizedStoreIds(user);
  if (!ids.length) return [];
  return activeBranches(ids);
}

async function authorizedStoreIds(user) {
  let ids = accessibleStoreIds(user);
  const id = userId(user);
  if (id) {
    const [rows] = await pool.execute(
      `SELECT users.available_all_stores,
              GROUP_CONCAT(user_stores.store_id ORDER BY user_stores.store_id) AS store_ids
       FROM users
       LEFT JOIN user_stores ON user_stores.user_id = users.id
       WHERE users.id = ?
       GROUP BY users.id
       LIMIT 1`,
      [id]
    );
    const row = rows[0] || {};
    const dbIds = String(row.store_ids || "").split(",").map(Number).filter(function (value) {
      return Number.isInteger(value) && value > 0;
    });
    if (Number(row.available_all_stores || 0)) {
      const branches = await activeBranches();
      ids = branches.map(function (branch) { return Number(branch.id); });
    } else if (dbIds.length) {
      ids = dbIds;
    }
  }
  return uniqueIds(ids);
}

async function activeBranches(ids) {
  const params = [];
  const filters = ["is_active = 1"];
  if (Array.isArray(ids) && ids.length) {
    filters.push("id IN (" + ids.map(() => "?").join(",") + ")");
    params.push(...ids);
  }
  const [rows] = await pool.execute(
    "SELECT id, name FROM stores WHERE " + filters.join(" AND ") + " ORDER BY name ASC, id ASC",
    params
  );
  return rows.map(function (row) {
    return { id: Number(row.id), name: row.name || "Branch " + row.id };
  });
}

async function queryBranchRevenue(period, scope) {
  const statuses = reportableSaleStatuses();
  const branchSql = placeholders(scope.branchIds);
  const statusSql = placeholders(statuses);
  const [rows] = await pool.execute(
    `SELECT stores.id AS branch_id,
            stores.name AS branch_name,
            COUNT(DISTINCT cashier_transactions.id) AS transactions,
            COALESCE(SUM(CASE WHEN cashier_transactions.id IS NULL THEN 0 ELSE GREATEST(cashier_transactions.total_amount - cashier_transactions.refund_amount, 0) END), 0) AS revenue,
            COALESCE(SUM(CASE WHEN cashier_transactions.id IS NULL THEN 0 ELSE cashier_transactions.total_amount END), 0) AS gross_revenue,
            COALESCE(SUM(CASE WHEN cashier_transactions.id IS NULL THEN 0 ELSE cashier_transactions.discount_amount END), 0) AS discounts,
            COALESCE(SUM(CASE WHEN cashier_transactions.id IS NULL THEN 0 ELSE cashier_transactions.refund_amount END), 0) AS refunds
     FROM stores
     LEFT JOIN cashier_transactions
       ON cashier_transactions.store_id = stores.id
      AND DATE(cashier_transactions.created_at) >= ?
      AND DATE(cashier_transactions.created_at) <= ?
      AND cashier_transactions.status IN (${statusSql})
     WHERE stores.id IN (${branchSql})
     GROUP BY stores.id, stores.name
     ORDER BY revenue DESC, branch_name ASC`,
    [period.startDate, period.endDate].concat(statuses, scope.branchIds)
  );
  return rows.map(function (row) {
    return {
      branchId: Number(row.branch_id),
      branchName: row.branch_name || "Branch " + row.branch_id,
      revenue: money(row.revenue || 0),
      grossRevenue: money(row.gross_revenue || 0),
      discounts: money(row.discounts || 0),
      refunds: money(row.refunds || 0),
      transactions: Number(row.transactions || 0)
    };
  });
}

async function queryForecastBranchRevenue(period, scope, user, query) {
  const branches = scope && Array.isArray(scope.branches) ? scope.branches : [];
  const rows = await Promise.all(branches.map(async function (branch) {
    const report = await listSalesSummaryReport(Object.assign({}, query || {}, {
      storeId: branch.id,
      startDate: period.startDate,
      endDate: period.endDate
    }), user);
    const summary = report && report.summary || {};
    return {
      branchId: Number(branch.id),
      branchName: branch.name || "Branch " + branch.id,
      revenue: money(summary.netSales || 0),
      grossRevenue: money(summary.grossSales || 0),
      discounts: money(summary.discounts || 0),
      refunds: money(summary.refunds || 0),
      transactions: 0
    };
  }));
  return rows.sort(function (left, right) {
    return Number(right.revenue || 0) - Number(left.revenue || 0) || String(left.branchName).localeCompare(String(right.branchName));
  });
}

function salesSummaryRevenueSeries(period, report) {
  const byDate = new Map((report && Array.isArray(report.series) ? report.series : []).map(function (row) {
    return [sqlDate(row.date), {
      date: sqlDate(row.date),
      revenue: money(row.netSales || 0),
      grossSales: money(row.grossSales || 0),
      discounts: money(row.discounts || 0),
      refunds: money(row.refunds || 0),
      taxes: money(row.taxes || 0)
    }];
  }));
  return dateRange(period.startDate, period.endDate).map(function (date) {
    return byDate.get(date) || { date, revenue: 0, grossSales: 0, discounts: 0, refunds: 0, taxes: 0 };
  });
}

async function queryRevenueTotal(period, scope) {
  const statuses = reportableSaleStatuses();
  const filters = [
    "cashier_transactions.status IN (" + placeholders(statuses) + ")",
    "DATE(cashier_transactions.created_at) >= ?",
    "DATE(cashier_transactions.created_at) <= ?",
    branchCondition("cashier_transactions.store_id", scope)
  ];
  const params = statuses.concat([period.startDate, period.endDate], scope.branchIds);
  const [rows] = await pool.execute(
    `SELECT COUNT(DISTINCT cashier_transactions.id) AS transactions,
            COALESCE(SUM(GREATEST(cashier_transactions.total_amount - cashier_transactions.refund_amount, 0)), 0) AS revenue
     FROM cashier_transactions
     WHERE ${filters.join(" AND ")}`,
    params
  );
  return {
    revenue: money(rows[0] && rows[0].revenue || 0),
    transactions: Number(rows[0] && rows[0].transactions || 0)
  };
}

async function queryRevenueSeries(period, scope) {
  const statuses = reportableSaleStatuses();
  const filters = [
    "cashier_transactions.status IN (" + placeholders(statuses) + ")",
    "DATE(cashier_transactions.created_at) >= ?",
    "DATE(cashier_transactions.created_at) <= ?",
    branchCondition("cashier_transactions.store_id", scope)
  ];
  const params = statuses.concat([period.startDate, period.endDate], scope.branchIds);
  const [rows] = await pool.execute(
    `SELECT DATE(cashier_transactions.created_at) AS report_date,
            COUNT(DISTINCT cashier_transactions.id) AS transactions,
            COALESCE(SUM(GREATEST(cashier_transactions.total_amount - cashier_transactions.refund_amount, 0)), 0) AS revenue
     FROM cashier_transactions
     WHERE ${filters.join(" AND ")}
     GROUP BY DATE(cashier_transactions.created_at)
     ORDER BY report_date ASC`,
    params
  );
  const byDate = new Map(rows.map(function (row) {
    return [sqlDate(row.report_date), {
      date: sqlDate(row.report_date),
      revenue: money(row.revenue || 0),
      transactions: Number(row.transactions || 0)
    }];
  }));
  return dateRange(period.startDate, period.endDate).map(function (date) {
    return byDate.get(date) || { date, revenue: 0, transactions: 0 };
  });
}

async function queryCustomerTrafficSeries(period, scope) {
  const statuses = reportableSaleStatuses();
  const filters = [
    "cashier_transactions.status IN (" + placeholders(statuses) + ")",
    "DATE(cashier_transactions.created_at) >= ?",
    "DATE(cashier_transactions.created_at) <= ?",
    branchCondition("cashier_transactions.store_id", scope)
  ];
  const params = statuses.concat([period.startDate, period.endDate], scope.branchIds);
  const [rows] = await pool.execute(
    `SELECT DATE(cashier_transactions.created_at) AS report_date,
            COUNT(DISTINCT cashier_transactions.id) AS transactions,
            COUNT(DISTINCT COALESCE(cashier_transactions.customer_account_id, cashier_transactions.customer_user_id)) AS known_customers
     FROM cashier_transactions
     WHERE ${filters.join(" AND ")}
     GROUP BY DATE(cashier_transactions.created_at)
     ORDER BY report_date ASC`,
    params
  );
  const byDate = new Map(rows.map(function (row) {
    return [sqlDate(row.report_date), {
      date: sqlDate(row.report_date),
      transactions: Number(row.transactions || 0),
      knownCustomers: Number(row.known_customers || 0)
    }];
  }));
  return dateRange(period.startDate, period.endDate).map(function (date) {
    return byDate.get(date) || { date, transactions: 0, knownCustomers: 0 };
  });
}

async function queryForecastProductDemand(period, scope, limit) {
  const statuses = reportableSaleStatuses();
  const branchSql = placeholders(scope.branchIds);
  const statusSql = placeholders(statuses);
  const params = [period.startDate, period.endDate].concat(statuses, scope.branchIds, scope.branchIds, [Number(limit || 12)]);
  const [rows] = await pool.execute(
    `SELECT products.id,
            products.name,
            COALESCE(NULLIF(products.product_code, ''), NULLIF(products.barcode, ''), '') AS sku,
            COALESCE(NULLIF(products.category, ''), 'Uncategorized') AS category,
            COALESCE(SUM(product_store_inventory.in_stock), 0) AS stock_on_hand,
            COALESCE(SUM(product_store_inventory.low_stock), 0) AS low_stock_threshold,
            COALESCE(SUM(product_store_inventory.optimal_stock), 0) AS optimal_stock,
            COALESCE(sales.quantity_sold, 0) AS quantity_sold
     FROM products
     JOIN product_store_inventory ON product_store_inventory.product_id = products.id
     LEFT JOIN (
       SELECT cashier_transaction_items.product_id,
              SUM(GREATEST(cashier_transaction_items.quantity - cashier_transaction_items.returned_quantity, 0)) AS quantity_sold
       FROM cashier_transactions
       JOIN cashier_transaction_items ON cashier_transaction_items.transaction_id = cashier_transactions.id
       WHERE DATE(cashier_transactions.created_at) >= ?
         AND DATE(cashier_transactions.created_at) <= ?
         AND cashier_transactions.status IN (${statusSql})
         AND cashier_transactions.store_id IN (${branchSql})
         AND COALESCE(cashier_transaction_items.line_type, 'sale') = 'sale'
       GROUP BY cashier_transaction_items.product_id
     ) sales ON sales.product_id = products.id
     WHERE product_store_inventory.store_id IN (${branchSql})
       AND products.track_stock = 1
       AND products.is_available = 1
     GROUP BY products.id, products.name, sku, category, sales.quantity_sold
     ORDER BY quantity_sold DESC, stock_on_hand ASC, products.name ASC
     LIMIT ?`,
    params
  );
  return rows.map(function (row) {
    return {
      productId: Number(row.id),
      name: row.name || "Unknown item",
      sku: row.sku || "",
      category: row.category || "Uncategorized",
      stockOnHand: Number(row.stock_on_hand || 0),
      lowStockThreshold: Number(row.low_stock_threshold || 0),
      optimalStock: Number(row.optimal_stock || 0),
      quantitySold: Number(row.quantity_sold || 0)
    };
  });
}

async function queryProductSales(period, scope, limit) {
  const statuses = reportableSaleStatuses();
  const filters = [
    "cashier_transactions.status IN (" + placeholders(statuses) + ")",
    "DATE(cashier_transactions.created_at) >= ?",
    "DATE(cashier_transactions.created_at) <= ?",
    branchCondition("cashier_transactions.store_id", scope),
    "COALESCE(cashier_transaction_items.line_type, 'sale') = 'sale'"
  ];
  const params = statuses.concat([period.startDate, period.endDate], scope.branchIds, [Number(limit || 10)]);
  const [rows] = await pool.execute(
    `SELECT cashier_transaction_items.product_id,
            COALESCE(NULLIF(cashier_transaction_items.item_name, ''), products.name, 'Unknown item') AS item_name,
            COALESCE(NULLIF(cashier_transaction_items.category, ''), NULLIF(products.category, ''), 'Uncategorized') AS category,
            COALESCE(NULLIF(products.product_code, ''), NULLIF(products.barcode, ''), '') AS sku,
            COALESCE(SUM(GREATEST(cashier_transaction_items.quantity - cashier_transaction_items.returned_quantity, 0)), 0) AS quantity_sold,
            COALESCE(SUM(
              (cashier_transaction_items.quantity * cashier_transaction_items.unit_price)
              - GREATEST(
                (LEAST(cashier_transaction_items.quantity, cashier_transaction_items.returned_quantity) * cashier_transaction_items.unit_price)
                - CASE WHEN transaction_totals.gross_amount > 0
                  THEN COALESCE(cashier_transactions.discount_amount, 0) *
                    ((LEAST(cashier_transaction_items.quantity, cashier_transaction_items.returned_quantity) * cashier_transaction_items.unit_price) / transaction_totals.gross_amount)
                  ELSE 0
                END,
                0
              )
              - CASE WHEN transaction_totals.gross_amount > 0
                THEN COALESCE(cashier_transactions.discount_amount, 0) *
                  ((cashier_transaction_items.quantity * cashier_transaction_items.unit_price) / transaction_totals.gross_amount)
                ELSE 0
              END
            ), 0) AS revenue
     FROM cashier_transactions
     JOIN cashier_transaction_items ON cashier_transaction_items.transaction_id = cashier_transactions.id
     LEFT JOIN products ON products.id = cashier_transaction_items.product_id
     JOIN (
      SELECT transaction_id, SUM(CASE WHEN line_type = 'sale' THEN quantity * unit_price ELSE 0 END) AS gross_amount
       FROM cashier_transaction_items
       GROUP BY transaction_id
     ) transaction_totals ON transaction_totals.transaction_id = cashier_transactions.id
     WHERE ${filters.join(" AND ")}
     GROUP BY cashier_transaction_items.product_id, item_name, category, sku
     ORDER BY revenue DESC, quantity_sold DESC, item_name ASC
     LIMIT ?`,
    params
  );
  return rows.map(function (row) {
    return {
      productId: row.product_id === null ? null : Number(row.product_id),
      name: row.item_name || "Unknown item",
      sku: row.sku || "",
      category: row.category || "Uncategorized",
      quantity: Number(row.quantity_sold || 0),
      revenue: money(row.revenue || 0)
    };
  });
}

async function queryTopCategories(period, scope, limit) {
  const statuses = reportableSaleStatuses();
  const filters = [
    "cashier_transactions.status IN (" + placeholders(statuses) + ")",
    "DATE(cashier_transactions.created_at) >= ?",
    "DATE(cashier_transactions.created_at) <= ?",
    branchCondition("cashier_transactions.store_id", scope),
    "COALESCE(cashier_transaction_items.line_type, 'sale') = 'sale'"
  ];
  const params = statuses.concat([period.startDate, period.endDate], scope.branchIds, [Number(limit || 10)]);
  const [rows] = await pool.execute(
    `SELECT COALESCE(NULLIF(cashier_transaction_items.category, ''), NULLIF(products.category, ''), 'Uncategorized') AS category,
            COALESCE(SUM(GREATEST(cashier_transaction_items.quantity - cashier_transaction_items.returned_quantity, 0)), 0) AS quantity_sold,
            COALESCE(SUM(
              (cashier_transaction_items.quantity * cashier_transaction_items.unit_price)
              - GREATEST(
                (LEAST(cashier_transaction_items.quantity, cashier_transaction_items.returned_quantity) * cashier_transaction_items.unit_price)
                - CASE WHEN transaction_totals.gross_amount > 0
                  THEN COALESCE(cashier_transactions.discount_amount, 0) *
                    ((LEAST(cashier_transaction_items.quantity, cashier_transaction_items.returned_quantity) * cashier_transaction_items.unit_price) / transaction_totals.gross_amount)
                  ELSE 0
                END,
                0
              )
              - CASE WHEN transaction_totals.gross_amount > 0
                THEN COALESCE(cashier_transactions.discount_amount, 0) *
                  ((cashier_transaction_items.quantity * cashier_transaction_items.unit_price) / transaction_totals.gross_amount)
                ELSE 0
              END
            ), 0) AS revenue
     FROM cashier_transactions
     JOIN cashier_transaction_items ON cashier_transaction_items.transaction_id = cashier_transactions.id
     LEFT JOIN products ON products.id = cashier_transaction_items.product_id
     JOIN (
      SELECT transaction_id, SUM(CASE WHEN line_type = 'sale' THEN quantity * unit_price ELSE 0 END) AS gross_amount
       FROM cashier_transaction_items
       GROUP BY transaction_id
     ) transaction_totals ON transaction_totals.transaction_id = cashier_transactions.id
     WHERE ${filters.join(" AND ")}
     GROUP BY category
     ORDER BY revenue DESC, quantity_sold DESC, category ASC
     LIMIT ?`,
    params
  );
  return rows.map(function (row) {
    return {
      category: row.category || "Uncategorized",
      quantity: Number(row.quantity_sold || 0),
      revenue: money(row.revenue || 0)
    };
  });
}

async function querySlowMovingProducts(period, scope, limit) {
  const statuses = reportableSaleStatuses();
  const branchSql = placeholders(scope.branchIds);
  const statusSql = placeholders(statuses);
  const params = [period.startDate, period.endDate].concat(statuses, scope.branchIds, scope.branchIds, [Number(limit || 10)]);
  const [rows] = await pool.execute(
    `SELECT products.id,
            products.name,
            COALESCE(NULLIF(products.product_code, ''), NULLIF(products.barcode, ''), '') AS sku,
            COALESCE(NULLIF(products.category, ''), 'Uncategorized') AS category,
            COALESCE(SUM(product_store_inventory.in_stock), 0) AS stock_on_hand,
            COALESCE(SUM(product_store_inventory.low_stock), 0) AS low_stock_threshold,
            COALESCE(sales.quantity_sold, 0) AS quantity_sold
     FROM products
     JOIN product_store_inventory ON product_store_inventory.product_id = products.id
     LEFT JOIN (
       SELECT cashier_transaction_items.product_id,
              SUM(GREATEST(cashier_transaction_items.quantity - cashier_transaction_items.returned_quantity, 0)) AS quantity_sold
       FROM cashier_transactions
       JOIN cashier_transaction_items ON cashier_transaction_items.transaction_id = cashier_transactions.id
       WHERE DATE(cashier_transactions.created_at) >= ?
         AND DATE(cashier_transactions.created_at) <= ?
         AND cashier_transactions.status IN (${statusSql})
         AND cashier_transactions.store_id IN (${branchSql})
         AND COALESCE(cashier_transaction_items.line_type, 'sale') = 'sale'
       GROUP BY cashier_transaction_items.product_id
     ) sales ON sales.product_id = products.id
     WHERE product_store_inventory.store_id IN (${branchSql})
       AND products.track_stock = 1
       AND products.is_available = 1
     GROUP BY products.id, products.name, sku, category, sales.quantity_sold
     HAVING stock_on_hand > 0
     ORDER BY quantity_sold ASC, stock_on_hand DESC, products.name ASC
     LIMIT ?`,
    params
  );
  return rows.map(function (row) {
    return {
      productId: Number(row.id),
      name: row.name || "Unknown item",
      sku: row.sku || "",
      category: row.category || "Uncategorized",
      stockOnHand: Number(row.stock_on_hand || 0),
      lowStockThreshold: Number(row.low_stock_threshold || 0),
      quantitySold: Number(row.quantity_sold || 0)
    };
  });
}

async function queryRefundTrends(period, scope) {
  const filters = [
    "DATE(cashier_refund_audit_entries.created_at) >= ?",
    "DATE(cashier_refund_audit_entries.created_at) <= ?",
    branchCondition("cashier_refund_audit_entries.store_id", scope)
  ];
  const params = [period.startDate, period.endDate].concat(scope.branchIds);
  const [rows] = await pool.execute(
    `SELECT DATE(cashier_refund_audit_entries.created_at) AS report_date,
            COUNT(*) AS count,
            COALESCE(SUM(cashier_refund_audit_entries.refund_amount), 0) AS amount
     FROM cashier_refund_audit_entries
     WHERE ${filters.join(" AND ")}
     GROUP BY DATE(cashier_refund_audit_entries.created_at)
     ORDER BY report_date ASC`,
    params
  );
  const byDate = new Map(rows.map(function (row) {
    return [sqlDate(row.report_date), {
      date: sqlDate(row.report_date),
      count: Number(row.count || 0),
      amount: money(row.amount || 0)
    }];
  }));
  const daily = dateRange(period.startDate, period.endDate).map(function (date) {
    return byDate.get(date) || { date, count: 0, amount: 0 };
  });
  return {
    summary: daily.reduce(function (total, row) {
      total.count += Number(row.count || 0);
      total.amount = money(total.amount + Number(row.amount || 0));
      return total;
    }, { count: 0, amount: 0 }),
    daily
  };
}

async function queryVoidSummary(period, scope) {
  const saleFilters = [
    "DATE(pos_void_sale_audit_logs.created_at) >= ?",
    "DATE(pos_void_sale_audit_logs.created_at) <= ?",
    branchCondition("pos_void_sale_audit_logs.store_id", scope)
  ];
  const itemFilters = [
    "DATE(pos_void_item_audit_logs.created_at) >= ?",
    "DATE(pos_void_item_audit_logs.created_at) <= ?",
    branchCondition("pos_void_item_audit_logs.store_id", scope)
  ];
  const saleParams = [period.startDate, period.endDate].concat(scope.branchIds);
  const itemParams = [period.startDate, period.endDate].concat(scope.branchIds);
  const [saleRows] = await pool.execute(
    `SELECT COUNT(*) AS count, COALESCE(SUM(final_amount), 0) AS amount
     FROM pos_void_sale_audit_logs
     WHERE ${saleFilters.join(" AND ")}`,
    saleParams
  );
  const [itemRows] = await pool.execute(
    `SELECT COUNT(*) AS count, COALESCE(SUM(total_amount_voided), 0) AS amount
     FROM pos_void_item_audit_logs
     WHERE ${itemFilters.join(" AND ")}`,
    itemParams
  );
  const sale = saleRows[0] || {};
  const item = itemRows[0] || {};
  return {
    count: Number(sale.count || 0) + Number(item.count || 0),
    saleCount: Number(sale.count || 0),
    itemCount: Number(item.count || 0),
    amount: money(Number(sale.amount || 0) + Number(item.amount || 0))
  };
}

async function queryTransferActivity(period, scope) {
  const branchSql = placeholders(scope.branchIds);
  const [summaryRows] = await pool.execute(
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
     WHERE DATE(transfer_orders.created_at) >= ?
       AND DATE(transfer_orders.created_at) <= ?
       AND (transfer_orders.source_store_id IN (${branchSql}) OR transfer_orders.destination_store_id IN (${branchSql}))`,
    [period.startDate, period.endDate].concat(scope.branchIds, scope.branchIds)
  );
  const [branchRows] = await pool.execute(
    `SELECT branch_id, branch_name, outgoing, incoming
     FROM (
       SELECT stores.id AS branch_id,
              stores.name AS branch_name,
              COALESCE(SUM(CASE WHEN transfer_orders.source_store_id = stores.id THEN 1 ELSE 0 END), 0) AS outgoing,
              COALESCE(SUM(CASE WHEN transfer_orders.destination_store_id = stores.id THEN 1 ELSE 0 END), 0) AS incoming,
              COALESCE(SUM(CASE WHEN transfer_orders.source_store_id = stores.id THEN 1 ELSE 0 END), 0) +
                COALESCE(SUM(CASE WHEN transfer_orders.destination_store_id = stores.id THEN 1 ELSE 0 END), 0) AS activity_total
       FROM stores
       LEFT JOIN transfer_orders
         ON (transfer_orders.source_store_id = stores.id OR transfer_orders.destination_store_id = stores.id)
        AND DATE(transfer_orders.created_at) >= ?
        AND DATE(transfer_orders.created_at) <= ?
       WHERE stores.id IN (${branchSql})
       GROUP BY stores.id, stores.name
     ) transfer_activity_by_branch
     ORDER BY activity_total DESC, branch_name ASC`,
    [period.startDate, period.endDate].concat(scope.branchIds)
  );
  const row = summaryRows[0] || {};
  return {
    summary: {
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
    },
    byBranch: branchRows.map(function (branch) {
      return {
        branchId: Number(branch.branch_id),
        branchName: branch.branch_name || "Branch " + branch.branch_id,
        outgoing: Number(branch.outgoing || 0),
        incoming: Number(branch.incoming || 0)
      };
    })
  };
}

async function queryLoyaltyActivity(period, scope) {
  const filters = [
    "DATE(customer_loyalty_ledger_live.created_at) >= ?",
    "DATE(customer_loyalty_ledger_live.created_at) <= ?",
    branchCondition("customer_loyalty_ledger_live.store_id", scope)
  ];
  const params = [period.startDate, period.endDate].concat(scope.branchIds);
  const [rows] = await pool.execute(
    `SELECT COUNT(*) AS total_activity,
            COALESCE(SUM(CASE WHEN customer_loyalty_ledger_live.action = 'earned' AND customer_loyalty_ledger_live.points_delta > 0 THEN customer_loyalty_ledger_live.points_delta ELSE 0 END), 0) AS points_earned,
            COALESCE(SUM(CASE WHEN customer_loyalty_ledger_live.action = 'redeemed' AND customer_loyalty_ledger_live.points_delta < 0 THEN ABS(customer_loyalty_ledger_live.points_delta) ELSE 0 END), 0) AS points_redeemed,
            COALESCE(SUM(CASE WHEN customer_loyalty_ledger_live.action = 'adjusted' THEN customer_loyalty_ledger_live.points_delta ELSE 0 END), 0) AS manual_adjustments,
            COALESCE(COUNT(DISTINCT customer_loyalty_ledger_live.customer_account_id), 0) AS active_customers
     FROM customer_loyalty_ledger_live
     WHERE ${filters.join(" AND ")}`,
    params
  );
  const row = rows[0] || {};
  return {
    summary: {
      totalActivity: Number(row.total_activity || 0),
      pointsEarned: Number(row.points_earned || 0),
      pointsRedeemed: Number(row.points_redeemed || 0),
      manualAdjustments: Number(row.manual_adjustments || 0),
      activeCustomers: Number(row.active_customers || 0),
      netPoints: Number(row.points_earned || 0) - Number(row.points_redeemed || 0) + Number(row.manual_adjustments || 0)
    }
  };
}

async function queryInventoryMovement(period, scope) {
  const filters = [
    "DATE(inventory_history.created_at) >= ?",
    "DATE(inventory_history.created_at) <= ?",
    branchCondition("inventory_history.store_id", scope)
  ];
  const params = [period.startDate, period.endDate].concat(scope.branchIds);
  const [summaryRows] = await pool.execute(
    `SELECT COUNT(*) AS movements,
            COALESCE(SUM(CASE WHEN inventory_history.adjustment > 0 THEN inventory_history.adjustment ELSE 0 END), 0) AS stock_in,
            COALESCE(SUM(CASE WHEN inventory_history.adjustment < 0 THEN ABS(inventory_history.adjustment) ELSE 0 END), 0) AS stock_out,
            COALESCE(SUM(CASE WHEN inventory_history.reason LIKE 'Transfer%' THEN ABS(inventory_history.adjustment) ELSE 0 END), 0) AS transfer_units,
            COALESCE(SUM(CASE WHEN inventory_history.reason = 'Inventory Count' THEN ABS(inventory_history.adjustment) ELSE 0 END), 0) AS count_adjustments
     FROM inventory_history
     WHERE ${filters.join(" AND ")}`,
    params
  );
  const [reasonRows] = await pool.execute(
    `SELECT inventory_history.reason,
            COUNT(*) AS movements,
            COALESCE(SUM(inventory_history.adjustment), 0) AS net_units
     FROM inventory_history
     WHERE ${filters.join(" AND ")}
     GROUP BY inventory_history.reason
     ORDER BY movements DESC, inventory_history.reason ASC
     LIMIT 12`,
    params
  );
  const row = summaryRows[0] || {};
  return {
    summary: {
      movements: Number(row.movements || 0),
      stockIn: Number(row.stock_in || 0),
      stockOut: Number(row.stock_out || 0),
      transferUnits: Number(row.transfer_units || 0),
      inventoryCountAdjustments: Number(row.count_adjustments || 0)
    },
    byReason: reasonRows.map(function (reason) {
      return {
        reason: reason.reason || "Unspecified",
        movements: Number(reason.movements || 0),
        netUnits: Number(reason.net_units || 0)
      };
    })
  };
}

function summarizeBranchRevenue(rows) {
  return rows.reduce(function (summary, row) {
    summary.revenue = money(summary.revenue + Number(row.revenue || 0));
    summary.grossRevenue = money(summary.grossRevenue + Number(row.grossRevenue || 0));
    summary.discounts = money(summary.discounts + Number(row.discounts || 0));
    summary.refunds = money(summary.refunds + Number(row.refunds || 0));
    summary.transactions += Number(row.transactions || 0);
    return summary;
  }, { revenue: 0, grossRevenue: 0, discounts: 0, refunds: 0, transactions: 0 });
}

function historicalForecastPeriod(query) {
  const explicitStart = parseDate(query.startDate || query.start_date);
  const explicitEnd = parseDate(query.endDate || query.end_date);
  if (explicitStart && explicitEnd && explicitStart <= explicitEnd) return periodWithDays("forecast_history", explicitStart, explicitEnd);
  const end = startOfDay(parseDate(query.date || query.reportDate || query.report_date) || new Date());
  return periodWithDays("forecast_history", addDays(end, -89), end);
}

function forecastTargetPeriod(target, message, historyPeriod) {
  const source = target || {};
  const explicitStart = parseDate(source.startDate || source.start_date);
  const explicitEnd = parseDate(source.endDate || source.end_date);
  if (explicitStart && explicitEnd && explicitStart <= explicitEnd) {
    return periodWithDays("forecast_target", explicitStart, explicitEnd, source.label || source.originalExpression || "");
  }
  const text = clean(message).toLowerCase();
  const historyEnd = parseDate(historyPeriod.endDate) || new Date();
  const namedMonth = forecastTargetMonth(text, historyEnd);
  if (namedMonth) return namedMonth;
  if (/\bnext\s+month\b|\bmonthly\b|\bmonth\b/.test(text)) {
    const start = new Date(historyEnd.getFullYear(), historyEnd.getMonth() + 1, 1);
    return periodWithDays("forecast_target", start, new Date(start.getFullYear(), start.getMonth() + 1, 0), "next month");
  }
  if (/\bthis\s+month\b|\bend of month\b/.test(text)) {
    const start = addDays(historyEnd, 1);
    return periodWithDays("forecast_target", start, new Date(historyEnd.getFullYear(), historyEnd.getMonth() + 1, 0), "end of month");
  }
  const start = addDays(historyEnd, 1);
  return periodWithDays("forecast_target", start, addDays(start, 6), "next week");
}

function excludeForecastTargetFromHistory(historyPeriod, targetPeriod) {
  if (!periodsOverlap(historyPeriod, targetPeriod)) return historyPeriod;
  const targetStart = parseDate(targetPeriod.startDate);
  const historyDays = Math.max(1, Number(historyPeriod.days || 1));
  const end = addDays(targetStart, -1);
  const start = addDays(end, -(historyDays - 1));
  return periodWithDays("forecast_history", start, end, "historical period before forecast target");
}

function periodsOverlap(left, right) {
  const leftStart = parseDate(left && left.startDate);
  const leftEnd = parseDate(left && left.endDate);
  const rightStart = parseDate(right && right.startDate);
  const rightEnd = parseDate(right && right.endDate);
  if (!leftStart || !leftEnd || !rightStart || !rightEnd) return false;
  return leftStart <= rightEnd && rightStart <= leftEnd;
}

function forecastTargetMonth(text, referenceDate) {
  const match = String(text || "").match(/\b(?:for|in|this coming|next coming)\s+(january|february|march|april|may|june|july|august|september|october|november|december)\b/i);
  if (!match) return null;
  const monthNames = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
  const month = monthNames.indexOf(match[1].toLowerCase());
  if (month < 0) return null;
  const reference = parseDate(referenceDate) || new Date();
  let year = reference.getFullYear();
  const historyMonth = reference.getMonth();
  if (month < historyMonth && /next\s+coming|next\s+/i.test(match[0])) year += 1;
  const start = new Date(year, month, 1);
  return periodWithDays("forecast_target", start, new Date(year, month + 1, 0), match[1]);
}

function periodWithDays(periodType, start, end, label) {
  const period = periodFromDates(periodType, start, end);
  period.days = Math.max(1, dateRange(period.startDate, period.endDate).length);
  if (label) period.label = label;
  return period;
}

function forecastFromDailySeries(series, key, targetDays) {
  const rows = Array.isArray(series) ? series : [];
  const values = rows.map(function (row) { return Number(row && row[key] || 0); });
  const total = money(values.reduce(function (sum, value) { return sum + value; }, 0));
  const days = Math.max(1, values.length);
  const dailyAverage = money(total / days);
  const moving = movingAverage(values, Math.min(7, days));
  const trend = salesTrend(values);
  const movingRatio = dailyAverage ? clamp(moving / dailyAverage, 0.85, 1.15) : 1;
  const trendFactor = clamp(1 + trend.growthRate / 100 * 0.2, 0.9, 1.1);
  const projectedDaily = money(dailyAverage * movingRatio * trendFactor);
  const confidence = confidenceFromSeries(values, trend);
  return {
    actualTotal: total,
    dailyAverage,
    movingAverage: money(moving),
    growthRate: trend.growthRate,
    trendStability: trend.stability,
    projectedTotal: money(projectedDaily * Math.max(1, Number(targetDays || 1))),
    confidence
  };
}

function forecastAmount(total, historyDays, targetDays, growthRate) {
  const daily = Number(total || 0) / Math.max(1, Number(historyDays || 1));
  const factor = clamp(1 + Number(growthRate || 0) / 100 * 0.25, 0.8, 1.3);
  return { projectedTotal: money(daily * Math.max(1, Number(targetDays || 1)) * factor) };
}

function forecastBranches(rows, historyDays, targetDays) {
  return (Array.isArray(rows) ? rows : []).map(function (row) {
    const projected = money(Number(row.revenue || 0) / Math.max(1, historyDays) * Math.max(1, targetDays));
    return {
      branchId: row.branchId,
      branchName: row.branchName,
      historicalSales: row.revenue,
      predictedSales: rangeForecast(projected, "Medium").forecastValue,
      confidence: Number(row.transactions || 0) >= 20 ? "Medium" : "Low"
    };
  }).sort(function (left, right) {
    return Number(String(right.predictedSales).split("-").pop().replace(/[^0-9.]/g, "")) - Number(String(left.predictedSales).split("-").pop().replace(/[^0-9.]/g, ""));
  });
}

function forecastInventoryDemand(rows, historyDays, targetDays) {
  return (Array.isArray(rows) ? rows : []).map(function (row) {
    const dailyDemand = Number(row.quantitySold || 0) / Math.max(1, historyDays);
    const predictedDemand = roundQuantity(dailyDemand * Math.max(1, targetDays));
    const stockAfterForecast = roundQuantity(Number(row.stockOnHand || 0) - predictedDemand);
    const lowThreshold = Number(row.lowStockThreshold || 0);
    const stockoutRisk = stockAfterForecast <= 0 ? "High" : lowThreshold && stockAfterForecast <= lowThreshold ? "Medium" : "Low";
    return Object.assign({}, row, {
      historicalQuantitySold: row.quantitySold,
      predictedDemand,
      stockAfterForecast,
      stockoutRisk,
      reorderRecommended: stockoutRisk !== "Low",
      recommendedReorderQuantity: stockoutRisk === "Low" ? 0 : roundQuantity(Math.max(lowThreshold || predictedDemand, predictedDemand - Number(row.stockOnHand || 0) + lowThreshold))
    });
  });
}

function rangeForecast(projected, confidence) {
  const spread = confidence === "High" ? 0.08 : confidence === "Medium" ? 0.15 : 0.25;
  const low = money(Number(projected || 0) * (1 - spread));
  const high = money(Number(projected || 0) * (1 + spread));
  return {
    forecastValue: "PHP " + low.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + "-" + high.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    pointEstimate: money(projected),
    confidence
  };
}

function quantityRange(projected, confidence) {
  const spread = confidence === "High" ? 0.08 : confidence === "Medium" ? 0.15 : 0.25;
  return {
    low: roundQuantity(Number(projected || 0) * (1 - spread)),
    high: roundQuantity(Number(projected || 0) * (1 + spread)),
    pointEstimate: roundQuantity(projected)
  };
}

function weekdayAverages(series) {
  const buckets = {};
  (Array.isArray(series) ? series : []).forEach(function (row) {
    const date = parseDate(row.date);
    if (!date) return;
    const key = String(date.getDay());
    const bucket = buckets[key] || { days: 0, revenue: 0, transactions: 0 };
    bucket.days += 1;
    bucket.revenue += Number(row.revenue || 0);
    bucket.transactions += Number(row.transactions || 0);
    buckets[key] = bucket;
  });
  return Object.keys(buckets).sort().map(function (key) {
    const bucket = buckets[key];
    return {
      weekday: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][Number(key)],
      averageSales: money(bucket.revenue / Math.max(1, bucket.days)),
      averageTransactions: money(bucket.transactions / Math.max(1, bucket.days))
    };
  });
}

function weekendAverage(series, key) {
  return dayTypeAverage(series, key, true);
}

function nonWeekendAverage(series, key) {
  return dayTypeAverage(series, key, false);
}

function dayTypeAverage(series, key, weekend) {
  const values = (Array.isArray(series) ? series : []).filter(function (row) {
    const date = parseDate(row.date);
    if (!date) return false;
    const isWeekend = date.getDay() === 0 || date.getDay() === 6;
    return weekend ? isWeekend : !isWeekend;
  }).map(function (row) { return Number(row[key] || 0); });
  return money(average(values));
}

function salesTrend(values) {
  const source = Array.isArray(values) ? values.map(Number).filter(Number.isFinite) : [];
  const nonZero = source.filter(function (value) { return value > 0; });
  if (source.length < 7 || nonZero.length < 4) return { growthRate: 0, stability: 0, reason: "insufficient_non_zero_history" };
  const windowSize = Math.max(3, Math.min(7, Math.floor(source.length / 3)));
  const first = average(source.slice(0, windowSize));
  const last = average(source.slice(-windowSize));
  const growthRate = first ? money(((last - first) / first) * 100) : 0;
  const mean = average(source);
  const variance = average(source.map(function (value) { return Math.pow(value - mean, 2); }));
  const coefficient = mean ? Math.sqrt(variance) / mean : 0;
  return {
    growthRate: clamp(growthRate, -35, 35),
    rawGrowthRate: growthRate,
    stability: money(clamp(1 - coefficient, 0, 1)),
    reason: "bounded_window_growth"
  };
}

function confidenceFromSeries(values, trend) {
  const nonZero = (values || []).filter(function (value) { return Number(value || 0) > 0; });
  const completeness = values && values.length ? nonZero.length / values.length : 0;
  const stability = Number(trend && trend.stability || 0);
  if (values.length >= 60 && nonZero.length >= 30 && completeness >= 0.5 && stability >= 0.45) return "High";
  if (values.length >= 21 && nonZero.length >= 7 && completeness >= 0.25) return "Medium";
  return "Low";
}

function combinedConfidence(values) {
  if ((values || []).includes("Low")) return "Low";
  if ((values || []).includes("Medium")) return "Medium";
  return "High";
}

function forecastFactors(salesForecast, revenueSeries, demand) {
  const factors = [];
  const weekend = weekendAverage(revenueSeries, "revenue");
  const weekday = nonWeekendAverage(revenueSeries, "revenue");
  if (weekend > weekday) factors.push("Weekend sales average is higher than weekday sales average.");
  else if (weekday > weekend) factors.push("Weekday sales average is higher than weekend sales average.");
  const riskCount = (demand || []).filter(function (item) { return item.stockoutRisk === "High" || item.stockoutRisk === "Medium"; }).length;
  if (riskCount) factors.push(riskCount + " product(s) have medium or high stockout risk in the forecast window.");
  if (!factors.length) factors.push("Forecast is anchored on the shared Sales Summary net sales total and bounded trend adjustments.");
  return factors;
}

function recommendedForecastActions(demand, salesForecast) {
  const actions = [];
  const reorder = (demand || []).filter(function (item) { return item.reorderRecommended; });
  if (reorder.length) actions.push("Reorder or transfer stock for the highest-risk products before the forecast period starts.");
  if (Number(salesForecast.growthRate || 0) > 5) actions.push("Prepare staffing and cash handling for higher expected sales volume.");
  actions.push("Monitor daily sales against the forecast and adjust purchase orders if the trend changes.");
  actions.push("Review slow-moving products before increasing inventory commitments.");
  return actions;
}

function validateForecast(context) {
  const salesForecast = context.salesForecast || {};
  const report = context.salesSummaryReport || {};
  const summaryNetSales = money(report && report.summary && report.summary.netSales || 0);
  const actualTotal = money(salesForecast.actualTotal || 0);
  const issues = [];
  if (Math.abs(summaryNetSales - actualTotal) > 0.01) {
    issues.push("historical_total_mismatch:sales_summary_net_sales=" + summaryNetSales + ",forecast_actual_total=" + actualTotal);
  }
  const recalculatedMoving = money(movingAverage((context.revenueSeries || []).map(function (row) { return Number(row.revenue || 0); }), Math.min(7, Math.max(1, (context.revenueSeries || []).length))));
  if (Math.abs(recalculatedMoving - money(salesForecast.movingAverage || 0)) > 0.01) {
    issues.push("moving_average_mismatch:computed=" + recalculatedMoving + ",forecast=" + money(salesForecast.movingAverage || 0));
  }
  const targetDays = Math.max(1, Number(context.targetPeriod && context.targetPeriod.days || 1));
  const historyDays = Math.max(1, Number(context.historyPeriod && context.historyPeriod.days || 1));
  const expectedByAverage = money(actualTotal / historyDays * targetDays);
  const projected = money(salesForecast.projectedTotal || 0);
  const growthSupport = Math.abs(Number(salesForecast.growthRate || 0));
  const maxMultiplier = growthSupport >= 20 && Number(salesForecast.trendStability || 0) >= 0.4 ? 1.45 : 1.25;
  const minMultiplier = growthSupport >= 20 && Number(salesForecast.trendStability || 0) >= 0.4 ? 0.65 : 0.75;
  const highBound = money(expectedByAverage * maxMultiplier);
  const lowBound = money(expectedByAverage * minMultiplier);
  let adjustedProjectedTotal = null;
  if (expectedByAverage > 0 && projected > highBound) {
    issues.push("forecast_above_reasonable_bound:projected=" + projected + ",bound=" + highBound);
    adjustedProjectedTotal = highBound;
  } else if (expectedByAverage > 0 && projected < lowBound) {
    issues.push("forecast_below_reasonable_bound:projected=" + projected + ",bound=" + lowBound);
    adjustedProjectedTotal = lowBound;
  }
  return {
    status: issues.length ? "adjusted" : "passed",
    issues,
    summaryNetSales,
    forecastHistoricalTotal: actualTotal,
    movingAverage7Day: money(salesForecast.movingAverage || 0),
    growthRate: money(salesForecast.growthRate || 0),
    expectedByDailyAverage: expectedByAverage,
    reasonableRange: { low: lowBound, high: highBound },
    adjustedProjectedTotal
  };
}

function lowerConfidence(value) {
  if (value === "High") return "Medium";
  return "Low";
}

function confidenceExplanation(salesForecast, trafficForecast, revenueSeries, historyPeriod) {
  const rows = Array.isArray(revenueSeries) ? revenueSeries : [];
  const activeDays = rows.filter(function (row) { return Number(row.revenue || 0) > 0; }).length;
  const completeness = rows.length ? activeDays / rows.length : 0;
  return [
    "Historical period length: " + Number(historyPeriod && historyPeriod.days || rows.length || 0) + " day(s).",
    "Active sales days: " + activeDays + " of " + rows.length + " day(s).",
    "Data completeness: " + money(completeness * 100) + "%.",
    "Trend stability score: " + money(Number(salesForecast && salesForecast.trendStability || 0) * 100) + "%.",
    "Transaction forecast confidence: " + (trafficForecast && trafficForecast.confidence || "Low") + "."
  ];
}

function movingAverage(values, windowSize) {
  const source = Array.isArray(values) ? values : [];
  const window = source.slice(-Math.max(1, Number(windowSize || 1)));
  return average(window);
}

function average(values) {
  const source = (Array.isArray(values) ? values : []).filter(function (value) { return Number.isFinite(Number(value)); });
  if (!source.length) return 0;
  return source.reduce(function (sum, value) { return sum + Number(value || 0); }, 0) / source.length;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, Number(value || 0)));
}

function roundQuantity(value) {
  const number = Number(value || 0);
  return Math.round((number + Number.EPSILON) * 1000) / 1000;
}

function rankedBranches(rows) {
  return rows.slice().sort(function (left, right) {
    return Number(right.revenue || 0) - Number(left.revenue || 0) || left.branchName.localeCompare(right.branchName);
  }).map(function (row, index) {
    return Object.assign({ rank: index + 1 }, row);
  });
}

function intelligencePeriod(periodType, query) {
  const explicitStart = parseDate(query.startDate || query.start_date);
  const explicitEnd = parseDate(query.endDate || query.end_date);
  if (explicitStart && explicitEnd && explicitStart <= explicitEnd) {
    return periodFromDates(periodType, explicitStart, explicitEnd);
  }
  const end = startOfDay(parseDate(query.date || query.reportDate || query.report_date) || new Date());
  if (periodType === "monthly") {
    return periodFromDates(periodType, new Date(end.getFullYear(), end.getMonth(), 1), end);
  }
  return periodFromDates(periodType, addDays(end, -6), end);
}

function previousRollingPeriod(period) {
  const start = addDays(parseDate(period.startDate), -7);
  const end = addDays(parseDate(period.endDate), -7);
  return periodFromDates(period.period, start, end);
}

function previousMonthlyPeriod(period) {
  const currentStart = parseDate(period.startDate);
  const currentEnd = parseDate(period.endDate);
  const previousStart = new Date(currentStart.getFullYear(), currentStart.getMonth() - 1, 1);
  const previousEnd = new Date(previousStart.getFullYear(), previousStart.getMonth(), Math.min(currentEnd.getDate(), daysInMonth(previousStart)));
  return periodFromDates(period.period, previousStart, previousEnd);
}

function periodFromDates(periodType, start, end) {
  const startDate = sqlDate(start);
  const endDate = sqlDate(end);
  return {
    period: periodType,
    startDate,
    endDate,
    label: displayDate(start) + (startDate === endDate ? "" : " to " + displayDate(end))
  };
}

function growthPercentage(current, previous) {
  const currentValue = Number(current || 0);
  const previousValue = Number(previous || 0);
  if (!previousValue && !currentValue) return 0;
  if (!previousValue) return 100;
  return money(((currentValue - previousValue) / previousValue) * 100);
}

function branchCondition(column, scope) {
  return column + " IN (" + placeholders(scope.branchIds) + ")";
}

function placeholders(values) {
  return (values || []).map(() => "?").join(",");
}

function uniqueIds(values) {
  return Array.from(new Set((values || []).map(Number).filter(function (id) {
    return Number.isInteger(id) && id > 0;
  })));
}

function dateRange(startDate, endDate) {
  const dates = [];
  let cursor = parseDate(startDate);
  const end = parseDate(endDate);
  while (cursor && end && cursor <= end) {
    dates.push(sqlDate(cursor));
    cursor = addDays(cursor, 1);
  }
  return dates;
}

function branchLabel(branches) {
  const names = (branches || []).map(function (branch) {
    return branch.name || "Branch " + branch.id;
  });
  return names.join(", ");
}

function userId(user) {
  const id = Number(user && user.id || 0);
  return Number.isInteger(id) && id > 0 ? id : 0;
}

function positiveId(value) {
  const id = Number(value || 0);
  return Number.isInteger(id) && id > 0 ? id : 0;
}

function clean(value) {
  return String(value || "").trim();
}

function parseDate(value) {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const date = new Date(value);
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

function daysInMonth(value) {
  return new Date(value.getFullYear(), value.getMonth() + 1, 0).getDate();
}

function sqlDate(value) {
  const date = value instanceof Date ? value : parseDate(value);
  if (!date) return "";
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")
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
  buildBusinessForecast,
  buildBusinessIntelligenceReport,
  getMonthlyBusinessIntelligence,
  getWeeklyBusinessIntelligence,
  resolveBusinessIntelligenceScope
};
