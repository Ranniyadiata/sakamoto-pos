const express = require("express");
const { getTransferEvidenceFile } = require("../../services/transferOrderService");
const { toNodeReadable } = require("../../services/objectStorageService");

const router = express.Router();

router.get("/", async function (req, res, next) {
  try {
    const file = await getTransferEvidenceFile("vercel-blob:" + String(req.query.pathname || ""), req.user);
    if (!file || file.kind !== "private-object") throw Object.assign(new Error("Transfer evidence was not found."), { status: 404 });
    streamPrivateFile(file.image, res, next);
  } catch (error) {
    next(error);
  }
});

router.get("/:fileName", async function (req, res, next) {
  try {
    const filePath = await getTransferEvidenceFile(req.params.fileName, req.user);
    res.set({
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff"
    });
    res.sendFile(filePath, { dotfiles: "deny" }, function (error) {
      if (error && !res.headersSent) next(error);
    });
  } catch (error) {
    next(error);
  }
});

function streamPrivateFile(image, res, next) {
  res.set({
    "Cache-Control": "private, no-store",
    "Content-Type": image.contentType,
    "Content-Length": String(image.size),
    "Content-Disposition": "inline",
    "X-Content-Type-Options": "nosniff"
  });
  const stream = toNodeReadable(image.stream);
  stream.on("error", function (error) { if (!res.headersSent) next(error); else res.destroy(error); });
  stream.pipe(res);
}

module.exports = router;
