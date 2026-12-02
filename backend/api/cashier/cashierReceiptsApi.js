const express = require("express");
const { getReceiptDetail, listReceiptReport } = require("../../services/receiptReportService");
const {
  authorizeReceiptRefund,
  logReceiptReprint,
  processReceiptRefund
} = require("../../services/receiptWorkflowService");

const router = express.Router();

router.get("/receipts", async (req, res, next) => {
  try {
    res.json(await listReceiptReport(req.query || {}, req.user || null));
  } catch (error) {
    next(error);
  }
});

router.get("/receipts/:identifier", async (req, res, next) => {
  try {
    res.setHeader("Cache-Control", "private, no-store, no-cache, must-revalidate, max-age=0");
    res.setHeader("Pragma", "no-cache");
    res.json(await getReceiptDetail(req.params.identifier, req.user || null));
  } catch (error) {
    next(error);
  }
});

router.post("/receipts/:identifier/reprints", async (req, res, next) => {
  try {
    res.json(await logReceiptReprint(req.params.identifier, req.user || null));
  } catch (error) {
    next(error);
  }
});

router.post("/receipts/:identifier/refund-authorizations", async (req, res, next) => {
  try {
    res.json(await authorizeReceiptRefund(req.params.identifier, req.body || {}, req.user || null));
  } catch (error) {
    next(error);
  }
});

router.post("/receipts/:identifier/refunds", async (req, res, next) => {
  try {
    res.json(await processReceiptRefund(req.params.identifier, req.body || {}, req.user || null));
  } catch (error) {
    next(error);
  }
});

module.exports = router;
