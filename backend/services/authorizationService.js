const bcrypt = require("bcryptjs");
const pool = require("../config/database");
const { ensureEmployeeTables, ensureCashierTransactionTables } = require("./databaseSchemaService");
const { nullablePositiveInteger, nullableText } = require("../utils/dataHelpers");
const { httpError } = require("../utils/httpError");
const { accessibleStoreIds, hasAllBranchAccess } = require("../utils/storeAccess");
const { AUTHORIZATION_ERRORS, authorizationError } = require("../utils/authorizationErrors");
const {
  normalizeReceiptNumber,
  receiptNumberWithoutNbspSql
} = require("./transactionNumberService");

const AUTH_ROLES = new Set(["owner", "manager"]);
const PLACEHOLDER_TEXT = new Set(["", "n/a", "na", "unnamed item", "uncategorized", "unknown cashier", "unknown approver", "not available"]);
const INTERNAL_DRAFT_PREFIX = "sakamotoCashierDraft:";

function requesterName(user) {
  return nullableText(user?.fullName || user?.full_name || user?.name || user?.username || user?.email) || "System";
}

function normalizePin(pin) {
  return String(pin || "").replace(/\D/g, "").slice(0, 6);
}

function normalizeActionType(actionType) {
  const value = nullableText(actionType || "");
  if (!value) return "Manager Override";
  return value.slice(0, 80);
}

async function authorizeManagerOverride(body, requester, trustedStoreId) {
  await ensureEmployeeTables();
  const payload = body || {};
  const pin = normalizePin(payload.pin || payload.authorizationPin || payload.authorization_pin);
  const username = nullableText(payload.username) || nullableText(payload.email) || nullableText(payload.identifier) ||
    nullableText(payload.managerUsername) || nullableText(payload.manager_username) ||
    nullableText(payload.approverUsername) || nullableText(payload.approver_username);
  const reason = nullableText(payload.reason);
  const actionType = normalizeActionType(payload.actionType || payload.action_type);
  const rawTransactionReference = nullableText(payload.transactionReference || payload.transaction_reference || payload.receiptNumber || payload.receipt_number);
  const reasonRequired = Boolean(payload.reasonRequired || payload.reason_required) ||
    actionType === "Apply Restricted Discount";
  const detail = sanitizeAuthorizationDetail(payload.detail || payload.auditDetail || payload.audit_detail);
  const transactionReference = officialTransactionReference(actionType, rawTransactionReference, detail);
  if (rawTransactionReference && rawTransactionReference !== transactionReference && detail) {
    detail.sourceTransactionReference = rawTransactionReference;
  }
  validateVoidReason(actionType, reason);
  validateVoidAuditPayload(actionType, detail, payload);
  let branch = {
    storeId: managerOverrideBranchId(payload, requester, trustedStoreId),
    storeName: ""
  };

  if (!pin || !/^\d{4,6}$/.test(pin)) {
    const pinError = pin ? authorizationError("incorrectPin") : authorizationError("required");
    await logAuthorizationAttempt({
      actionType,
      approver: null,
      requester,
      branch,
      reason,
      detail,
      transactionReference,
      status: "denied",
      failureReason: pinError.publicMessage
    });
    throw pinError;
  }
  if (reasonRequired && !reason) {
    await logAuthorizationAttempt({
      actionType,
      approver: null,
      requester,
      branch,
      reason,
      detail,
      transactionReference,
      status: "denied",
      failureReason: AUTHORIZATION_ERRORS.required.message
    });
    throw authorizationError("required");
  }

  branch = await resolveBranch(payload, transactionReference, requester, trustedStoreId);
  if (!branch.storeId) {
    await logAuthorizationAttempt({
      actionType,
      requester,
      branch,
      reason,
      detail,
      transactionReference,
      status: "denied",
      failureReason: AUTHORIZATION_ERRORS.required.message
    });
    throw authorizationError("required");
  }
  const authorizationResult = await evaluateApproverPinAuthorization({
    pin,
    username,
    requester,
    storeId: branch.storeId
  });
  if (!authorizationResult.approver) {
    await logAuthorizationAttempt({
      actionType,
      approver: authorizationResult.checkedApprover || null,
      requester,
      branch,
      reason,
      detail,
      transactionReference,
      status: "denied",
      failureReason: authorizationResult.failureReason || AUTHORIZATION_ERRORS.incorrectPin.message
    });
    throw authorizationError(authorizationResult.failureCode || "incorrectPin");
  }
  const approver = authorizationResult.approver;

  const logId = await logAuthorizationAttempt({
    actionType,
    approver,
    requester,
    branch,
    reason,
    detail,
    transactionReference,
    status: "approved",
    failureReason: null
  });
  auditLog("authorization.approved", {
    authorizationId: logId,
    actionType,
    transactionReference,
    requesterId: requester?.id || null,
    approverId: approver.id || null,
    storeId: branch.storeId || null
  });
  if (actionType === "Void Item") {
    await logVoidedItemAction({
      authorizationLogId: logId,
      approver,
      requester,
      branch,
      reason,
      transactionReference,
      detail
    });
  }
  if (actionType === "Void Sale" && !payload.skipVoidSaleLog && !payload.skip_void_sale_log) {
    await ensureCashierTransactionTables();
    await logVoidedSaleAction({
      authorizationLogId: logId,
      approver,
      requester,
      branch,
      reason,
      transactionReference,
      detail
    });
  }

  return {
    authorization: {
      id: logId,
      actionType,
      approvedBy: approver.full_name,
      approvedById: approver.id,
      approvedRole: titleRole(approver.role),
      branch: branch.storeName || "",
      branchId: branch.storeId || null,
      reason: reason || "",
      detail: detail || null,
      transactionReference: transactionReference || "",
      createdAt: new Date().toISOString()
    }
  };
}

function validateVoidAuditPayload(actionType, detail, payload) {
  if (actionType === "Void Item") {
    const productName = validText(detail && (detail.itemName || detail.item_name || detail.productName || detail.product_name));
    const productId = nullablePositiveInteger(detail && (detail.productId || detail.product_id));
    const quantity = numberValue(detail && (detail.quantityVoided ?? detail.quantity_voided));
    const unitPrice = numberValue(detail && (detail.unitPrice ?? detail.unit_price));
    const total = numberValue(detail && (detail.totalAmountVoided ?? detail.total_amount_voided));
    const currentQuantity = numberValue(detail && (detail.currentQuantity ?? detail.current_quantity));
    const isRewardVoid = isRewardVoidDetail(detail);
    if ((!productId && !productName) || quantity <= 0 || (currentQuantity > 0 && quantity > currentQuantity) || (!isRewardVoid && unitPrice <= 0 && total <= 0)) {
      auditLog("void_item.validation_failed", {
        hasDetail: Boolean(detail),
        productId: productId || null,
        productName: productName || "",
        isRewardVoid,
        quantity,
        unitPrice,
        total,
        currentQuantity
      });
      throw authorizationError("required");
    }
  }

  if (actionType === "Void Sale" && !payload.skipVoidSaleLog && !payload.skip_void_sale_log) {
    const items = Array.isArray(detail && detail.items) ? detail.items : [];
    const finalAmount = numberValue(detail && (detail.finalAmount ?? detail.final_amount ?? detail.totalSaleAmount ?? detail.total_sale_amount ?? detail.total));
    const subtotal = numberValue(detail && (detail.originalTotal ?? detail.original_total ?? detail.subtotal ?? detail.subtotalAmount ?? detail.subtotal_amount));
    const invalidItems = items.filter(function (item) {
      const unitPrice = Number(item.unitPrice ?? item.unit_price ?? item.price);
      const hasProductIdentity = nullablePositiveInteger(item.productId || item.product_id || item.id) || isRewardVoidDetail(item);
      return !hasProductIdentity ||
        !validText(item.name || item.itemName || item.item_name || item.productName || item.product_name) ||
        numberValue(item.quantity) <= 0 ||
        !Number.isFinite(unitPrice) ||
        unitPrice < 0;
    });
    if (!items.length || invalidItems.length || (finalAmount <= 0 && subtotal <= 0)) {
      auditLog("void_sale.validation_failed", {
        hasDetail: Boolean(detail),
        itemCount: items.length,
        invalidItemCount: invalidItems.length,
        finalAmount,
        subtotal
      });
      throw authorizationError("required");
    }
  }
}

function validateVoidReason(actionType, reason) {
  if (actionType !== "Void Item" && actionType !== "Void Sale") return;
  if (!validText(reason)) {
    auditLog("void_reason.validation_failed", { actionType, reason: reason || "" });
    throw authorizationError("required");
  }
}

function officialTransactionReference(actionType, rawReference, detail) {
  const existing = nullableText(rawReference || detail?.transactionNumber || detail?.transaction_number || detail?.receiptNumber || detail?.receipt_number);
  if ((actionType === "Void Item" || actionType === "Void Sale") && (!existing || existing.startsWith(INTERNAL_DRAFT_PREFIX))) {
    const prefix = actionType === "Void Item" ? "VOID-ITEM" : "VOID-SALE";
    const now = new Date();
    const stamp = now.toISOString().replace(/[-:TZ.]/g, "").slice(0, 14);
    const suffix = String(Math.floor(Math.random() * 10000)).padStart(4, "0");
    return prefix + "-" + stamp + "-" + suffix;
  }
  return existing;
}

async function findApproverCandidatesByIdentity(username) {
  const identifier = nullableText(username);
  if (!identifier) return [];
  const [rows] = await pool.execute(
    `SELECT users.id, users.username, users.email, users.full_name, users.authorization_pin_hash,
            users.authorization_pin_must_change, users.available_all_stores,
            users.is_active, users.is_activated,
            roles.name AS role,
            (SELECT GROUP_CONCAT(user_stores.store_id ORDER BY user_stores.store_id)
             FROM user_stores
             WHERE user_stores.user_id = users.id) AS store_ids
     FROM users
     JOIN roles ON roles.id = users.role_id
     WHERE LOWER(TRIM(users.username)) = LOWER(?)
        OR LOWER(TRIM(users.email)) = LOWER(?)
        OR LOWER(TRIM(users.full_name)) = LOWER(?)
     ORDER BY users.id ASC`,
    [identifier, identifier, identifier]
  );
  return rows.map(mapApproverRow);
}

async function findApproverByPin(pin, username) {
  const normalizedUsername = nullableText(username);
  if (!normalizedUsername) return null;
  const candidates = await findApproverCandidatesByIdentity(normalizedUsername);
  if (candidates.length !== 1) return null;
  const candidate = candidates[0];
  if (!candidate.authorization_pin_hash || !(await bcrypt.compare(normalizePin(pin), candidate.authorization_pin_hash))) return null;
  return Number(candidate.is_active) === 1 &&
    Number(candidate.is_activated) === 1 &&
    Number(candidate.authorization_pin_must_change) !== 1
    ? candidate
    : null;
}

async function resolveAuthorizedApproverByPin(options) {
  const result = await evaluateApproverPinAuthorization(options || {});
  if (result.approver) return result.approver;
  throw authorizationError(result.failureCode || "incorrectPin");
}

async function evaluateApproverPinAuthorization(options) {
  const payload = options || {};
  const pin = normalizePin(payload.pin);
  const storeId = authorizationBranchId(payload, payload.requester);
  if (!pin || !/^\d{4,6}$/.test(pin)) {
    return authorizationFailure(pin ? "incorrectPin" : "required");
  }

  const username = nullableText(payload.username) || nullableText(payload.email) || nullableText(payload.identifier);
  if (!username) return authorizationFailure("required");
  const identifiedCandidates = await findApproverCandidatesByIdentity(username);
  if (!identifiedCandidates.length) return authorizationFailure("accountNotFound");
  if (identifiedCandidates.length !== 1) return authorizationFailure("accountAmbiguous");
  const candidate = identifiedCandidates[0];
  if (!candidate.authorization_pin_hash || !(await bcrypt.compare(pin, candidate.authorization_pin_hash))) {
    return authorizationFailure("incorrectPin", candidate);
  }
  if (Number(candidate.is_active) !== 1 || Number(candidate.is_activated) !== 1) {
    return authorizationFailure("accountInactive", candidate);
  }
  if (Number(candidate.authorization_pin_must_change) === 1) {
    return authorizationFailure("incorrectPin", candidate);
  }
  if (!isAuthorizedApproverRole(candidate)) {
    return authorizationFailure("unauthorizedRole", candidate);
  }
  const requesterId = nullablePositiveInteger(payload.requester?.id);
  if (!payload.allowRequester && requesterId && Number(candidate.id) === requesterId) {
    return authorizationFailure("unauthorizedRole", candidate);
  }
  if (await approverCanAccessCurrentBranch(candidate, storeId)) {
    return { approver: candidate, checkedApprover: candidate, failureReason: null };
  }
  return authorizationFailure("unauthorizedBranch", candidate);
}

function authorizationFailure(type, checkedApprover) {
  const error = AUTHORIZATION_ERRORS[type];
  return {
    approver: null,
    checkedApprover: checkedApprover || null,
    failureReason: error.message,
    failureCode: error.code
  };
}

async function resolveBranch(payload, transactionReference, requester, trustedStoreId) {
  let storeId = managerOverrideBranchId(payload, requester, trustedStoreId);
  let storeName = "";

  if (!storeId && transactionReference) {
    const normalizedReference = receiptNumberWithoutNbspSql("cashier_transactions.reference_number");
    const [rows] = await pool.execute(
      `SELECT cashier_transactions.store_id, stores.name AS store_name
       FROM cashier_transactions
       LEFT JOIN stores ON stores.id = cashier_transactions.store_id
       WHERE cashier_transactions.reference_number = ? OR ${normalizedReference} = ? OR cashier_transactions.id = ?
       LIMIT 1`,
      [transactionReference, normalizeReceiptNumber(transactionReference), Number(transactionReference) || 0]
    );
    if (rows[0]) {
      storeId = rows[0].store_id ? Number(rows[0].store_id) : null;
      storeName = rows[0].store_name || storeName;
    }
  }

  if (storeId) {
    const [rows] = await pool.execute("SELECT name FROM stores WHERE id = ? LIMIT 1", [storeId]);
    storeName = rows[0]?.name || authorizationBranchName(payload, requester);
  }

  return { storeId, storeName };
}

function managerOverrideBranchId(payload, requester, trustedStoreId) {
  const trustedId = nullablePositiveInteger(trustedStoreId);
  if (trustedId) return trustedId;

  const sessionBranchId = requesterCurrentBranchId(requester);
  if (sessionBranchId) return sessionBranchId;

  const requestedId = authorizationBranchId(payload, null);
  if (!requestedId) return null;
  if (hasAllBranchAccess(requester) || accessibleStoreIds(requester || {}).includes(requestedId)) {
    return requestedId;
  }
  return null;
}

async function validateApproverBranchAccess(approver, storeId) {
  if (await approverCanAccessCurrentBranch(approver, storeId)) return;
  throw authorizationError("unauthorizedBranch");
}

async function approverCanAccessStore(approver, storeId) {
  return approverCanAccessCurrentBranch(approver, storeId);
}

async function approverCanAccessCurrentBranch(approver, storeId) {
  const id = nullablePositiveInteger(storeId);
  if (!isAuthorizedApproverRole(approver) || !id) return false;
  if (approverHasAllBranchAccess(approver)) return true;
  const assignedIds = approverAssignedStoreIds(approver);
  if (assignedIds.length) return assignedIds.includes(id);
  const [rows] = await pool.execute(
    "SELECT 1 FROM user_stores WHERE user_id = ? AND store_id = ? LIMIT 1",
    [approver.id, id]
  );
  return Boolean(rows.length);
}

function authorizationBranchId(payload, requester) {
  const source = payload || {};
  const detail = source.detail || source.auditDetail || source.audit_detail || {};
  return nullablePositiveInteger(source.storeId || source.store_id || source.branchId || source.branch_id) ||
    nullablePositiveInteger(detail.storeId || detail.store_id || detail.branchId || detail.branch_id) ||
    requesterCurrentBranchId(requester);
}

function authorizationBranchName(payload, requester) {
  const source = payload || {};
  const detail = source.detail || source.auditDetail || source.audit_detail || {};
  return nullableText(source.storeName || source.store_name || source.branchName || source.branch_name) ||
    nullableText(detail.storeName || detail.store_name || detail.branchName || detail.branch_name) ||
    nullableText(requester && (requester.activeBranchName || requester.active_branch_name || requester.branchName || requester.branch_name || requester.storeName || requester.store_name));
}

function requesterCurrentBranchId(requester) {
  const explicit = nullablePositiveInteger(requester && (
    requester.activeBranchId ||
    requester.active_branch_id ||
    requester.branchId ||
    requester.branch_id ||
    requester.storeId ||
    requester.store_id
  ));
  if (explicit) return explicit;
  const storeIds = accessibleStoreIds(requester || {});
  return storeIds.length === 1 ? storeIds[0] : null;
}

function isAuthorizedApproverRole(approver) {
  return AUTH_ROLES.has(String(approver && approver.role || "").toLowerCase());
}

function approverHasAllBranchAccess(approver) {
  const role = String(approver && approver.role || "").toLowerCase();
  if (!isAuthorizedApproverRole(approver)) return false;
  if (role === "admin") return true;
  const grant = approver && (approver.available_all_stores ?? approver.availableAllStores ?? approver.allBranchAccess ?? approver.all_branch_access);
  return grant === true || grant === 1 || String(grant || "").toLowerCase() === "true" || String(grant || "") === "1";
}

function approverAssignedStoreIds(approver) {
  const sources = approver ? [
    approver.assignedStoreIds,
    approver.assigned_store_ids,
    approver.storeIds,
    approver.store_ids,
    approver.branchIds,
    approver.branch_ids,
    approver.accessibleBranches,
    approver.accessible_branches
  ] : [];
  let rawIds = [];
  for (const source of sources) {
    if (Array.isArray(source) && source.length) {
      rawIds = source;
      break;
    }
    if (!Array.isArray(source) && nullableText(source)) {
      rawIds = source;
      break;
    }
  }
  const values = Array.isArray(rawIds) ? rawIds.slice() : String(rawIds || "").split(",");
  return Array.from(new Set(values.map(Number).filter(function (id) {
    return Number.isInteger(id) && id > 0;
  })));
}

function authorizationScopeForApprover(approver, currentStoreId) {
  const role = String(approver && approver.role || "").toLowerCase();
  if (approverHasAllBranchAccess(approver)) {
    return {
      role,
      allStores: true,
      all_stores: true,
      canSelectStore: true,
      can_select_store: true,
      fixedStoreId: null,
      fixed_store_id: null,
      allowedStoreIds: []
    };
  }

  const storeIds = approverAssignedStoreIds(approver);
  const currentId = nullablePositiveInteger(currentStoreId);
  const canSelectStore = storeIds.length > 1;
  return {
    role,
    allStores: false,
    all_stores: false,
    canSelectStore,
    can_select_store: canSelectStore,
    fixedStoreId: canSelectStore ? null : currentId,
    fixed_store_id: canSelectStore ? null : currentId,
    allowedStoreIds: canSelectStore ? storeIds : (currentId ? [currentId] : [])
  };
}

function mapApproverRow(row) {
  const assignedStoreIds = approverAssignedStoreIds(row || {});
  return Object.assign({}, row, {
    storeIds: assignedStoreIds,
    assignedStoreIds,
    assigned_store_ids: assignedStoreIds,
    availableAllStores: Boolean(row && Number(row.available_all_stores)),
    available_all_stores: Boolean(row && Number(row.available_all_stores))
  });
}

async function logAuthorizationAttempt(details) {
  const approver = details.approver || {};
  const branch = details.branch || {};
  const detailJson = details.detail ? JSON.stringify(details.detail) : null;
  const [result] = await pool.execute(
    `INSERT INTO pos_authorization_audit_logs
     (action_type, approved_by, approved_by_name, approved_role, requested_by, requested_by_name,
      store_id, store_name, reason, detail_json, transaction_reference, authorization_status, failure_reason)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      details.actionType,
      approver.id || null,
      approver.full_name || null,
      approver.role ? titleRole(approver.role) : null,
      details.requester?.id || null,
      requesterName(details.requester),
      branch.storeId || null,
      branch.storeName || null,
      details.reason || null,
      detailJson,
      details.transactionReference || null,
      details.status,
      details.failureReason || null
    ]
  );
  auditLog("authorization.insert", {
    authorizationId: result.insertId,
    actionType: details.actionType,
    status: details.status,
    transactionReference: details.transactionReference || null,
    storeId: branch.storeId || null
  });
  return result.insertId;
}

async function logVoidedItemAction(details) {
  const detail = details.detail || {};
  const quantityVoided = numberValue(detail.quantityVoided ?? detail.quantity_voided);
  const unitPrice = moneyValue(detail.unitPrice ?? detail.unit_price);
  const totalSource = detail.totalAmountVoided ?? detail.total_amount_voided;
  const totalAmountVoided = totalSource === undefined || totalSource === null || String(totalSource).trim() === ""
    ? moneyValue(quantityVoided * unitPrice)
    : moneyValue(totalSource);
  const productId = nullablePositiveInteger(detail.productId || detail.product_id);
  const product = await findVoidItemProduct(productId);
  const receiptNumber = nullableText(detail.receiptNumber || detail.receipt_number);
  const cashierId = nullablePositiveInteger(details.requester?.id);
  const cashierName = requesterName(details.requester);
  const isRewardVoid = isRewardVoidDetail(detail);
  const itemName = validText(product?.name || detail.itemName || detail.item_name || detail.productName || detail.product_name);
  const category = validText(product?.category || detail.category || detail.itemCategory || detail.item_category);
  const productSku = nullableText(detail.productSku || detail.product_sku || detail.sku || detail.productCode || detail.product_code || detail.rewardRedemptionCode || detail.reward_redemption_code || product?.product_code || product?.barcode);
  const inventoryRestored = detail.inventoryRestored === true || detail.inventory_restored === true || String(detail.inventoryRestored || detail.inventory_restored || "").toLowerCase() === "true";
  if ((!productId && !isRewardVoid) || !itemName || !category || quantityVoided <= 0 || (!isRewardVoid && (unitPrice <= 0 || totalAmountVoided <= 0)) || !cashierId || !validText(cashierName) || !details.approver?.id || !validText(details.approver?.full_name) || !validText(details.reason)) {
    auditLog("void_item.insert_blocked", {
      authorizationId: details.authorizationLogId,
      productId: productId || null,
      isRewardVoid,
      hasProductName: Boolean(itemName),
      hasCategory: Boolean(category),
      quantityVoided,
      unitPrice,
      totalAmountVoided,
      cashierId: cashierId || null,
      hasReason: Boolean(validText(details.reason))
    });
    throw authorizationError("required");
  }
  const voidNumber = await reserveVoidNumber(pool, "item", "pos_void_item_audit_logs", details.authorizationLogId);
  const [result] = await pool.execute(
    `INSERT INTO pos_void_item_audit_logs
     (void_number, authorization_log_id, transaction_reference, receipt_number, store_id, store_name, product_id,
      product_sku, product_name, category, quantity_voided, unit_price, total_amount_voided, cashier_id,
      cashier_name, authorized_by, authorized_by_name, authorized_role, void_reason,
      inventory_restored, detail_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
     ON DUPLICATE KEY UPDATE
      void_number = COALESCE(pos_void_item_audit_logs.void_number, VALUES(void_number)),
      transaction_reference = VALUES(transaction_reference),
      receipt_number = VALUES(receipt_number),
      store_id = VALUES(store_id),
      store_name = VALUES(store_name),
      product_id = VALUES(product_id),
      product_sku = VALUES(product_sku),
      product_name = VALUES(product_name),
      category = VALUES(category),
      quantity_voided = VALUES(quantity_voided),
      unit_price = VALUES(unit_price),
      total_amount_voided = VALUES(total_amount_voided),
      cashier_id = VALUES(cashier_id),
      cashier_name = VALUES(cashier_name),
      authorized_by = VALUES(authorized_by),
      authorized_by_name = VALUES(authorized_by_name),
      authorized_role = VALUES(authorized_role),
      void_reason = VALUES(void_reason),
      inventory_restored = VALUES(inventory_restored),
      detail_json = VALUES(detail_json)`,
    [
      voidNumber,
      details.authorizationLogId,
      details.transactionReference || null,
      receiptNumber || null,
      details.branch?.storeId || null,
      details.branch?.storeName || null,
      productId || null,
      productSku || null,
      itemName,
      category,
      quantityVoided,
      unitPrice,
      totalAmountVoided,
      cashierId || null,
      cashierName || null,
      details.approver?.id || null,
      details.approver?.full_name || null,
      details.approver?.role ? titleRole(details.approver.role) : null,
      details.reason || null,
      inventoryRestored ? 1 : 0,
      details.detail ? JSON.stringify(details.detail) : null
    ]
  );
  const logged = await attachVoidSequence(pool, voidNumber, "pos_void_item_audit_logs", details.authorizationLogId);
  auditLog("void_item.insert", {
    voidId: formatVoidId(logged.voidNumber || voidNumber),
    logId: logged.id || result.insertId || null,
    authorizationId: details.authorizationLogId,
    transactionReference: details.transactionReference || null,
    productId: productId || null,
    quantityVoided,
    totalAmountVoided,
    affectedRows: result.affectedRows || 0
  });
  auditLog("void_item.commit", {
    authorizationId: details.authorizationLogId,
    transactionReference: details.transactionReference || null,
    mode: "autocommit"
  });
}

async function logVoidedSaleAction(details, connection) {
  const db = connection || pool;
  const detail = details.detail || {};
  const transactionReference = nullableText(details.transactionReference || detail.transactionReference || detail.transaction_reference || detail.transactionId || detail.transaction_id);
  const transaction = await findVoidSaleTransaction(db, transactionReference);
  const discountAmount = moneyValue(detail.discountAmount ?? detail.discount_amount ?? detail.discount ?? transaction?.discount_amount);
  const taxAmount = moneyValue(detail.taxAmount ?? detail.tax_amount ?? detail.tax);
  const finalAmount = moneyValue(detail.finalAmount ?? detail.final_amount ?? detail.totalSaleAmount ?? detail.total_sale_amount ?? detail.total ?? transaction?.total_amount);
  const originalTotalSource = detail.originalTotal ?? detail.original_total ?? detail.subtotal ?? detail.subtotalAmount ?? detail.subtotal_amount ?? (finalAmount + discountAmount) ?? transaction?.total_amount;
  const originalTotal = moneyValue(originalTotalSource);
  const cashierId = nullablePositiveInteger(detail.cashierId || detail.cashier_id || transaction?.cashier_id || details.requester?.id);
  const cashierName = nullableText(detail.cashierName || detail.cashier_name || transaction?.cashier_name || requesterName(details.requester));
  const receiptNumber = nullableText(detail.receiptNumber || detail.receipt_number || transaction?.reference_number);
  const storeId = nullablePositiveInteger(details.branch?.storeId || detail.branchId || detail.branch_id || detail.storeId || detail.store_id || transaction?.store_id);
  const storeName = nullableText(details.branch?.storeName || detail.branch || detail.branchName || detail.branch_name || detail.storeName || detail.store_name || transaction?.store_name);
  const transactionId = nullablePositiveInteger(transaction?.id || detail.transactionDatabaseId || detail.transaction_database_id);
  if (!validText(transactionReference) || !storeId || !validText(storeName) || originalTotal <= 0 || finalAmount <= 0 || !cashierId || !validText(cashierName) || !details.approver?.id || !validText(details.approver?.full_name) || !validText(details.reason)) {
    auditLog("void_sale.insert_blocked", {
      authorizationId: details.authorizationLogId,
      transactionReference,
      storeId: storeId || null,
      originalTotal,
      finalAmount,
      cashierId: cashierId || null,
      hasReason: Boolean(validText(details.reason))
    });
    throw authorizationError("required");
  }

  const voidNumber = await reserveVoidNumber(db, "sale", "pos_void_sale_audit_logs", details.authorizationLogId);
  const [result] = await db.execute(
    `INSERT INTO pos_void_sale_audit_logs
     (void_number, authorization_log_id, transaction_id, transaction_reference, receipt_number, store_id, store_name,
      original_total, discount_amount, tax_amount, final_amount,
      cashier_id, cashier_name, authorized_by, authorized_by_name, authorized_role,
      void_reason, detail_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
     ON DUPLICATE KEY UPDATE
      void_number = COALESCE(pos_void_sale_audit_logs.void_number, VALUES(void_number)),
      transaction_id = VALUES(transaction_id),
      transaction_reference = VALUES(transaction_reference),
      receipt_number = VALUES(receipt_number),
      store_id = VALUES(store_id),
      store_name = VALUES(store_name),
      original_total = VALUES(original_total),
      discount_amount = VALUES(discount_amount),
      tax_amount = VALUES(tax_amount),
      final_amount = VALUES(final_amount),
      cashier_id = VALUES(cashier_id),
      cashier_name = VALUES(cashier_name),
      authorized_by = VALUES(authorized_by),
      authorized_by_name = VALUES(authorized_by_name),
      authorized_role = VALUES(authorized_role),
      void_reason = VALUES(void_reason),
      detail_json = VALUES(detail_json)`,
    [
      voidNumber,
      details.authorizationLogId,
      transactionId || null,
      transaction?.reference_number || transactionReference || null,
      receiptNumber || null,
      storeId || null,
      storeName || null,
      originalTotal,
      discountAmount,
      taxAmount,
      finalAmount,
      cashierId || null,
      cashierName || null,
      details.approver?.id || null,
      details.approver?.full_name || null,
      details.approver?.role ? titleRole(details.approver.role) : null,
      details.reason || null,
      details.detail ? JSON.stringify(details.detail) : null
    ]
  );
  const logged = await attachVoidSequence(db, voidNumber, "pos_void_sale_audit_logs", details.authorizationLogId);
  auditLog("void_sale.insert", {
    voidId: formatVoidId(logged.voidNumber || voidNumber),
    logId: logged.id || result.insertId || null,
    authorizationId: details.authorizationLogId,
    transactionId: transactionId || null,
    transactionReference: transaction?.reference_number || transactionReference || null,
    originalTotal,
    discountAmount,
    taxAmount,
    finalAmount,
    affectedRows: result.affectedRows || 0
  });
  if (!connection) {
    auditLog("void_sale.commit", {
      authorizationId: details.authorizationLogId,
      transactionReference: transaction?.reference_number || transactionReference || null,
      mode: "autocommit"
    });
  }
}

async function findVoidItemProduct(productId) {
  const id = nullablePositiveInteger(productId);
  if (!id) return null;
  const [rows] = await pool.execute(
    "SELECT id, name, category, product_code, barcode FROM products WHERE id = ? LIMIT 1",
    [id]
  );
  return rows[0] || null;
}

async function reserveVoidNumber(db, voidType, sourceTable, authorizationLogId) {
  const existing = await findVoidLogByAuthorization(db, sourceTable, authorizationLogId);
  if (existing.voidNumber) return existing.voidNumber;
  const [reserved] = await db.execute(
    `SELECT id
     FROM pos_void_audit_sequences
     WHERE authorization_log_id = ?
       AND void_type = ?
       AND (source_table IS NULL OR source_table = ?)
     ORDER BY id
     LIMIT 1`,
    [authorizationLogId, voidType, sourceTable]
  );
  if (reserved[0]?.id) return Number(reserved[0].id);
  const [result] = await db.execute(
    `INSERT INTO pos_void_audit_sequences (void_type, authorization_log_id, created_at)
     VALUES (?, ?, CURRENT_TIMESTAMP)`,
    [voidType, authorizationLogId]
  );
  return Number(result.insertId);
}

async function attachVoidSequence(db, voidNumber, sourceTable, authorizationLogId) {
  const logged = await findVoidLogByAuthorization(db, sourceTable, authorizationLogId);
  if (!logged.id) return logged;
  await db.execute(
    `UPDATE pos_void_audit_sequences
     SET source_table = ?, source_id = ?
     WHERE id = ?`,
    [sourceTable, logged.id, voidNumber]
  );
  return logged.voidNumber ? logged : Object.assign({}, logged, { voidNumber });
}

async function findVoidLogByAuthorization(db, sourceTable, authorizationLogId) {
  const [rows] = await db.execute(
    "SELECT id, void_number FROM " + sourceTable + " WHERE authorization_log_id = ? LIMIT 1",
    [authorizationLogId]
  );
  return rows[0] ? {
    id: Number(rows[0].id),
    voidNumber: Number(rows[0].void_number || 0)
  } : { id: null, voidNumber: null };
}

async function findVoidSaleTransaction(db, transactionReference) {
  const reference = nullableText(transactionReference);
  if (!reference) return null;
  const byId = Number(reference);
  const normalizedReference = receiptNumberWithoutNbspSql("reference_number");
  const [rows] = await db.execute(
    `SELECT id, reference_number, store_id, store_name, cashier_id, cashier_name, discount_amount, total_amount
     FROM cashier_transactions
     WHERE reference_number = ? OR ${normalizedReference} = ?
        OR ${Number.isInteger(byId) && byId > 0 ? "id = ?" : "0 = ?"}
     LIMIT 1`,
    [reference, normalizeReceiptNumber(reference), Number.isInteger(byId) && byId > 0 ? byId : 0]
  );
  return rows[0] || null;
}

function auditLog(event, detail) {
  try {
    console.info("[void-audit] " + event, JSON.stringify(detail || {}));
  } catch (error) {
    console.info("[void-audit] " + event);
  }
}

function numberValue(value) {
  const number = Number(value || 0);
  return Number.isFinite(number) ? number : 0;
}

function moneyValue(value) {
  return Math.round(numberValue(value) * 100) / 100;
}

function validText(value) {
  const text = nullableText(value);
  if (!text) return "";
  return PLACEHOLDER_TEXT.has(text.toLowerCase()) ? "" : text;
}

function isRewardVoidDetail(detail) {
  if (!detail || typeof detail !== "object") return false;
  if (detail.isReward === true || detail.is_reward === true) return true;
  const category = String(detail.category || detail.itemCategory || detail.item_category || "").trim().toLowerCase();
  if (category === "reward") return true;
  const productId = String(detail.productId || detail.product_id || "").trim().toLowerCase();
  if (productId.indexOf("reward-") === 0) return true;
  return Boolean(nullableText(detail.rewardRedemptionCode || detail.reward_redemption_code || detail.redemptionCode || detail.redemption_code || detail.rewardClaimId || detail.reward_claim_id));
}

function formatVoidId(value) {
  const number = Number(value || 0);
  if (!Number.isInteger(number) || number <= 0) return "";
  return "VI-" + String(number).padStart(6, "0");
}

function sanitizeAuthorizationDetail(detail) {
  if (!detail || typeof detail !== "object" || Array.isArray(detail)) return null;
  const sanitized = {};
  for (const [key, value] of Object.entries(detail)) {
    const normalizedKey = String(key || "");
    if (!normalizedKey || /pin|password|token|secret/i.test(normalizedKey)) continue;
    if (value === undefined || typeof value === "function" || typeof value === "symbol") continue;
    sanitized[normalizedKey.slice(0, 80)] = sanitizeAuthorizationValue(value);
  }
  return Object.keys(sanitized).length ? sanitized : null;
}

function sanitizeAuthorizationValue(value) {
  if (value === null) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "boolean") return value;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.slice(0, 20).map(sanitizeAuthorizationValue);
  if (typeof value === "object") {
    const sanitized = {};
    for (const [key, nestedValue] of Object.entries(value).slice(0, 30)) {
      if (/pin|password|token|secret/i.test(key)) continue;
      sanitized[String(key).slice(0, 80)] = sanitizeAuthorizationValue(nestedValue);
    }
    return sanitized;
  }
  return String(value).slice(0, 500);
}

function titleRole(role) {
  const value = String(role || "").toLowerCase();
  if (value === "owner") return "Owner";
  if (value === "manager") return "Manager";
  return value || "";
}

module.exports = {
  authorizeManagerOverride,
  approverAssignedStoreIds,
  approverCanAccessStore,
  approverHasAllBranchAccess,
  authorizationScopeForApprover,
  evaluateApproverPinAuthorization,
  findApproverByPin,
  logVoidedSaleAction,
  normalizePin,
  resolveAuthorizedApproverByPin,
  validateVoidAuditPayload
};
