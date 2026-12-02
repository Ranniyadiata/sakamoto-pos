const express = require("express");
const { getSecuritySettings, saveSecuritySettings, loadSecuritySettingsForPOS } = require("../../services/securitySettingsService");
const { allowRoles } = require("../../middleware/roleMiddleware");
const { requireAuth } = require("../../middleware/authMiddleware");

const router = express.Router();

router.use(requireAuth);

router.get("/", allowRoles("owner", "admin"), async (req, res, next) => {
  try {
    res.json(await getSecuritySettings(req.user || null));
  } catch (error) {
    next(error);
  }
});

router.get("/pos", async (req, res, next) => {
  try {
    res.json({ settings: await loadSecuritySettingsForPOS() });
  } catch (error) {
    next(error);
  }
});

router.put("/", allowRoles("owner", "admin"), async (req, res, next) => {
  try {
    res.json(await saveSecuritySettings(req.body && req.body.settings || {}, req.user || null));
  } catch (error) {
    next(error);
  }
});

module.exports = router;
