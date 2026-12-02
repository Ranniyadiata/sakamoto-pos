const pool = require("../config/database");
const { ensureCashierTransactionTables, ensureEmployeeTables } = require("./databaseSchemaService");
const { listStores } = require("./storeService");
const { noStoreAccess } = require("../utils/storeAccess");
const { buildReportTransactionFilters } = require("./reportFilterService");
const {
  money,
  reportableSaleStatuses,
  saleStatusPlaceholders
} = require("./reportCalculationService");

async function listDiscountReport(query, user) {
  const reportQuery = query || {};
  await ensureCashierTransactionTables();
  await ensureEmployeeTables();
  const topLimit = validTopLimit(reportQuery.topLimit || reportQuery.top_limit);
  if (noStoreAccess(user)) return emptyReport(topLimit);

  const stores = await listStores(user);
  const accessIds = stores.map(function (store) { return Number(store.id); })
    .filter(function (id) { return Number.isInteger(id) && id > 0; });
  if (!accessIds.length) return emptyReport(topLimit);
  const filtersQuery = Object.assign({}, reportQuery, { employeeId: "", employee_id: "" });
  const commonFilters = buildReportTransactionFilters(filtersQuery, accessIds);
  const filterOptions = listFilterOptions(stores);
  if (commonFilters.invalidStore) return emptyReport(topLimit, filterOptions);
  const transactionFilters = buildReportTransactionFilters(filtersQuery, accessIds);
  const filters = [
    "cashier_transactions.status IN (" + saleStatusPlaceholders() + ")",
    "cashier_transactions.discount_amount > 0"
  ].concat(transactionFilters.filters);
  const params = reportableSaleStatuses().concat(transactionFilters.params);
  const storeId = commonFilters.storeId;
  const startDate = commonFilters.startDate;
  const endDate = commonFilters.endDate;
  const startHour = commonFilters.startHour;
  const endHour = commonFilters.endHour;

  const [rows] = await pool.execute(
    `SELECT COALESCE(cashier_transactions.discount_id, 0) AS discount_id,
            COALESCE(NULLIF(cashier_transactions.discount_name, ''), 'Custom Discount') AS discount_name,
            COALESCE(NULLIF(cashier_transactions.discount_type, ''), 'amount') AS discount_type,
            cashier_transactions.discount_value,
            COUNT(DISTINCT cashier_transactions.id) AS discounts_applied,
            SUM(cashier_transactions.discount_amount) AS amount_discounted,
            SUM(CASE WHEN COALESCE(discounts.restricted_access, 0) = 1 THEN 1 ELSE 0 END) AS restricted_count,
            SUM(CASE WHEN COALESCE(discounts.restricted_access, 0) = 0 THEN 1 ELSE 0 END) AS open_access_count,
            GROUP_CONCAT(DISTINCT CASE
              WHEN COALESCE(discounts.restricted_access, 0) = 0
              THEN COALESCE(NULLIF(cashier_transactions.cashier_name, ''), cashier_users.full_name, cashier_users.username, 'Unknown cashier')
            END ORDER BY CASE
              WHEN COALESCE(discounts.restricted_access, 0) = 0
              THEN COALESCE(NULLIF(cashier_transactions.cashier_name, ''), cashier_users.full_name, cashier_users.username, 'Unknown cashier')
            END SEPARATOR ', ') AS open_applied_by_names,
            GROUP_CONCAT(DISTINCT COALESCE(NULLIF(cashier_transactions.cashier_name, ''), cashier_users.full_name, cashier_users.username, 'Unknown cashier')
              ORDER BY COALESCE(NULLIF(cashier_transactions.cashier_name, ''), cashier_users.full_name, cashier_users.username, 'Unknown cashier') SEPARATOR ', ') AS applied_by_names,
            GROUP_CONCAT(DISTINCT discount_authorizations.approved_by_names ORDER BY discount_authorizations.approved_by_names SEPARATOR ', ') AS approved_by_names
     FROM cashier_transactions
     LEFT JOIN discounts ON discounts.id = cashier_transactions.discount_id
     LEFT JOIN users cashier_users ON cashier_users.id = cashier_transactions.cashier_id
     LEFT JOIN (
       SELECT transaction_reference,
              GROUP_CONCAT(DISTINCT approved_by_name ORDER BY approved_by_name SEPARATOR ', ') AS approved_by_names
       FROM pos_authorization_audit_logs
       WHERE action_type = 'Apply Restricted Discount'
         AND authorization_status = 'approved'
       GROUP BY transaction_reference
     ) discount_authorizations ON discount_authorizations.transaction_reference = cashier_transactions.reference_number
     WHERE ${filters.join(" AND ")}
     GROUP BY discount_id, discount_name, discount_type, cashier_transactions.discount_value
     ORDER BY amount_discounted DESC, discounts_applied DESC, discount_name ASC`,
    params
  );

  const reportRows = rows.map(mapRow);
  const approvalAnalytics = await getDiscountApprovalAnalytics({
    accessIds,
    storeId,
    startDate,
    endDate,
    startHour,
    endHour,
    topLimit
  });
  return {
    rows: reportRows,
    summary: summarize(reportRows),
    approvalAnalytics,
    filters: filterOptions
  };
}

async function getDiscountApprovalAnalytics(filters) {
  const sharedFilters = buildReportTransactionFilters(filters, filters.accessIds, {
    storeExpression: "pos_authorization_audit_logs.store_id",
    timestampExpression: "pos_authorization_audit_logs.created_at"
  });
  const where = ["pos_authorization_audit_logs.action_type = ?"].concat(sharedFilters.filters);
  const params = ["Apply Restricted Discount"].concat(sharedFilters.params);
  const whereSql = where.join(" AND ");
  const limit = filters.topLimit;

  const [totals] = await pool.execute(
    `SELECT COUNT(*) AS total_requests,
            SUM(CASE WHEN authorization_status = 'approved' THEN 1 ELSE 0 END) AS approved_requests
     FROM pos_authorization_audit_logs
     WHERE ${whereSql}`,
    params
  );
  const totalRequests = Number(totals[0] && totals[0].total_requests || 0);
  const approvedRequests = Number(totals[0] && totals[0].approved_requests || 0);

  const [approvers] = await pool.execute(
    `SELECT COALESCE(
              MAX(NULLIF(pos_authorization_audit_logs.approved_by_name, '')),
              MAX(NULLIF(approver_users.full_name, '')),
              MAX(NULLIF(approver_users.username, '')),
              'Unknown approver'
            ) AS name,
            COUNT(*) AS count
     FROM pos_authorization_audit_logs
     LEFT JOIN users approver_users ON approver_users.id = pos_authorization_audit_logs.approved_by
     WHERE ${whereSql}
       AND pos_authorization_audit_logs.authorization_status = 'approved'
     GROUP BY CASE
       WHEN pos_authorization_audit_logs.approved_by IS NOT NULL
       THEN CONCAT('id:', pos_authorization_audit_logs.approved_by)
       ELSE CONCAT('name:', LOWER(COALESCE(NULLIF(pos_authorization_audit_logs.approved_by_name, ''), 'Unknown approver')))
     END
     ORDER BY count DESC, name ASC
     LIMIT ${limit}`,
    params
  );

  const [requesters] = await pool.execute(
    `SELECT COALESCE(
              MAX(NULLIF(pos_authorization_audit_logs.requested_by_name, '')),
              MAX(NULLIF(requester_users.full_name, '')),
              MAX(NULLIF(requester_users.username, '')),
              'Unknown requester'
            ) AS name,
            COUNT(*) AS count
     FROM pos_authorization_audit_logs
     LEFT JOIN users requester_users ON requester_users.id = pos_authorization_audit_logs.requested_by
     WHERE ${whereSql}
     GROUP BY CASE
       WHEN pos_authorization_audit_logs.requested_by IS NOT NULL
       THEN CONCAT('id:', pos_authorization_audit_logs.requested_by)
       ELSE CONCAT('name:', LOWER(COALESCE(NULLIF(pos_authorization_audit_logs.requested_by_name, ''), 'Unknown requester')))
     END
     ORDER BY count DESC, name ASC
     LIMIT ${limit}`,
    params
  );
  const approverRows = approvers.map(mapRankingRow);
  const requesterRows = requesters.map(mapRankingRow);

  return {
    mostFrequentApprover: approverRows[0] || null,
    mostFrequentRequester: requesterRows[0] || null,
    approvalRate: totalRequests ? Number((approvedRequests * 100 / totalRequests).toFixed(1)) : 0,
    approvedRequests,
    totalRequests,
    approvers: approverRows,
    requesters: requesterRows,
    topLimit: Number(limit || 5)
  };
}

function mapRankingRow(row) {
  return { name: row.name || null, count: Number(row.count || 0) };
}

function mapRow(row) {
  const approvedBy = uniqueNames(row.approved_by_names);
  const appliedBy = uniqueNames(row.applied_by_names);
  const openAppliedBy = uniqueNames(row.open_applied_by_names);
  const restrictedCount = Number(row.restricted_count || 0);
  const openAccessCount = Number(row.open_access_count || 0);
  const authorizationParts = [];
  if (restrictedCount && !approvedBy.length) authorizationParts.push("Approval not recorded");
  if (approvedBy.length) authorizationParts.push("Approved by " + approvedBy.join(", "));
  if (openAccessCount) authorizationParts.push("Applied by " + (openAppliedBy.length ? openAppliedBy.join(", ") : "Unknown cashier"));
  return {
    discountId: Number(row.discount_id || 0) || null,
    discountName: row.discount_name || "Custom Discount",
    discountType: row.discount_type || "amount",
    discountValue: row.discount_value === null || row.discount_value === undefined ? null : Number(row.discount_value),
    restriction: restrictionLabel(restrictedCount, openAccessCount),
    discountsApplied: Number(row.discounts_applied || 0),
    amountDiscounted: money(row.amount_discounted),
    approvedBy: authorizationParts.length ? authorizationParts.join("; ") : (appliedBy.length ? "Applied by " + appliedBy.join(", ") : "Unknown cashier"),
    approvedByNames: approvedBy,
    appliedByNames: appliedBy,
    openAppliedByNames: openAppliedBy,
    openAccessCount,
    restrictedCount
  };
}

function restrictionLabel(restrictedCount, openAccessCount) {
  if (restrictedCount > 0 && openAccessCount > 0) return "Mixed";
  if (restrictedCount > 0) return "Restricted";
  return "Open access";
}

function listFilterOptions(stores) {
  return {
    stores: (stores || []).map(function (store) { return { id: Number(store.id), name: store.name }; })
  };
}

function summarize(rows) {
  return rows.reduce(function (summary, row) {
    summary.discountsApplied += row.discountsApplied;
    summary.amountDiscounted = money(summary.amountDiscounted + row.amountDiscounted);
    return summary;
  }, { discountsApplied: 0, amountDiscounted: 0 });
}

function uniqueNames(value) {
  const seen = new Set();
  const names = [];
  String(value || "").split(",").forEach(function (name) {
    const cleanName = clean(name);
    const key = cleanName.toLowerCase();
    if (!cleanName || seen.has(key)) return;
    seen.add(key);
    names.push(cleanName);
  });
  return names;
}

function validTopLimit(value) {
  return Number(value) === 10 ? 10 : 5;
}

function clean(value) {
  return String(value || "").trim();
}

function emptyReport(topLimit, filterOptions) {
  return {
    rows: [],
    summary: { discountsApplied: 0, amountDiscounted: 0 },
    approvalAnalytics: {
      mostFrequentApprover: null,
      mostFrequentRequester: null,
      approvalRate: 0,
      approvedRequests: 0,
      totalRequests: 0,
      approvers: [],
      requesters: [],
      topLimit: topLimit || 5
    },
    filters: filterOptions || { stores: [] }
  };
}

module.exports = { listDiscountReport };
