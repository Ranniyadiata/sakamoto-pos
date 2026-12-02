const express = require("express");
const {
  getCustomerDashboard,
  getCustomerPointsHistory,
  getCustomerRewardClaimStatus,
  redeemCustomerReward
} = require("../../services/customerLoyaltyService");
const {
  getCustomerReceiptDetail,
  listCustomerReceipts
} = require("../../services/customerReceiptService");
const { downloadCustomerReceiptPdf } = require("../../services/customerReceiptPdfService");

const router = express.Router();

router.use("/profile", require("../shared/profileApi"));

router.get("/dashboard", async (req, res, next) => {
  try {
    res.json(await getCustomerDashboard(req.user || null));
  } catch (error) {
    next(error);
  }
});

router.get("/points", async (req, res, next) => {
  try {
    res.json(await getCustomerPointsHistory(req.user || null));
  } catch (error) {
    next(error);
  }
});

router.get("/receipts", async (req, res, next) => {
  try {
    res.setHeader("Cache-Control", "private, no-store, no-cache, must-revalidate, max-age=0");
    res.setHeader("Pragma", "no-cache");
    res.json(await listCustomerReceipts(req.user || null, req.query || {}));
  } catch (error) {
    next(error);
  }
});

router.get("/receipts/:identifier", async (req, res, next) => {
  try {
    res.setHeader("Cache-Control", "private, no-store, no-cache, must-revalidate, max-age=0");
    res.setHeader("Pragma", "no-cache");
    res.json(await getCustomerReceiptDetail(req.user || null, req.params.identifier));
  } catch (error) {
    next(error);
  }
});

router.get("/receipts/:identifier/pdf", async (req, res, next) => {
  try {
    const file = await downloadCustomerReceiptPdf(req.user || null, req.params.identifier);
    res.setHeader("Cache-Control", "private, no-store, no-cache, must-revalidate, max-age=0");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Content-Type", file.mimeType);
    res.setHeader("Content-Disposition", 'attachment; filename="' + file.filename + '"');
    res.send(file.buffer);
  } catch (error) {
    next(error);
  }
});

router.post("/rewards/:id/redeem", async (req, res, next) => {
  try {
    res.json(await redeemCustomerReward(req.user || null, req.params.id));
  } catch (error) {
    next(error);
  }
});

router.get("/rewards/:id/status", async (req, res, next) => {
  try {
    res.json(await getCustomerRewardClaimStatus(req.user || null, req.params.id, req.query || {}));
  } catch (error) {
    next(error);
  }
});

module.exports = router;
