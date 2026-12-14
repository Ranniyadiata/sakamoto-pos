const crypto = require("crypto");
const express = require("express");
const env = require("../../config/env");
const { runScheduledTask } = require("../../services/scheduledTaskService");

const router = express.Router();

router.get("/:task", async function (req, res) {
  if (!isAuthorized(req.get("authorization"), env.cronSecret)) {
    return res.status(401).json({ message: "Unauthorized." });
  }
  if (!["rewardExpiration", "loyaltyPointExpiration", "emailDelivery", "sessionCleanup", "apiUsageCleanup"].includes(req.params.task)) {
    return res.status(404).json({ message: "Scheduled task was not found." });
  }
  try {
    const result = await runScheduledTask(req.params.task);
    res.set("Cache-Control", "no-store").json(result);
  } catch (error) {
    console.error("[scheduled-task] invocation_failed", { message: error && error.message || "unknown" });
    res.status(503).json({ message: "Scheduled work did not finish; it can be retried safely." });
  }
});

function isAuthorized(header, expectedSecret) {
  const supplied = String(header || "").match(/^Bearer\s+(.+)$/i);
  if (!supplied || !expectedSecret) return false;
  const actual = Buffer.from(supplied[1]);
  const expected = Buffer.from(expectedSecret);
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

module.exports = router;
