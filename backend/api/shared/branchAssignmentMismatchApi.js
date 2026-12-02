const express = require("express");
const {
  getBranchAssignmentMismatchCase,
  listBranchAssignmentMismatchCases,
  resolveBranchAssignmentMismatchCase,
  reviewBranchAssignmentMismatchCase
} = require("../../services/branchAssignmentMismatchService");

const router = express.Router();

router.get("/", async (req, res, next) => {
  try {
    res.json(await listBranchAssignmentMismatchCases(req.user || null, req.query || {}));
  } catch (error) {
    next(error);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    res.json(await getBranchAssignmentMismatchCase(req.user || null, req.params.id));
  } catch (error) {
    next(error);
  }
});

router.post("/:id/review", async (req, res, next) => {
  try {
    res.json(await reviewBranchAssignmentMismatchCase(
      req.user || null,
      req.params.id,
      req.body && req.body.reason
    ));
  } catch (error) {
    next(error);
  }
});

router.post("/:id/resolve", async (req, res, next) => {
  try {
    res.json(await resolveBranchAssignmentMismatchCase(
      req.user || null,
      req.params.id,
      req.body && req.body.action,
      req.body && req.body.reason
    ));
  } catch (error) {
    next(error);
  }
});

module.exports = router;
