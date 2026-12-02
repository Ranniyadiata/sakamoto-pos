const { loginUser } = require("./authService");
const { getHoldTransaction, saveHoldTransaction } = require("./holdTransactionService");
const {
  branchContext,
  recordAccountSwitchAttempt,
  recordSessionUnlock
} = require("./sessionLockService");
const { accessibleStoreIds, hasAllBranchAccess } = require("../utils/storeAccess");
const { httpError } = require("../utils/httpError");

const SWITCH_ROLES = new Set(["owner", "manager", "cashier"]);

async function switchLockedAccount(current, body, requestContext) {
  const source = body || {};
  const previousUser = current && current.session && current.session.user;
  const attemptedIdentifier = normalizeIdentifier(source.username);
  const transactionAction = normalizeTransactionAction(source.transactionAction || source.transaction_action);
  const holdDraft = source.holdDraft || source.hold_draft || source.draft || null;
  const preparedHold = source.holdTransaction || source.hold_transaction || null;
  let branch = { storeId: null, storeName: null };
  let newUser = null;

  try {
    if (!previousUser) throw httpError(401, "Authentication is required.");
    if (!current.session.locked) throw httpError(409, "Lock the current session before switching accounts.");
    branch = current.session.lockStoreId
      ? { storeId: Number(current.session.lockStoreId), storeName: current.session.lockStoreName || null }
      : await branchContext(previousUser, source);
    validateTransactionDecision(transactionAction, holdDraft);
    newUser = await loginUser(source);
    authorizeSwitch(previousUser, newUser, branch.storeId);

    let holdTransaction = null;
    if (transactionAction === "hold") {
      const result = await saveHoldTransaction({
        heldTransactionId: holdDraft.heldTransactionId || holdDraft.held_transaction_id || null,
        storeId: branch.storeId,
        draft: holdDraft
      }, previousUser);
      holdTransaction = result && result.holdTransaction || null;
    } else if (transactionAction === "held") {
      holdTransaction = await validatePreparedHold(preparedHold, previousUser, branch.storeId);
    }

    await recordSessionUnlock(current.session.lockLogId, "switched");
    await recordAccountSwitchAttempt(auditDetails({
      previousUser,
      newUser,
      attemptedIdentifier,
      branch,
      transactionAction,
      holdTransaction,
      outcome: "success",
      requestContext
    }));

    return {
      user: newUser,
      transactionAction,
      holdTransaction
    };
  } catch (error) {
    await recordFailedAttempt({
      previousUser,
      newUser,
      attemptedIdentifier,
      branch,
      transactionAction,
      error,
      requestContext
    });
    throw error;
  }
}

async function prepareSwitchHold(current, body) {
  const source = body || {};
  const previousUser = current && current.session && current.session.user;
  if (!previousUser) throw httpError(401, "Authentication is required.");
  if (!current.session.locked) throw httpError(409, "Lock the current session before holding it for account switching.");
  const branch = current.session.lockStoreId
    ? { storeId: Number(current.session.lockStoreId), storeName: current.session.lockStoreName || null }
    : await branchContext(previousUser, source);
  const draft = source.draft || source.holdDraft || source.hold_draft || null;
  validateTransactionDecision("hold", draft);
  return saveHoldTransaction({
    heldTransactionId: draft.heldTransactionId || draft.held_transaction_id || null,
    storeId: branch.storeId,
    draft
  }, previousUser);
}

function validateTransactionDecision(action, holdDraft) {
  const hasCart = Boolean(holdDraft && Array.isArray(holdDraft.cart) && holdDraft.cart.length);
  if (hasCart && action === "none") {
    throw httpError(409, "Choose whether to hold or discard the active transaction.");
  }
  if (action === "hold" && !hasCart) {
    throw httpError(400, "The active transaction could not be held because its cart is empty.");
  }
}

function authorizeSwitch(previousUser, newUser, storeId) {
  const role = String(newUser && newUser.role || "").toLowerCase();
  if (!SWITCH_ROLES.has(role)) {
    throw httpError(403, "This account is not authorized to use the POS workspace.");
  }
  if (Number(previousUser && previousUser.id) === Number(newUser && newUser.id)) {
    throw httpError(409, "Use Unlock to continue with the current account.");
  }
  const branchId = Number(storeId || 0);
  if (!branchId || hasAllBranchAccess(newUser || {})) return;
  if (!accessibleStoreIds(newUser || {}).includes(branchId)) {
    throw httpError(403, "This account is not authorized for the current branch.");
  }
}

function normalizeTransactionAction(value) {
  const action = String(value || "").trim().toLowerCase();
  if (action === "hold") return "hold";
  if (action === "held") return "held";
  if (action === "discard") return "discard";
  return "none";
}

async function validatePreparedHold(preparedHold, previousUser, storeId) {
  const identifier = preparedHold && (
    preparedHold.id ||
    preparedHold.transactionId ||
    preparedHold.transaction_id ||
    preparedHold.referenceNumber ||
    preparedHold.reference_number
  );
  if (!identifier) throw httpError(409, "The held transaction could not be verified.");
  const result = await getHoldTransaction(identifier, previousUser);
  const hold = result && result.holdTransaction;
  if (!hold) throw httpError(409, "The held transaction could not be verified.");
  const holdStoreId = Number(hold.storeId || hold.store_id || hold.branchId || hold.branch_id || 0);
  if (Number(storeId || 0) && holdStoreId !== Number(storeId)) {
    throw httpError(403, "The held transaction does not belong to the current branch.");
  }
  return hold;
}

async function recordFailedAttempt(details) {
  try {
    await recordAccountSwitchAttempt(auditDetails(Object.assign({}, details, {
      outcome: "failed",
      failureReason: publicFailureReason(details.error)
    })));
  } catch (auditError) {
    console.error("[auth] unable to record account switch attempt", auditError);
  }
}

function auditDetails(details) {
  const hold = details.holdTransaction || {};
  const context = details.requestContext || {};
  return {
    previousUser: details.previousUser,
    newUser: details.newUser,
    attemptedIdentifier: details.attemptedIdentifier,
    storeId: details.branch && details.branch.storeId,
    storeName: details.branch && details.branch.storeName,
    transactionAction: details.transactionAction,
    holdTransactionId: hold.id || hold.transactionId || hold.transaction_id || null,
    holdReference: hold.referenceNumber || hold.reference_number || null,
    outcome: details.outcome,
    failureReason: details.failureReason,
    ipAddress: context.ipAddress,
    userAgent: context.userAgent
  };
}

function publicFailureReason(error) {
  return String(error && (error.publicMessage || error.message) || "Account switch failed.").replace(/\s+/g, " ").trim();
}

function normalizeIdentifier(value) {
  return String(value || "").trim().toLowerCase();
}

module.exports = {
  authorizeSwitch,
  normalizeTransactionAction,
  prepareSwitchHold,
  switchLockedAccount,
  validateTransactionDecision
};
