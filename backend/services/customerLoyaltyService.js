
const crypto = require("crypto");
const qrFactory = require("qrcode-generator");
const pool = require("../config/database");
const {
  ensureCashierTransactionTables,
  ensureEmployeeTables,
  ensurePersistentSchemaInitialization,
  ensureRedeemItemsTable
} = require("./databaseSchemaService");
const {
  calculateExpiredLoyaltyPointAllocations,
  calculateLoyaltyPointsForPurchase,
  getLoyaltyConfiguration,
  loyaltyExpirationDays,
  loyaltyExpirationSql
} = require("./loyaltyConfigurationService");
const { httpError } = require("../utils/httpError");
const { nullableText } = require("../utils/dataHelpers");
const { accessibleStoreIds, isRestrictedUser, noStoreAccess } = require("../utils/storeAccess");
const { assertActiveBranch } = require("../utils/branchStatus");
const { notifyLoyaltyPointsAdjusted, notifyLoyaltyRewardRedeemed, queueNotification } = require("./notificationService");

const QR_PREFIX = "SAKAMOTO_CUSTOMER:";
const REWARD_CLAIM_PREFIX = "SAKAMOTO_REWARD_CLAIM:";
const LOYALTY_REWARD_PREFIX = "LOYALTY_REWARD:";
const REWARD_QR_EXPIRATION_MINUTES = 20;
const REWARD_CLAIM_STATUS_LABELS = {
  pending_claim: "Pending Claim",
  claimed: "Claimed",
  cancelled: "Cancelled",
  expired: "Expired"
};

function serverTimePayload() {
  const serverTime = new Date().toISOString();
  return {
    serverTime,
    server_time: serverTime
  };
}

let customerLoyaltyTablesPromise = null;

function ensureCustomerLoyaltyTables() {
  if (!customerLoyaltyTablesPromise) {
    customerLoyaltyTablesPromise = ensurePersistentSchemaInitialization(
      "customer-loyalty-schema-2026-12-14-expiration-v1",
      "sakamoto:customer-loyalty-init",
      initializeCustomerLoyaltyTables
    ).catch(function (error) {
      customerLoyaltyTablesPromise = null;
      throw error;
    });
  }
  return customerLoyaltyTablesPromise;
}

async function initializeCustomerLoyaltyTables() {
  await ensureEmployeeTables();
  await ensureRedeemItemsTable();
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS customer_loyalty_accounts_live (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      user_id INT UNSIGNED NOT NULL UNIQUE,
      customer_code VARCHAR(64) NOT NULL UNIQUE,
      qr_payload VARCHAR(255) NOT NULL UNIQUE,
      qr_svg LONGTEXT NOT NULL,
      points_balance INT UNSIGNED NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_customer_loyalty_code (customer_code),
      CONSTRAINT fk_customer_loyalty_live_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`
  );
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS customer_loyalty_ledger_live (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      customer_account_id INT UNSIGNED NOT NULL,
      user_id INT UNSIGNED NOT NULL,
      store_id INT UNSIGNED DEFAULT NULL,
      store_name VARCHAR(180) DEFAULT NULL,
      cashier_id INT UNSIGNED DEFAULT NULL,
      cashier_name VARCHAR(150) DEFAULT NULL,
      action ENUM('earned', 'redeemed', 'expired', 'bonus', 'adjusted') NOT NULL,
      points_delta INT NOT NULL,
      expires_at DATETIME DEFAULT NULL,
      balance_after INT UNSIGNED NOT NULL,
      reference_type VARCHAR(60) DEFAULT NULL,
      reference_id VARCHAR(120) DEFAULT NULL,
      idempotency_key VARCHAR(190) DEFAULT NULL,
      note VARCHAR(255) DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_customer_loyalty_ledger_live_user (user_id),
      INDEX idx_customer_loyalty_ledger_live_store (store_id),
      INDEX idx_customer_loyalty_ledger_live_cashier (cashier_id),
      INDEX idx_customer_loyalty_ledger_live_account (customer_account_id),
      INDEX idx_customer_loyalty_ledger_live_created (created_at),
      UNIQUE KEY idx_customer_loyalty_idempotency (idempotency_key),
      CONSTRAINT fk_customer_loyalty_ledger_live_account FOREIGN KEY (customer_account_id) REFERENCES customer_loyalty_accounts_live(id) ON DELETE CASCADE,
      CONSTRAINT fk_customer_loyalty_ledger_live_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_customer_loyalty_ledger_live_store FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL
    )`
  );
  await ensureCustomerLedgerExpiration();
  await ensureCustomerLedgerActionEnum();
  await ensureCustomerLedgerIdempotency();
  await ensureCustomerLedgerBranchColumns();
  await ensureCustomerLedgerCashierColumns();
  await ensureLoyaltyAdjustmentAuditTable();
  await ensureCustomerRewardClaimsTable();
}

async function createCustomerLoyaltyAccount(connection, userId) {
  const account = await getCustomerLoyaltyAccountByUser(connection, userId);
  if (account) return account;

  const customerCode = await uniqueCustomerCode(connection);
  const qrPayload = QR_PREFIX + customerCode;
  const qrSvg = qrSvgFor(qrPayload);
  const [result] = await connection.execute(
    `INSERT INTO customer_loyalty_accounts_live
     (user_id, customer_code, qr_payload, qr_svg, points_balance)
     VALUES (?, ?, ?, ?, 0)`,
    [userId, customerCode, qrPayload, qrSvg]
  );
  return {
    id: result.insertId,
    userId,
    customerCode,
    qrPayload,
    qrSvg,
    pointsBalance: 0
  };
}

async function getCustomerDashboard(user) {
  await ensureCustomerLoyaltyTables();
  const userId = userIdFrom(user);
  if (!userId) throw httpError(401, "Authentication is required.");
  const loyaltyConfig = await getLoyaltyConfiguration();

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    let account = await getCustomerLoyaltyAccountByUser(connection, userId);
    if (!account) {
      account = await createCustomerLoyaltyAccount(connection, userId);
    }
    await expireCustomerPointsInTransaction(connection, account.id, loyaltyConfig);
    await expirePendingRewardClaimsInTransaction(connection, { accountId: account.id });
    await connection.commit();
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }

  const [customerRows] = await pool.execute(
    `SELECT users.id, users.full_name, users.email, users.phone,
            customer_loyalty_accounts_live.id AS loyalty_id,
            customer_loyalty_accounts_live.customer_code,
            customer_loyalty_accounts_live.qr_payload,
            customer_loyalty_accounts_live.qr_svg,
            customer_loyalty_accounts_live.points_balance
     FROM users
     JOIN roles ON roles.id = users.role_id
     JOIN customer_loyalty_accounts_live ON customer_loyalty_accounts_live.user_id = users.id
     WHERE users.id = ? AND users.is_active = 1 AND users.is_activated = 1 AND roles.name = 'customer'
     LIMIT 1`,
    [userId]
  );
  const customer = customerRows[0];
  if (!customer) throw httpError(404, "Customer account was not found.");

  const rewards = loyaltyConfig.loyaltyEnabled && loyaltyConfig.redemptionEnabled
    ? await listCustomerRewards(Number(customer.points_balance || 0), {
        customerAccountId: Number(customer.loyalty_id)
      })
    : [];
  const rewardClaims = await listCustomerRewardClaims(Number(customer.loyalty_id), { activeOnly: true });
  const recentActivity = await listCustomerLedgerTransactions(Number(customer.loyalty_id), { limit: 5, order: "desc" });
  return {
    customer: {
      id: Number(customer.id),
      customerId: customer.customer_code,
      customer_id: customer.customer_code,
      fullName: customer.full_name || "",
      full_name: customer.full_name || "",
      email: customer.email || "",
      mobile: customer.phone || "",
      phone: customer.phone || ""
    },
    loyalty: {
      id: Number(customer.loyalty_id),
      customerId: customer.customer_code,
      customer_id: customer.customer_code,
      qrPayload: customer.qr_payload,
      qr_payload: customer.qr_payload,
      qrSvg: customer.qr_svg,
      qr_svg: customer.qr_svg,
      pointsBalance: Number(customer.points_balance || 0),
      points_balance: Number(customer.points_balance || 0)
    },
    rewards,
    rewardClaims,
    reward_claims: rewardClaims,
    recentActivity,
    recent_activity: recentActivity
  };
}

async function redeemCustomerReward(user, rewardId, options) {
  await ensureCustomerLoyaltyTables();
  const userId = userIdFrom(user);
  const redeemItemId = Number(rewardId || 0);
  if (!userId) throw httpError(401, "Authentication is required.");
  if (!Number.isInteger(redeemItemId) || redeemItemId <= 0) throw httpError(400, "Valid reward id is required.");
  const loyaltyConfig = await getLoyaltyConfiguration();
  if (!loyaltyConfig.loyaltyEnabled || !loyaltyConfig.redemptionEnabled) {
    throw httpError(400, "Point redemption is currently disabled.");
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [accountRows] = await connection.execute(
      `SELECT id, user_id, points_balance
       FROM customer_loyalty_accounts_live
       WHERE user_id = ?
       FOR UPDATE`,
      [userId]
    );
    const account = accountRows[0];
    if (!account) throw httpError(404, "Customer loyalty account was not found.");
    const expiration = await expireCustomerPointsInTransaction(connection, account.id, loyaltyConfig);
    const rewardExpiration = await expirePendingRewardClaimsInTransaction(connection, { accountId: account.id });
    const restoredPoints = (rewardExpiration.expiredClaims || []).reduce(function (sum, claim) {
      return sum + Number(claim.pointsRestored || claim.points_restored || 0);
    }, 0);
    account.points_balance = expiration.pointsBalance + restoredPoints;

    const [rewardRows] = await connection.execute(
      `SELECT id, item_name, product_id, item_code, barcode, image_url, required_points, stock_limit, store_id, store_name, is_available, is_active
       FROM redeem_items
       WHERE id = ?
       FOR UPDATE`,
      [redeemItemId]
    );
    const reward = rewardRows[0];
    if (!reward || !Number(reward.is_active) || !Number(reward.is_available)) {
      throw httpError(404, "Reward is not available.");
    }
    const requiredPoints = Number(reward.required_points || 0);
    if (requiredPoints <= 0) throw httpError(400, "Reward is not available for redemption.");
    const [pendingClaimRows] = await connection.execute(
      `SELECT id, customer_account_id, user_id, redeem_item_id, reward_name, reward_image_url, points_used, balance_after,
              redemption_code, qr_token, qr_payload, qr_svg, status, ledger_id, transaction_id,
              claimed_by_user_id, claimed_by_name, claimed_store_id, claimed_store_name,
              claimed_at, cancelled_at, expires_at, created_at, updated_at
       FROM customer_reward_claims_live
       WHERE customer_account_id = ?
         AND redeem_item_id = ?
         AND status = 'pending_claim'
       ORDER BY created_at DESC, id DESC
       LIMIT 1
       FOR UPDATE`,
      [account.id, reward.id]
    );
    if (pendingClaimRows[0]) {
      const rewardClaim = formatRewardClaimRow(pendingClaimRows[0]);
      await connection.commit();
      return Object.assign({
        message: "Reward QR Code is already pending cashier validation.",
        existingClaim: true,
        existing_claim: true,
        redeemedItem: redeemItemSummary(reward),
        redeemed_item: redeemItemSummary(reward),
        rewardClaim,
        reward_claim: rewardClaim,
        pointsUsed: rewardClaim.pointsUsed,
        points_used: rewardClaim.points_used,
        previousPoints: Number(account.points_balance || 0),
        previous_points: Number(account.points_balance || 0),
        remainingPoints: Number(account.points_balance || 0),
        remaining_points: Number(account.points_balance || 0),
        pointsBalance: Number(account.points_balance || 0),
        points_balance: Number(account.points_balance || 0),
        redemptionCode: rewardClaim.redemptionCode,
        redemption_code: rewardClaim.redemption_code,
        qrToken: rewardClaim.qrToken,
        qr_token: rewardClaim.qr_token,
        redemptionPayload: rewardClaim.qrPayload,
        redemption_payload: rewardClaim.qr_payload,
        redemptionQrSvg: rewardClaim.qrSvg,
        redemption_qr_svg: rewardClaim.qr_svg,
        expiresAt: rewardClaim.expiresAt,
        expires_at: rewardClaim.expires_at,
        createdAt: rewardClaim.createdAt,
        created_at: rewardClaim.created_at,
        referenceId: rewardClaim.redemptionCode,
        reference_id: rewardClaim.redemption_code
      }, serverTimePayload());
    }
    if (Number(account.points_balance || 0) < requiredPoints) {
      throw httpError(400, "You do not have enough points to redeem this reward.");
    }
    const previousPoints = Number(account.points_balance || 0);
    const branch = await resolveLedgerBranch(connection, options, null);
    const nextBalance = previousPoints - requiredPoints;
    const redemptionCode = await uniqueRedemptionCode(connection);
    const qrToken = crypto.randomBytes(32).toString("hex");
    const redemptionPayload = LOYALTY_REWARD_PREFIX + redemptionCode;
    const redemptionQrSvg = qrSvgFor(redemptionPayload);
    logRewardQrTrace("redemption.create.payload", {
      customerId: account.id,
      customerUserId: userId,
      rewardId: reward.id,
      redemptionCode,
      qrToken,
      qrPayload: redemptionPayload,
      encodedQrContent: redemptionPayload
    });
    await connection.execute(
      "UPDATE customer_loyalty_accounts_live SET points_balance = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
      [nextBalance, account.id]
    );
    const [claimResult] = await connection.execute(
      `INSERT INTO customer_reward_claims_live
       (customer_account_id, user_id, redeem_item_id, reward_product_id, reward_barcode, reward_item_code, reward_store_id,
        reward_name, reward_image_url, points_used, balance_after, redemption_code, qr_token, qr_payload, qr_svg, status, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_claim', DATE_ADD(CURRENT_TIMESTAMP, INTERVAL ${REWARD_QR_EXPIRATION_MINUTES} MINUTE))`,
      [
        account.id,
        userId,
        reward.id,
        nullablePositiveId(reward.product_id),
        nullableText(reward.barcode),
        nullableText(reward.item_code),
        nullablePositiveId(reward.store_id),
        reward.item_name || "",
        reward.image_url || null,
        requiredPoints,
        nextBalance,
        redemptionCode,
        qrToken,
        redemptionPayload,
        redemptionQrSvg
      ]
    );
    const [ledgerResult] = await connection.execute(
      `INSERT INTO customer_loyalty_ledger_live
       (customer_account_id, user_id, store_id, store_name, cashier_id, cashier_name, action, points_delta, balance_after, reference_type, reference_id, idempotency_key, note)
       VALUES (?, ?, ?, ?, ?, ?, 'redeemed', ?, ?, 'reward_claim', ?, ?, ?)`,
      [account.id, userId, branch.storeId, branch.storeName, branch.cashierId, branch.cashierName, -requiredPoints, nextBalance, redemptionCode, null, reward.item_name]
    );
    await connection.execute(
      "UPDATE customer_reward_claims_live SET ledger_id = ? WHERE id = ?",
      [ledgerResult.insertId || null, claimResult.insertId]
    );
    const [claimRows] = await connection.execute(
      `SELECT id, customer_account_id, user_id, redeem_item_id, reward_name, reward_image_url, points_used, balance_after,
              redemption_code, qr_token, qr_payload, qr_svg, status, ledger_id, transaction_id,
              claimed_by_user_id, claimed_by_name, claimed_store_id, claimed_store_name,
              claimed_at, cancelled_at, expires_at, created_at, updated_at
       FROM customer_reward_claims_live
       WHERE id = ?
       LIMIT 1`,
      [claimResult.insertId]
    );
    const rewardClaim = formatRewardClaimRow(claimRows[0]);
    logRewardQrTrace("redemption.create.saved", {
      table: "customer_reward_claims_live",
      expectedAlias: "reward_redemptions",
      saved: Boolean(rewardClaim),
      record: rewardClaim ? {
        id: rewardClaim.id,
        customerId: rewardClaim.customerAccountId,
        customer_id: rewardClaim.customer_account_id,
        rewardId: rewardClaim.rewardId,
        reward_id: rewardClaim.reward_id,
        redemptionCode: rewardClaim.redemptionCode,
        redemption_code: rewardClaim.redemption_code,
        qrToken: rewardClaim.qrToken,
        qr_token: rewardClaim.qr_token,
        qrPayload: rewardClaim.qrPayload,
        status: rewardClaim.status
      } : null
    });

    await connection.commit();
    const response = Object.assign({
      message: "Reward redeemed.",
      redeemedItem: redeemItemSummary(reward),
      redeemed_item: redeemItemSummary(reward),
      rewardClaim,
      reward_claim: rewardClaim,
      pointsUsed: requiredPoints,
      points_used: requiredPoints,
      previousPoints,
      previous_points: previousPoints,
      remainingPoints: nextBalance,
      remaining_points: nextBalance,
      pointsBalance: nextBalance,
      points_balance: nextBalance,
      redemptionCode,
      redemption_code: redemptionCode,
      qrToken,
      qr_token: qrToken,
      redemptionPayload,
      redemption_payload: redemptionPayload,
      redemptionQrSvg,
      redemption_qr_svg: redemptionQrSvg,
      expiresAt: rewardClaim.expiresAt,
      expires_at: rewardClaim.expires_at,
      referenceId: redemptionCode,
      reference_id: redemptionCode,
      branchId: branch.storeId,
      branch_id: branch.storeId,
      branchName: branch.storeName || "",
      branch_name: branch.storeName || ""
    }, serverTimePayload());
    queueNotification(function () {
      return notifyLoyaltyRewardRedeemed(response, user);
    });
    return response;
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

async function getCustomerRewardClaimStatus(user, rewardId, options) {
  await ensureCustomerLoyaltyTables();
  const userId = userIdFrom(user);
  const redeemItemId = Number(rewardId || 0);
  if (!userId) throw httpError(401, "Authentication is required.");
  if (!Number.isInteger(redeemItemId) || redeemItemId <= 0) throw httpError(400, "Valid reward id is required.");

  const settings = options || {};
  const requestedCode = String(settings.redemptionCode || settings.redemption_code || "").trim();
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [accountRows] = await connection.execute(
      `SELECT id, user_id, points_balance
       FROM customer_loyalty_accounts_live
       WHERE user_id = ?
       FOR UPDATE`,
      [userId]
    );
    const account = accountRows[0];
    if (!account) throw httpError(404, "Customer loyalty account was not found.");
    const expiration = await expirePendingRewardClaimsInTransaction(connection, { accountId: account.id });

    const values = requestedCode ? [account.id, requestedCode] : [account.id, redeemItemId];
    const claimWhereSql = requestedCode
      ? "customer_account_id = ? AND redemption_code = ?"
      : "customer_account_id = ? AND redeem_item_id = ?";
    const [claimRows] = await connection.execute(
      `SELECT id, customer_account_id, user_id, redeem_item_id, reward_name, reward_image_url, points_used, balance_after,
              redemption_code, qr_token, qr_payload, qr_svg, status, ledger_id, transaction_id,
              claimed_by_user_id, claimed_by_name, claimed_store_id, claimed_store_name,
              claimed_at, cancelled_at, expires_at, created_at, updated_at
       FROM customer_reward_claims_live
       WHERE ${claimWhereSql}
       ORDER BY FIELD(status, 'pending_claim', 'claimed', 'expired', 'cancelled'), created_at DESC, id DESC
       LIMIT 1`,
      values
    );
    await connection.commit();
    const claim = formatRewardClaimRow(claimRows[0]);
    return Object.assign({
      rewardClaim: claim,
      reward_claim: claim,
      hasPendingClaim: Boolean(claim && claim.status === "pending_claim"),
      has_pending_claim: Boolean(claim && claim.status === "pending_claim"),
      expiredCount: expiration.expiredCount,
      expired_count: expiration.expired_count
    }, serverTimePayload());
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

async function getCustomerPointsHistory(user) {
  await ensureCustomerLoyaltyTables();
  const userId = userIdFrom(user);
  if (!userId) throw httpError(401, "Authentication is required.");
  const loyaltyConfig = await getLoyaltyConfiguration();

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    let account = await getCustomerLoyaltyAccountByUser(connection, userId);
    if (!account) {
      account = await createCustomerLoyaltyAccount(connection, userId);
    }
    await expireCustomerPointsInTransaction(connection, account.id, loyaltyConfig);
    await expirePendingRewardClaimsInTransaction(connection, { accountId: account.id });
    await connection.commit();
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }

  const [accountRows] = await pool.execute(
    `SELECT users.id, users.full_name, users.email,
            customer_loyalty_accounts_live.id AS loyalty_id,
            customer_loyalty_accounts_live.customer_code,
            customer_loyalty_accounts_live.points_balance
     FROM users
     JOIN roles ON roles.id = users.role_id
     JOIN customer_loyalty_accounts_live ON customer_loyalty_accounts_live.user_id = users.id
     WHERE users.id = ? AND users.is_active = 1 AND users.is_activated = 1 AND roles.name = 'customer'
     LIMIT 1`,
    [userId]
  );
  const account = accountRows[0];
  if (!account) throw httpError(404, "Customer account was not found.");

  await ensureCashierTransactionTables();
  const transactions = (await listCustomerLedgerTransactions(Number(account.loyalty_id), { order: "desc" }))
    .map(function (transaction) {
      const delta = Number(transaction.pointsDelta || transaction.points_delta || 0);
      if (delta <= 0) return transaction;
      const expiresAt = effectivePointExpirationDate(transaction.createdAt || transaction.created_at, loyaltyConfig);
      return Object.assign({}, transaction, { expiresAt: expiresAt, expires_at: expiresAt });
    });
  const totalEarned = transactions.reduce(function (sum, transaction) {
    const amount = Number(transaction.pointsDelta || transaction.points_delta || 0);
    return amount > 0 ? sum + amount : sum;
  }, 0);

  return {
    customer: {
      id: Number(account.id),
      customerId: account.customer_code,
      customer_id: account.customer_code,
      fullName: account.full_name || "",
      full_name: account.full_name || "",
      email: account.email || ""
    },
    loyalty: {
      id: Number(account.loyalty_id),
      customerId: account.customer_code,
      customer_id: account.customer_code,
      pointsBalance: Number(account.points_balance || 0),
      points_balance: Number(account.points_balance || 0)
    },
    totals: {
      totalEarned,
      total_earned: totalEarned
    },
    expiration: customerPointExpirationSummary(transactions, Number(account.points_balance || 0), loyaltyConfig),
    transactions
  };
}

function customerPointExpirationSummary(transactions, balance, settings, now) {
  const currentTime = now instanceof Date ? now.getTime() : new Date(now || Date.now()).getTime();
  const lots = [];
  (Array.isArray(transactions) ? transactions : []).slice().sort(function (left, right) {
    const leftTime = new Date(left.createdAt || left.created_at || 0).getTime();
    const rightTime = new Date(right.createdAt || right.created_at || 0).getTime();
    return leftTime - rightTime || Number(left.id || 0) - Number(right.id || 0);
  }).forEach(function (transaction) {
    const delta = Math.trunc(Number(transaction.pointsDelta ?? transaction.points_delta ?? 0));
    if (delta > 0) {
      const expiresAt = transaction.expiresAt || transaction.expires_at || null;
      lots.push({
        ledgerId: Number(transaction.id || 0),
        remaining: delta,
        earnedAt: transaction.createdAt || transaction.created_at || null,
        expiresAt: expiresAt ? dateToIso(expiresAt) : null
      });
      return;
    }
    let debit = Math.abs(delta);
    if (String(transaction.action || "").toLowerCase() === "expired" &&
        String(transaction.referenceType || transaction.reference_type || "").toLowerCase() === "expiration") {
      const sourceLot = lots.find((lot) => lot.ledgerId === Number(transaction.referenceId || transaction.reference_id || 0));
      if (sourceLot) {
        const consumed = Math.min(sourceLot.remaining, debit);
        sourceLot.remaining -= consumed;
        debit -= consumed;
      }
    }
    for (let index = 0; index < lots.length && debit > 0; index += 1) {
      const consumed = Math.min(lots[index].remaining, debit);
      lots[index].remaining -= consumed;
      debit -= consumed;
    }
  });

  const activeLots = lots.filter((lot) => lot.remaining > 0);
  const upcomingLots = activeLots.filter((lot) => {
    const expiresAt = lot.expiresAt ? new Date(lot.expiresAt).getTime() : NaN;
    return Number.isFinite(expiresAt) && expiresAt > currentTime;
  }).sort((left, right) => new Date(left.expiresAt).getTime() - new Date(right.expiresAt).getTime());
  const soonLimit = currentTime + 30 * 24 * 60 * 60 * 1000;
  const expiringWithin30Days = upcomingLots.reduce(function (sum, lot) {
    return new Date(lot.expiresAt).getTime() <= soonLimit ? sum + lot.remaining : sum;
  }, 0);
  const nextExpirationAt = upcomingLots.length ? upcomingLots[0].expiresAt : null;
  const nextExpirationPoints = nextExpirationAt
    ? upcomingLots.filter((lot) => lot.expiresAt === nextExpirationAt)
      .reduce((sum, lot) => sum + lot.remaining, 0)
    : 0;
  const nonExpiringPoints = activeLots.reduce(function (sum, lot) {
    return lot.expiresAt ? sum : sum + lot.remaining;
  }, 0);

  return {
    expiringWithin30Days,
    expiring_within_30_days: expiringWithin30Days,
    nextExpirationAt,
    next_expiration_at: nextExpirationAt,
    nextExpirationPoints,
    next_expiration_points: nextExpirationPoints,
    nonExpiringPoints,
    non_expiring_points: nonExpiringPoints,
    balance: Number(balance || 0),
    batches: activeLots.sort(function (left, right) {
      if (!left.expiresAt) return right.expiresAt ? 1 : 0;
      if (!right.expiresAt) return -1;
      return new Date(left.expiresAt).getTime() - new Date(right.expiresAt).getTime();
    }).map(function (lot) {
      return {
        points: lot.remaining,
        earnedAt: lot.earnedAt ? dateToIso(lot.earnedAt) : null,
        expiresAt: lot.expiresAt
      };
    })
  };
}

function effectivePointExpirationDate(earnedAt, settings) {
  const days = loyaltyExpirationDays(settings);
  if (!days || !earnedAt) return null;
  const earnedTime = new Date(earnedAt).getTime();
  if (!Number.isFinite(earnedTime)) return null;
  return new Date(earnedTime + days * 24 * 60 * 60 * 1000).toISOString();
}

async function lookupCustomerByQr(value) {
  await ensureCustomerLoyaltyTables();
  const normalized = normalizeQrLookup(value);
  if (!normalized) throw httpError(400, "Customer QR code is required.");
  const loyaltyConfig = await getLoyaltyConfiguration();
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute(
      `SELECT users.id, users.full_name, users.email, users.phone,
              customer_loyalty_accounts_live.id AS loyalty_id,
              customer_loyalty_accounts_live.customer_code,
              customer_loyalty_accounts_live.qr_payload,
              customer_loyalty_accounts_live.points_balance
       FROM customer_loyalty_accounts_live
       JOIN users ON users.id = customer_loyalty_accounts_live.user_id
       JOIN roles ON roles.id = users.role_id
       WHERE users.is_active = 1
         AND users.is_activated = 1
         AND roles.name = 'customer'
         AND (customer_loyalty_accounts_live.customer_code = ? OR customer_loyalty_accounts_live.qr_payload = ?)
       LIMIT 1
       FOR UPDATE`,
      [normalized.customerCode, normalized.qrPayload]
    );
    const row = rows[0];
    if (!row) {
      // If we have a reward claim token, try to look up the reward and find the customer
      if (normalized.rewardClaimToken) {
        const [rewardRows] = await connection.execute(
          `SELECT id, item_name, product_id, required_points, is_available, is_active, customer_account_id
           FROM redeem_items
           WHERE barcode = ? OR item_code = ? OR qr_payload = ?
           LIMIT 1`,
          [normalized.rewardClaimToken, normalized.rewardClaimToken, normalized.rewardClaimToken]
        );
        if (rewardRows[0]) {
          const reward = rewardRows[0];
          const accountRows = await connection.execute(
            `SELECT id, user_id, points_balance FROM customer_loyalty_accounts_live WHERE id = ?`,
            [reward.customer_account_id]
          );
          if (accountRows[0]) {
            const account = accountRows[0];
            return {
              id: Number(account.user_id),
              loyaltyId: Number(account.id),
              customerId: account.customer_code,
              customer_id: account.customer_code,
              fullName: "",
              email: "",
              mobile: "",
              pointsBalance: account.points_balance,
              points_balance: account.points_balance,
              qrPayload: normalized.qrPayload
            };
          }
        }
        throw httpError(404, "Customer was not found.");
      }
      throw httpError(404, "Customer was not found.");
    }
    const expiration = await expireCustomerPointsInTransaction(connection, row.loyalty_id, loyaltyConfig);
    await connection.commit();
    return {
      id: Number(row.id),
      loyaltyId: Number(row.loyalty_id),
      customerId: row.customer_code,
      customer_id: row.customer_code,
      fullName: row.full_name || "",
      email: row.email || "",
      mobile: row.phone || "",
      pointsBalance: expiration.pointsBalance,
      points_balance: expiration.pointsBalance,
      qrPayload: row.qr_payload
    };
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

async function addCustomerPoints(identifier, points, reference, options) {
  await ensureCustomerLoyaltyTables();
  const amount = Number(points || 0);
  if (!Number.isInteger(amount) || amount <= 0) throw httpError(400, "Points must be greater than zero.");
  const customer = await lookupCustomerByQr(identifier);
  return addCustomerPointsByAccount(customer.loyaltyId, amount, Object.assign({}, options || {}, {
    referenceType: "sale",
    referenceId: reference,
    note: "Purchase"
  }));
}

async function addCustomerPointsByAccount(accountId, points, options) {
  await ensureCustomerLoyaltyTables();
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await addCustomerPointsInTransaction(connection, accountId, points, options);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

async function addCustomerPointsInTransaction(connection, accountId, points, options) {
  const amount = Number(points || 0);
  const loyaltyAccountId = Number(accountId || 0);
  if (!Number.isInteger(loyaltyAccountId) || loyaltyAccountId <= 0) throw httpError(400, "Valid customer loyalty account is required.");
  if (!Number.isInteger(amount) || amount <= 0) throw httpError(400, "Points must be greater than zero.");
  const referenceType = nullableLedgerText(options && options.referenceType) || "sale";
  const referenceId = nullableLedgerText(options && options.referenceId);
  const note = nullableLedgerText(options && options.note) || "Purchase";
  const branch = await resolveLedgerBranch(connection, options, null);
  const idempotencyKey = ledgerIdempotencyKey("earned", loyaltyAccountId, referenceType, referenceId);
  const [accountRows] = await connection.execute(
    `SELECT customer_loyalty_accounts_live.id, customer_loyalty_accounts_live.user_id, customer_loyalty_accounts_live.customer_code,
            customer_loyalty_accounts_live.qr_payload, customer_loyalty_accounts_live.points_balance,
            users.full_name, users.email, users.phone
     FROM customer_loyalty_accounts_live
     JOIN users ON users.id = customer_loyalty_accounts_live.user_id
     JOIN roles ON roles.id = users.role_id
     WHERE customer_loyalty_accounts_live.id = ?
       AND users.is_active = 1
       AND users.is_activated = 1
       AND roles.name = 'customer'
     FOR UPDATE`,
    [loyaltyAccountId]
  );
  const account = accountRows[0];
  if (!account) throw httpError(404, "Customer loyalty account was not found.");
  const loyaltyConfig = options && options.loyaltyConfiguration || await getLoyaltyConfiguration();
  const expiration = await expireCustomerPointsInTransaction(connection, account.id, loyaltyConfig);
  account.points_balance = expiration.pointsBalance;
  if (idempotencyKey) {
    const [existingRows] = await connection.execute(
      `SELECT id, points_delta, balance_after, store_id, store_name
       FROM customer_loyalty_ledger_live
       WHERE idempotency_key = ?
       LIMIT 1`,
      [idempotencyKey]
    );
    if (existingRows[0]) {
      return loyaltyResultFromAccount(account, Number(account.points_balance || 0), {
        pointsEarned: Number(existingRows[0].points_delta || 0),
        duplicate: true,
        referenceId,
        storeId: existingRows[0].store_id,
        storeName: existingRows[0].store_name
      });
    }
  }
  const nextBalance = Number(account.points_balance || 0) + amount;
  const expiresAtSql = loyaltyExpirationSql(loyaltyConfig);
  await connection.execute(
    "UPDATE customer_loyalty_accounts_live SET points_balance = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
    [nextBalance, account.id]
  );
  await connection.execute(
    `INSERT INTO customer_loyalty_ledger_live
     (customer_account_id, user_id, store_id, store_name, cashier_id, cashier_name, action, points_delta, expires_at, balance_after, reference_type, reference_id, idempotency_key, note)
     VALUES (?, ?, ?, ?, ?, ?, 'earned', ?, ${expiresAtSql}, ?, ?, ?, ?, ?)`,
    [account.id, account.user_id, branch.storeId, branch.storeName, branch.cashierId, branch.cashierName, amount, nextBalance, referenceType, referenceId, idempotencyKey, note]
  );
  return loyaltyResultFromAccount(account, nextBalance, {
    pointsEarned: amount,
    duplicate: false,
    referenceId,
    storeId: branch.storeId,
    storeName: branch.storeName
  });
}

async function searchLoyaltyCustomers(query, user) {
  await ensureCustomerLoyaltyTables();
  await expireAllCustomerPoints();
  const search = nullableLedgerText(query && (query.search || query.query || query.q || query.customer || query.customerCode || query.customer_code));
  const filters = [
    "users.is_active = 1",
    "users.is_activated = 1",
    "roles.name = 'customer'"
  ];
  const params = [];
  if (search) {
    const term = "%" + search + "%";
    filters.push(`(users.full_name LIKE ? OR users.email LIKE ? OR users.phone LIKE ?
      OR customer_loyalty_accounts_live.customer_code LIKE ? OR customer_loyalty_accounts_live.qr_payload LIKE ?)`);
    params.push(term, term, term, term, term);
  }
  const startDate = String(query && (query.startDate || query.start_date) || "").trim();
  const endDate = String(query && (query.endDate || query.end_date) || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(startDate)) { filters.push("DATE(customer_loyalty_accounts_live.created_at) >= ?"); params.push(startDate); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(endDate)) { filters.push("DATE(customer_loyalty_accounts_live.created_at) <= ?"); params.push(endDate); }
  let total = null;
  if (query && query.returnReport) {
    const [countRows] = await pool.execute(
      `SELECT COUNT(*) AS total
       FROM customer_loyalty_accounts_live
       JOIN users ON users.id = customer_loyalty_accounts_live.user_id
       JOIN roles ON roles.id = users.role_id
       WHERE ${filters.join(" AND ")}`,
      params
    );
    total = Number(countRows[0] && countRows[0].total || 0);
  }
  const limit = Math.min(Math.max(Number(query && query.limit || 20), 1), 100);
  const [rows] = await pool.execute(
    `SELECT users.id,
            users.full_name,
            users.email,
            users.phone,
            customer_loyalty_accounts_live.id AS loyalty_id,
            customer_loyalty_accounts_live.customer_code,
            customer_loyalty_accounts_live.qr_payload,
            customer_loyalty_accounts_live.points_balance,
            customer_loyalty_accounts_live.created_at
     FROM customer_loyalty_accounts_live
     JOIN users ON users.id = customer_loyalty_accounts_live.user_id
     JOIN roles ON roles.id = users.role_id
     WHERE ${filters.join(" AND ")}
     ORDER BY users.full_name ASC, customer_loyalty_accounts_live.created_at DESC
     LIMIT ${limit}`,
    params
  );
  const customers = rows.map(mapCustomerSearchRow);
  return query && query.returnReport ? { customers, total } : customers;
}

async function adjustCustomerLoyaltyPoints(body, user) {
  await ensureCustomerLoyaltyTables();
  const source = body || {};
  const customerIdentifier = nullableLedgerText(
    source.customerCode || source.customer_code ||
    source.customerQr || source.customer_qr ||
    source.qrPayload || source.qr_payload ||
    source.code || source.customerId || source.customer_id
  );
  const adjustmentType = String(source.adjustmentType || source.adjustment_type || "").trim().toLowerCase() === "deduct" ? "deduct" : "add";
  const amount = Math.floor(Number(source.points || source.adjustmentAmount || source.adjustment_amount || Math.abs(Number(source.adjustment || source.adjustment_delta || 0))));
  const reason = nullableLedgerText(source.reason);
  const notes = nullableLedgerText(source.notes || source.note);

  if (!customerIdentifier) throw httpError(400, "Customer search or QR scan is required.");
  if (!Number.isInteger(amount) || amount <= 0) throw httpError(400, "Points must be greater than zero.");
  if (!reason) throw httpError(400, "Adjustment reason is required.");

  const customer = await lookupCustomerByQr(customerIdentifier);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const branch = await resolveAdjustmentBranch(connection, source, user || {});
    const [accountRows] = await connection.execute(
      `SELECT customer_loyalty_accounts_live.id,
              customer_loyalty_accounts_live.user_id,
              customer_loyalty_accounts_live.customer_code,
              customer_loyalty_accounts_live.qr_payload,
              customer_loyalty_accounts_live.points_balance,
              users.full_name,
              users.email,
              users.phone
       FROM customer_loyalty_accounts_live
       JOIN users ON users.id = customer_loyalty_accounts_live.user_id
       JOIN roles ON roles.id = users.role_id
       WHERE customer_loyalty_accounts_live.id = ?
         AND users.is_active = 1
         AND users.is_activated = 1
         AND roles.name = 'customer'
       FOR UPDATE`,
      [customer.loyaltyId]
    );
    const account = accountRows[0];
    if (!account) throw httpError(404, "Customer loyalty account was not found.");

    const previousPoints = Number(account.points_balance || 0);
    const adjustmentDelta = adjustmentType === "deduct" ? -amount : amount;
    const newPoints = previousPoints + adjustmentDelta;
    if (newPoints < 0) throw httpError(400, "Cannot deduct more points than the customer currently has.");

    await connection.execute(
      "UPDATE customer_loyalty_accounts_live SET points_balance = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
      [newPoints, account.id]
    );

    const actor = auditActor(user || {});
    const [auditResult] = await connection.execute(
      `INSERT INTO customer_loyalty_adjustment_audit_live
       (customer_account_id, customer_user_id, customer_name, customer_code, previous_points, new_points,
        adjustment_amount, adjustment_delta, adjustment_type, reason, notes, performed_by_user_id,
        performed_by_name, performed_by_role, store_id, store_name)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        account.id,
        account.user_id,
        account.full_name || customer.fullName || "",
        account.customer_code,
        previousPoints,
        newPoints,
        amount,
        adjustmentDelta,
        adjustmentType,
        reason,
        notes,
        actor.userId,
        actor.userName,
        actor.role,
        branch.storeId,
        branch.storeName
      ]
    );

    const referenceId = "ADJ-" + auditResult.insertId;
    const adjustmentExpiresAtSql = adjustmentDelta > 0
      ? loyaltyExpirationSql(await getLoyaltyConfiguration())
      : "NULL";
    await connection.execute(
      `INSERT INTO customer_loyalty_ledger_live
       (customer_account_id, user_id, store_id, store_name, cashier_id, cashier_name, action, points_delta,
        expires_at, balance_after, reference_type, reference_id, idempotency_key, note)
       VALUES (?, ?, ?, ?, ?, ?, 'adjusted', ?, ${adjustmentExpiresAtSql}, ?, 'manual_adjustment', ?, ?, ?)`,
      [
        account.id,
        account.user_id,
        branch.storeId,
        branch.storeName,
        actor.userId,
        actor.userName,
        adjustmentDelta,
        newPoints,
        referenceId,
        null,
        adjustmentNote(reason, notes)
      ]
    );

    await connection.commit();
    const response = {
      message: "Point adjustment saved.",
      adjustment: {
        id: Number(auditResult.insertId),
        customer: mapCustomerSearchRow(Object.assign({}, account, { loyalty_id: account.id })),
        previousPoints,
        previous_points: previousPoints,
        newPoints,
        new_points: newPoints,
        adjustmentAmount: amount,
        adjustment_amount: amount,
        adjustmentDelta,
        adjustment_delta: adjustmentDelta,
        adjustmentType,
        adjustment_type: adjustmentType,
        reason,
        notes: notes || "",
        storeId: branch.storeId,
        store_id: branch.storeId,
        branchId: branch.storeId,
        branch_id: branch.storeId,
        storeName: branch.storeName || "",
        store_name: branch.storeName || "",
        branchName: branch.storeName || "",
        branch_name: branch.storeName || "",
        referenceId,
        reference_id: referenceId
      }
    };
    queueNotification(function () {
      return notifyLoyaltyPointsAdjusted(response, user);
    });
    return response;
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

async function listLoyaltyAdjustmentAudit(query, user) {
  await ensureCustomerLoyaltyTables();
  if (noStoreAccess(user || {})) return { adjustments: [] };
  const filters = [];
  const params = [];
  const scope = accessibleStoreIds(user || {});
  if (isRestrictedUser(user || {})) {
    if (!scope.length) return { adjustments: [] };
    filters.push("customer_loyalty_adjustment_audit_live.store_id IN (" + scope.map(() => "?").join(",") + ")");
    params.push(...scope);
  }
  const search = nullableLedgerText(query && query.search);
  if (search) {
    const term = "%" + search + "%";
    filters.push(`(customer_loyalty_adjustment_audit_live.customer_name LIKE ?
      OR customer_loyalty_adjustment_audit_live.customer_code LIKE ?
      OR customer_loyalty_adjustment_audit_live.reason LIKE ?
      OR customer_loyalty_adjustment_audit_live.notes LIKE ?
      OR customer_loyalty_adjustment_audit_live.performed_by_name LIKE ?
      OR customer_loyalty_adjustment_audit_live.store_name LIKE ?)`);
    params.push(term, term, term, term, term, term);
  }
  const startDate = nullableLedgerText(query && (query.startDate || query.start_date));
  const endDate = nullableLedgerText(query && (query.endDate || query.end_date));
  const storeId = nullablePositiveId(query && (query.storeId || query.store_id || query.branchId || query.branch_id));
  const customerAccountId = nullablePositiveId(query && (query.customerAccountId || query.customer_account_id || query.loyaltyAccountId || query.loyalty_account_id));
  const customerCode = nullableLedgerText(query && (query.customerCode || query.customer_code || query.customerId || query.customer_id));
  const adjustmentType = String(query && (query.adjustmentType || query.adjustment_type) || "").trim().toLowerCase();
  if (startDate) {
    filters.push("DATE(customer_loyalty_adjustment_audit_live.created_at) >= ?");
    params.push(startDate);
  }
  if (endDate) {
    filters.push("DATE(customer_loyalty_adjustment_audit_live.created_at) <= ?");
    params.push(endDate);
  }
  if (storeId) {
    filters.push("customer_loyalty_adjustment_audit_live.store_id = ?");
    params.push(storeId);
  }
  if (customerAccountId) {
    filters.push("customer_loyalty_adjustment_audit_live.customer_account_id = ?");
    params.push(customerAccountId);
  }
  if (customerCode) {
    filters.push("customer_loyalty_adjustment_audit_live.customer_code = ?");
    params.push(customerCode);
  }
  if (["add", "deduct"].includes(adjustmentType)) {
    filters.push("customer_loyalty_adjustment_audit_live.adjustment_type = ?");
    params.push(adjustmentType);
  }
  const limit = Math.min(Math.max(Number(query && query.limit || 100), 1), 500);
  const [rows] = await pool.execute(
    `SELECT id, customer_account_id, customer_user_id, customer_name, customer_code, previous_points,
            new_points, adjustment_amount, adjustment_delta, adjustment_type, reason, notes,
            performed_by_user_id, performed_by_name, performed_by_role, store_id, store_name, created_at
     FROM customer_loyalty_adjustment_audit_live
     ${filters.length ? "WHERE " + filters.join(" AND ") : ""}
     ORDER BY created_at DESC, id DESC
     LIMIT ${limit}`,
    params
  );
  return {
    adjustments: rows.map(formatAdjustmentAuditRow)
  };
}

async function listCustomerRedeemableRewards(identifier, options) {
  await ensureCustomerLoyaltyTables();
  const customer = await lookupCustomerByQr(identifier);
  const loyaltyConfig = await getLoyaltyConfiguration();
  const enabled = loyaltyConfig.loyaltyEnabled && loyaltyConfig.redemptionEnabled;
  // If the identifier looks like a reward QR code, try to find the reward and its owner
  if (identifier && /^RWD\d+$/i.test(String(identifier).trim())) {
    const claim = await getCustomerRewardClaimStatus(customer.id, customer.loyaltyId, { redemptionCode: identifier });
    return {
      customer,
      rewards: claim.rewardClaim ? [claim.rewardClaim] : []
    };
  }
  return {
    customer,
    rewards: enabled ? await listCustomerRewards(Number(customer.pointsBalance || customer.points_balance || 0), options || {}) : []
  };
}

async function listCustomerLedgerTransactions(accountId, options) {
  const loyaltyAccountId = Number(accountId || 0);
  if (!Number.isInteger(loyaltyAccountId) || loyaltyAccountId <= 0) return [];
  await ensureCashierTransactionTables();
  const settings = options || {};
  const order = String(settings.order || "desc").toLowerCase() === "asc" ? "ASC" : "DESC";
  const limit = Number(settings.limit || 0);
  const limitSql = Number.isInteger(limit) && limit > 0 ? " LIMIT " + Math.min(limit, 100) : "";
  const [rows] = await pool.execute(
    `SELECT customer_loyalty_ledger_live.id,
            customer_loyalty_ledger_live.store_id,
            customer_loyalty_ledger_live.store_name,
            customer_loyalty_ledger_live.action,
            customer_loyalty_ledger_live.points_delta,
            customer_loyalty_ledger_live.expires_at,
            customer_loyalty_ledger_live.balance_after,
            customer_loyalty_ledger_live.reference_type,
            customer_loyalty_ledger_live.reference_id,
            customer_loyalty_ledger_live.note,
            customer_loyalty_ledger_live.created_at,
            cashier_refund_audit_entries.refund_reference,
            cashier_refund_audit_entries.refund_type,
            cashier_refund_audit_entries.refund_reason
     FROM customer_loyalty_ledger_live
     LEFT JOIN cashier_refund_audit_entries
       ON customer_loyalty_ledger_live.reference_type IN ('refund', 'reward_refund')
      AND cashier_refund_audit_entries.receipt_number = customer_loyalty_ledger_live.reference_id
      AND customer_loyalty_ledger_live.note LIKE CONCAT('%', cashier_refund_audit_entries.refund_reference, '%')
     WHERE customer_loyalty_ledger_live.customer_account_id = ?
     ORDER BY customer_loyalty_ledger_live.created_at ${order}, customer_loyalty_ledger_live.id ${order}` + limitSql,
    [loyaltyAccountId]
  );
  return rows.map(formatLedgerTransaction);
}

async function listCustomerRewardClaims(accountId, options) {
  const loyaltyAccountId = Number(accountId || 0);
  if (!Number.isInteger(loyaltyAccountId) || loyaltyAccountId <= 0) return [];
  await expirePendingRewardClaims({ accountId: loyaltyAccountId });
  const settings = options || {};
  const limit = Number(settings.limit || 0);
  const limitSql = Number.isInteger(limit) && limit > 0 ? " LIMIT " + Math.min(limit, 100) : "";
  const activeOnly = Boolean(settings.activeOnly || settings.active_only || settings.pendingOnly || settings.pending_only);
  const statusSql = activeOnly ? " AND status = 'pending_claim'" : "";
  const [rows] = await pool.execute(
    `SELECT id, customer_account_id, user_id, redeem_item_id, reward_name, reward_image_url, points_used, balance_after,
            redemption_code, qr_token, qr_payload, qr_svg, status, ledger_id, transaction_id,
            claimed_by_user_id, claimed_by_name, claimed_store_id, claimed_store_name,
            claimed_at, cancelled_at, expires_at, created_at, updated_at
     FROM customer_reward_claims_live
     WHERE customer_account_id = ?${statusSql}
     ORDER BY created_at DESC, id DESC` + limitSql,
    [loyaltyAccountId]
  );
  return rows.map(formatRewardClaimRow);
}

async function expireCustomerPoints(accountId, settings) {
  const loyaltyAccountId = Number(accountId || 0);
  if (!Number.isInteger(loyaltyAccountId) || loyaltyAccountId <= 0) {
    return { pointsExpired: 0, pointsBalance: 0 };
  }
  const loyaltyConfig = settings || await getLoyaltyConfiguration();
  if (!loyaltyExpirationDays(loyaltyConfig)) {
    const [rows] = await pool.execute(
      "SELECT points_balance FROM customer_loyalty_accounts_live WHERE id = ? LIMIT 1",
      [loyaltyAccountId]
    );
    return {
      pointsExpired: 0,
      pointsBalance: Number(rows[0] && rows[0].points_balance || 0)
    };
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await expireCustomerPointsInTransaction(connection, loyaltyAccountId, loyaltyConfig);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

async function expireAllCustomerPoints(settings) {
  const loyaltyConfig = settings || null;
  const [rows] = await pool.execute(
    "SELECT id FROM customer_loyalty_accounts_live WHERE points_balance > 0 ORDER BY id"
  );
  let expired = 0;
  for (const row of rows) {
    const result = await expireCustomerPoints(row.id, loyaltyConfig);
    expired += result.pointsExpired;
  }
  return expired;
}

async function syncCustomerLoyaltyPointExpirationPolicy(settings) {
  const loyaltyConfig = settings || await getLoyaltyConfiguration();
  const days = loyaltyExpirationDays(loyaltyConfig);
  await ensureCustomerLoyaltyTables();
  if (days) {
    await pool.execute(
      "UPDATE customer_loyalty_ledger_live SET expires_at = DATE_ADD(created_at, INTERVAL " + days + " DAY) WHERE points_delta > 0"
    );
  } else {
    await pool.execute(
      "UPDATE customer_loyalty_ledger_live SET expires_at = NULL WHERE points_delta > 0"
    );
  }
  return expireAllCustomerPoints(loyaltyConfig);
}

async function expireCustomerPointsInTransaction(connection, accountId, settings, now) {
  const loyaltyConfig = settings || await getLoyaltyConfiguration();
  const loyaltyAccountId = Number(accountId || 0);
  if (!Number.isInteger(loyaltyAccountId) || loyaltyAccountId <= 0) {
    return { pointsExpired: 0, pointsBalance: 0 };
  }
  const [accountRows] = await connection.execute(
    `SELECT id, user_id, points_balance
     FROM customer_loyalty_accounts_live
     WHERE id = ?
     FOR UPDATE`,
    [loyaltyAccountId]
  );
  const account = accountRows[0];
  if (!account) return { pointsExpired: 0, pointsBalance: 0 };
  const currentBalance = Number(account.points_balance || 0);
  if (currentBalance <= 0) {
    return { pointsExpired: 0, pointsBalance: currentBalance };
  }

  const expirationDays = loyaltyExpirationDays(loyaltyConfig);
  if (expirationDays) {
    await connection.execute(
      `UPDATE customer_loyalty_ledger_live
       SET expires_at = DATE_ADD(created_at, INTERVAL ${expirationDays} DAY)
       WHERE customer_account_id = ?
         AND points_delta > 0
         AND (expires_at IS NULL OR expires_at <> DATE_ADD(created_at, INTERVAL ${expirationDays} DAY))`,
      [loyaltyAccountId]
    );
  } else {
    await connection.execute(
      `UPDATE customer_loyalty_ledger_live
       SET expires_at = NULL
       WHERE customer_account_id = ?
         AND points_delta > 0
         AND expires_at IS NOT NULL`,
      [loyaltyAccountId]
    );
  }

  const [ledgerRows] = await connection.execute(
    `SELECT id, action, points_delta, created_at, expires_at, reference_type, reference_id
     FROM customer_loyalty_ledger_live
     WHERE customer_account_id = ?
     ORDER BY created_at ASC, id ASC`,
    [loyaltyAccountId]
  );
  const expiredLots = calculateExpiredLoyaltyPointAllocations(ledgerRows, loyaltyConfig, now || new Date());
  const pointsExpired = Math.min(currentBalance, expiredLots.reduce((sum, lot) => sum + lot.points, 0));
  if (pointsExpired <= 0) {
    return { pointsExpired: 0, pointsBalance: currentBalance };
  }

  const pointsBalance = currentBalance - pointsExpired;
  await connection.execute(
    "UPDATE customer_loyalty_accounts_live SET points_balance = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
    [pointsBalance, loyaltyAccountId]
  );
  let balanceAfterExpiration = currentBalance;
  for (const lot of expiredLots) {
    const expiredFromLot = Math.min(Number(lot.points || 0), balanceAfterExpiration);
    if (expiredFromLot <= 0) continue;
    balanceAfterExpiration -= expiredFromLot;
    await connection.execute(
      `INSERT INTO customer_loyalty_ledger_live
       (customer_account_id, user_id, action, points_delta, balance_after, reference_type, reference_id, note)
       VALUES (?, ?, 'expired', ?, ?, 'expiration', ?, ?)`,
      [loyaltyAccountId, account.user_id, -expiredFromLot, balanceAfterExpiration, String(lot.ledgerId), "Points expired on their assigned expiration date"]
    );
  }
  return { pointsExpired, pointsBalance };
}

async function ensureCustomerLedgerExpiration() {
  try {
    await pool.execute("ALTER TABLE customer_loyalty_ledger_live ADD COLUMN expires_at DATETIME DEFAULT NULL AFTER points_delta");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE customer_loyalty_ledger_live ADD INDEX idx_customer_loyalty_ledger_expiration (customer_account_id, expires_at)");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_KEYNAME") throw error;
  }

  // Keep the data backfill on its own migration marker. Future loyalty schema
  // upgrades must not reclassify older credits that were intentionally set to
  // never expire after this initial snapshot.
  await ensurePersistentSchemaInitialization(
    "customer-loyalty-expiration-snapshot-v1",
    "sakamoto:customer-loyalty-expiration-v1",
    async function () {
      const settings = await getLoyaltyConfiguration();
      const days = loyaltyExpirationDays(settings);
      if (days) {
        await pool.execute(
          "UPDATE customer_loyalty_ledger_live SET expires_at = DATE_ADD(created_at, INTERVAL " + days + " DAY) WHERE points_delta > 0 AND expires_at IS NULL"
        );
      }
    }
  );
}

async function ensureCustomerLedgerActionEnum() {
  const [columns] = await pool.execute(
    `SELECT COLUMN_TYPE
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'customer_loyalty_ledger_live'
       AND COLUMN_NAME = 'action'
     LIMIT 1`
  );
  const columnType = String(columns[0] && (columns[0].COLUMN_TYPE || columns[0].column_type) || "");
  if (columnType.includes("'expired'") && columnType.includes("'bonus'")) return;
  await pool.execute(
    "ALTER TABLE customer_loyalty_ledger_live MODIFY action ENUM('earned', 'redeemed', 'expired', 'bonus', 'adjusted') NOT NULL"
  );
}

async function ensureCustomerLedgerIdempotency() {
  try {
    await pool.execute("ALTER TABLE customer_loyalty_ledger_live ADD COLUMN idempotency_key VARCHAR(190) DEFAULT NULL AFTER reference_id");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE customer_loyalty_ledger_live ADD UNIQUE INDEX idx_customer_loyalty_idempotency (idempotency_key)");
  } catch (error) {
    if (!error || (error.code !== "ER_DUP_KEYNAME" && error.code !== "ER_DUP_ENTRY")) throw error;
  }
}

async function ensureCustomerLedgerBranchColumns() {
  try {
    await pool.execute("ALTER TABLE customer_loyalty_ledger_live ADD COLUMN store_id INT UNSIGNED DEFAULT NULL AFTER user_id");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE customer_loyalty_ledger_live ADD COLUMN store_name VARCHAR(180) DEFAULT NULL AFTER store_id");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE customer_loyalty_ledger_live ADD INDEX idx_customer_loyalty_ledger_live_store (store_id)");
  } catch (error) {
    if (!error || (error.code !== "ER_DUP_KEYNAME" && error.code !== "ER_DUP_FIELDNAME")) throw error;
  }
  try {
    await pool.execute("ALTER TABLE customer_loyalty_ledger_live ADD CONSTRAINT fk_customer_loyalty_ledger_live_store FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL");
  } catch (error) {
    if (!isDuplicateConstraintError(error)) throw error;
  }
}

async function ensureCustomerLedgerCashierColumns() {
  try {
    await pool.execute("ALTER TABLE customer_loyalty_ledger_live ADD COLUMN cashier_id INT UNSIGNED DEFAULT NULL AFTER store_name");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE customer_loyalty_ledger_live ADD COLUMN cashier_name VARCHAR(150) DEFAULT NULL AFTER cashier_id");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE customer_loyalty_ledger_live ADD INDEX idx_customer_loyalty_ledger_live_cashier (cashier_id)");
  } catch (error) {
    if (!error || (error.code !== "ER_DUP_KEYNAME" && error.code !== "ER_DUP_FIELDNAME")) throw error;
  }
}

async function ensureLoyaltyAdjustmentAuditTable() {
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS customer_loyalty_adjustment_audit_live (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      customer_account_id INT UNSIGNED NOT NULL,
      customer_user_id INT UNSIGNED NOT NULL,
      customer_name VARCHAR(150) DEFAULT NULL,
      customer_code VARCHAR(64) DEFAULT NULL,
      previous_points INT UNSIGNED NOT NULL DEFAULT 0,
      new_points INT UNSIGNED NOT NULL DEFAULT 0,
      adjustment_amount INT UNSIGNED NOT NULL DEFAULT 0,
      adjustment_delta INT NOT NULL DEFAULT 0,
      adjustment_type ENUM('add', 'deduct') NOT NULL,
      reason VARCHAR(180) NOT NULL,
      notes TEXT DEFAULT NULL,
      performed_by_user_id INT UNSIGNED DEFAULT NULL,
      performed_by_name VARCHAR(150) DEFAULT NULL,
      performed_by_role VARCHAR(50) DEFAULT NULL,
      store_id INT UNSIGNED DEFAULT NULL,
      store_name VARCHAR(180) DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_loyalty_adjustment_customer (customer_account_id),
      INDEX idx_loyalty_adjustment_store (store_id),
      INDEX idx_loyalty_adjustment_user (performed_by_user_id),
      INDEX idx_loyalty_adjustment_created (created_at),
      CONSTRAINT fk_loyalty_adjustment_live_account FOREIGN KEY (customer_account_id) REFERENCES customer_loyalty_accounts_live(id) ON DELETE CASCADE,
      CONSTRAINT fk_loyalty_adjustment_live_customer_user FOREIGN KEY (customer_user_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_loyalty_adjustment_live_performed_by FOREIGN KEY (performed_by_user_id) REFERENCES users(id) ON DELETE SET NULL,
      CONSTRAINT fk_loyalty_adjustment_live_store FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL
    )`
  );
}

async function ensureCustomerRewardClaimsTable() {
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS customer_reward_claims_live (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      customer_account_id INT UNSIGNED NOT NULL,
      user_id INT UNSIGNED NOT NULL,
      redeem_item_id INT UNSIGNED DEFAULT NULL,
      reward_product_id INT UNSIGNED DEFAULT NULL,
      reward_barcode VARCHAR(100) DEFAULT NULL,
      reward_item_code VARCHAR(100) DEFAULT NULL,
      reward_store_id INT UNSIGNED DEFAULT NULL,
      reward_name VARCHAR(180) NOT NULL,
      reward_image_url TEXT DEFAULT NULL,
      points_used INT UNSIGNED NOT NULL DEFAULT 0,
      balance_after INT UNSIGNED NOT NULL DEFAULT 0,
      redemption_code VARCHAR(80) NOT NULL UNIQUE,
      qr_token VARCHAR(128) DEFAULT NULL,
      qr_payload VARCHAR(255) NOT NULL UNIQUE,
      qr_svg LONGTEXT NOT NULL,
      status ENUM('pending_claim', 'claimed', 'cancelled', 'expired') NOT NULL DEFAULT 'pending_claim',
      ledger_id INT UNSIGNED DEFAULT NULL,
      transaction_id INT UNSIGNED DEFAULT NULL,
      claimed_by_user_id INT UNSIGNED DEFAULT NULL,
      claimed_by_name VARCHAR(150) DEFAULT NULL,
      claimed_store_id INT UNSIGNED DEFAULT NULL,
      claimed_store_name VARCHAR(180) DEFAULT NULL,
      claimed_at TIMESTAMP NULL DEFAULT NULL,
      cancelled_at TIMESTAMP NULL DEFAULT NULL,
      expires_at TIMESTAMP NULL DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_reward_claims_account (customer_account_id),
      INDEX idx_reward_claims_user (user_id),
      INDEX idx_reward_claims_redeem_item (redeem_item_id),
      INDEX idx_reward_claims_status (status),
      INDEX idx_reward_claims_created (created_at),
      INDEX idx_reward_claims_transaction (transaction_id),
      INDEX idx_reward_claims_claimed_by (claimed_by_user_id),
      INDEX idx_reward_claims_claimed_store (claimed_store_id),
      INDEX idx_reward_claims_expires (expires_at),
      CONSTRAINT fk_reward_claims_live_account FOREIGN KEY (customer_account_id) REFERENCES customer_loyalty_accounts_live(id) ON DELETE CASCADE,
      CONSTRAINT fk_reward_claims_live_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_reward_claims_live_item FOREIGN KEY (redeem_item_id) REFERENCES redeem_items(id) ON DELETE SET NULL,
      CONSTRAINT fk_reward_claims_live_ledger FOREIGN KEY (ledger_id) REFERENCES customer_loyalty_ledger_live(id) ON DELETE SET NULL,
      CONSTRAINT fk_reward_claims_live_claimed_by FOREIGN KEY (claimed_by_user_id) REFERENCES users(id) ON DELETE SET NULL,
      CONSTRAINT fk_reward_claims_live_claimed_store FOREIGN KEY (claimed_store_id) REFERENCES stores(id) ON DELETE SET NULL,
      CONSTRAINT fk_reward_claims_live_transaction FOREIGN KEY (transaction_id) REFERENCES cashier_transactions(id) ON DELETE SET NULL
    )`
  );
  try {
    await pool.execute("ALTER TABLE customer_reward_claims_live MODIFY COLUMN status ENUM('pending_claim', 'claimed', 'cancelled', 'expired') NOT NULL DEFAULT 'pending_claim'");
  } catch (error) {
    if (!error || error.code !== "ER_BAD_FIELD_ERROR") throw error;
  }
  for (const [column, definition] of [
    ["reward_product_id", "INT UNSIGNED DEFAULT NULL AFTER redeem_item_id"],
    ["reward_barcode", "VARCHAR(100) DEFAULT NULL AFTER reward_product_id"],
    ["reward_item_code", "VARCHAR(100) DEFAULT NULL AFTER reward_barcode"],
    ["reward_store_id", "INT UNSIGNED DEFAULT NULL AFTER reward_item_code"]
  ]) {
    try {
      await pool.execute("ALTER TABLE customer_reward_claims_live ADD COLUMN " + column + " " + definition);
    } catch (error) {
      if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
    }
  }
  try {
    await pool.execute("ALTER TABLE customer_reward_claims_live ADD COLUMN expires_at TIMESTAMP NULL DEFAULT NULL AFTER cancelled_at");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("UPDATE customer_reward_claims_live SET expires_at = DATE_ADD(created_at, INTERVAL 20 MINUTE) WHERE expires_at IS NULL AND status = 'pending_claim'");
  } catch (error) {
    if (!error || error.code !== "ER_BAD_FIELD_ERROR") throw error;
  }
  try {
    await pool.execute("ALTER TABLE customer_reward_claims_live ADD INDEX idx_reward_claims_expires (expires_at)");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_KEYNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE customer_reward_claims_live ADD COLUMN balance_after INT UNSIGNED NOT NULL DEFAULT 0 AFTER points_used");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE customer_reward_claims_live ADD COLUMN qr_token VARCHAR(128) DEFAULT NULL AFTER redemption_code");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE customer_reward_claims_live MODIFY COLUMN qr_token VARCHAR(128) DEFAULT NULL");
  } catch (error) {
    if (!error || error.code !== "ER_BAD_FIELD_ERROR") throw error;
  }
  try {
    await pool.execute("UPDATE customer_reward_claims_live SET qr_token = NULL WHERE qr_token = ''");
  } catch (error) {
    if (!error || error.code !== "ER_BAD_FIELD_ERROR") throw error;
  }
  const [qrTokenIndexRows] = await pool.execute(
    `SELECT 1
     FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'customer_reward_claims_live'
       AND COLUMN_NAME = 'qr_token'
       AND NON_UNIQUE = 0
     LIMIT 1`
  );
  if (!qrTokenIndexRows.length) {
    try {
      await pool.execute("ALTER TABLE customer_reward_claims_live ADD UNIQUE KEY uq_reward_claims_qr_token (qr_token)");
    } catch (error) {
      if (!error || error.code !== "ER_DUP_KEYNAME") throw error;
    }
  }
  try {
    await pool.execute("ALTER TABLE customer_reward_claims_live ADD COLUMN transaction_id INT UNSIGNED DEFAULT NULL AFTER ledger_id");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE customer_reward_claims_live ADD INDEX idx_reward_claims_transaction (transaction_id)");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_KEYNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE customer_reward_claims_live ADD COLUMN claimed_by_user_id INT UNSIGNED DEFAULT NULL AFTER transaction_id");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE customer_reward_claims_live ADD COLUMN claimed_by_name VARCHAR(150) DEFAULT NULL AFTER claimed_by_user_id");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE customer_reward_claims_live ADD COLUMN claimed_store_id INT UNSIGNED DEFAULT NULL AFTER claimed_by_name");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE customer_reward_claims_live ADD COLUMN claimed_store_name VARCHAR(180) DEFAULT NULL AFTER claimed_store_id");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE customer_reward_claims_live ADD INDEX idx_reward_claims_claimed_by (claimed_by_user_id)");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_KEYNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE customer_reward_claims_live ADD INDEX idx_reward_claims_claimed_store (claimed_store_id)");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_KEYNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE customer_reward_claims_live ADD CONSTRAINT fk_reward_claims_claimed_by FOREIGN KEY (claimed_by_user_id) REFERENCES users(id) ON DELETE SET NULL");
  } catch (error) {
    if (!isDuplicateConstraintError(error)) throw error;
  }
  try {
    await pool.execute("ALTER TABLE customer_reward_claims_live ADD CONSTRAINT fk_reward_claims_claimed_store FOREIGN KEY (claimed_store_id) REFERENCES stores(id) ON DELETE SET NULL");
  } catch (error) {
    if (!isDuplicateConstraintError(error)) throw error;
  }
  try {
    await pool.execute(
      "ALTER TABLE customer_reward_claims_live ADD CONSTRAINT fk_reward_claims_transaction FOREIGN KEY (transaction_id) REFERENCES cashier_transactions(id) ON DELETE SET NULL"
    );
  } catch (error) {
    if (!isDuplicateConstraintError(error)) throw error;
  }
}

function mapCustomerSearchRow(row) {
  return {
    id: Number(row.id || row.user_id || 0),
    userId: Number(row.user_id || row.id || 0),
    user_id: Number(row.user_id || row.id || 0),
    loyaltyId: Number(row.loyalty_id || row.id || 0),
    loyalty_id: Number(row.loyalty_id || row.id || 0),
    customerAccountId: Number(row.loyalty_id || row.id || 0),
    customer_account_id: Number(row.loyalty_id || row.id || 0),
    customerId: row.customer_code || "",
    customer_id: row.customer_code || "",
    customerCode: row.customer_code || "",
    customer_code: row.customer_code || "",
    qrPayload: row.qr_payload || "",
    qr_payload: row.qr_payload || "",
    fullName: row.full_name || row.customer_name || "",
    full_name: row.full_name || row.customer_name || "",
    name: row.full_name || row.customer_name || "",
    email: row.email || "",
    phone: row.phone || "",
    mobile: row.phone || "",
    pointsBalance: Number(row.points_balance || 0),
    points_balance: Number(row.points_balance || 0),
    createdAt: dateToIso(row.created_at),
    created_at: dateToIso(row.created_at)
  };
}

async function resolveAdjustmentBranch(connection, source, user) {
  const requested = nullablePositiveId(source.storeId || source.store_id || source.branchId || source.branch_id);
  const allowedStoreIds = accessibleStoreIds(user || {});
  let storeId = requested || nullablePositiveId(user.branchId || user.branch_id || user.storeId || user.store_id);

  if (isRestrictedUser(user || {})) {
    if (!allowedStoreIds.length) throw httpError(403, "No branch access is assigned to this account.");
    if (requested && !allowedStoreIds.includes(requested)) {
      throw httpError(403, "You cannot adjust points for the selected branch.");
    }
    if (!storeId && allowedStoreIds.length === 1) storeId = allowedStoreIds[0];
  }

  if (!storeId) throw httpError(400, "Select a branch for this point adjustment.");
  const [rows] = await connection.execute("SELECT id, name FROM stores WHERE id = ? AND is_active = 1 LIMIT 1", [storeId]);
  if (!rows[0]) throw httpError(400, "Selected branch was not found.");
  return {
    storeId: Number(rows[0].id),
    storeName: rows[0].name || ""
  };
}

function auditActor(user) {
  return {
    userId: nullablePositiveId(user && user.id),
    userName: nullableLedgerText(user && (user.fullName || user.full_name || user.name || user.username || user.email)) || "System",
    role: nullableLedgerText(user && user.role) || "system"
  };
}

function adjustmentNote(reason, notes) {
  const cleanReason = nullableLedgerText(reason) || "Manual adjustment";
  const cleanNotes = nullableLedgerText(notes);
  return cleanNotes ? cleanReason + " - " + cleanNotes : cleanReason;
}

function formatAdjustmentAuditRow(row) {
  return {
    id: Number(row.id),
    customerAccountId: Number(row.customer_account_id),
    customer_account_id: Number(row.customer_account_id),
    customerUserId: Number(row.customer_user_id),
    customer_user_id: Number(row.customer_user_id),
    customerName: row.customer_name || "",
    customer_name: row.customer_name || "",
    customerCode: row.customer_code || "",
    customer_code: row.customer_code || "",
    customer: row.customer_name || row.customer_code || "",
    previousPoints: Number(row.previous_points || 0),
    previous_points: Number(row.previous_points || 0),
    newPoints: Number(row.new_points || 0),
    new_points: Number(row.new_points || 0),
    adjustmentAmount: Number(row.adjustment_amount || 0),
    adjustment_amount: Number(row.adjustment_amount || 0),
    adjustmentDelta: Number(row.adjustment_delta || 0),
    adjustment_delta: Number(row.adjustment_delta || 0),
    adjustmentType: row.adjustment_type || "",
    adjustment_type: row.adjustment_type || "",
    reason: row.reason || "",
    notes: row.notes || "",
    userId: row.performed_by_user_id === null || row.performed_by_user_id === undefined ? null : Number(row.performed_by_user_id),
    user_id: row.performed_by_user_id === null || row.performed_by_user_id === undefined ? null : Number(row.performed_by_user_id),
    userName: row.performed_by_name || "",
    user_name: row.performed_by_name || "",
    role: row.performed_by_role || "",
    storeId: row.store_id === null || row.store_id === undefined ? null : Number(row.store_id),
    store_id: row.store_id === null || row.store_id === undefined ? null : Number(row.store_id),
    branchId: row.store_id === null || row.store_id === undefined ? null : Number(row.store_id),
    branch_id: row.store_id === null || row.store_id === undefined ? null : Number(row.store_id),
    storeName: row.store_name || "",
    store_name: row.store_name || "",
    branchName: row.store_name || "",
    branch_name: row.store_name || "",
    createdAt: dateToIso(row.created_at),
    created_at: dateToIso(row.created_at),
    date: dateToIso(row.created_at).slice(0, 10),
    time: timeOnly(row.created_at)
  };
}

function formatLedgerTransaction(row) {
  const pointsDelta = Number(row.points_delta || 0);
  const type = ledgerTransactionType(row, pointsDelta);
  const relatedName = ledgerRelatedName(row, type);
  const refundReference = row.refund_reference || refundReferenceFromNote(row.note);
  const refundType = refundTypeLabel(row.refund_type);
  return {
    id: Number(row.id),
    type,
    transactionType: type,
    transaction_type: type,
    action: row.action || "",
    pointsAmount: pointsDelta,
    points_amount: pointsDelta,
    pointsDelta,
    points_delta: pointsDelta,
    expiresAt: row.expires_at ? dateToIso(row.expires_at) : null,
    expires_at: row.expires_at ? dateToIso(row.expires_at) : null,
    balanceAfter: Number(row.balance_after || 0),
    balance_after: Number(row.balance_after || 0),
    direction: pointsDelta >= 0 ? "credit" : "debit",
    relatedName,
    related_name: relatedName,
    storeId: row.store_id === null || row.store_id === undefined ? null : Number(row.store_id),
    store_id: row.store_id === null || row.store_id === undefined ? null : Number(row.store_id),
    branchId: row.store_id === null || row.store_id === undefined ? null : Number(row.store_id),
    branch_id: row.store_id === null || row.store_id === undefined ? null : Number(row.store_id),
    storeName: row.store_name || "",
    store_name: row.store_name || "",
    branchName: row.store_name || "",
    branch_name: row.store_name || "",
    referenceType: row.reference_type || "",
    reference_type: row.reference_type || "",
    referenceId: row.reference_id || "",
    reference_id: row.reference_id || "",
    refundReference,
    refund_reference: refundReference,
    refundType,
    refund_type: refundType,
    refundReason: row.refund_reason || "",
    refund_reason: row.refund_reason || "",
    note: row.note || "",
    description: row.note || row.refund_reason || relatedName,
    createdAt: dateToIso(row.created_at),
    created_at: dateToIso(row.created_at)
  };
}

async function expirePendingRewardClaims(options) {
  await ensureCustomerLoyaltyTables();
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await expirePendingRewardClaimsInTransaction(connection, options);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

async function expirePendingRewardClaimsInTransaction(connection, options) {
  const settings = options || {};
  const accountId = nullablePositiveId(settings.accountId || settings.account_id || settings.customerAccountId || settings.customer_account_id);
  const claimIds = Array.isArray(settings.claimIds || settings.claim_ids)
    ? (settings.claimIds || settings.claim_ids).map(nullablePositiveId).filter(Boolean)
    : [];
  const expiresAtSql = rewardClaimExpiresAtSql();
  const now = settings.now || null;
  const nowSql = now ? mysqlDateTime(now) : null;
  const where = ["status = 'pending_claim'", expiresAtSql + " <= " + (nowSql ? "?" : "CURRENT_TIMESTAMP")];
  const values = nowSql ? [nowSql] : [];

  if (accountId) {
    where.push("customer_account_id = ?");
    values.push(accountId);
  }
  if (claimIds.length) {
    where.push("id IN (" + claimIds.map(function () { return "?"; }).join(",") + ")");
    values.push.apply(values, claimIds);
  }

  const [claimRows] = await connection.execute(
    `SELECT id, customer_account_id, user_id, reward_name, points_used, redemption_code,
            ${expiresAtSql} AS effective_expires_at
     FROM customer_reward_claims_live
     WHERE ${where.join(" AND ")}
     FOR UPDATE`,
    values
  );
  const pointExpiresAtSql = claimRows.length
    ? loyaltyExpirationSql(await getLoyaltyConfiguration())
    : "NULL";
  const expiredClaims = [];

  for (const claim of claimRows) {
    const loyaltyAccountId = nullablePositiveId(claim.customer_account_id);
    const pointsUsed = Number(claim.points_used || 0);
    if (!loyaltyAccountId || pointsUsed <= 0) continue;

    const [accountRows] = await connection.execute(
      `SELECT id, user_id, points_balance
       FROM customer_loyalty_accounts_live
       WHERE id = ?
       FOR UPDATE`,
      [loyaltyAccountId]
    );
    const account = accountRows[0];
    if (!account) continue;

    const nextBalance = Number(account.points_balance || 0) + pointsUsed;
    const idempotencyKey = ["reward-qr-expired", loyaltyAccountId, claim.id].join(":").slice(0, 190);
    const [existingRows] = await connection.execute(
      "SELECT id FROM customer_loyalty_ledger_live WHERE idempotency_key = ? LIMIT 1",
      [idempotencyKey]
    );

    if (!existingRows[0]) {
      await connection.execute(
        "UPDATE customer_loyalty_accounts_live SET points_balance = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
        [nextBalance, loyaltyAccountId]
      );
      await connection.execute(
        `INSERT INTO customer_loyalty_ledger_live
         (customer_account_id, user_id, action, points_delta, expires_at, balance_after, reference_type, reference_id, idempotency_key, note)
         VALUES (?, ?, 'adjusted', ?, ${pointExpiresAtSql}, ?, 'reward_qr_expired', ?, ?, ?)`,
        [
          loyaltyAccountId,
          account.user_id || claim.user_id,
          pointsUsed,
          nextBalance,
          claim.redemption_code || String(claim.id),
          idempotencyKey,
          "Reward QR Code expired before cashier redemption"
        ]
      );
    }

    await connection.execute(
      `UPDATE customer_reward_claims_live
       SET status = 'expired',
           cancelled_at = CURRENT_TIMESTAMP,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ?
         AND status = 'pending_claim'`,
      [claim.id]
    );

    expiredClaims.push({
      claimId: Number(claim.id),
      claim_id: Number(claim.id),
      redemptionCode: claim.redemption_code || "",
      redemption_code: claim.redemption_code || "",
      pointsRestored: pointsUsed,
      points_restored: pointsUsed,
      balanceAfter: nextBalance,
      balance_after: nextBalance,
      expiresAt: dateToIso(claim.effective_expires_at),
      expires_at: dateToIso(claim.effective_expires_at)
    });
  }

  return {
    expiredCount: expiredClaims.length,
    expired_count: expiredClaims.length,
    expiredClaims,
    expired_claims: expiredClaims
  };
}

function formatRewardClaimRow(row) {
  if (!row) return null;
  const status = normalizeRewardClaimStatus(row.status);
  const statusLabel = REWARD_CLAIM_STATUS_LABELS[status] || "Unknown";
  return {
    id: Number(row.id),
    customerAccountId: Number(row.customer_account_id),
    customer_account_id: Number(row.customer_account_id),
    customerUserId: Number(row.user_id),
    customer_user_id: Number(row.user_id),
    userId: Number(row.user_id),
    user_id: Number(row.user_id),
    rewardId: row.redeem_item_id === null || row.redeem_item_id === undefined ? null : Number(row.redeem_item_id),
    reward_id: row.redeem_item_id === null || row.redeem_item_id === undefined ? null : Number(row.redeem_item_id),
    redeemItemId: row.redeem_item_id === null || row.redeem_item_id === undefined ? null : Number(row.redeem_item_id),
    redeem_item_id: row.redeem_item_id === null || row.redeem_item_id === undefined ? null : Number(row.redeem_item_id),
    rewardName: row.reward_name || "",
    reward_name: row.reward_name || "",
    name: row.reward_name || "",
    rewardImageUrl: row.reward_image_url || "",
    reward_image_url: row.reward_image_url || "",
    imageUrl: row.reward_image_url || "",
    image_url: row.reward_image_url || "",
    pointsUsed: Number(row.points_used || 0),
    points_used: Number(row.points_used || 0),
    remainingPoints: Number(row.balance_after || 0),
    remaining_points: Number(row.balance_after || 0),
    balanceAfter: Number(row.balance_after || 0),
    balance_after: Number(row.balance_after || 0),
    redemptionCode: row.redemption_code || "",
    redemption_code: row.redemption_code || "",
    qrToken: row.qr_token || "",
    qr_token: row.qr_token || "",
    qrPayload: row.qr_payload || "",
    qr_payload: row.qr_payload || "",
    qrSvg: row.qr_svg || "",
    qr_svg: row.qr_svg || "",
    status,
    statusLabel,
    status_label: statusLabel,
    ledgerId: row.ledger_id === null || row.ledger_id === undefined ? null : Number(row.ledger_id),
    ledger_id: row.ledger_id === null || row.ledger_id === undefined ? null : Number(row.ledger_id),
    transactionId: row.transaction_id === null || row.transaction_id === undefined ? null : Number(row.transaction_id),
    transaction_id: row.transaction_id === null || row.transaction_id === undefined ? null : Number(row.transaction_id),
    claimedByUserId: row.claimed_by_user_id === null || row.claimed_by_user_id === undefined ? null : Number(row.claimed_by_user_id),
    claimed_by_user_id: row.claimed_by_user_id === null || row.claimed_by_user_id === undefined ? null : Number(row.claimed_by_user_id),
    claimedByName: row.claimed_by_name || "",
    claimed_by_name: row.claimed_by_name || "",
    claimedStoreId: row.claimed_store_id === null || row.claimed_store_id === undefined ? null : Number(row.claimed_store_id),
    claimed_store_id: row.claimed_store_id === null || row.claimed_store_id === undefined ? null : Number(row.claimed_store_id),
    claimedStoreName: row.claimed_store_name || "",
    claimed_store_name: row.claimed_store_name || "",
    claimedAt: dateToIso(row.claimed_at),
    claimed_at: dateToIso(row.claimed_at),
    cancelledAt: dateToIso(row.cancelled_at),
    cancelled_at: dateToIso(row.cancelled_at),
    expiresAt: dateToIso(row.expires_at || (row.created_at ? rewardQrExpiresAt(row.created_at) : "")),
    expires_at: dateToIso(row.expires_at || (row.created_at ? rewardQrExpiresAt(row.created_at) : "")),
    redemptionDate: dateToIso(row.created_at),
    redemption_date: dateToIso(row.created_at),
    createdAt: dateToIso(row.created_at),
    created_at: dateToIso(row.created_at),
    updatedAt: dateToIso(row.updated_at),
    updated_at: dateToIso(row.updated_at)
  };
}

function normalizeRewardClaimStatus(value) {
  const normalized = String(value || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (normalized === "pending" || normalized === "pending_claim") return "pending_claim";
  if (normalized === "claimed" || normalized === "cancelled" || normalized === "expired") return normalized;
  return "";
}

function ledgerTransactionType(row, pointsDelta) {
  const normalized = String(row && row.action || row || "").toLowerCase();
  const referenceType = String(row && row.reference_type || "").toLowerCase();
  if (referenceType === "refund") {
    const refundType = refundTypeLabel(row && row.refund_type);
    return "Points Reversed (" + (refundType || "Refund") + ")";
  }
  if (referenceType === "reward_refund") return "Points Restored (Reward Refund)";
  if (referenceType === "void") return "Points Reversed (Void Sale)";
  if (referenceType === "reward_void") return "Points Restored (Void Sale)";
  if (normalized === "earned") return "Earned";
  if (normalized === "redeemed") return "Redeemed";
  if (normalized === "expired") return "Expired";
  if (normalized === "bonus") return "Bonus";
  if (normalized === "adjusted") return "Manual Adjustment";
  return pointsDelta >= 0 ? "Earned" : "Redeemed";
}

function ledgerRelatedName(row, type) {
  const referenceType = String(row.reference_type || "").toLowerCase();
  const referenceId = String(row.reference_id || "").trim();
  const note = String(row.note || "").trim();
  const refundReference = row.refund_reference || refundReferenceFromNote(note);
  if (referenceType === "refund") {
    return ["Receipt " + (referenceId || "refund"), refundReference ? "Refund " + refundReference : ""].filter(Boolean).join(" - ");
  }
  if (referenceType === "reward_refund") {
    return ["Receipt " + (referenceId || "reward refund"), refundReference ? "Refund " + refundReference : ""].filter(Boolean).join(" - ");
  }
  if (referenceType === "void" || referenceType === "reward_void") return referenceId ? "Receipt " + referenceId : "Voided sale";
  if (referenceType === "reward") return note || (referenceId ? "Reward " + referenceId : "Reward");
  if (referenceType === "sale") return referenceId ? "Purchase " + referenceId : "Purchase";
  if (note) return note;
  if (referenceId) return referenceType ? referenceType + " " + referenceId : referenceId;
  if (type === "Bonus") return "Bonus points";
  if (type === "Expired") return "Expired points";
  if (type === "Manual Adjustment") return "Manual point adjustment";
  return "Loyalty transaction";
}

function refundTypeLabel(value) {
  const normalized = String(value || "").trim().toLowerCase();
  if (normalized === "full") return "Full Refund";
  if (normalized === "partial") return "Partial Refund";
  return "";
}

function refundReferenceFromNote(value) {
  const match = String(value || "").match(/\bRF-[A-Z0-9-]+\b/i);
  return match ? match[0].toUpperCase() : "";
}

function dateToIso(value) {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toISOString();
}

function mysqlDateTime(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 19).replace("T", " ");
}

function rewardQrExpiresAt(createdAt) {
  const base = createdAt ? new Date(createdAt) : new Date();
  if (Number.isNaN(base.getTime())) return mysqlDateTime(new Date(Date.now() + REWARD_QR_EXPIRATION_MINUTES * 60 * 1000));
  return mysqlDateTime(new Date(base.getTime() + REWARD_QR_EXPIRATION_MINUTES * 60 * 1000));
}

function rewardClaimExpiresAtSql() {
  return "COALESCE(expires_at, DATE_ADD(created_at, INTERVAL " + REWARD_QR_EXPIRATION_MINUTES + " MINUTE))";
}

function timeOnly(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (!value || Number.isNaN(date.getTime())) return "";
  return date.toISOString().slice(11, 19);
}

function loyaltyResultFromAccount(account, pointsBalance, options) {
  const meta = options || {};
  return {
    id: Number(account.user_id),
    loyaltyId: Number(account.id),
    loyalty_id: Number(account.id),
    customerId: account.customer_code,
    customer_id: account.customer_code,
    fullName: account.full_name || "",
    email: account.email || "",
    mobile: account.phone || "",
    pointsBalance: Number(pointsBalance || 0),
    points_balance: Number(pointsBalance || 0),
    pointsEarned: Number(meta.pointsEarned || 0),
    points_earned: Number(meta.pointsEarned || 0),
    duplicate: Boolean(meta.duplicate),
    referenceId: meta.referenceId || "",
    reference_id: meta.referenceId || "",
    storeId: meta.storeId === null || meta.storeId === undefined ? null : Number(meta.storeId),
    store_id: meta.storeId === null || meta.storeId === undefined ? null : Number(meta.storeId),
    branchId: meta.storeId === null || meta.storeId === undefined ? null : Number(meta.storeId),
    branch_id: meta.storeId === null || meta.storeId === undefined ? null : Number(meta.storeId),
    storeName: meta.storeName || "",
    store_name: meta.storeName || "",
    branchName: meta.storeName || "",
    branch_name: meta.storeName || "",
    qrPayload: account.qr_payload
  };
}

function nullableLedgerText(value) {
  const text = String(value ?? "").trim();
  return text || null;
}

function ledgerIdempotencyKey(action, accountId, referenceType, referenceId) {
  if (!referenceId) return null;
  return [action, accountId, referenceType || "", referenceId].join(":").slice(0, 190);
}

async function resolveLedgerBranch(connection, options, fallbackReward) {
  const settings = options || {};
  let storeId = nullablePositiveId(settings.storeId || settings.store_id || settings.branchId || settings.branch_id);
  let storeName = nullableLedgerText(settings.storeName || settings.store_name || settings.branchName || settings.branch_name);
  const cashierId = nullablePositiveId(settings.cashierId || settings.cashier_id);
  const cashierName = nullableLedgerText(settings.cashierName || settings.cashier_name);

  if (!storeId && fallbackReward) {
    storeId = nullablePositiveId(fallbackReward.store_id);
    storeName = storeName || nullableLedgerText(fallbackReward.store_name);
  }
  if (!storeId) return { storeId: null, storeName: storeName || null, cashierId, cashierName };
  const branch = await assertActiveBranch(storeId, { connection });
  storeName = storeName || nullableLedgerText(branch.name);
  return { storeId, storeName, cashierId, cashierName };
}

async function listCustomerRewards(pointsBalance, options) {
  const filters = ["is_active = 1", "is_available = 1"];
  const settings = options || {};
  const customerAccountId = nullablePositiveId(settings.customerAccountId || settings.customer_account_id);
  const [rows] = await pool.execute(
    `SELECT redeem_items.id, redeem_items.item_name, redeem_items.product_id, redeem_items.item_code, redeem_items.barcode,
            redeem_items.image_url, redeem_items.required_points, redeem_items.stock_limit,
            redeem_items.store_id, redeem_items.store_name, redeem_items.is_available
     FROM redeem_items
     WHERE ${filters.join(" AND ")}
     ORDER BY required_points ASC, item_name ASC`
  );

  // TiDB does not support a correlated subquery in a JOIN ON condition.
  // Fetch pending claims separately in newest-first order, then attach the
  // first claim for each reward to preserve the existing latest-claim behavior.
  const activeClaimsByReward = new Map();
  if (customerAccountId && rows.length) {
    const [activeClaims] = await pool.execute(
      `SELECT id, customer_account_id, user_id, redeem_item_id, reward_name, reward_image_url,
              points_used, balance_after, redemption_code, qr_token, qr_payload, qr_svg, status,
              ledger_id, claimed_at, cancelled_at, expires_at, created_at, updated_at
       FROM customer_reward_claims_live
       WHERE customer_account_id = ? AND status = 'pending_claim'
       ORDER BY created_at DESC, id DESC`,
      [customerAccountId]
    );
    activeClaims.forEach(function (claim) {
      const rewardId = Number(claim.redeem_item_id || 0);
      if (rewardId > 0 && !activeClaimsByReward.has(rewardId)) {
        activeClaimsByReward.set(rewardId, claim);
      }
    });
  }

  const balance = Number(pointsBalance || 0);
  return rows.map(function (row) {
    const requiredPoints = Number(row.required_points || 0);
    const description = rewardDescription(row);
    const activeClaimRow = activeClaimsByReward.get(Number(row.id));
    const activeClaim = activeClaimRow ? formatRewardClaimRow(activeClaimRow) : null;
    return {
      id: Number(row.id),
      name: row.item_name || "",
      rewardName: row.item_name || "",
      reward_name: row.item_name || "",
      requiredPoints,
      required_points: requiredPoints,
      pointsUsed: requiredPoints,
      points_used: requiredPoints,
      itemCode: row.item_code || "",
      item_code: row.item_code || "",
      productId: row.product_id === null || row.product_id === undefined ? null : Number(row.product_id),
      product_id: row.product_id === null || row.product_id === undefined ? null : Number(row.product_id),
      linkedProductId: row.product_id === null || row.product_id === undefined ? null : Number(row.product_id),
      linked_product_id: row.product_id === null || row.product_id === undefined ? null : Number(row.product_id),
      barcode: row.barcode || "",
      imageUrl: row.image_url || "",
      image_url: row.image_url || "",
      storeId: row.store_id === null || row.store_id === undefined ? null : Number(row.store_id),
      store_id: row.store_id === null || row.store_id === undefined ? null : Number(row.store_id),
      branchId: row.store_id === null || row.store_id === undefined ? null : Number(row.store_id),
      branch_id: row.store_id === null || row.store_id === undefined ? null : Number(row.store_id),
      storeName: row.store_name || "",
      store_name: row.store_name || "",
      branchName: row.store_name || "",
      branch_name: row.store_name || "",
      description,
      rewardDescription: description,
      reward_description: description,
      availability: "Available",
      available: balance >= requiredPoints,
      canRedeem: balance >= requiredPoints,
      can_redeem: balance >= requiredPoints,
      activeClaim,
      active_claim: activeClaim
    };
  });
}

function redeemItemSummary(row) {
  const requiredPoints = Number(row.required_points || 0);
  return {
    id: Number(row.id),
    name: row.item_name || "",
    itemName: row.item_name || "",
    item_name: row.item_name || "",
    requiredPoints,
    required_points: requiredPoints,
    pointsUsed: requiredPoints,
    points_used: requiredPoints,
    itemCode: row.item_code || "",
    item_code: row.item_code || "",
    barcode: row.barcode || "",
    imageUrl: row.image_url || "",
    image_url: row.image_url || "",
    storeId: row.store_id === null || row.store_id === undefined ? null : Number(row.store_id),
    store_id: row.store_id === null || row.store_id === undefined ? null : Number(row.store_id),
    branchId: row.store_id === null || row.store_id === undefined ? null : Number(row.store_id),
    branch_id: row.store_id === null || row.store_id === undefined ? null : Number(row.store_id),
    storeName: row.store_name || "",
    store_name: row.store_name || "",
    branchName: row.store_name || "",
    branch_name: row.store_name || ""
  };
}

async function getCustomerLoyaltyAccountByUser(connection, userId) {
  const [rows] = await connection.execute(
    `SELECT id, user_id, customer_code, qr_payload, qr_svg, points_balance
     FROM customer_loyalty_accounts_live
     WHERE user_id = ?
     LIMIT 1`,
    [userId]
  );
  const row = rows[0];
  if (!row) return null;
  return {
    id: Number(row.id),
    userId: Number(row.user_id),
    customerCode: row.customer_code,
    qrPayload: row.qr_payload,
    qrSvg: row.qr_svg,
    pointsBalance: Number(row.points_balance || 0)
  };
}

async function uniqueCustomerCode(connection) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const code = "CUS-" + crypto.randomBytes(5).toString("hex").toUpperCase();
    const [rows] = await connection.execute("SELECT id FROM customer_loyalty_accounts_live WHERE customer_code = ? LIMIT 1", [code]);
    if (!rows.length) return code;
  }
  throw httpError(500, "Unable to generate a unique customer ID.");
}

async function uniqueRedemptionCode(connection) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const code = "RWD-" + crypto.randomBytes(5).toString("hex").toUpperCase();
    const [rows] = await connection.execute("SELECT id FROM customer_reward_claims_live WHERE redemption_code = ? LIMIT 1", [code]);
    if (!rows.length) return code;
  }
  throw httpError(500, "Unable to generate a unique redemption code.");
}

function qrSvgFor(payload) {
  const qr = qrFactory(0, "M");
  qr.addData(payload);
  qr.make();
  return qr.createSvgTag({ scalable: true, margin: 2 });
}

function normalizeQrLookup(value) {
  const raw = String(value || "").trim();
  if (!raw) return null;
  if (raw.startsWith(QR_PREFIX)) {
    return {
      customerCode: raw.slice(QR_PREFIX.length),
      qrPayload: raw
    };
  }
  if (raw.startsWith(REWARD_CLAIM_PREFIX)) {
    const tokenOrCode = raw.slice(REWARD_CLAIM_PREFIX.length).trim();
    return tokenOrCode ? {
      customerCode: "",
      qrPayload: raw,
      rewardClaimToken: tokenOrCode
    } : null;
  }
  if (/^QR\d+$/i.test(raw)) {
    return {
      customerCode: raw,
      qrPayload: QR_PREFIX + raw
    };
  }
  if (/^RWD\d+$/i.test(raw)) {
    return {
      customerCode: "",
      qrPayload: REWARD_CLAIM_PREFIX + raw
    };
  }
  if (/^CUS[A-Z0-9]{3,}$/i.test(raw)) {
    return {
      customerCode: raw,
      qrPayload: QR_PREFIX + raw
    };
  }
  return {
    customerCode: raw,
    qrPayload: QR_PREFIX + raw
  };
}

function normalizeRewardClaimLookup(value) {
  const raw = String(value || "").trim();
  if (!raw) return null;

  if (raw.toUpperCase().startsWith(REWARD_CLAIM_PREFIX)) {
    const tokenOrCode = raw.slice(REWARD_CLAIM_PREFIX.length).trim();
    return tokenOrCode ? {
      qrToken: tokenOrCode,
      redemptionCode: isRewardRedemptionCode(tokenOrCode) ? tokenOrCode : null,
      qrPayload: raw
    } : null;
  }

  if (raw.toUpperCase().startsWith(LOYALTY_REWARD_PREFIX)) {
    const redemptionCode = raw.slice(LOYALTY_REWARD_PREFIX.length).trim();
    return redemptionCode ? { qrToken: null, redemptionCode, qrPayload: raw } : null;
  }

  if (raw.charAt(0) === "{") {
    try {
      const payload = JSON.parse(raw);
      const type = String(payload.type || payload.qrType || payload.qr_type || "").trim().toUpperCase();
      if (type === "LOYALTY_REWARD") {
        const redemptionCode = String(payload.redemption_code || payload.redemptionCode || "").trim();
        const token = String(payload.token || payload.qrToken || payload.qr_token || "").trim();
        if (redemptionCode || token) {
          return {
            qrToken: token || null,
            redemptionCode: redemptionCode || null,
            qrPayload: raw
          };
        }
      }
    } catch (error) {
      return null;
    }
  }

  return {
    qrToken: raw,
    redemptionCode: isRewardRedemptionCode(raw) ? raw : null,
    qrPayload: raw
  };
}

function isRewardRedemptionCode(value) {
  return /^R(?:WD|DM)-[A-Z0-9-]+$/i.test(String(value || "").trim());
}

function logRewardQrTrace(step, details) {
  console.info("[loyalty-reward-qr]", step, details || {});
}

function rewardDescription(row) {
  return "";
}

function rewardPreviewError(status, message) {
  return httpError(status, message);
}

function rewardClaimPreviewStoreId(context) {
  const storeId = Number(context && (context.storeId || context.store_id || context.branchId || context.branch_id));
  return Number.isInteger(storeId) && storeId > 0 ? storeId : null;
}

async function assertRewardClaimPreviewAvailable(connection, claimRow, context) {
  const redeemItemId = nullablePositiveId(claimRow && claimRow.redeem_item_id);
  const [rewardRows] = redeemItemId
  ? await connection.execute(
    `SELECT redeem_items.id,
            redeem_items.product_id AS redeem_product_id,
            redeem_items.barcode AS redeem_barcode,
            redeem_items.item_code AS redeem_item_code,
            redeem_items.store_id AS redeem_store_id
     FROM redeem_items
     WHERE redeem_items.id = ?
     LIMIT 1
     FOR UPDATE`,
    [redeemItemId]
  )
  : [[]];

  const liveReward = rewardRows[0] || null;
  const reward = liveReward || {
  redeem_product_id: claimRow.reward_product_id,
  redeem_barcode: claimRow.reward_barcode,
  redeem_item_code: claimRow.reward_item_code,
  redeem_store_id: claimRow.reward_store_id
  };
  if (!liveReward && !nullablePositiveId(claimRow.reward_product_id) &&
    !nullableText(claimRow.reward_barcode) && !nullableText(claimRow.reward_item_code)) {
  throw rewardPreviewError(400, "Reward item is no longer available.");
  }
  if (liveReward) {
  await connection.execute(
    `UPDATE customer_reward_claims_live
     SET reward_product_id = COALESCE(reward_product_id, ?),
         reward_barcode = COALESCE(reward_barcode, ?),
         reward_item_code = COALESCE(reward_item_code, ?),
         reward_store_id = COALESCE(reward_store_id, ?)
     WHERE id = ?
       AND status = 'pending_claim'`,
    [
      nullablePositiveId(liveReward.redeem_product_id),
      nullableText(liveReward.redeem_barcode),
      nullableText(liveReward.redeem_item_code),
      nullablePositiveId(liveReward.redeem_store_id),
      claimRow.id
    ]
  );
  claimRow.reward_product_id = claimRow.reward_product_id || liveReward.redeem_product_id;
  claimRow.reward_barcode = claimRow.reward_barcode || liveReward.redeem_barcode;
  claimRow.reward_item_code = claimRow.reward_item_code || liveReward.redeem_item_code;
  claimRow.reward_store_id = claimRow.reward_store_id || liveReward.redeem_store_id;
  }

  const storeId = rewardClaimPreviewStoreId(context);
  const rewardStoreId = nullablePositiveId(reward.redeem_store_id);
  if (storeId && rewardStoreId && Number(rewardStoreId) !== Number(storeId)) {
    throw rewardPreviewError(403, "Reward item belongs to another branch.");
  }
  if (!storeId) return;

  const linkedProductId = nullablePositiveId(reward.redeem_product_id);
  const barcode = String(reward.redeem_barcode || "").trim();
  const itemCode = String(reward.redeem_item_code || "").trim();
  if (!linkedProductId && !barcode && !itemCode) {
    throw rewardPreviewError(400, "Reward validation failed: linked product not found.");
  }

  const [productRows] = linkedProductId
    ? await connection.execute(
      `SELECT id, name, track_stock
       FROM products
       WHERE id = ?
       LIMIT 1`,
      [linkedProductId]
    )
    : await connection.execute(
      `SELECT id, name, track_stock
       FROM products
       WHERE (barcode = ? OR product_code = ?)
       LIMIT 1`,
      [barcode || itemCode || "", itemCode || barcode || ""]
    );

  const product = productRows[0];
  if (!product) throw rewardPreviewError(400, "Reward validation failed: linked product not found.");

  if (!Number(product.track_stock || 0)) return;

  const [inventoryRows] = await connection.execute(
    "SELECT in_stock FROM product_store_inventory WHERE product_id = ? AND store_id = ? LIMIT 1",
    [product.id, storeId]
  );
  const inventoryRecord = inventoryRows[0];
  const availableStock = inventoryRecord ? Number(inventoryRecord.in_stock || 0) : 0;
  if (!inventoryRecord || availableStock <= 0) {
    throw rewardPreviewError(400, "Reward item is out of stock.");
  }
}

function userIdFrom(user) {
  const id = Number(user && user.id || 0);
  return Number.isInteger(id) && id > 0 ? id : 0;
}

function nullablePositiveId(value) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
}

function isDuplicateConstraintError(error) {
  if (!error) return false;
  if (error.code === "ER_DUP_KEYNAME" || error.code === "ER_FK_DUP_NAME") return true;
  return error.code === "ER_CANT_CREATE_TABLE" && /duplicate key|errno:\s*121/i.test(String(error.sqlMessage || error.message || ""));
}

async function previewRewardByQrToken(rawValue, context) {
  await ensureCustomerLoyaltyTables();
  const lookup = normalizeRewardClaimLookup(rawValue);
  if (!lookup || (!lookup.qrToken && !lookup.redemptionCode)) throw httpError(400, "Invalid reward QR code.");
  const query = `SELECT * FROM customer_reward_claims_live WHERE qr_token = ? OR redemption_code = ? OR qr_payload = ? LIMIT 1`;
  logRewardQrTrace("scanner.preview.lookup", {
    rawQrValue: String(rawValue || "").trim(),
    parsedQrValue: lookup,
    databaseQuery: query,
    queryParams: {
      qrToken: lookup.qrToken,
      redemptionCode: lookup.redemptionCode,
      qrPayload: lookup.qrPayload
    }
  });

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute(
      `SELECT id, customer_account_id, user_id, redeem_item_id,
              reward_product_id, reward_barcode, reward_item_code, reward_store_id, reward_name,
              reward_image_url, points_used, balance_after, redemption_code,
              qr_token, qr_payload, qr_svg, status, ledger_id, transaction_id,
              claimed_by_user_id, claimed_by_name, claimed_store_id, claimed_store_name,
              claimed_at, cancelled_at, expires_at, created_at, updated_at
       FROM customer_reward_claims_live
       WHERE (? IS NOT NULL AND qr_token = ?)
          OR (? IS NOT NULL AND redemption_code = ?)
          OR (? IS NOT NULL AND qr_payload = ?)
       LIMIT 1
       FOR UPDATE`,
      [lookup.qrToken, lookup.qrToken, lookup.redemptionCode, lookup.redemptionCode, lookup.qrPayload, lookup.qrPayload]
    );

    const claimRow = rows[0];
    logRewardQrTrace("scanner.preview.result", {
      recordsFound: rows.length,
      result: claimRow ? {
        id: Number(claimRow.id),
        customerId: Number(claimRow.customer_account_id),
        rewardId: claimRow.redeem_item_id === null || claimRow.redeem_item_id === undefined ? null : Number(claimRow.redeem_item_id),
        redemptionCode: claimRow.redemption_code,
        qrToken: claimRow.qr_token,
        qrPayload: claimRow.qr_payload,
        status: claimRow.status
      } : null
    });
    if (!claimRow) throw httpError(404, "Reward claim was not found.");

    const status = normalizeRewardClaimStatus(claimRow.status);
    if (status !== "pending_claim") {
      if (status === "claimed") {
        throw httpError(400, "This Reward QR Code has already been redeemed.");
      }
      if (status === "expired") {
        throw httpError(400, "This Reward QR Code has expired.");
      }
      throw httpError(400, "The scanned QR Code is invalid, expired, or no longer available.");
    }
    const expirationResult = await expirePendingRewardClaimsInTransaction(connection, { claimIds: [claimRow.id] });
    if (expirationResult.expiredCount > 0) {
      await connection.commit();
      throw httpError(400, "This Reward QR Code has expired.");
    }

    await assertRewardClaimPreviewAvailable(connection, claimRow, context);

    const [customerRows] = await connection.execute(
      `SELECT users.full_name
       FROM customer_loyalty_accounts_live
       JOIN users ON users.id = customer_loyalty_accounts_live.user_id
       WHERE customer_loyalty_accounts_live.id = ?
       LIMIT 1`,
      [claimRow.customer_account_id]
    );

    const customerName = customerRows[0] ? customerRows[0].full_name || "" : "";

    const result = {
      message: "Reward claim is pending confirmation.",
      claim: formatRewardClaimRow(claimRow),
      customerName,
      customer_name: customerName,
      redemptionCode: claimRow.redemption_code,
      redemption_code: claimRow.redemption_code,
      pointsUsed: Number(claimRow.points_used || 0),
      points_used: Number(claimRow.points_used || 0)
    };
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

async function finalizeRewardClaimByQrToken(rawValue, context) {
  await ensureCustomerLoyaltyTables();
  const lookup = normalizeRewardClaimLookup(rawValue);
  if (!lookup || (!lookup.qrToken && !lookup.redemptionCode)) throw httpError(400, "Invalid reward QR code.");
  const query = `SELECT * FROM customer_reward_claims_live WHERE qr_token = ? OR redemption_code = ? OR qr_payload = ? LIMIT 1`;
  logRewardQrTrace("scanner.finalize.lookup", {
    rawQrValue: String(rawValue || "").trim(),
    parsedQrValue: lookup,
    databaseQuery: query,
    queryParams: {
      qrToken: lookup.qrToken,
      redemptionCode: lookup.redemptionCode,
      qrPayload: lookup.qrPayload
    }
  });

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute(
      `SELECT id, customer_account_id, user_id, redeem_item_id, reward_name,
              reward_image_url, points_used, balance_after, redemption_code,
              qr_token, qr_payload, qr_svg, status, ledger_id, transaction_id,
              claimed_by_user_id, claimed_by_name, claimed_store_id, claimed_store_name,
              claimed_at, cancelled_at, expires_at, created_at, updated_at
       FROM customer_reward_claims_live
       WHERE (? IS NOT NULL AND qr_token = ?)
          OR (? IS NOT NULL AND redemption_code = ?)
          OR (? IS NOT NULL AND qr_payload = ?)
       LIMIT 1
       FOR UPDATE`,
      [lookup.qrToken, lookup.qrToken, lookup.redemptionCode, lookup.redemptionCode, lookup.qrPayload, lookup.qrPayload]
    );

    const claimRow = rows[0];
    logRewardQrTrace("scanner.finalize.result", {
      recordsFound: rows.length,
      result: claimRow ? {
        id: Number(claimRow.id),
        customerId: Number(claimRow.customer_account_id),
        rewardId: claimRow.redeem_item_id === null || claimRow.redeem_item_id === undefined ? null : Number(claimRow.redeem_item_id),
        redemptionCode: claimRow.redemption_code,
        qrToken: claimRow.qr_token,
        qrPayload: claimRow.qr_payload,
        status: claimRow.status
      } : null
    });
    if (!claimRow) throw httpError(404, "Reward claim was not found.");

    const status = normalizeRewardClaimStatus(claimRow.status);
    if (status !== "pending_claim") {
      if (status === "claimed") throw httpError(400, "This Reward QR Code has already been redeemed.");
      if (status === "expired") throw httpError(400, "This Reward QR Code has expired.");
      throw httpError(400, "This reward has already been processed.");
    }
    const expirationResult = await expirePendingRewardClaimsInTransaction(connection, { claimIds: [claimRow.id] });
    if (expirationResult.expiredCount > 0) {
      await connection.commit();
      throw httpError(400, "This Reward QR Code has expired.");
    }

    throw httpError(400, "Reward claims are completed only when the cashier confirms the sale.");
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

module.exports = {
  QR_PREFIX,
  LOYALTY_REWARD_PREFIX,
  addCustomerPoints,
  addCustomerPointsByAccount,
  addCustomerPointsInTransaction,
  adjustCustomerLoyaltyPoints,
  calculateLoyaltyPointsForPurchase,
  createCustomerLoyaltyAccount,
  ensureCustomerLoyaltyTables,
  expireAllCustomerPoints,
  expireCustomerPoints,
  expireCustomerPointsInTransaction,
  syncCustomerLoyaltyPointExpirationPolicy,
  expirePendingRewardClaims,
  expirePendingRewardClaimsInTransaction,
  getCustomerDashboard,
  getCustomerRewardClaimStatus,
  getLoyaltyConfiguration,
  getCustomerPointsHistory,
  listCustomerRewardClaims,
  listLoyaltyAdjustmentAudit,
  listCustomerRedeemableRewards,
  lookupCustomerByQr,
  redeemCustomerReward,
  previewRewardByQrToken,
  finalizeRewardClaimByQrToken,
  searchLoyaltyCustomers,
  __test: {
    assertRewardClaimPreviewAvailable
  }
};
