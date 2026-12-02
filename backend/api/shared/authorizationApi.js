const express = require("express");
const { authorizeManagerOverride } = require("../../services/authorizationService");
const {
  issueOfflineCredential,
  validateOfflineCredentials
} = require("../../services/offlineApprovalService");

const router = express.Router();

router.post("/manager-override", async (req, res, next) => {
  try {
    res.json(await authorizeManagerOverride(req.body || {}, req.user || null));
  } catch (error) {
    next(error);
  }
});

router.post("/offline-credential", async (req, res, next) => {
  try {
    res.set("Cache-Control", "private, no-store, no-cache, must-revalidate, max-age=0");
    res.json(await issueOfflineCredential(req.body || {}, req.user || null));
  } catch (error) {
    next(error);
  }
});

router.post("/offline-credentials/validate", async (req, res, next) => {
  try {
    res.set("Cache-Control", "private, no-store, no-cache, must-revalidate, max-age=0");
    res.json(await validateOfflineCredentials(req.body || {}, req.user || null));
  } catch (error) {
    next(error);
  }
});

module.exports = router;
