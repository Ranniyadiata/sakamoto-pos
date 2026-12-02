const express = require("express");
const { requireAuth } = require("../middleware/authMiddleware");
const { allowRoles } = require("../middleware/roleMiddleware");
const { activityAuditMiddleware } = require("../middleware/activityAuditMiddleware");
const { createRedeemItemManagementApi } = require("../api/shared/productManagementApi");

const router = express.Router();

router.use(requireAuth);
router.use(allowRoles("owner", "manager", "admin"));
router.use(activityAuditMiddleware);
router.use("/customers", require("../api/shared/customerLoyaltyAdminApi").createCustomerLoyaltyAdminApi());
router.use("/employees", allowRoles("owner", "manager", "admin"), require("../api/manager/managerCashiersApi"));
router.use("/prod_redeem-items", createRedeemItemManagementApi());
router.use("/products", require("../api/manager/managerProductsApi"));
router.use("/inventory", require("../api/manager/managerInventoryApi"));
router.use("/reports", require("../api/shared/receiptReportApi").createReceiptReportApi());

module.exports = router;
