const pool = require("../config/database");
const { ensureCashierTransactionTables } = require("./databaseSchemaService");
const { ensureCustomerLoyaltyTables } = require("./customerLoyaltyService");
const { getReceiptDetail } = require("./receiptReportService");
const { getStoreConfiguration, receiptRetentionMonths } = require("./storeConfigurationService");
const { cashierReceiptConfiguration } = require("./productService");
const { httpError } = require("../utils/httpError");

function customerIdFrom(user) {
  const userId = Number(user && user.id || 0);
  if (!Number.isInteger(userId) || userId <= 0) {
    throw httpError(401, "Authentication is required.");
  }
  return userId;
}

function receiptFilters(userId) {
  return {
    sql: `(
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
    )`,
    params: [userId, userId, userId]
  };
}

async function listCustomerReceipts(user, query) {
  const userId = customerIdFrom(user);
  await ensureCashierTransactionTables();
  await ensureCustomerLoyaltyTables();

  const source = query || {};
  const requestedLimit = Number(source.limit || 10);
  const limit = Number.isInteger(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 100) : 10;
  const requestedPage = Number(source.page || 1);
  const page = Number.isInteger(requestedPage) ? Math.max(requestedPage, 1) : 1;
  const search = String(source.search || "").trim().slice(0, 100);
  const settingsResult = await getStoreConfiguration("settings", null);
  const retentionMonths = receiptRetentionMonths(settingsResult && settingsResult.settings);
  const customerFilter = receiptFilters(userId);
  const filters = [
    customerFilter.sql,
    "cashier_transactions.status IN ('Completed', 'Paid', 'Partially Refunded', 'Refunded')",
    "DATE_ADD(cashier_transactions.created_at, INTERVAL ? MONTH) > CURRENT_TIMESTAMP"
  ];
  const params = customerFilter.params.concat([retentionMonths]);

  if (search) {
    filters.push(`(
      cashier_transactions.reference_number LIKE ?
      OR COALESCE(NULLIF(cashier_transactions.store_name, ''), stores.name, '') LIKE ?
      OR cashier_transactions.status LIKE ?
    )`);
    const searchTerm = "%" + search + "%";
    params.push(searchTerm, searchTerm, searchTerm);
  }

  const where = "WHERE " + filters.join(" AND ");
  const joins = `FROM cashier_transactions
    LEFT JOIN stores ON stores.id = cashier_transactions.store_id`;
  const [countRows] = await pool.execute(
    `SELECT COUNT(*) AS total ${joins} ${where}`,
    params
  );
  const total = Number(countRows[0] && countRows[0].total || 0);
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const currentPage = Math.min(page, totalPages);
  const offset = (currentPage - 1) * limit;
  const [rows] = await pool.execute(
    `SELECT cashier_transactions.id,
            cashier_transactions.reference_number,
            cashier_transactions.store_id,
            COALESCE(NULLIF(cashier_transactions.store_name, ''), stores.name, '') AS branch_name,
            cashier_transactions.total_amount,
            cashier_transactions.status,
            cashier_transactions.created_at,
            DATE_ADD(cashier_transactions.created_at, INTERVAL ? MONTH) AS expires_at
     ${joins}
     ${where}
     ORDER BY cashier_transactions.created_at DESC, cashier_transactions.id DESC
     LIMIT ? OFFSET ?`,
    [retentionMonths].concat(params, [limit, offset])
  );

  return {
    receipts: rows.map(function (row) {
      return {
        id: Number(row.id),
        receiptNumber: row.reference_number || "",
        receipt_number: row.reference_number || "",
        branch: row.branch_name || "",
        branchId: row.store_id === null ? null : Number(row.store_id),
        branch_id: row.store_id === null ? null : Number(row.store_id),
        totalAmount: Number(row.total_amount || 0),
        total_amount: Number(row.total_amount || 0),
        status: row.status || "",
        dateTime: row.created_at,
        date_time: row.created_at,
        expiresAt: row.expires_at,
        expires_at: row.expires_at
      };
    }),
    retentionMonths,
    pagination: {
      page: currentPage,
      limit,
      total,
      totalPages
    }
  };
}

async function getCustomerReceiptDetail(user, identifier) {
  const userId = customerIdFrom(user);
  const receiptIdentifier = String(identifier || "").trim();
  if (!receiptIdentifier) throw httpError(404, "Receipt was not found.");

  const result = await getReceiptDetail(receiptIdentifier, { id: userId, role: "customer" });
  const receipt = Object.assign({}, result.receipt);
  const receiptConfiguration = await cashierReceiptConfiguration(
    receipt.storeId || receipt.store_id || receipt.branchId || receipt.branch_id
  );
  [
    "customerId", "customer_id", "customerName", "customer_name",
    "customerCode", "customer_code", "customerEmail", "customer_email",
    "customerPhone", "customer_phone", "hasLoyaltyCustomer", "has_loyalty_customer",
    "loyaltyMemberStatus", "loyalty_member_status", "reprints"
  ].forEach(function (key) {
    delete receipt[key];
  });
  return { receipt, receiptConfiguration };
}

module.exports = {
  getCustomerReceiptDetail,
  listCustomerReceipts
};