const express = require("express");
const {
  listDamageAlerts,
  listMissingAlerts,
  recordInventoryAlertDisposition
} = require("../../services/inventoryAlertService");

const router = express.Router();

router.get("/damage", async (req, res, next) => {
  try {
    res.json({ alerts: await listDamageAlerts(req.user || null) });
  } catch (error) {
    next(error);
  }
});

router.get("/missing", async (req, res, next) => {
  try {
    res.json({ alerts: await listMissingAlerts(req.user || null) });
  } catch (error) {
    next(error);
  }
});

router.post("/dispositions", async (req, res, next) => {
  try {
    res.status(201).json(await recordInventoryAlertDisposition(req.body || {}, req.user || null));
  } catch (error) {
    next(error);
  }
});

module.exports = router;
