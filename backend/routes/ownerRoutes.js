const express = require("express");
const { requireAuth } = require("../middleware/authMiddleware");
const { allowRoles } = require("../middleware/roleMiddleware");
const { activityAuditMiddleware } = require("../middleware/activityAuditMiddleware");
const { createRedeemItemManagementApi } = require("../api/shared/productManagementApi");

const router = express.Router();

router.use(requireAuth);
router.use(allowRoles("owner"));
router.use(activityAuditMiddleware);
router.use("/activity-logs", require("../api/owner/activityLogsApi"));
router.use("/login-history", require("../api/owner/loginHistoryApi"));
router.use("/customers", require("../api/shared/customerLoyaltyAdminApi").createCustomerLoyaltyAdminApi());
router.use("/employees", require("../api/shared/employeesApi"));
router.use("/prod_redeem-items", createRedeemItemManagementApi());
router.use("/products", require("../api/owner/ownerProductsApi"));
router.use("/inventory", require("../api/owner/ownerInventoryApi"));
router.use("/reports", require("../api/shared/receiptReportApi").createReceiptReportApi());

module.exports = router;
