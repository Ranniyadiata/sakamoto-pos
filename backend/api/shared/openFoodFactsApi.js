const express = require("express");
const { lookupBarcodeProduct } = require("../../services/barcodeService");
const { barcodeLookupLimit, barcodeLookupConcurrency } = require("../../middleware/externalApiProtection");

const router = express.Router();

router.get("/:barcode", barcodeLookupLimit, barcodeLookupConcurrency, async (req, res, next) => {
  const controller = new AbortController();
  res.once("close", () => { if (!res.writableEnded) controller.abort(); });
  try {
    res.json(await lookupBarcodeProduct(req.params.barcode, req.user || null, { signal: controller.signal }));
  } catch (error) {
    next(error);
  }
});

module.exports = router;
