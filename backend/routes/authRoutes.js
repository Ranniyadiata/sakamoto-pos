const express = require("express");

const router = express.Router();

router.use(require("../middleware/activityAuditMiddleware").activityAuditMiddleware);
router.use(require("../api/auth/authApi"));

module.exports = router;
