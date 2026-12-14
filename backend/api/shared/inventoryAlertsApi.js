const express = require("express");
const {
  listDamageAlerts,
  listMissingAlerts,
  recordInventoryAlertDisposition
} = require("../../services/inventoryAlertService");
const {
  listPendingRefundReturns,
  recordRefundReturnDisposition
} = require("../../services/receiptWorkflowService");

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

router.get("/refund-returns", async (req, res, next) => {
  try {
    res.json({ returns: await listPendingRefundReturns(req.user || null) });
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

router.post("/refund-returns/dispositions", async (req, res, next) => {
  try {
    res.status(201).json(await recordRefundReturnDisposition(req.body || {}, req.user || null));
  } catch (error) {
    next(error);
  }
});

module.exports = router;
