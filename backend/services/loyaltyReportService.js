const pool = require("../config/database");
const { ensureCustomerLoyaltyTables, expireAllCustomerPoints } = require("./customerLoyaltyService");
const { accessibleStoreIds, hasAllBranchAccess, noStoreAccess } = require("../utils/storeAccess");
const { buildStoreOptionsQuery, buildEmployeeOptionsQuery } = require("./salesByItemReportService");
const { buildReportTransactionFilters } = require("./reportFilterService");
const { normalizeReceiptNumber } = require("./transactionNumberService");

async function listLoyaltyActivityReport(query, user) {
  await ensureCustomerLoyaltyTables();
  await expireAllCustomerPoints();
  const scope = loyaltyReportScope(user);
  if (!scope.allStores && !scope.storeIds.length) return emptyReport();

  const filters = buildActivityFilters(query || {}, scope);
  const [activityRows] = await pool.execute(
    `SELECT customer_loyalty_ledger_live.id,
            customer_loyalty_ledger_live.customer_account_id,
            customer_loyalty_ledger_live.user_id,
            customer_loyalty_ledger_live.store_id,
            customer_loyalty_ledger_live.store_name,
            customer_loyalty_ledger_live.cashier_id,
            customer_loyalty_ledger_live.cashier_name,
            customer_loyalty_ledger_live.action,
            customer_loyalty_ledger_live.points_delta,
            customer_loyalty_ledger_live.balance_after,
            customer_loyalty_ledger_live.reference_type,
            customer_loyalty_ledger_live.reference_id,
            customer_loyalty_ledger_live.note,
            customer_loyalty_ledger_live.created_at,
            customer_loyalty_accounts_live.customer_code,
            users.full_name AS customer_name,
            users.email AS customer_email,
            users.phone AS customer_phone
     FROM customer_loyalty_ledger_live
     JOIN customer_loyalty_accounts_live ON customer_loyalty_accounts_live.id = customer_loyalty_ledger_live.customer_account_id
     JOIN users ON users.id = customer_loyalty_ledger_live.user_id
     ${filters.where}
     ORDER BY customer_loyalty_ledger_live.created_at DESC, customer_loyalty_ledger_live.id DESC
     LIMIT 500`,
    filters.params
  );

  const customers = await listLoyaltyCustomers(query || {}, scope);
  const activities = activityRows.map(mapActivityRow);
  const summary = summarizeActivities(activities);
  const activeCustomers = mostActiveCustomers(customers);
  return {
    activities,
    activity: activities,
    customers,
    summary,
    redeemedItems: summary.mostRedeemedProducts,
    redeemed_items: summary.mostRedeemedProducts,
    mostRedeemedProducts: summary.mostRedeemedProducts,
    most_redeemed_products: summary.mostRedeemedProducts,
    mostActiveCustomers: activeCustomers,
    most_active_customers: activeCustomers,
    filters: {
      stores: await listStoreFilterOptions(scope)
    }
  };
}

async function listRedeemedItemsReport(query, user) {
  await ensureCustomerLoyaltyTables();
  if (noStoreAccess(user)) return emptyRedeemedItemsReport();

  const accessIds = accessibleStoreIds(user);
  const storeId = positiveId(query.storeId || query.store_id || query.branchId || query.branch_id);
  const employeeId = positiveId(query.employeeId || query.employee_id || query.cashierId || query.cashier_id);
  const search = clean(query.search);
  const filterOptions = await listRedeemedItemFilterOptions(accessIds, storeId);
  const activeStoreIds = filterOptions.stores.map(function (store) { return Number(store.id); })
    .filter(function (id) { return Number.isInteger(id) && id > 0; });
  const sharedFilters = buildReportTransactionFilters({
    startDate: query.startDate || query.start_date || query.dateFrom || query.date_from,
    endDate: query.endDate || query.end_date || query.dateTo || query.date_to,
    startHour: query.startHour !== undefined ? query.startHour : query.start_hour,
    endHour: query.endHour !== undefined ? query.endHour : query.end_hour,
    storeId,
    employeeId
  }, activeStoreIds, {
    storeExpression: "customer_reward_claims_live.claimed_store_id",
    cashierExpression: "customer_reward_claims_live.claimed_by_user_id",
    // Match the Asia/Manila timestamps displayed by the report.
    timestampExpression: "CONVERT_TZ(customer_reward_claims_live.claimed_at, @@session.time_zone, '+08:00')"
  });
  const filters = ["customer_reward_claims_live.status = 'claimed'"].concat(sharedFilters.filters);
  const params = sharedFilters.params.slice();

  if (!activeStoreIds.length || sharedFilters.invalidStore) filters.push("1 = 0");
  if (search) {
    const term = "%" + search + "%";
    filters.push(`(users.full_name LIKE ?
      OR customer_loyalty_accounts_live.customer_code LIKE ?
      OR customer_reward_claims_live.reward_name LIKE ?
      OR customer_reward_claims_live.redemption_code LIKE ?
      OR customer_reward_claims_live.claimed_by_name LIKE ?
      OR customer_reward_claims_live.claimed_store_name LIKE ?)`);
    params.push(term, term, term, term, term, term);
  }

  const [rows] = await pool.execute(
    `SELECT customer_reward_claims_live.id,
            customer_reward_claims_live.customer_account_id,
            customer_reward_claims_live.user_id,
            customer_reward_claims_live.redeem_item_id,
            customer_reward_claims_live.reward_name,
            customer_reward_claims_live.points_used,
            customer_reward_claims_live.redemption_code,
            customer_reward_claims_live.qr_token,
            customer_reward_claims_live.transaction_id,
            customer_reward_claims_live.claimed_by_user_id,
            customer_reward_claims_live.claimed_by_name,
            customer_reward_claims_live.claimed_store_id,
            customer_reward_claims_live.claimed_store_name,
            customer_reward_claims_live.claimed_at,
            customer_reward_claims_live.created_at,
            customer_loyalty_accounts_live.customer_code,
            users.full_name AS customer_name,
            cashier_transactions.reference_number
     FROM customer_reward_claims_live
     JOIN customer_loyalty_accounts_live ON customer_loyalty_accounts_live.id = customer_reward_claims_live.customer_account_id
     JOIN users ON users.id = customer_reward_claims_live.user_id
     LEFT JOIN cashier_transactions ON cashier_transactions.id = customer_reward_claims_live.transaction_id
     WHERE ${filters.join(" AND ")}
     ORDER BY customer_reward_claims_live.claimed_at DESC, customer_reward_claims_live.id DESC
     LIMIT 1000`,
    params
  );

  const reportSource = `FROM customer_reward_claims_live
     JOIN customer_loyalty_accounts_live ON customer_loyalty_accounts_live.id = customer_reward_claims_live.customer_account_id
     JOIN users ON users.id = customer_reward_claims_live.user_id
     LEFT JOIN users AS cashier_users ON cashier_users.id = customer_reward_claims_live.claimed_by_user_id
     WHERE ${filters.join(" AND ")}`;
  const [statsRows, itemCustomerRows, customerItemRows, cashierRows] = await Promise.all([
    pool.execute(
      `SELECT COUNT(*) AS total_redemptions,
              COUNT(DISTINCT customer_reward_claims_live.customer_account_id) AS unique_customers,
              COALESCE(SUM(customer_reward_claims_live.points_used), 0) AS points_used
       ${reportSource}`,
      params
    ).then(result => result[0]),
    pool.execute(
      `SELECT customer_reward_claims_live.reward_name,
              customer_reward_claims_live.customer_account_id,
              users.full_name AS customer_name,
              COUNT(*) AS redemptions
       ${reportSource}
       GROUP BY customer_reward_claims_live.reward_name, customer_reward_claims_live.customer_account_id, users.full_name`,
      params
    ).then(result => result[0]),
    pool.execute(
      `SELECT customer_reward_claims_live.customer_account_id,
              users.full_name AS customer_name,
              customer_reward_claims_live.reward_name,
              COUNT(*) AS redemptions
       ${reportSource}
       GROUP BY customer_reward_claims_live.customer_account_id, users.full_name, customer_reward_claims_live.reward_name`,
      params
    ).then(result => result[0]),
    pool.execute(
      `SELECT customer_reward_claims_live.claimed_by_user_id AS cashier_id,
              COALESCE(NULLIF(customer_reward_claims_live.claimed_by_name, ''), cashier_users.full_name, cashier_users.username, 'Unknown cashier') AS cashier_name,
              COUNT(*) AS redemptions
       ${reportSource}
       GROUP BY customer_reward_claims_live.claimed_by_user_id, cashier_name`,
      params
    ).then(result => result[0])
  ]);

  const reportRows = rows.map(mapRedeemedItemRow);
  const stats = statsRows[0] || {};
  const analytics = buildRedeemedItemAnalytics(itemCustomerRows, customerItemRows, cashierRows);
  const totalRedemptions = Number(stats.total_redemptions || 0);
  const uniqueCustomers = Number(stats.unique_customers || 0);
  const pointsUsed = Number(stats.points_used || 0);
  return {
    rows: reportRows,
    redeemedItems: reportRows,
    redeemed_items: reportRows,
    summary: {
      totalRedemptions,
      total_redemptions: totalRedemptions,
      uniqueCustomers,
      unique_customers: uniqueCustomers,
      pointsUsed,
      points_used: pointsUsed,
      mostRedeemedItem: analytics.topItems[0] || null,
      mostActiveCustomer: analytics.frequentCustomers[0] || null,
      mostActiveCashier: analytics.activeCashiers[0] || null
    },
    analytics,
    filters: filterOptions
  };
}

async function listLoyaltyCustomers(query, scope) {
  const customerFilters = buildCustomerAggregateFilters(query || {}, scope);
  const [rows] = await pool.execute(
    `SELECT customer_loyalty_accounts_live.id AS loyalty_account_id,
            users.id AS user_id,
            users.full_name,
            users.email,
            users.phone,
            customer_loyalty_accounts_live.customer_code,
            customer_loyalty_accounts_live.points_balance,
            customer_loyalty_accounts_live.qr_payload,
            customer_loyalty_accounts_live.created_at,
            COALESCE(SUM(CASE WHEN customer_loyalty_ledger_live.points_delta > 0 THEN customer_loyalty_ledger_live.points_delta ELSE 0 END), 0) AS total_points,
            COALESCE(SUM(CASE WHEN customer_loyalty_ledger_live.action = 'redeemed' AND customer_loyalty_ledger_live.points_delta < 0 THEN ABS(customer_loyalty_ledger_live.points_delta) ELSE 0 END), 0) AS redeemed_points,
            COUNT(customer_loyalty_ledger_live.id) AS activity_count,
            MAX(customer_loyalty_ledger_live.created_at) AS last_activity_at
     FROM customer_loyalty_accounts_live
     JOIN users ON users.id = customer_loyalty_accounts_live.user_id
     JOIN roles ON roles.id = users.role_id
     LEFT JOIN customer_loyalty_ledger_live ON ${customerFilters.ledgerJoin}
     WHERE ${customerFilters.where}
     GROUP BY customer_loyalty_accounts_live.id, users.id, users.full_name, users.email, users.phone,
              customer_loyalty_accounts_live.customer_code, customer_loyalty_accounts_live.points_balance,
              customer_loyalty_accounts_live.qr_payload, customer_loyalty_accounts_live.created_at
     ${customerFilters.having}
     ORDER BY last_activity_at DESC, customer_loyalty_accounts_live.created_at DESC, users.full_name ASC
     LIMIT 500`,
    customerFilters.params
  );

  return rows.map(function (row) {
    return mapCustomerRow(row, customerFilters.scopedActivityOnly);
  });
}

function buildActivityFilters(query, scope) {
  const filters = [];
  const params = [];
  appendStoreScope(filters, params, "customer_loyalty_ledger_live.store_id", scope);
  appendQueryLedgerFilters(filters, params, query, "customer_loyalty_ledger_live");
  appendActivitySearch(filters, params, query);
  return {
    where: filters.length ? "WHERE " + filters.join(" AND ") : "",
    params
  };
}

function buildCustomerAggregateFilters(query, scope) {
  const ledgerJoin = ["customer_loyalty_ledger_live.customer_account_id = customer_loyalty_accounts_live.id"];
  const ledgerParams = [];
  appendStoreScope(ledgerJoin, ledgerParams, "customer_loyalty_ledger_live.store_id", scope);
  appendQueryLedgerFilters(ledgerJoin, ledgerParams, query, "customer_loyalty_ledger_live");

  const where = [
    "roles.name = 'customer'",
    "users.is_active = 1"
  ];
  const whereParams = [];
  const search = clean(query.search);
  if (search) {
    const term = "%" + search + "%";
    where.push("(users.full_name LIKE ? OR users.email LIKE ? OR users.phone LIKE ? OR customer_loyalty_accounts_live.customer_code LIKE ?)");
    whereParams.push(term, term, term, term);
  }

  const scopedActivityOnly = !scope.allStores || hasLedgerQueryFilters(query);
  return {
    ledgerJoin: ledgerJoin.join(" AND "),
    where: where.join(" AND "),
    having: scopedActivityOnly ? "HAVING activity_count > 0" : "",
    params: ledgerParams.concat(whereParams),
    scopedActivityOnly
  };
}

function appendQueryLedgerFilters(filters, params, query, alias) {
  const start = clean(query.startDate || query.start_date);
  const end = clean(query.endDate || query.end_date);
  const action = clean(query.action).toLowerCase();
  const storeId = positiveId(query.storeId || query.store_id || query.branchId || query.branch_id);
  const customerAccountId = positiveId(query.customerAccountId || query.customer_account_id || query.loyaltyAccountId || query.loyalty_account_id);
  if (start) {
    filters.push("DATE(" + alias + ".created_at) >= ?");
    params.push(start);
  }
  if (end) {
    filters.push("DATE(" + alias + ".created_at) <= ?");
    params.push(end);
  }
  if (storeId) {
    filters.push(alias + ".store_id = ?");
    params.push(storeId);
  }
  if (customerAccountId) {
    filters.push(alias + ".customer_account_id = ?");
    params.push(customerAccountId);
  }
  if (["earned", "redeemed", "expired", "bonus", "adjusted"].includes(action)) {
    filters.push(alias + ".action = ?");
    params.push(action);
  }
}

function appendActivitySearch(filters, params, query) {
  const search = clean(query.search);
  if (!search) return;
  const term = "%" + search + "%";
  filters.push(
    `(users.full_name LIKE ? OR users.email LIKE ? OR users.phone LIKE ?
      OR customer_loyalty_accounts_live.customer_code LIKE ?
      OR customer_loyalty_ledger_live.reference_id LIKE ?
      OR customer_loyalty_ledger_live.note LIKE ?
      OR customer_loyalty_ledger_live.store_name LIKE ?)`
  );
  params.push(term, term, term, term, term, term, term);
}

function appendStoreScope(filters, params, column, scope) {
  if (scope.allStores || !scope.storeIds.length) return;
  filters.push(column + " IN (" + scope.storeIds.map(() => "?").join(",") + ")");
  params.push(...scope.storeIds);
}

async function listStoreFilterOptions(scope) {
  if (!scope.allStores && !scope.storeIds.length) return [];
  const filters = [];
  const params = [];
  if (!scope.allStores) {
    filters.push("id IN (" + scope.storeIds.map(() => "?").join(",") + ")");
    params.push(...scope.storeIds);
  }
  const [rows] = await pool.execute(
    "SELECT id, name FROM stores" + (filters.length ? " WHERE " + filters.join(" AND ") : "") + " ORDER BY name",
    params
  );
  return rows.map(function (row) {
    return { id: Number(row.id), name: row.name || "" };
  });
}

function mapActivityRow(row) {
  const pointsDelta = Number(row.points_delta || 0);
  const type = activityType(row.action, pointsDelta);
  const earnedPoints = row.action === "earned" && pointsDelta > 0 ? pointsDelta : 0;
  const redeemedPoints = row.action === "redeemed" && pointsDelta < 0 ? Math.abs(pointsDelta) : 0;
  const manualAdjustment = row.action === "adjusted" ? pointsDelta : 0;
  return {
    id: Number(row.id),
    loyaltyAccountId: Number(row.customer_account_id),
    loyalty_account_id: Number(row.customer_account_id),
    customerUserId: Number(row.user_id),
    customer_user_id: Number(row.user_id),
    customerId: row.customer_code || "",
    customer_id: row.customer_code || "",
    customerName: row.customer_name || "",
    customer_name: row.customer_name || "",
    customerEmail: row.customer_email || "",
    customer_email: row.customer_email || "",
    customerPhone: row.customer_phone || "",
    customer_phone: row.customer_phone || "",
    action: row.action || "",
    type,
    transactionType: type,
    transaction_type: type,
    earnedPoints,
    earned_points: earnedPoints,
    redeemedPoints,
    redeemed_points: redeemedPoints,
    manualAdjustment,
    manual_adjustment: manualAdjustment,
    pointsDelta,
    points_delta: pointsDelta,
    pointsAmount: pointsDelta,
    points_amount: pointsDelta,
    direction: pointsDelta >= 0 ? "credit" : "debit",
    balanceAfter: Number(row.balance_after || 0),
    balance_after: Number(row.balance_after || 0),
    storeId: row.store_id === null || row.store_id === undefined ? null : Number(row.store_id),
    store_id: row.store_id === null || row.store_id === undefined ? null : Number(row.store_id),
    branchId: row.store_id === null || row.store_id === undefined ? null : Number(row.store_id),
    branch_id: row.store_id === null || row.store_id === undefined ? null : Number(row.store_id),
    storeName: row.store_name || "Unassigned Branch",
    store_name: row.store_name || "Unassigned Branch",
    branchName: row.store_name || "Unassigned Branch",
    branch_name: row.store_name || "Unassigned Branch",
    userId: row.cashier_id === null || row.cashier_id === undefined ? null : Number(row.cashier_id),
    user_id: row.cashier_id === null || row.cashier_id === undefined ? null : Number(row.cashier_id),
    userName: row.cashier_name || "",
    user_name: row.cashier_name || "",
    referenceType: row.reference_type || "",
    reference_type: row.reference_type || "",
    referenceId: row.reference_id || "",
    reference_id: row.reference_id || "",
    redeemedItem: row.action === "redeemed" ? row.note || "" : "",
    redeemed_item: row.action === "redeemed" ? row.note || "" : "",
    note: row.note || "",
    createdAt: dateToIso(row.created_at),
    created_at: dateToIso(row.created_at)
  };
}

function mapCustomerRow(row, scopedActivityOnly) {
  const totalPoints = Number(row.total_points || 0);
  const redeemedPoints = Number(row.redeemed_points || 0);
  const pointsBalance = Number(row.points_balance || 0);
  return {
    id: Number(row.loyalty_account_id),
    loyaltyAccountId: Number(row.loyalty_account_id),
    loyalty_account_id: Number(row.loyalty_account_id),
    userId: Number(row.user_id),
    user_id: Number(row.user_id),
    name: row.full_name || "",
    fullName: row.full_name || "",
    full_name: row.full_name || "",
    email: row.email || "",
    phone: row.phone || "",
    mobile: row.phone || "",
    code: row.customer_code || "",
    customerCode: row.customer_code || "",
    customer_code: row.customer_code || "",
    customerId: row.customer_code || "",
    customer_id: row.customer_code || "",
    totalPoints,
    total_points: totalPoints,
    redeemedPoints,
    redeemed_points: redeemedPoints,
    availablePoints: pointsBalance,
    available_points: pointsBalance,
    pointsBalance,
    points_balance: pointsBalance,
    qrPayload: row.qr_payload || "",
    qr_payload: row.qr_payload || "",
    registered: dateOnly(row.created_at),
    createdAt: dateToIso(row.created_at),
    created_at: dateToIso(row.created_at),
    activityCount: Number(row.activity_count || 0),
    activity_count: Number(row.activity_count || 0),
    lastActivityAt: dateToIso(row.last_activity_at),
    last_activity_at: dateToIso(row.last_activity_at)
  };
}

function summarizeActivities(activities) {
  const summary = activities.reduce(function (summary, activity) {
    const points = Number(activity.pointsDelta || 0);
    summary.totalActivity += 1;
    if (points >= 0) summary.pointsEarned += points;
    if (points < 0) summary.pointsRedeemed += Math.abs(points);
    if (activity.action === "redeemed") {
      const itemName = clean(activity.redeemedItem || activity.note) || "Redeemed Item";
      const itemKey = itemName.toLowerCase();
      if (!summary.redeemedItemMap[itemKey]) {
        summary.redeemedItemMap[itemKey] = {
          product: itemName,
          productName: itemName,
          product_name: itemName,
          redeemedCount: 0,
          redeemed_count: 0,
          pointsRedeemed: 0,
          points_redeemed: 0
        };
      }
      summary.redeemedItemMap[itemKey].redeemedCount += 1;
      summary.redeemedItemMap[itemKey].redeemed_count += 1;
      summary.redeemedItemMap[itemKey].pointsRedeemed += Math.abs(points);
      summary.redeemedItemMap[itemKey].points_redeemed += Math.abs(points);
    }
    summary.netPoints += points;
    return summary;
  }, { totalActivity: 0, pointsEarned: 0, pointsRedeemed: 0, netPoints: 0, redeemedItemMap: {}, mostRedeemedProducts: [] });
  summary.mostRedeemedProducts = Object.values(summary.redeemedItemMap).sort(function (left, right) {
    return Number(right.redeemedCount || 0) - Number(left.redeemedCount || 0) ||
      Number(right.pointsRedeemed || 0) - Number(left.pointsRedeemed || 0);
  }).slice(0, 10);
  delete summary.redeemedItemMap;
  return summary;
}

function mostActiveCustomers(customers) {
  return customers.slice().sort(function (left, right) {
    return Number(right.activityCount || right.activity_count || 0) - Number(left.activityCount || left.activity_count || 0);
  }).slice(0, 10);
}

function activityType(action, pointsDelta) {
  const normalized = clean(action).toLowerCase();
  if (normalized === "earned") return "Earned";
  if (normalized === "redeemed") return "Redeemed";
  if (normalized === "expired") return "Expired";
  if (normalized === "bonus") return "Bonus";
  if (normalized === "adjusted") return "Manual Adjustment";
  return pointsDelta >= 0 ? "Earned" : "Redeemed";
}

function hasLedgerQueryFilters(query) {
  return Boolean(
    clean(query.startDate || query.start_date) ||
    clean(query.endDate || query.end_date) ||
    clean(query.action) ||
    positiveId(query.storeId || query.store_id || query.branchId || query.branch_id) ||
    positiveId(query.customerAccountId || query.customer_account_id || query.loyaltyAccountId || query.loyalty_account_id)
  );
}

function loyaltyReportScope(user) {
  if (hasAllBranchAccess(user)) {
    return { allStores: true, storeIds: [] };
  }
  return { allStores: false, storeIds: accessibleStoreIds(user || {}) };
}

function emptyReport() {
  return {
    activities: [],
    activity: [],
    customers: [],
    summary: { totalActivity: 0, pointsEarned: 0, pointsRedeemed: 0, netPoints: 0 },
    filters: { stores: [] }
  };
}

function emptyRedeemedItemsReport() {
  return {
    rows: [],
    redeemedItems: [],
    redeemed_items: [],
    summary: {
      totalRedemptions: 0,
      total_redemptions: 0,
      uniqueCustomers: 0,
      unique_customers: 0,
      pointsUsed: 0,
      points_used: 0,
      mostRedeemedItem: null,
      mostActiveCustomer: null,
      mostActiveCashier: null
    },
    analytics: { topItems: [], frequentCustomers: [], activeCashiers: [] },
    filters: { stores: [], employees: [] }
  };
}

function dateOnly(value) {
  const iso = dateToIso(value);
  return iso ? iso.slice(0, 10) : "";
}

function dateToIso(value) {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toISOString();
}

function mapRedeemedItemRow(row) {
  return {
    id: Number(row.id),
    claimId: Number(row.id),
    claim_id: Number(row.id),
    customerAccountId: Number(row.customer_account_id),
    customer_account_id: Number(row.customer_account_id),
    customerName: row.customer_name || "Customer",
    customer_name: row.customer_name || "Customer",
    customerCode: row.customer_code || "",
    customer_code: row.customer_code || "",
    redeemedItem: row.reward_name || "Reward Item",
    redeemed_item: row.reward_name || "Reward Item",
    rewardName: row.reward_name || "Reward Item",
    reward_name: row.reward_name || "Reward Item",
    redeemItemId: row.redeem_item_id === null || row.redeem_item_id === undefined ? null : Number(row.redeem_item_id),
    redeem_item_id: row.redeem_item_id === null || row.redeem_item_id === undefined ? null : Number(row.redeem_item_id),
    qrCodeNumber: row.redemption_code || row.qr_token || "",
    qr_code_number: row.redemption_code || row.qr_token || "",
    redemptionCode: row.redemption_code || "",
    redemption_code: row.redemption_code || "",
    pointsUsed: Number(row.points_used || 0),
    points_used: Number(row.points_used || 0),
    claimedAt: dateToIso(row.claimed_at),
    claimed_at: dateToIso(row.claimed_at),
    redemptionDateTime: dateToIso(row.claimed_at),
    redemption_date_time: dateToIso(row.claimed_at),
    cashierId: row.claimed_by_user_id === null || row.claimed_by_user_id === undefined ? null : Number(row.claimed_by_user_id),
    cashier_id: row.claimed_by_user_id === null || row.claimed_by_user_id === undefined ? null : Number(row.claimed_by_user_id),
    cashierName: row.claimed_by_name || "Unknown cashier",
    cashier_name: row.claimed_by_name || "Unknown cashier",
    storeId: row.claimed_store_id === null || row.claimed_store_id === undefined ? null : Number(row.claimed_store_id),
    store_id: row.claimed_store_id === null || row.claimed_store_id === undefined ? null : Number(row.claimed_store_id),
    storeName: row.claimed_store_name || "Unassigned Branch",
    store_name: row.claimed_store_name || "Unassigned Branch",
    branchId: row.claimed_store_id === null || row.claimed_store_id === undefined ? null : Number(row.claimed_store_id),
    branch_id: row.claimed_store_id === null || row.claimed_store_id === undefined ? null : Number(row.claimed_store_id),
    branchName: row.claimed_store_name || "Unassigned Branch",
    branch_name: row.claimed_store_name || "Unassigned Branch",
    transactionId: row.transaction_id === null || row.transaction_id === undefined ? null : Number(row.transaction_id),
    transaction_id: row.transaction_id === null || row.transaction_id === undefined ? null : Number(row.transaction_id),
    receiptNumber: normalizeReceiptNumber(row.reference_number),
    receipt_number: normalizeReceiptNumber(row.reference_number),
    createdAt: dateToIso(row.created_at),
    created_at: dateToIso(row.created_at)
  };
}

async function listRedeemedItemFilterOptions(accessIds, selectedStoreId) {
  const storeQuery = buildStoreOptionsQuery(accessIds);
  const [stores] = await pool.execute(storeQuery.sql, storeQuery.params);
  const storeOptions = stores.map(row => ({ id: Number(row.id), name: row.name }));
  const activeStoreIds = storeOptions.map(store => store.id);
  const employeeQuery = buildEmployeeOptionsQuery(
    activeStoreIds,
    activeStoreIds.includes(selectedStoreId) ? selectedStoreId : 0
  );
  const [employees] = await pool.execute(employeeQuery.sql, employeeQuery.params);

  return {
    stores: storeOptions,
    employees: employees.map(row => ({ id: row.id, name: row.name }))
  };
}

function buildRedeemedItemAnalytics(itemCustomerRows, customerItemRows, cashierRows) {
  const items = new Map();
  itemCustomerRows.forEach(function (row) {
    const name = row.reward_name || "Reward Item";
    if (!items.has(name)) items.set(name, { itemName: name, redemptions: 0, customers: new Map() });
    const item = items.get(name);
    const count = Number(row.redemptions || 0);
    item.redemptions += count;
    const customerName = row.customer_name || "Customer";
    item.customers.set(customerName, (item.customers.get(customerName) || 0) + count);
  });

  const topItems = Array.from(items.values()).map(function (item) {
    const customers = Array.from(item.customers, function (entry) {
      return { customerName: entry[0], redemptions: entry[1] };
    }).sort(function (left, right) {
      return right.redemptions - left.redemptions || left.customerName.localeCompare(right.customerName);
    });
    const highestCustomerCount = customers.length ? customers[0].redemptions : 0;
    return {
      itemName: item.itemName,
      redemptions: item.redemptions,
      topCustomers: customers.filter(customer => customer.redemptions === highestCustomerCount).map(customer => customer.customerName)
    };
  }).sort(function (left, right) {
    return right.redemptions - left.redemptions || left.itemName.localeCompare(right.itemName);
  });

  const customers = new Map();
  customerItemRows.forEach(function (row) {
    const id = String(row.customer_account_id);
    if (!customers.has(id)) customers.set(id, {
      customerName: row.customer_name || "Customer",
      redemptions: 0,
      items: []
    });
    const customer = customers.get(id);
    const count = Number(row.redemptions || 0);
    customer.redemptions += count;
    customer.items.push({ itemName: row.reward_name || "Reward Item", redemptions: count });
  });
  const frequentCustomers = Array.from(customers.values()).map(function (customer) {
    customer.items.sort(function (left, right) {
      return right.redemptions - left.redemptions || left.itemName.localeCompare(right.itemName);
    });
    return {
      customerName: customer.customerName,
      redemptions: customer.redemptions,
      mostRedeemedItem: customer.items[0] ? customer.items[0].itemName : ""
    };
  }).sort(function (left, right) {
    return right.redemptions - left.redemptions || left.customerName.localeCompare(right.customerName);
  });

  const activeCashiers = cashierRows.map(function (row) {
    return {
      cashierId: row.cashier_id === null || row.cashier_id === undefined ? null : Number(row.cashier_id),
      cashierName: row.cashier_name || "Unknown cashier",
      redemptions: Number(row.redemptions || 0)
    };
  }).sort(function (left, right) {
    return right.redemptions - left.redemptions || left.cashierName.localeCompare(right.cashierName);
  });

  return { topItems, frequentCustomers, activeCashiers };
}

function positiveId(value) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
}

function clean(value) {
  return String(value || "").trim();
}

module.exports = {
  listLoyaltyActivityReport,
  listRedeemedItemsReport
};
