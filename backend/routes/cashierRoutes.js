const express = require("express");
const { requireAuth, requireCashierActiveBranch } = require("../middleware/authMiddleware");
const { allowRoles } = require("../middleware/roleMiddleware");
const { activityAuditMiddleware } = require("../middleware/activityAuditMiddleware");
const { cashierReceiptConfiguration } = require("../services/productService");
const {
  deleteHoldTransaction,
  getActiveHoldTransaction,
  getHoldTransaction,
  listHoldTransactions,
  resumeHoldTransaction,
  saveHoldTransaction
} = require("../services/holdTransactionService");
const { accessibleStoreIds } = require("../utils/storeAccess");
const { synchronizeOfflineApprovals } = require("../services/offlineApprovalService");

const router = express.Router();

router.use(requireAuth);
router.use(allowRoles("cashier"));
router.use(activityAuditMiddleware);
router.use("/reports", require("../api/cashier/cashierReceiptsApi"));
router.use(requireCashierActiveBranch);
router.post("/offline-approvals/sync", async (req, res, next) => {
  try {
    res.set("Cache-Control", "private, no-store, no-cache, must-revalidate, max-age=0");
    res.json(await synchronizeOfflineApprovals(req.body || {}, req.user || null));
  } catch (error) {
    next(error);
  }
});
router.get("/receipt-configuration", async (req, res, next) => {
  try {
    res.set("Cache-Control", "private, no-store, no-cache, must-revalidate, max-age=0");
    res.set("Pragma", "no-cache");
    res.set("Expires", "0");
    const storeId = receiptConfigurationStoreId(req.query || {}, req.user || {});
    const config = await cashierReceiptConfiguration(storeId);
    res.json(Object.assign({ storeId, branchId: storeId, branch_id: storeId }, config));
  } catch (error) {
    next(error);
  }
});
router.get("/hold-transactions", async (req, res, next) => {
  try {
    res.json(await listHoldTransactions(req.query || {}, req.user || null));
  } catch (error) {
    next(error);
  }
});
router.post("/hold-transactions", async (req, res, next) => {
  try {
    res.json(await saveHoldTransaction(req.body || {}, req.user || null));
  } catch (error) {
    next(error);
  }
});
router.get("/hold-transactions/active/resumed", async (req, res, next) => {
  try {
    res.json(await getActiveHoldTransaction(req.user || null));
  } catch (error) {
    next(error);
  }
});
router.post("/hold-transactions/:identifier/resume", async (req, res, next) => {
  try {
    res.json(await resumeHoldTransaction(req.params.identifier, req.user || null));
  } catch (error) {
    next(error);
  }
});
router.get("/hold-transactions/:identifier", async (req, res, next) => {
  try {
    res.json(await getHoldTransaction(req.params.identifier, req.user || null));
  } catch (error) {
    next(error);
  }
});
router.delete("/hold-transactions/:identifier", async (req, res, next) => {
  try {
    res.json(await deleteHoldTransaction(req.params.identifier, req.user || null));
  } catch (error) {
    next(error);
  }
});
router.use("/loyalty", require("../api/cashier/loyaltyApi"));
router.use("/products", require("../api/cashier/cashierProductsApi"));
router.use("/shift-summary", require("../api/cashier/shiftSummaryApi"));

function receiptConfigurationStoreId(query, user) {
  const requested = Number(query.storeId || query.store_id || query.branchId || query.branch_id || 0);
  const allowed = accessibleStoreIds(user || {});
  if (Number.isInteger(requested) && requested > 0) {
    if (allowed.length && !allowed.includes(requested)) {
      const error = new Error("Receipt settings are not available for this branch.");
      error.status = 403;
      throw error;
    }
    return requested;
  }
  if (allowed.length === 1) return allowed[0];
  const fallback = Number(user.branchId || user.branch_id || user.storeId || user.store_id || 0);
  if (Number.isInteger(fallback) && fallback > 0) return fallback;
  const error = new Error("Select a branch before loading receipt settings.");
  error.status = 400;
  throw error;
}

module.exports = router;
