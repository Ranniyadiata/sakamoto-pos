const express = require("express");
const { requireAuth } = require("../middleware/authMiddleware");
const { allowRoles } = require("../middleware/roleMiddleware");
const { activityAuditMiddleware } = require("../middleware/activityAuditMiddleware");

const router = express.Router();

router.use(requireAuth);
router.use(activityAuditMiddleware);
router.use("/transfer-evidence", allowRoles("owner", "manager", "admin"), require("../api/shared/transferEvidenceApi"));
router.use("/open-food-facts", allowRoles("owner", "manager", "admin"), require("../api/shared/openFoodFactsApi"));
router.use("/authorization", allowRoles("owner", "manager", "admin", "cashier"), require("../api/shared/authorizationApi"));
router.use("/notifications", allowRoles("owner", "manager", "admin"), require("../api/shared/notificationsApi"));
router.use("/branch-assignment-issues", allowRoles("owner", "admin"), require("../api/shared/branchAssignmentMismatchApi"));
router.use("/profile", allowRoles("owner", "manager", "admin", "cashier"), require("../api/shared/profileApi"));
router.use("/products", allowRoles("owner", "manager", "cashier"), require("../api/shared/productReadApi"));
router.use("/inventory-alerts", allowRoles("owner", "manager", "admin"), require("../api/shared/inventoryAlertsApi"));
const storesApi = require("../api/shared/storesApi");
const allowStoreReadRoles = allowRoles("owner", "manager", "admin", "cashier");
const allowTransferRequestSourceRoles = allowRoles("owner", "manager");
const allowStoreWriteRoles = allowRoles("owner", "admin");
const allowManagerStoreUpdateRoles = allowRoles("owner", "manager", "admin");
router.use("/stores", (req, res, next) => {
  const isTransferRequestSourceRequest = req.method === "GET" && req.path === "/transfer-request-sources";
  if (isTransferRequestSourceRequest) return allowTransferRequestSourceRoles(req, res, next);
  const isStoreListRequest = ["GET", "HEAD"].includes(req.method) && req.path === "/";
  if (isStoreListRequest) return allowStoreReadRoles(req, res, next);
  if (req.method === "PUT" && /^\/\d+$/.test(req.path)) {
    return allowManagerStoreUpdateRoles(req, res, next);
  }
  return allowStoreWriteRoles(req, res, next);
}, storesApi);
router.use("/store-configuration", allowRoles("owner", "manager", "admin", "cashier"), require("../api/shared/storeConfigurationApi"));
router.use("/security-settings", require("../api/shared/securitySettingsApi"));

module.exports = router;
