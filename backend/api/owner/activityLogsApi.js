"use strict";

const express = require("express");
const { allowRoles } = require("../../middleware/roleMiddleware");
const { createActivityLogsPdf, listActivityLogs } = require("../../services/activityLogService");

const router = express.Router();

router.use(allowRoles("owner"));

router.get("/", async (req, res, next) => {
  try {
    res.set("Cache-Control", "private, no-store, no-cache, must-revalidate, max-age=0");
    res.set("Pragma", "no-cache");
    res.json(await listActivityLogs(req.query || {}, req.user || null));
  } catch (error) {
    next(error);
  }
});

router.get("/export.pdf", async (req, res, next) => {
  try {
    const result = await createActivityLogsPdf(req.query || {}, req.user || null);
    res.set({
      "Cache-Control": "private, no-store, no-cache, must-revalidate, max-age=0",
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="' + result.filename + '"'
    });
    res.send(result.buffer);
  } catch (error) {
    next(error);
  }
});

module.exports = router;