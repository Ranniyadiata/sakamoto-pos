const express = require("express");
const { pipeline } = require("stream");
const { requireAuth } = require("../../middleware/authMiddleware");
const { getRedeemItemImageStorage } = require("../../services/redeemItemService");
const { toNodeReadable } = require("../../services/objectStorageService");

const router = express.Router();
router.use(requireAuth);

router.get("/reward-image", async function (req, res, next) {
  try {
    const image = await getRedeemItemImageStorage(String(req.query.pathname || ""));
    if (!image || !image.stream) return res.sendStatus(404);
    res.set({
      "Cache-Control": "private, no-store",
      "Content-Type": image.contentType,
      "Content-Length": String(image.size),
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff"
    });
    pipeline(toNodeReadable(image.stream), res, function (error) {
      if (error && !res.headersSent) next(error);
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
