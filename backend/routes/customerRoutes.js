const express = require("express");
const { requireAuth } = require("../middleware/authMiddleware");
const { allowRoles } = require("../middleware/roleMiddleware");
const { activityAuditMiddleware } = require("../middleware/activityAuditMiddleware");

const router = express.Router();

router.use(requireAuth);
router.use(allowRoles("customer"));
router.use(activityAuditMiddleware);
router.use(require("../api/customer/customerApi"));

module.exports = router;
