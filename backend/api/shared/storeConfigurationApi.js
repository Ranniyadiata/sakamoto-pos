const express = require("express");
const { getStoreConfiguration, saveStoreConfiguration } = require("../../services/storeConfigurationService");
const { allowRoles } = require("../../middleware/roleMiddleware");

const router = express.Router();

router.get("/:section", async (req, res, next) => {
  try {
    res.set("Cache-Control", "private, no-store, no-cache, must-revalidate, max-age=0");
    res.set("Pragma", "no-cache");
    res.set("Expires", "0");
    res.json(await getStoreConfiguration(req.params.section, req.user || null));
  } catch (error) {
    next(error);
  }
});

router.put("/:section", allowRoles("owner", "manager", "admin"), async (req, res, next) => {
  try {
    res.json(await saveStoreConfiguration(req.params.section, req.body && req.body.settings || {}, req.user || null));
  } catch (error) {
    next(error);
  }
});

module.exports = router;
