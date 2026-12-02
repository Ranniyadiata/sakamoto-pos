const express = require("express");
const {
  authorizeCashierShiftSummary,
  getAuthorizedShiftSummaryReport
} = require("../../services/shiftSummaryService");

const router = express.Router();

router.post("/authorize", async (req, res, next) => {
  try {
    res.json(await authorizeCashierShiftSummary(req.body || {}, req.user || null));
  } catch (error) {
    next(error);
  }
});

router.get("/report", async (req, res, next) => {
  try {
    res.json(await getAuthorizedShiftSummaryReport(req.query || {}, req.user || null));
  } catch (error) {
    next(error);
  }
});

module.exports = router;
