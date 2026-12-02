const pool = require("../config/database");
const { ensureCashierTransactionTables, ensureEmployeeTables } = require("./databaseSchemaService");
const { accessibleStoreIds, noStoreAccess } = require("../utils/storeAccess");
const { buildReportDateTimeFilter } = require("./reportFilterService");
const {
  normalizeReceiptNumber,
  receiptNumberWithoutNbspSql
} = require("./transactionNumberService");

const ITEM_NAME_EXPR = "COALESCE(JSON_UNQUOTE(JSON_EXTRACT(pos_authorization_audit_logs.detail_json, '$.itemName')), '')";
const ITEM_CATEGORY_EXPR = "COALESCE(JSON_UNQUOTE(JSON_EXTRACT(pos_authorization_audit_logs.detail_json, '$.category')), JSON_UNQUOTE(JSON_EXTRACT(pos_authorization_audit_logs.detail_json, '$.itemCategory')), '')";
const ITEM_QUANTITY_EXPR = "CAST(COALESCE(JSON_UNQUOTE(JSON_EXTRACT(pos_authorization_audit_logs.detail_json, '$.quantityVoided')), '0') AS DECIMAL(12,3))";
const ITEM_UNIT_PRICE_EXPR = "CAST(COALESCE(JSON_UNQUOTE(JSON_EXTRACT(pos_authorization_audit_logs.detail_json, '$.unitPrice')), '0') AS DECIMAL(12,2))";
const ITEM_TOTAL_EXPR = "CAST(COALESCE(JSON_UNQUOTE(JSON_EXTRACT(pos_authorization_audit_logs.detail_json, '$.totalAmountVoided')), '0') AS DECIMAL(12,2))";
const SALE_TOTAL_EXPR = "CAST(COALESCE(JSON_UNQUOTE(JSON_EXTRACT(pos_authorization_audit_logs.detail_json, '$.totalSaleAmount')), JSON_UNQUOTE(JSON_EXTRACT(pos_authorization_audit_logs.detail_json, '$.total')), '0') AS DECIMAL(12,2))";

async function listVoidedItemsReport(query, user) {
  await ensureEmployeeTables();
  await ensureCashierTransactionTables();
  if (noStoreAccess(user)) {
    auditLog("void_items_report.no_store_access", userLogContext(user));
    return emptyReport(query);
  }

  const pagination = normalizePagination(query || {});
  const filters = ["1 = 1"];
  const params = [];
  applyValidVoidedItemAuditFilters(filters);
  applyVoidedItemAccessFilter(filters, params, user);
  applyVoidedItemAuditFilters(filters, params, query || {});
  const where = "WHERE " + filters.join(" AND ");
  const [[countRow]] = await pool.execute(
    `SELECT COUNT(*) AS total
     FROM pos_void_item_audit_logs
     LEFT JOIN products ON products.id = pos_void_item_audit_logs.product_id
     LEFT JOIN cashier_transactions
       ON cashier_transactions.reference_number = pos_void_item_audit_logs.transaction_reference
       OR CAST(cashier_transactions.id AS CHAR) = pos_void_item_audit_logs.transaction_reference
     ${where}`,
    params
  );
  const total = Number(countRow && countRow.total || 0);
  const [rows] = await pool.execute(
    `SELECT pos_void_item_audit_logs.id,
            pos_void_item_audit_logs.void_number,
            pos_void_item_audit_logs.authorization_log_id,
            pos_void_item_audit_logs.transaction_reference,
            pos_void_item_audit_logs.receipt_number,
            pos_void_item_audit_logs.store_id,
            pos_void_item_audit_logs.store_name,
            pos_void_item_audit_logs.product_id,
            pos_void_item_audit_logs.product_sku,
            pos_void_item_audit_logs.product_name,
            pos_void_item_audit_logs.category,
            pos_void_item_audit_logs.quantity_voided,
            pos_void_item_audit_logs.unit_price,
            pos_void_item_audit_logs.total_amount_voided,
            pos_void_item_audit_logs.cashier_id,
            pos_void_item_audit_logs.cashier_name,
            pos_void_item_audit_logs.authorized_by,
            pos_void_item_audit_logs.authorized_by_name,
            pos_void_item_audit_logs.authorized_role,
            pos_void_item_audit_logs.void_reason,
            pos_void_item_audit_logs.inventory_restored,
            pos_void_item_audit_logs.created_at,
            CAST(pos_void_item_audit_logs.detail_json AS CHAR) AS detail_json,
            products.name AS current_product_name,
            products.category AS current_category,
            cashier_transactions.reference_number AS resolved_receipt_number
     FROM pos_void_item_audit_logs
     LEFT JOIN products ON products.id = pos_void_item_audit_logs.product_id
     LEFT JOIN cashier_transactions
       ON cashier_transactions.reference_number = pos_void_item_audit_logs.transaction_reference
       OR CAST(cashier_transactions.id AS CHAR) = pos_void_item_audit_logs.transaction_reference
     ${where}
     ${voidedItemOrderBy(query || {})}
     LIMIT ? OFFSET ?`,
    params.concat([pagination.pageSize, pagination.offset])
  );

  const report = {
    rows: rows.map(mapVoidedItemAuditRow),
    pagination: {
      page: pagination.page,
      pageSize: pagination.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pagination.pageSize))
    },
    filters: await listVoidedItemFilterOptions(user)
  };
  auditLog("void_items_report.query", Object.assign(userLogContext(user), {
    total,
    returnedRows: report.rows.length,
    page: pagination.page,
    pageSize: pagination.pageSize,
    filters: sanitizedQuery(query || {})
  }));
  return report;
}

async function getVoidedItemsAnalytics(query, user) {
  await ensureEmployeeTables();
  await ensureCashierTransactionTables();
  const topLimit = Number(query && (query.topLimit || query.top_limit)) === 10 ? 10 : 5;
  if (noStoreAccess(user)) return emptyVoidedItemsAnalytics();

  const filters = [];
  const params = [];
  applyValidVoidedItemAuditFilters(filters);
  applyVoidedItemAccessFilter(filters, params, user);
  applyVoidedItemAnalyticsFilters(filters, params, query || {});
  const where = "WHERE " + filters.join(" AND ");

  const [[totals]] = await pool.execute(
    `SELECT COALESCE(SUM(pos_void_item_audit_logs.quantity_voided), 0) AS total_voided_items,
            COUNT(DISTINCT CONCAT(pos_void_item_audit_logs.store_id, ':', pos_void_item_audit_logs.transaction_reference)) AS total_void_transactions
     FROM pos_void_item_audit_logs
     LEFT JOIN products ON products.id = pos_void_item_audit_logs.product_id
     ${where}`,
    params
  );
  const [mostVoidedItems] = await pool.execute(
    `SELECT MAX(pos_void_item_audit_logs.product_name) AS name,
            SUM(pos_void_item_audit_logs.quantity_voided) AS void_count
     FROM pos_void_item_audit_logs
     LEFT JOIN products ON products.id = pos_void_item_audit_logs.product_id
     ${where}
     GROUP BY pos_void_item_audit_logs.product_id
     ORDER BY void_count DESC, name ASC
     LIMIT 1`,
    params
  );
  const [cashierLeaders] = await pool.execute(
    `SELECT pos_void_item_audit_logs.cashier_id AS cashier_id,
            MAX(pos_void_item_audit_logs.cashier_name) AS name,
            COUNT(DISTINCT CONCAT(pos_void_item_audit_logs.store_id, ':', pos_void_item_audit_logs.transaction_reference)) AS void_count
     FROM pos_void_item_audit_logs
     LEFT JOIN products ON products.id = pos_void_item_audit_logs.product_id
     ${where}
     GROUP BY pos_void_item_audit_logs.cashier_id
     ORDER BY void_count DESC, name ASC
     LIMIT 1`,
    params
  );
  const [cashierRankings] = await pool.execute(
    `SELECT pos_void_item_audit_logs.cashier_id AS cashier_id,
            MAX(pos_void_item_audit_logs.cashier_name) AS name,
            SUM(pos_void_item_audit_logs.quantity_voided) AS void_count
     FROM pos_void_item_audit_logs
     LEFT JOIN products ON products.id = pos_void_item_audit_logs.product_id
     ${where}
     GROUP BY pos_void_item_audit_logs.cashier_id
     ORDER BY void_count DESC, name ASC
     LIMIT ${topLimit}`,
    params
  );
  const [approverRankings] = await pool.execute(
    `SELECT pos_authorization_audit_logs.approved_by AS approver_id,
            COALESCE(
              MAX(NULLIF(pos_authorization_audit_logs.approved_by_name, '')),
              MAX(NULLIF(approver_users.full_name, '')),
              MAX(NULLIF(approver_users.username, '')),
              'Unknown approver'
            ) AS name,
            COUNT(DISTINCT pos_authorization_audit_logs.id) AS approval_count
     FROM pos_authorization_audit_logs
     INNER JOIN pos_void_item_audit_logs
       ON pos_void_item_audit_logs.authorization_log_id = pos_authorization_audit_logs.id
     LEFT JOIN products ON products.id = pos_void_item_audit_logs.product_id
     LEFT JOIN users approver_users ON approver_users.id = pos_authorization_audit_logs.approved_by
     ${where}
       AND pos_authorization_audit_logs.action_type = 'Void Item'
       AND pos_authorization_audit_logs.authorization_status = 'approved'
     GROUP BY CASE
       WHEN pos_authorization_audit_logs.approved_by IS NOT NULL
       THEN CONCAT('id:', pos_authorization_audit_logs.approved_by)
       ELSE CONCAT('name:', LOWER(COALESCE(NULLIF(pos_authorization_audit_logs.approved_by_name, ''), 'Unknown approver')))
     END
     ORDER BY approval_count DESC, name ASC
     LIMIT ${topLimit}`,
    params
  );

  return {
    summary: {
      totalVoidedItems: numberFrom(totals && totals.total_voided_items),
      totalVoidTransactions: numberFrom(totals && totals.total_void_transactions),
      mostVoidedItem: mostVoidedItems[0] ? {
        name: clean(mostVoidedItems[0].name) || "—",
        voidCount: numberFrom(mostVoidedItems[0].void_count)
      } : null,
      cashierWithMostVoids: cashierLeaders[0] ? {
        name: clean(cashierLeaders[0].name) || "—",
        voidCount: numberFrom(cashierLeaders[0].void_count)
      } : null
    },
    cashierRankings: cashierRankings.map(function (row) {
      return { name: clean(row.name) || "—", count: numberFrom(row.void_count) };
    }),
    approverRankings: approverRankings.map(function (row) {
      return { name: clean(row.name) || "—", count: numberFrom(row.approval_count) };
    })
  };
}

async function listVoidedSalesReport(query, user) {
  await ensureEmployeeTables();
  await ensureCashierTransactionTables();
  if (noStoreAccess(user)) {
    auditLog("void_sales_report.no_store_access", userLogContext(user));
    return emptyReport(query);
  }

  const pagination = normalizePagination(query || {});
  const filters = ["1 = 1"];
  const params = [];
  applyValidVoidedSaleAuditFilters(filters);
  applyVoidedSaleAccessFilter(filters, params, user);
  applyVoidedSaleAuditFilters(filters, params, query || {});
  const where = "WHERE " + filters.join(" AND ");
  const [[countRow]] = await pool.execute(
    `SELECT COUNT(*) AS total
     FROM pos_void_sale_audit_logs
     LEFT JOIN cashier_transactions
       ON cashier_transactions.id = pos_void_sale_audit_logs.transaction_id
       OR cashier_transactions.reference_number = pos_void_sale_audit_logs.transaction_reference
       OR CAST(cashier_transactions.id AS CHAR) = pos_void_sale_audit_logs.transaction_reference
     ${where}`,
    params
  );
  const total = Number(countRow && countRow.total || 0);
  const [rows] = await pool.execute(
    `SELECT pos_void_sale_audit_logs.id,
            pos_void_sale_audit_logs.void_number,
            pos_void_sale_audit_logs.authorization_log_id,
            pos_void_sale_audit_logs.transaction_id,
            pos_void_sale_audit_logs.transaction_reference,
            pos_void_sale_audit_logs.receipt_number,
            pos_void_sale_audit_logs.store_id,
            pos_void_sale_audit_logs.store_name,
            pos_void_sale_audit_logs.original_total,
            pos_void_sale_audit_logs.discount_amount,
            pos_void_sale_audit_logs.tax_amount,
            pos_void_sale_audit_logs.final_amount,
            pos_void_sale_audit_logs.cashier_id,
            pos_void_sale_audit_logs.cashier_name,
            pos_void_sale_audit_logs.authorized_by,
            pos_void_sale_audit_logs.authorized_by_name,
            pos_void_sale_audit_logs.authorized_role,
            pos_void_sale_audit_logs.void_reason,
            pos_void_sale_audit_logs.created_at,
            CAST(pos_void_sale_audit_logs.detail_json AS CHAR) AS detail_json,
            cashier_transactions.id AS resolved_transaction_id,
            cashier_transactions.reference_number AS resolved_receipt_number,
            cashier_transactions.store_id AS resolved_store_id,
            cashier_transactions.store_name AS resolved_store_name,
            cashier_transactions.cashier_id AS resolved_cashier_id,
            cashier_transactions.cashier_name AS resolved_cashier_name,
            cashier_transactions.discount_amount AS resolved_discount_amount,
            cashier_transactions.total_amount AS resolved_original_total
     FROM pos_void_sale_audit_logs
     LEFT JOIN cashier_transactions
       ON cashier_transactions.id = pos_void_sale_audit_logs.transaction_id
       OR cashier_transactions.reference_number = pos_void_sale_audit_logs.transaction_reference
       OR CAST(cashier_transactions.id AS CHAR) = pos_void_sale_audit_logs.transaction_reference
     ${where}
     ${voidedSaleOrderBy(query || {})}
     LIMIT ? OFFSET ?`,
    params.concat([pagination.pageSize, pagination.offset])
  );

  const report = {
    rows: await hydrateVoidedSaleRows(rows.map(mapVoidedSaleAuditRow)),
    pagination: {
      page: pagination.page,
      pageSize: pagination.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pagination.pageSize))
    },
    filters: await listVoidedSaleFilterOptions(user)
  };
  auditLog("void_sales_report.query", Object.assign(userLogContext(user), {
    total,
    returnedRows: report.rows.length,
    page: pagination.page,
    pageSize: pagination.pageSize,
    filters: sanitizedQuery(query || {})
  }));
  return report;
}

async function listVoidReport(actionType, query, user, mapper, applyExtraFilters) {
  await ensureEmployeeTables();
  await ensureCashierTransactionTables();
  if (noStoreAccess(user)) return emptyReport(query);

  const pagination = normalizePagination(query || {});
  const filters = [
    "pos_authorization_audit_logs.action_type = ?",
    "pos_authorization_audit_logs.authorization_status = 'approved'"
  ];
  const params = [actionType];
  applyAccessFilter(filters, params, user);
  applyCommonFilters(filters, params, query || {});
  applyExtraFilters(filters, params, query || {});

  const where = "WHERE " + filters.join(" AND ");
  const [[countRow]] = await pool.execute(
    `SELECT COUNT(*) AS total
     FROM pos_authorization_audit_logs
     ${where}`,
    params
  );
  const total = Number(countRow && countRow.total || 0);
  const [rows] = await pool.execute(
    `SELECT pos_authorization_audit_logs.id,
            pos_authorization_audit_logs.action_type,
            pos_authorization_audit_logs.approved_by,
            pos_authorization_audit_logs.approved_by_name,
            pos_authorization_audit_logs.approved_role,
            pos_authorization_audit_logs.requested_by,
            pos_authorization_audit_logs.requested_by_name,
            pos_authorization_audit_logs.store_id,
            pos_authorization_audit_logs.store_name,
            pos_authorization_audit_logs.reason,
            pos_authorization_audit_logs.transaction_reference,
            pos_authorization_audit_logs.authorization_status,
            pos_authorization_audit_logs.created_at,
            CAST(pos_authorization_audit_logs.detail_json AS CHAR) AS detail_json
     FROM pos_authorization_audit_logs
     LEFT JOIN cashier_transactions
       ON cashier_transactions.reference_number = pos_authorization_audit_logs.transaction_reference
       OR CAST(cashier_transactions.id AS CHAR) = pos_authorization_audit_logs.transaction_reference
     ${where}
     ORDER BY pos_authorization_audit_logs.created_at DESC, pos_authorization_audit_logs.id DESC
     LIMIT ? OFFSET ?`,
    params.concat([pagination.pageSize, pagination.offset])
  );

  return {
    rows: rows.map(mapper),
    pagination: {
      page: pagination.page,
      pageSize: pagination.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pagination.pageSize))
    },
    filters: await listFilterOptions(actionType, user)
  };
}

function applyCommonFilters(filters, params, query) {
  const start = clean(query.startDate || query.start_date || query.dateFrom || query.date_from);
  const end = clean(query.endDate || query.end_date || query.dateTo || query.date_to);
  const storeId = positiveInt(query.storeId || query.store_id || query.branchId || query.branch_id);
  const cashierId = positiveInt(query.cashierId || query.cashier_id || query.employeeId || query.employee_id);
  const approvedById = positiveInt(query.authorizedById || query.authorized_by_id || query.approvedBy || query.approved_by);
  const search = clean(query.search);

  if (start) {
    filters.push("DATE(pos_authorization_audit_logs.created_at) >= ?");
    params.push(start);
  }
  if (end) {
    filters.push("DATE(pos_authorization_audit_logs.created_at) <= ?");
    params.push(end);
  }
  if (storeId) {
    filters.push("pos_authorization_audit_logs.store_id = ?");
    params.push(storeId);
  }
  if (cashierId) {
    filters.push("pos_authorization_audit_logs.requested_by = ?");
    params.push(cashierId);
  }
  if (approvedById) {
    filters.push("pos_authorization_audit_logs.approved_by = ?");
    params.push(approvedById);
  }
  if (search) {
    const term = "%" + search + "%";
    const fields = [
      "pos_authorization_audit_logs.transaction_reference",
      "pos_authorization_audit_logs.store_name",
      "pos_authorization_audit_logs.requested_by_name",
      "pos_authorization_audit_logs.approved_by_name",
      "pos_authorization_audit_logs.approved_role",
      "pos_authorization_audit_logs.reason",
      "DATE_FORMAT(pos_authorization_audit_logs.created_at, '%Y-%m-%d %H:%i')",
      ITEM_NAME_EXPR,
      ITEM_CATEGORY_EXPR,
      "CAST(" + SALE_TOTAL_EXPR + " AS CHAR)"
    ];
    filters.push("(" + fields.map(function (field) {
      return field + " LIKE ?";
    }).join(" OR ") + ")");
    params.push(...fields.map(function () {
      return term;
    }));
  }
}

function applyVoidedItemFilters(filters, params, query) {
  const itemName = clean(query.itemName || query.item_name);
  if (itemName) {
    filters.push(ITEM_NAME_EXPR + " LIKE ?");
    params.push("%" + itemName + "%");
  }
}

function applyValidVoidedItemAuditFilters(filters) {
  filters.push("pos_void_item_audit_logs.void_number IS NOT NULL");
  filters.push("pos_void_item_audit_logs.transaction_reference IS NOT NULL");
  filters.push("pos_void_item_audit_logs.transaction_reference <> ''");
  filters.push("pos_void_item_audit_logs.transaction_reference NOT LIKE 'sakamotoCashierDraft:%'");
  filters.push("pos_void_item_audit_logs.store_id IS NOT NULL");
  filters.push("pos_void_item_audit_logs.store_name IS NOT NULL");
  filters.push("pos_void_item_audit_logs.store_name <> ''");
  filters.push("pos_void_item_audit_logs.product_id IS NOT NULL");
  filters.push("pos_void_item_audit_logs.product_name IS NOT NULL");
  filters.push("pos_void_item_audit_logs.product_name <> ''");
  filters.push("LOWER(pos_void_item_audit_logs.product_name) NOT IN ('n/a', 'na', 'unnamed item')");
  filters.push("pos_void_item_audit_logs.category IS NOT NULL");
  filters.push("pos_void_item_audit_logs.category <> ''");
  filters.push("LOWER(pos_void_item_audit_logs.category) NOT IN ('n/a', 'na', 'uncategorized')");
  filters.push("pos_void_item_audit_logs.quantity_voided > 0");
  filters.push("pos_void_item_audit_logs.unit_price > 0");
  filters.push("pos_void_item_audit_logs.total_amount_voided > 0");
  filters.push("pos_void_item_audit_logs.cashier_id IS NOT NULL");
  filters.push("pos_void_item_audit_logs.cashier_name IS NOT NULL");
  filters.push("pos_void_item_audit_logs.cashier_name <> ''");
  filters.push("LOWER(pos_void_item_audit_logs.cashier_name) NOT IN ('n/a', 'na', 'unknown cashier')");
  filters.push("pos_void_item_audit_logs.authorized_by IS NOT NULL");
  filters.push("pos_void_item_audit_logs.authorized_by_name IS NOT NULL");
  filters.push("pos_void_item_audit_logs.authorized_by_name <> ''");
  filters.push("LOWER(pos_void_item_audit_logs.authorized_by_name) NOT IN ('n/a', 'na', 'unknown approver')");
  filters.push("pos_void_item_audit_logs.void_reason IS NOT NULL");
  filters.push("pos_void_item_audit_logs.void_reason <> ''");
  filters.push("LOWER(pos_void_item_audit_logs.void_reason) NOT IN ('n/a', 'na')");
}

function applyVoidedItemAuditFilters(filters, params, query) {
  const productName = clean(query.productName || query.product_name || query.itemName || query.item_name);

  applyVoidedItemCommonFilters(filters, params, query);
  if (productName) {
    filters.push("COALESCE(pos_void_item_audit_logs.product_name, products.name, '') LIKE ?");
    params.push("%" + productName + "%");
  }
}

function applyVoidedItemAnalyticsFilters(filters, params, query) {
  applyVoidedItemCommonFilters(filters, params, query);
}

function applyVoidedItemCommonFilters(filters, params, query) {
  const storeId = positiveInt(query.storeId || query.store_id || query.branchId || query.branch_id);
  const cashierId = positiveInt(query.cashierId || query.cashier_id || query.employeeId || query.employee_id);
  const approvedById = positiveInt(query.authorizedById || query.authorized_by_id || query.approvedBy || query.approved_by);

  const dateTimeFilter = buildReportDateTimeFilter(
    query,
    "pos_void_item_audit_logs.created_at",
    { overnightWithinDateRange: true }
  );
  filters.push(...dateTimeFilter.filters);
  params.push(...dateTimeFilter.params);
  if (storeId) {
    filters.push("pos_void_item_audit_logs.store_id = ?");
    params.push(storeId);
  }
  if (cashierId) {
    filters.push("pos_void_item_audit_logs.cashier_id = ?");
    params.push(cashierId);
  }
  if (approvedById) {
    filters.push("pos_void_item_audit_logs.authorized_by = ?");
    params.push(approvedById);
  }
  applyVoidedItemSearchFilter(filters, params, query.search);
}

function applyVoidedItemSearchFilter(filters, params, searchValue) {
  const search = clean(searchValue);
  if (!search) return;

  const term = "%" + search + "%";
  const fields = [
    "CAST(pos_void_item_audit_logs.id AS CHAR)",
    "CONCAT('VI-', LPAD(pos_void_item_audit_logs.void_number, 6, '0'))",
    "pos_void_item_audit_logs.transaction_reference",
    "pos_void_item_audit_logs.receipt_number",
    "pos_void_item_audit_logs.store_name",
    "pos_void_item_audit_logs.product_sku",
    "COALESCE(pos_void_item_audit_logs.product_name, products.name, '')",
    "COALESCE(pos_void_item_audit_logs.category, products.category, '')",
    "pos_void_item_audit_logs.cashier_name",
    "pos_void_item_audit_logs.authorized_by_name",
    "pos_void_item_audit_logs.authorized_role",
    "pos_void_item_audit_logs.void_reason",
    "CAST(pos_void_item_audit_logs.quantity_voided AS CHAR)",
    "CAST(pos_void_item_audit_logs.unit_price AS CHAR)",
    "CAST(pos_void_item_audit_logs.total_amount_voided AS CHAR)",
    "DATE_FORMAT(pos_void_item_audit_logs.created_at, '%Y-%m-%d %H:%i')"
  ];
  filters.push("(" + fields.map(function (field) {
    return field + " LIKE ?";
  }).concat([
    "EXISTS (SELECT 1 FROM cashier_transactions void_search_transactions WHERE (void_search_transactions.reference_number = pos_void_item_audit_logs.transaction_reference OR CAST(void_search_transactions.id AS CHAR) = pos_void_item_audit_logs.transaction_reference) AND " +
      receiptNumberWithoutNbspSql("void_search_transactions.reference_number") + " LIKE ?)"
  ]).join(" OR ") + ")");
  params.push(...fields.map(function () {
    return term;
  }), term);
}

function applyVoidedSaleFilters() {}

function applyValidVoidedSaleAuditFilters(filters) {
  filters.push("pos_void_sale_audit_logs.void_number IS NOT NULL");
  filters.push("pos_void_sale_audit_logs.transaction_reference IS NOT NULL");
  filters.push("pos_void_sale_audit_logs.transaction_reference <> ''");
  filters.push("pos_void_sale_audit_logs.transaction_reference NOT LIKE 'sakamotoCashierDraft:%'");
  filters.push("pos_void_sale_audit_logs.store_id IS NOT NULL");
  filters.push("pos_void_sale_audit_logs.store_name IS NOT NULL");
  filters.push("pos_void_sale_audit_logs.store_name <> ''");
  filters.push("pos_void_sale_audit_logs.original_total > 0");
  filters.push("pos_void_sale_audit_logs.final_amount > 0");
  filters.push("pos_void_sale_audit_logs.cashier_id IS NOT NULL");
  filters.push("pos_void_sale_audit_logs.cashier_name IS NOT NULL");
  filters.push("pos_void_sale_audit_logs.cashier_name <> ''");
  filters.push("LOWER(pos_void_sale_audit_logs.cashier_name) NOT IN ('n/a', 'na', 'unknown cashier')");
  filters.push("pos_void_sale_audit_logs.authorized_by IS NOT NULL");
  filters.push("pos_void_sale_audit_logs.authorized_by_name IS NOT NULL");
  filters.push("pos_void_sale_audit_logs.authorized_by_name <> ''");
  filters.push("LOWER(pos_void_sale_audit_logs.authorized_by_name) NOT IN ('n/a', 'na', 'unknown approver')");
  filters.push("pos_void_sale_audit_logs.void_reason IS NOT NULL");
  filters.push("pos_void_sale_audit_logs.void_reason <> ''");
  filters.push("LOWER(pos_void_sale_audit_logs.void_reason) NOT IN ('n/a', 'na')");
}

function applyVoidedSaleAuditFilters(filters, params, query) {
  const storeId = positiveInt(query.storeId || query.store_id || query.branchId || query.branch_id);
  const cashierId = positiveInt(query.cashierId || query.cashier_id || query.employeeId || query.employee_id);
  const approvedById = positiveInt(query.authorizedById || query.authorized_by_id || query.approvedBy || query.approved_by);
  const search = clean(query.search);

  const dateTimeFilter = buildReportDateTimeFilter(
    query,
    "pos_void_sale_audit_logs.created_at",
    { overnightPerDate: true }
  );
  filters.push(...dateTimeFilter.filters);
  params.push(...dateTimeFilter.params);
  if (storeId) {
    filters.push("pos_void_sale_audit_logs.store_id = ?");
    params.push(storeId);
  }
  if (cashierId) {
    filters.push("pos_void_sale_audit_logs.cashier_id = ?");
    params.push(cashierId);
  }
  if (approvedById) {
    filters.push("pos_void_sale_audit_logs.authorized_by = ?");
    params.push(approvedById);
  }
  if (search) {
    const term = "%" + search + "%";
    const fields = [
      "CAST(pos_void_sale_audit_logs.id AS CHAR)",
      "CONCAT('VI-', LPAD(pos_void_sale_audit_logs.void_number, 6, '0'))",
      "CAST(pos_void_sale_audit_logs.transaction_id AS CHAR)",
      "pos_void_sale_audit_logs.transaction_reference",
      "pos_void_sale_audit_logs.receipt_number",
      "cashier_transactions.reference_number",
      "pos_void_sale_audit_logs.store_name",
      "pos_void_sale_audit_logs.cashier_name",
      "pos_void_sale_audit_logs.authorized_by_name",
      "pos_void_sale_audit_logs.authorized_role",
      "pos_void_sale_audit_logs.void_reason",
      "CAST(pos_void_sale_audit_logs.original_total AS CHAR)",
      "CAST(pos_void_sale_audit_logs.discount_amount AS CHAR)",
      "CAST(pos_void_sale_audit_logs.tax_amount AS CHAR)",
      "CAST(pos_void_sale_audit_logs.final_amount AS CHAR)",
      "DATE_FORMAT(pos_void_sale_audit_logs.created_at, '%Y-%m-%d %H:%i')"
    ];
    filters.push("(" + fields.map(function (field) {
      return field + " LIKE ?";
    }).join(" OR ") + ")");
    params.push(...fields.map(function () {
      return term;
    }));
  }
}

function applyAccessFilter(filters, params, user) {
  const storeIds = accessibleStoreIds(user);
  if (!storeIds.length) return;
  filters.push("pos_authorization_audit_logs.store_id IN (" + storeIds.map(function () { return "?"; }).join(",") + ")");
  params.push(...storeIds);
}

function applyVoidedItemAccessFilter(filters, params, user) {
  const storeIds = accessibleStoreIds(user);
  if (!storeIds.length) return;
  filters.push("pos_void_item_audit_logs.store_id IN (" + storeIds.map(function () { return "?"; }).join(",") + ")");
  params.push(...storeIds);
}

function applyVoidedSaleAccessFilter(filters, params, user) {
  const storeIds = accessibleStoreIds(user);
  if (!storeIds.length) return;
  filters.push("pos_void_sale_audit_logs.store_id IN (" + storeIds.map(function () { return "?"; }).join(",") + ")");
  params.push(...storeIds);
}

async function listVoidedItemFilterOptions(user) {
  const filters = ["1 = 1"];
  const params = [];
  applyValidVoidedItemAuditFilters(filters);
  applyVoidedItemAccessFilter(filters, params, user);
  const where = "WHERE " + filters.join(" AND ");
  const storeIds = accessibleStoreIds(user);
  const storeWhere = storeIds.length ? "WHERE id IN (" + storeIds.map(function () { return "?"; }).join(",") + ")" : "";
  const [stores] = await pool.execute(
    `SELECT id, name
     FROM stores
     ${storeWhere}
     ORDER BY name`,
    storeIds
  );
  const [cashiers] = await pool.execute(
    `SELECT DISTINCT cashier_id AS id, cashier_name AS name
     FROM pos_void_item_audit_logs
     ${where}
       AND cashier_id IS NOT NULL
     ORDER BY cashier_name`,
    params
  );
  const [authorizers] = await pool.execute(
    `SELECT DISTINCT authorized_by AS id, authorized_by_name AS name
     FROM pos_void_item_audit_logs
     ${where}
       AND authorized_by IS NOT NULL
     ORDER BY authorized_by_name`,
    params
  );
  const [items] = await pool.execute(
    `SELECT DISTINCT product_name AS name
     FROM pos_void_item_audit_logs
     ${where}
       AND product_name IS NOT NULL
       AND product_name <> ''
     ORDER BY product_name`,
    params
  );

  return {
    stores: optionRows(stores),
    cashiers: optionRows(cashiers),
    authorizers: optionRows(authorizers),
    items: items.map(function (row) {
      return { name: row.name };
    }).filter(function (row) {
      return clean(row.name);
    })
  };
}

async function listVoidedSaleFilterOptions(user) {
  const filters = ["1 = 1"];
  const params = [];
  applyValidVoidedSaleAuditFilters(filters);
  applyVoidedSaleAccessFilter(filters, params, user);
  const where = "WHERE " + filters.join(" AND ");
  const [stores] = await pool.execute(
    `SELECT DISTINCT store_id AS id, store_name AS name
     FROM pos_void_sale_audit_logs
     ${where}
       AND store_id IS NOT NULL
     ORDER BY store_name`,
    params
  );
  const [cashiers] = await pool.execute(
    `SELECT DISTINCT cashier_id AS id, cashier_name AS name
     FROM pos_void_sale_audit_logs
     ${where}
       AND cashier_id IS NOT NULL
     ORDER BY cashier_name`,
    params
  );
  const [authorizers] = await pool.execute(
    `SELECT DISTINCT authorized_by AS id, authorized_by_name AS name
     FROM pos_void_sale_audit_logs
     ${where}
       AND authorized_by IS NOT NULL
     ORDER BY authorized_by_name`,
    params
  );

  return {
    stores: optionRows(stores),
    cashiers: optionRows(cashiers),
    authorizers: optionRows(authorizers),
    items: []
  };
}

async function listFilterOptions(actionType, user) {
  const filters = [
    "pos_authorization_audit_logs.action_type = ?",
    "pos_authorization_audit_logs.authorization_status = 'approved'"
  ];
  const params = [actionType];
  applyAccessFilter(filters, params, user);
  const where = "WHERE " + filters.join(" AND ");
  const [stores] = await pool.execute(
    `SELECT DISTINCT store_id AS id, store_name AS name
     FROM pos_authorization_audit_logs
     ${where}
       AND store_id IS NOT NULL
     ORDER BY store_name`,
    params
  );
  const [cashiers] = await pool.execute(
    `SELECT DISTINCT requested_by AS id, requested_by_name AS name
     FROM pos_authorization_audit_logs
     ${where}
       AND requested_by IS NOT NULL
     ORDER BY requested_by_name`,
    params
  );
  const [authorizers] = await pool.execute(
    `SELECT DISTINCT approved_by AS id, approved_by_name AS name
     FROM pos_authorization_audit_logs
     ${where}
       AND approved_by IS NOT NULL
     ORDER BY approved_by_name`,
    params
  );
  const [items] = actionType === "Void Item"
    ? await pool.execute(
      `SELECT DISTINCT ${ITEM_NAME_EXPR} AS name
       FROM pos_authorization_audit_logs
       ${where}
         AND ${ITEM_NAME_EXPR} <> ''
       ORDER BY name`,
      params
    )
    : [[]];

  return {
    stores: optionRows(stores),
    cashiers: optionRows(cashiers),
    authorizers: optionRows(authorizers),
    items: (items || []).map(function (row) {
      return { name: row.name };
    }).filter(function (row) {
      return clean(row.name);
    })
  };
}

function mapVoidedItemRow(row) {
  const detail = parseDetail(row.detail_json);
  const quantity = numberFrom(detail.quantityVoided ?? detail.quantity_voided);
  const unitPrice = numberFrom(detail.unitPrice ?? detail.unit_price);
  const total = numberFrom(detail.totalAmountVoided ?? detail.total_amount_voided) || roundMoney(quantity * unitPrice);
  return {
    id: row.id,
    dateTime: row.created_at,
    transactionNumber: clean(row.transaction_reference || detail.transactionId || detail.transaction_id),
    branchId: row.store_id || detail.branchId || null,
    branch: clean(row.store_name || detail.branch),
    itemName: clean(detail.itemName || detail.item_name),
    category: clean(detail.category || detail.itemCategory || detail.item_category),
    quantityVoided: quantity,
    unitPrice,
    totalAmountVoided: total,
    cashierName: clean(row.requested_by_name || detail.cashierName),
    authorizedBy: clean(row.approved_by_name),
    authorizedRole: clean(row.approved_role),
    voidReason: clean(row.reason || detail.voidReason || detail.void_reason),
    authorizationStatus: titleStatus(row.authorization_status),
    detail
  };
}

function mapVoidedItemAuditRow(row) {
  const detail = parseDetail(row.detail_json);
  const productName = clean(row.product_name || row.current_product_name || detail.itemName || detail.productName);
  const category = clean(row.category || row.current_category || detail.category || detail.itemCategory);
  return {
    id: row.id,
    voidId: formatVoidId(row.void_number),
    authorizationId: row.authorization_log_id,
    dateTime: row.created_at,
    transactionNumber: businessTransactionNumber(row.transaction_reference, detail),
    receiptNumber: normalizeReceiptNumber(row.receipt_number || row.resolved_receipt_number || detail.receiptNumber || detail.receipt_number) || "Not issued",
    branchId: row.store_id || detail.branchId || null,
    branch: clean(row.store_name || detail.branch),
    productName,
    itemName: productName,
    category,
    quantityVoided: numberFrom(row.quantity_voided),
    unitPrice: numberFrom(row.unit_price),
    totalAmountVoided: numberFrom(row.total_amount_voided),
    cashierName: clean(row.cashier_name || detail.cashierName),
    authorizedBy: clean(row.authorized_by_name),
    authorizedRole: clean(row.authorized_role),
    voidReason: clean(row.void_reason || detail.voidReason || detail.void_reason),
    inventoryRestored: Boolean(row.inventory_restored),
    authorizationStatus: "Approved",
    detail
  };
}

function mapVoidedSaleRow(row) {
  const detail = parseDetail(row.detail_json);
  return {
    id: row.id,
    dateTime: row.created_at,
    transactionNumber: clean(row.transaction_reference || detail.transactionId || detail.transaction_id),
    branchId: row.store_id || detail.branchId || null,
    branch: clean(row.store_name || detail.branch),
    totalSaleAmount: numberFrom(detail.totalSaleAmount ?? detail.total_sale_amount ?? detail.total),
    cashierName: clean(row.requested_by_name || detail.cashierName),
    authorizedBy: clean(row.approved_by_name),
    authorizedRole: clean(row.approved_role),
    voidReason: clean(row.reason || detail.voidReason || detail.void_reason),
    authorizationStatus: titleStatus(row.authorization_status),
    detail
  };
}

function mapVoidedSaleAuditRow(row) {
  const detail = parseDetail(row.detail_json);
  const transactionId = row.transaction_id || row.resolved_transaction_id || detail.transactionDatabaseId || detail.transaction_database_id || null;
  const transactionNumber = businessTransactionNumber(row.transaction_reference, detail) || (transactionId ? String(transactionId) : "");
  const discountAmount = numberFrom(row.discount_amount) || numberFrom(row.resolved_discount_amount) || numberFrom(detail.discountAmount ?? detail.discount_amount ?? detail.discount);
  const taxAmount = numberFrom(row.tax_amount) || numberFrom(detail.taxAmount ?? detail.tax_amount ?? detail.tax);
  const finalAmount = numberFrom(row.final_amount) || numberFrom(row.resolved_original_total) || numberFrom(detail.finalAmount ?? detail.final_amount ?? detail.totalSaleAmount ?? detail.total_sale_amount ?? detail.total);
  const originalTotal = numberFrom(row.original_total) || numberFrom(detail.originalTotal ?? detail.original_total ?? detail.subtotal ?? detail.subtotalAmount ?? detail.subtotal_amount) || roundMoney(finalAmount + discountAmount);
  return {
    id: row.id,
    voidId: formatVoidId(row.void_number),
    authorizationId: row.authorization_log_id,
    dateTime: row.created_at,
    transactionId,
    transactionNumber,
    receiptNumber: normalizeReceiptNumber(row.receipt_number || row.resolved_receipt_number || detail.receiptNumber || detail.receipt_number) || "Not issued",
    branchId: row.store_id || row.resolved_store_id || detail.branchId || null,
    branch: clean(row.store_name || row.resolved_store_name || detail.branch),
    originalTotal,
    discountAmount,
    taxAmount,
    finalAmount,
    totalSaleAmount: originalTotal,
    cashierName: clean(row.cashier_name || row.resolved_cashier_name || detail.cashierName),
    authorizedBy: clean(row.authorized_by_name),
    authorizedRole: clean(row.authorized_role),
    voidReason: clean(row.void_reason || detail.voidReason || detail.void_reason),
    authorizationStatus: "Approved",
    detail
  };
}

async function hydrateVoidedSaleRows(rows) {
  const references = Array.from(new Set((rows || []).map(function (row) {
    return clean(row.transactionNumber);
  }).filter(function (reference) {
    return reference && !reference.startsWith("sakamotoCashierDraft:");
  })));
  if (!references.length) return rows;

  const placeholders = references.map(function () { return "?"; }).join(",");
  const [transactions] = await pool.execute(
    `SELECT id, reference_number, store_id, store_name, cashier_id, cashier_name, discount_amount, total_amount
     FROM cashier_transactions
     WHERE reference_number IN (${placeholders})`,
    references
  );
  const transactionByReference = new Map(transactions.map(function (transaction) {
    return [String(transaction.reference_number), transaction];
  }));
  const transactionIds = transactions.map(function (transaction) {
    return Number(transaction.id);
  }).filter(Boolean);
  const itemsByTransactionId = new Map();
  if (transactionIds.length) {
    const itemPlaceholders = transactionIds.map(function () { return "?"; }).join(",");
    const [items] = await pool.execute(
      `SELECT transaction_id, item_name, category, quantity, unit_price
       FROM cashier_transaction_items
       WHERE transaction_id IN (${itemPlaceholders})
       ORDER BY id`,
      transactionIds
    );
    items.forEach(function (item) {
      const list = itemsByTransactionId.get(Number(item.transaction_id)) || [];
      list.push({
        name: item.item_name || "",
        category: item.category || "",
        quantity: numberFrom(item.quantity),
        unitPrice: numberFrom(item.unit_price),
        lineTotal: roundMoney(numberFrom(item.quantity) * numberFrom(item.unit_price))
      });
      itemsByTransactionId.set(Number(item.transaction_id), list);
    });
  }

  return rows.map(function (row) {
    const transaction = transactionByReference.get(String(row.transactionNumber));
    if (!transaction) return row;
    const items = itemsByTransactionId.get(Number(transaction.id)) || [];
    const detail = Object.assign({}, row.detail || {});
    if (!Array.isArray(detail.items) || !detail.items.length) detail.items = items;
    return Object.assign({}, row, {
      branchId: row.branchId || transaction.store_id || null,
      branch: row.branch || transaction.store_name || "",
      finalAmount: row.finalAmount || numberFrom(transaction.total_amount),
      totalSaleAmount: row.totalSaleAmount || row.originalTotal || roundMoney(numberFrom(transaction.total_amount) + numberFrom(transaction.discount_amount)),
      cashierName: row.cashierName || transaction.cashier_name || "",
      detail
    });
  });
}

function normalizePagination(query) {
  const page = Math.max(1, positiveInt(query.page) || 1);
  const pageSize = Math.min(100, Math.max(10, positiveInt(query.pageSize || query.page_size || query.limit) || 25));
  return {
    page,
    pageSize,
    offset: (page - 1) * pageSize
  };
}

function voidedItemOrderBy(query) {
  const sortBy = clean(query.sortBy || query.sort || "dateTime");
  const direction = clean(query.sortDir || query.direction || query.order).toLowerCase() === "asc" ? "ASC" : "DESC";
  const fields = {
    dateTime: "pos_void_item_audit_logs.created_at",
    voidId: "pos_void_item_audit_logs.void_number",
    transactionNumber: "pos_void_item_audit_logs.transaction_reference",
    receiptNumber: "COALESCE(pos_void_item_audit_logs.receipt_number, cashier_transactions.reference_number)",
    branch: "pos_void_item_audit_logs.store_name",
    productSku: "pos_void_item_audit_logs.product_sku",
    productName: "COALESCE(pos_void_item_audit_logs.product_name, products.name)",
    itemName: "COALESCE(pos_void_item_audit_logs.product_name, products.name)",
    category: "COALESCE(pos_void_item_audit_logs.category, products.category)",
    quantityVoided: "pos_void_item_audit_logs.quantity_voided",
    unitPrice: "pos_void_item_audit_logs.unit_price",
    totalAmountVoided: "pos_void_item_audit_logs.total_amount_voided",
    cashierName: "pos_void_item_audit_logs.cashier_name",
    authorizedBy: "pos_void_item_audit_logs.authorized_by_name",
    voidReason: "pos_void_item_audit_logs.void_reason"
  };
  const field = fields[sortBy] || fields.dateTime;
  return "ORDER BY " + field + " " + direction + ", pos_void_item_audit_logs.id DESC";
}

function voidedSaleOrderBy(query) {
  const sortBy = clean(query.sortBy || query.sort || "dateTime");
  const direction = clean(query.sortDir || query.direction || query.order).toLowerCase() === "asc" ? "ASC" : "DESC";
  const fields = {
    dateTime: "pos_void_sale_audit_logs.created_at",
    voidId: "pos_void_sale_audit_logs.void_number",
    transactionId: "pos_void_sale_audit_logs.transaction_id",
    transactionNumber: "pos_void_sale_audit_logs.transaction_reference",
    receiptNumber: "COALESCE(pos_void_sale_audit_logs.receipt_number, cashier_transactions.reference_number)",
    branch: "pos_void_sale_audit_logs.store_name",
    originalTotal: "pos_void_sale_audit_logs.original_total",
    discountAmount: "pos_void_sale_audit_logs.discount_amount",
    taxAmount: "pos_void_sale_audit_logs.tax_amount",
    finalAmount: "pos_void_sale_audit_logs.final_amount",
    totalSaleAmount: "pos_void_sale_audit_logs.original_total",
    cashierName: "pos_void_sale_audit_logs.cashier_name",
    authorizedBy: "pos_void_sale_audit_logs.authorized_by_name",
    voidReason: "pos_void_sale_audit_logs.void_reason"
  };
  const field = fields[sortBy] || fields.dateTime;
  return "ORDER BY " + field + " " + direction + ", pos_void_sale_audit_logs.id DESC";
}

function optionRows(rows) {
  return (rows || []).map(function (row) {
    return { id: row.id, name: clean(row.name) };
  }).filter(function (row) {
    return row.id && row.name;
  });
}

function parseDetail(value) {
  if (!value) return {};
  if (typeof value === "object" && !Buffer.isBuffer(value)) return value;
  try {
    return JSON.parse(Buffer.isBuffer(value) ? value.toString("utf8") : String(value));
  } catch (error) {
    return {};
  }
}

function positiveInt(value) {
  const number = Number(value || 0);
  return Number.isInteger(number) && number > 0 ? number : 0;
}

function numberFrom(value) {
  const number = Number(value || 0);
  return Number.isFinite(number) ? number : 0;
}

function roundMoney(value) {
  return Math.round(numberFrom(value) * 100) / 100;
}

function formatVoidId(value) {
  const number = Number(value || 0);
  if (!Number.isInteger(number) || number <= 0) return "";
  return "VI-" + String(number).padStart(6, "0");
}

function businessTransactionNumber(reference, detail) {
  const raw = clean(reference || detail?.transactionNumber || detail?.transaction_number || detail?.transactionId || detail?.transaction_id);
  if (!raw || isInternalVoidReference(raw)) {
    return clean(detail?.officialTransactionNumber || detail?.official_transaction_number || detail?.receiptNumber || detail?.receipt_number);
  }
  return raw;
}

function isInternalVoidReference(value) {
  const text = clean(value);
  return text.startsWith("VOID-ITEM-") || text.startsWith("VOID-SALE-") || text.startsWith("sakamotoCashierDraft:");
}

function clean(value) {
  return String(value ?? "").trim();
}

function titleStatus(value) {
  const text = clean(value).toLowerCase();
  if (text === "approved") return "Approved";
  if (text === "denied") return "Denied";
  return text;
}

function emptyReport(query) {
  const pagination = normalizePagination(query || {});
  return {
    rows: [],
    pagination: {
      page: pagination.page,
      pageSize: pagination.pageSize,
      total: 0,
      totalPages: 1
    },
    filters: { stores: [], cashiers: [], authorizers: [], items: [] }
  };
}

function emptyVoidedItemsAnalytics() {
  return {
    summary: {
      totalVoidedItems: 0,
      totalVoidTransactions: 0,
      mostVoidedItem: null,
      cashierWithMostVoids: null
    },
    cashierRankings: [],
    approverRankings: []
  };
}

function userLogContext(user) {
  return {
    userId: user && user.id || null,
    role: user && user.role || null,
    accessibleStoreIds: accessibleStoreIds(user || {})
  };
}

function sanitizedQuery(query) {
  const source = query || {};
  return {
    startDate: clean(source.startDate || source.start_date || source.dateFrom || source.date_from),
    endDate: clean(source.endDate || source.end_date || source.dateTo || source.date_to),
    storeId: clean(source.storeId || source.store_id || source.branchId || source.branch_id),
    cashierId: clean(source.cashierId || source.cashier_id || source.employeeId || source.employee_id),
    authorizedById: clean(source.authorizedById || source.authorized_by_id || source.approvedBy || source.approved_by),
    search: clean(source.search),
    page: clean(source.page),
    pageSize: clean(source.pageSize || source.page_size || source.limit)
  };
}

function auditLog(event, detail) {
  try {
    console.info("[void-audit] " + event, JSON.stringify(detail || {}));
  } catch (error) {
    console.info("[void-audit] " + event);
  }
}

module.exports = {
  getVoidedItemsAnalytics,
  listVoidedItemsReport,
  listVoidedSalesReport
};
