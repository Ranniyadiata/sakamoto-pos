const crypto = require("crypto");
const env = require("../config/env");
const pool = require("../config/database");
const { ensureCashierTransactionTables, ensureEmployeeTables } = require("./databaseSchemaService");
const { isSecurityActionRequired } = require("./storeSecuritySettingsService");
const { evaluateApproverPinAuthorization, approverCanAccessStore } = require("./authorizationService");
const { nullablePositiveInteger, nullableText } = require("../utils/dataHelpers");
const { httpError } = require("../utils/httpError");

const ACTION_DISCOUNT = "Apply Restricted Discount";
const ACTION_SHIFT_SUMMARY = "View Shift Summary";
const ACTION_VOID_ITEM = "Void Item";
const ACTION_VOID_SALE = "Void Sale";
const SUPPORTED_ACTIONS = new Set([ACTION_DISCOUNT, ACTION_SHIFT_SUMMARY, ACTION_VOID_ITEM, ACTION_VOID_SALE]);

async function issueOfflineCredential(body, cashier) {
  await ensureEmployeeTables();
  const payload = body || {};
  const cashierId = nullablePositiveInteger(cashier && cashier.id);
  const branchId = currentBranchId(cashier);
  const registerId = String(payload.registerId || payload.register_id || "").trim();
  if (!cashierId || !branchId || String(cashier && cashier.role || "").toLowerCase() !== "cashier") {
    throw httpError(403, "Offline approval credentials are available only to a cashier in an active branch.");
  }
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(registerId)) throw httpError(400, "A valid register identity is required.");
  if (!env.offlineApproval.signingSecret || env.offlineApproval.signingSecret.length < 32) {
    throw httpError(503, "Offline approvals are unavailable until the server signing secret is configured.");
  }
  const authorization = await evaluateApproverPinAuthorization({
    pin: payload.pin,
    username: payload.username || payload.email || payload.identifier,
    requester: cashier,
    storeId: branchId
  });
  if (!authorization.approver) {
    throw httpError(403, authorization.failureReason || "Manager/Owner authorization failed.", authorization.failureCode);
  }

  const actions = [ACTION_SHIFT_SUMMARY, ACTION_VOID_ITEM, ACTION_VOID_SALE];
  if (await isSecurityActionRequired("discounts", branchId)) actions.push(ACTION_DISCOUNT);
  const now = Date.now();
  const actionExpiresAt = {
    [ACTION_VOID_ITEM]: new Date(now + env.offlineApproval.ttlMs).toISOString(),
    [ACTION_VOID_SALE]: new Date(now + env.offlineApproval.ttlMs).toISOString()
  };
  const claims = {
    credentialId: crypto.randomUUID(),
    approverId: Number(authorization.approver.id),
    role: String(authorization.approver.role),
    cashierId,
    branchId,
    registerId,
    actions,
    actionExpiresAt,
    issuedAt: now,
    expiresAt: now + env.offlineApproval.ttlMs,
    pinFingerprint: hash(authorization.approver.authorization_pin_hash)
  };
  const signedCredential = signClaims(claims);
  return {
    credential: signedCredential,
    proofKey: deriveProofKey(claims.credentialId).toString("base64url"),
    credentialId: claims.credentialId,
    approverId: claims.approverId,
    role: claims.role,
    branchId,
    cashierId,
    registerId,
    actions,
    actionExpiresAt,
    pinFingerprint: claims.pinFingerprint,
    issuedAt: new Date(now).toISOString(),
    expiresAt: new Date(claims.expiresAt).toISOString()
  };
}

async function validateOfflineCredentials(body, cashier) {
  const cashierId = nullablePositiveInteger(cashier && cashier.id);
  const branchId = currentBranchId(cashier);
  if (!cashierId || !branchId || String(cashier && cashier.role || "").toLowerCase() !== "cashier") {
    throw httpError(403, "Offline credentials can only be checked for an active cashier branch.");
  }
  const credentials = body && Array.isArray(body.credentials) ? body.credentials : null;
  if (!credentials || credentials.length > 50) throw httpError(400, "Provide at most 50 offline credentials per validation request.");
  const results = [];
  for (const credential of credentials) {
    try {
      const approverId = nullablePositiveInteger(credential && credential.approverId);
      const expiresAt = Date.parse(credential && credential.expiresAt);
      if (!credential || Number(credential.cashierId) !== cashierId ||
          Number(credential.branchId) !== branchId ||
          !nullableText(credential.credentialId) ||
          !/^[0-9a-f]{64}$/i.test(String(credential.pinFingerprint || "")) ||
          !/^[A-Za-z0-9_-]{16,64}$/.test(String(credential.registerId || "")) ||
          !Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
        throw httpError(409, "Offline credential is expired or outside the active branch.");
      }
      const approver = await loadApprover(approverId);
      if (!approver || Number(approver.is_active) !== 1 || Number(approver.is_activated) !== 1 ||
          Number(approver.authorization_pin_must_change) === 1 ||
          !["owner", "manager"].includes(String(approver.role || "").toLowerCase()) ||
          hash(approver.authorization_pin_hash) !== String(credential.pinFingerprint || "") ||
          !(await approverCanAccessStore(approver, branchId))) {
        throw httpError(409, "Manager/Owner PIN or branch authorization has changed.");
      }
      const actions = Array.isArray(credential.actions)
        ? credential.actions.filter(function (action) {
          return SUPPORTED_ACTIONS.has(action) &&
            actionExpiry(credential, action) > Date.now();
        })
        : [];
      const permittedActions = [];
      if (actions.includes(ACTION_SHIFT_SUMMARY)) permittedActions.push(ACTION_SHIFT_SUMMARY);
      if (actions.includes(ACTION_DISCOUNT) && await isSecurityActionRequired("discounts", branchId)) {
        permittedActions.push(ACTION_DISCOUNT);
      }
      if (actions.includes(ACTION_VOID_ITEM)) permittedActions.push(ACTION_VOID_ITEM);
      if (actions.includes(ACTION_VOID_SALE)) permittedActions.push(ACTION_VOID_SALE);
      if (!permittedActions.length) throw httpError(409, "Offline credential no longer permits an approved action.");
      results.push({ credentialId: credential.credentialId, valid: true, actions: permittedActions });
    } catch (error) {
      results.push({
        credentialId: credential && credential.credentialId || null,
        valid: false,
        message: error && error.publicMessage || "Offline credential is no longer valid."
      });
    }
  }
  return { results };
}

async function synchronizeOfflineApprovals(body, cashier) {
  await ensureEmployeeTables();
  await ensureCashierTransactionTables();
  const cashierId = nullablePositiveInteger(cashier && cashier.id);
  const branchId = currentBranchId(cashier);
  if (!cashierId || !branchId || String(cashier && cashier.role || "").toLowerCase() !== "cashier") {
    throw httpError(403, "Offline approvals can only synchronize from an active cashier branch.");
  }
  const records = body && Array.isArray(body.approvals) ? body.approvals : null;
  if (!records || records.length > 100) throw httpError(400, "Provide at most 100 offline approvals per synchronization request.");

  const results = [];
  for (const record of records) {
    try {
      results.push(await synchronizeOneApproval(record, cashier, cashierId, branchId));
    } catch (error) {
      results.push({
        approvalId: record && record.approvalId || null,
        status: "rejected",
        message: error && error.publicMessage || "Offline approval could not be validated."
      });
    }
  }
  return { results };
}

async function synchronizeOneApproval(record, cashier, cashierId, branchId) {
  validateRecordShape(record);
  if (Number(record.cashierId) !== cashierId || Number(record.branchId) !== branchId) {
    throw httpError(409, "Approval cashier or branch does not match the active session.");
  }
  const claims = verifyCredential(record.credential);
  const timestamp = Date.parse(record.localTimestamp);
  if (!Number.isFinite(timestamp) || timestamp < claims.issuedAt ||
      timestamp > Math.min(claims.expiresAt, actionExpiry(claims, record.actionType)) ||
      Date.now() - timestamp > 7 * 24 * 60 * 60 * 1000) {
    throw httpError(409, "Offline approval was made outside its credential lifetime or is too old.");
  }
  if (claims.approverId !== Number(record.approverId) ||
      claims.cashierId !== cashierId ||
      claims.branchId !== branchId ||
      claims.registerId !== String(record.registerId) ||
      !claims.actions.includes(record.actionType) ||
      !SUPPORTED_ACTIONS.has(record.actionType)) {
    throw httpError(409, "Offline approval credential does not permit this action, branch, register, or cashier.");
  }
  if (!verifyApprovalProof(record, claims)) {
    throw httpError(409, "Offline approval PIN proof is invalid or the approval record was altered.");
  }
  const existingAuthorizationId = await findExistingAuthorizationId(record, claims, cashierId, branchId);
  if (existingAuthorizationId) {
    return { approvalId: record.approvalId, status: "synced", authorizationId: existingAuthorizationId };
  }

  const approver = await loadApprover(claims.approverId);
  if (!approver || Number(approver.is_active) !== 1 || Number(approver.is_activated) !== 1 ||
      Number(approver.authorization_pin_must_change) === 1 ||
      !["owner", "manager"].includes(String(approver.role || "").toLowerCase()) ||
      hash(approver.authorization_pin_hash) !== claims.pinFingerprint ||
      !(await approverCanAccessStore(approver, branchId))) {
    throw httpError(409, "Manager/Owner PIN or branch authorization has changed; review this approval.");
  }
  if (record.actionType === ACTION_DISCOUNT && !(await isSecurityActionRequired("discounts", branchId))) {
    throw httpError(409, "Restricted discount approval is no longer permitted by branch policy.");
  }

  const detail = JSON.stringify({
    offlineApprovalId: record.approvalId,
    registerId: record.registerId,
    localTimestamp: record.localTimestamp,
    offlineCredentialId: claims.credentialId,
    reason: nullableText(record.reason)
  });
  const transactionReference = offlineApprovalTransactionReference(record);
  try {
    const [result] = await pool.execute(
      `INSERT INTO pos_authorization_audit_logs
       (action_type, approved_by, approved_by_name, approved_role, requested_by, requested_by_name,
        store_id, store_name, reason, detail_json, transaction_reference, authorization_status, offline_approval_id)
       SELECT ?, users.id, users.full_name, ?, ?, ?, ?, stores.name, ?, ?, ?, 'approved', ?
       FROM users JOIN stores ON stores.id = ?
       WHERE users.id = ?`,
      [
        record.actionType, titleRole(approver.role), cashierId,
        cashier.fullName || cashier.full_name || cashier.username || "Cashier",
        branchId, nullableText(record.reason), detail, transactionReference,
        record.approvalId, branchId, claims.approverId
      ]
    );
    if (!result.affectedRows) throw httpError(409, "Approval could not be recorded for the active branch.");
    return { approvalId: record.approvalId, status: "synced", authorizationId: Number(result.insertId) };
  } catch (error) {
    if (error && error.code === "ER_DUP_ENTRY") {
      const duplicateAuthorizationId = await findExistingAuthorizationId(record, claims, cashierId, branchId);
      if (duplicateAuthorizationId) return {
        approvalId: record.approvalId,
        status: "synced",
        authorizationId: duplicateAuthorizationId
      };
    }
    throw error;
  }
}

async function findExistingAuthorizationId(record, claims, cashierId, branchId) {
  const [rows] = await pool.execute(
    `SELECT id, action_type, approved_by, requested_by, store_id, transaction_reference
     FROM pos_authorization_audit_logs WHERE offline_approval_id = ? LIMIT 1`,
    [record.approvalId]
  );
  const existing = rows[0];
  if (!existing) return null;
  const expectedReference = offlineApprovalTransactionReference(record);
  if (existing.action_type !== record.actionType ||
      Number(existing.approved_by) !== claims.approverId ||
      Number(existing.requested_by) !== cashierId ||
      Number(existing.store_id) !== branchId ||
      existing.transaction_reference !== expectedReference) {
    throw httpError(409, "Approval ID was already used for a different action; review this conflict.");
  }
  return Number(existing.id);
}

async function loadApprover(approverId) {
  if (!approverId) return null;
  const [rows] = await pool.execute(
    `SELECT users.id, users.authorization_pin_hash, users.authorization_pin_must_change,
            users.is_active, users.is_activated, users.available_all_stores, roles.name AS role,
            (SELECT GROUP_CONCAT(user_stores.store_id ORDER BY user_stores.store_id)
             FROM user_stores WHERE user_stores.user_id = users.id) AS store_ids
     FROM users JOIN roles ON roles.id = users.role_id WHERE users.id = ? LIMIT 1`,
    [approverId]
  );
  return rows[0] || null;
}

function validateRecordShape(record) {
  const discountReferenceValid = record && record.actionType === ACTION_DISCOUNT &&
    (/^[0-9a-f-]{36}$/i.test(String(record.reference || "")) ||
      /^unused:[0-9a-f-]{36}$/i.test(String(record.reference || "")));
  if (!record || !/^[0-9a-f-]{36}$/i.test(String(record.approvalId || "")) ||
      !SUPPORTED_ACTIONS.has(record.actionType) ||
      !String(record.credential || "") ||
      !/^[A-Za-z0-9_-]{43}$/.test(String(record.proof || "")) ||
      !/^[A-Za-z0-9_-]{16,64}$/.test(String(record.registerId || "")) ||
      !nullablePositiveInteger(record.approverId) ||
      !nullablePositiveInteger(record.cashierId) ||
      !nullablePositiveInteger(record.branchId) ||
      !nullableText(record.reference) ||
      String(record.reference).length > 96 ||
      record.actionType === ACTION_DISCOUNT && !nullableText(record.reason) ||
      [ACTION_VOID_ITEM, ACTION_VOID_SALE].includes(record.actionType) && !nullableText(record.reason) ||
      record.actionType === ACTION_DISCOUNT && !discountReferenceValid ||
      !record.localTimestamp) {
    throw httpError(400, "Offline approval record is incomplete or unsupported.");
  }
}

function actionExpiry(credential, action) {
  const actionExpiryValue = credential && credential.actionExpiresAt &&
    credential.actionExpiresAt[action];
  const parsedActionExpiry = Date.parse(actionExpiryValue);
  if (Number.isFinite(parsedActionExpiry)) return parsedActionExpiry;
  const expiresAt = credential && credential.expiresAt;
  return typeof expiresAt === "number" ? expiresAt : Date.parse(expiresAt);
}

function offlineApprovalTransactionReference(record) {
  if (record.actionType !== ACTION_DISCOUNT || String(record.reference).startsWith("unused:")) {
    return record.reference;
  }
  return "sakamotoCashierDraft:" + record.reference;
}

function signClaims(claims) {
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const signature = crypto.createHmac("sha256", env.offlineApproval.signingSecret).update(payload).digest("base64url");
  return payload + "." + signature;
}

function verifyCredential(token) {
  if (!env.offlineApproval.signingSecret || env.offlineApproval.signingSecret.length < 32) {
    throw httpError(503, "Offline approval signing is not configured.");
  }
  const parts = String(token || "").split(".");
  if (parts.length !== 2) throw httpError(409, "Offline credential is invalid.");
  const expected = crypto.createHmac("sha256", env.offlineApproval.signingSecret).update(parts[0]).digest();
  const received = Buffer.from(parts[1], "base64url");
  if (received.length !== expected.length || !crypto.timingSafeEqual(received, expected)) {
    throw httpError(409, "Offline credential is invalid.");
  }
  let claims;
  try {
    claims = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
  } catch (_error) {
    throw httpError(409, "Offline credential is invalid.");
  }
  if (!claims || !claims.credentialId || !Number.isFinite(claims.issuedAt) || !Number.isFinite(claims.expiresAt) ||
      claims.expiresAt <= claims.issuedAt || !Array.isArray(claims.actions)) {
    throw httpError(409, "Offline credential is invalid.");
  }
  return claims;
}

function verifyApprovalProof(record, claims) {
  const expected = crypto.createHmac("sha256", deriveProofKey(claims.credentialId))
    .update(approvalProofPayload(record))
    .digest();
  const provided = Buffer.from(String(record.proof || ""), "base64url");
  return provided.length === expected.length && crypto.timingSafeEqual(provided, expected);
}

function deriveProofKey(credentialId) {
  return crypto.createHmac("sha256", env.offlineApproval.signingSecret)
    .update("offline-approval-proof:" + credentialId)
    .digest();
}

function approvalProofPayload(record) {
  const fields = [
    String(record.approvalId),
    Number(record.approverId),
    Number(record.cashierId),
    Number(record.branchId),
    String(record.registerId),
    String(record.actionType),
    String(record.reference),
    String(record.localTimestamp)
  ];
  if (nullableText(record.reason)) fields.push(nullableText(record.reason));
  return JSON.stringify(fields);
}

function currentBranchId(user) {
  return nullablePositiveInteger(user && (
    user.activeBranchId || user.active_branch_id ||
    user.branchId || user.branch_id || user.storeId || user.store_id
  ));
}

function hash(value) {
  return crypto.createHash("sha256").update(String(value || "")).digest("hex");
}

function titleRole(role) {
  return String(role || "").toLowerCase() === "owner" ? "Owner" : "Manager";
}

module.exports = {
  issueOfflineCredential,
  validateOfflineCredentials,
  synchronizeOfflineApprovals,
  __test: { signClaims, verifyCredential, deriveProofKey, approvalProofPayload, verifyApprovalProof }
};
