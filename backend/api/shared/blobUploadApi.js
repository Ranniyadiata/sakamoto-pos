const express = require("express");
const { handleUploadPresigned } = require("@vercel/blob/client");
const { issueSignedToken } = require("@vercel/blob");
const { requireAuth } = require("../../middleware/authMiddleware");
const { allowRoles } = require("../../middleware/roleMiddleware");
const env = require("../../config/env");
const { getTransferOrder } = require("../../services/transferOrderService");
const { validatePrivateImage } = require("../../services/objectStorageService");
const { httpError } = require("../../utils/httpError");
const { createRateLimitMiddleware } = require("../../services/apiUsageProtectionService");

const router = express.Router();
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_CONTENT_TYPES = ["image/jpeg", "image/png", "image/webp"];
const uploadTokenRateLimit = createRateLimitMiddleware("private-blob-upload-token", [
  { dimension: "user", max: 120, windowMs: 60 * 60 * 1000 },
  { dimension: "ip", max: 300, windowMs: 60 * 60 * 1000 }
]);

router.get("/config", requireAuth, function (_req, res) {
  res.set("Cache-Control", "private, no-store").json({ directUploads: env.objectStorage.provider === "vercel-blob" });
});

router.post("/client", function (req, res, next) {
  const isVerifiedStorageCallback = req.body && req.body.type === "blob.upload-completed";
  if (isVerifiedStorageCallback) return handleBlobUpload(req, res, next);
  return requireAuth(req, res, function (authError) {
    if (authError) return next(authError);
    uploadTokenRateLimit(req, res, function (limitError) {
      if (limitError) return next(limitError);
      handleBlobUpload(req, res, next);
    });
  });
});

async function handleBlobUpload(req, res, next) {
  try {
    const result = await handleUploadPresigned({
      body: req.body || {},
      request: req,
      getSignedToken: async function (pathname, clientPayload) {
        if (!req.user) throw httpError(401, "Authentication is required for uploads.");
        const request = parseClientPayload(clientPayload);
        const scope = await authorizeUpload(request, pathname, req.user);
        const token = await issueSignedToken({
          pathname,
          operations: ["put"],
          allowedContentTypes: IMAGE_CONTENT_TYPES,
          maximumSizeInBytes: MAX_IMAGE_BYTES,
          storeId: env.objectStorage.storeId || undefined
        });
        return { token, urlOptions: { tokenPayload: JSON.stringify(scope) } };
      },
      webhookPublicKey: env.objectStorage.webhookPublicKey || undefined,
      onUploadCompleted: async function (event) {
        let token;
        try { token = JSON.parse(event.tokenPayload || "{}"); }
        catch (_error) { throw new Error("Invalid completed upload metadata."); }
        const prefix = expectedPrefix(token);
        if (!prefix || !String(event.blob && event.blob.pathname || "").startsWith(prefix)) {
          throw new Error("Upload completed outside the authorized storage scope.");
        }
        await validatePrivateImage(event.blob.pathname, prefix, MAX_IMAGE_BYTES);
      }
    });
    res.set("Cache-Control", "private, no-store").json(result);
  } catch (error) {
    console.error("[blob-upload] request failed", {
      method: req.method,
      path: req.path,
      status: Number(error && error.status) || 500,
      name: error && error.name || "Error",
      code: error && error.code || null
    });
    next(error);
  }
}

async function authorizeUpload(request, pathname, user) {
  const id = positiveId(user.id);
  const mimeExt = extensionForMime(request.contentType);
  if (!id || !mimeExt || !pathname.endsWith(mimeExt)) throw httpError(400, "Invalid upload metadata.");
  let prefix;
  if (request.purpose === "reward-image") {
    if (!['owner', 'manager', 'admin'].includes(String(user.role || "").toLowerCase())) {
      throw httpError(403, "You are not authorized to upload reward images.");
    }
    prefix = "reward-images/" + id + "/";
  } else if (request.purpose === "transfer-evidence") {
    if (!['owner', 'manager', 'admin'].includes(String(user.role || "").toLowerCase())) {
      throw httpError(403, "You are not authorized to upload transfer evidence.");
    }
    const transferId = positiveId(request.transferId);
    if (!transferId) throw httpError(400, "A valid transfer order is required.");
    const order = await getTransferOrder(transferId, user);
    if (!order || !order.canReceive || !["approved", "partially_received"].includes(String(order.status || ""))) {
      throw httpError(403, "You are not authorized to upload evidence for this transfer.");
    }
    prefix = "transfer-evidence/" + transferId + "/" + id + "/";
  } else {
    throw httpError(400, "Unsupported upload purpose.");
  }
  if (!String(pathname || "").startsWith(prefix) || !new RegExp("^" + escapeRegex(prefix) + "[a-f0-9-]{32,36}" + escapeRegex(mimeExt) + "$").test(pathname)) {
    throw httpError(403, "Upload path is outside the authorized storage scope.");
  }
  return {
    userId: id,
    purpose: request.purpose,
    transferId: request.purpose === "transfer-evidence" ? positiveId(request.transferId) : null
  };
}

function parseClientPayload(value) {
  let payload;
  try { payload = JSON.parse(String(value || "{}")); }
  catch (_error) { throw httpError(400, "Invalid upload request."); }
  const contentType = String(payload.contentType || "").toLowerCase();
  if (!IMAGE_CONTENT_TYPES.includes(contentType)) throw httpError(400, "Upload a JPG, PNG, or WEBP image.");
  return { purpose: payload.purpose, transferId: payload.transferId, contentType };
}

function expectedPrefix(token) {
  const userId = positiveId(token && token.userId);
  if (!userId) return "";
  if (token.purpose === "reward-image") return "reward-images/" + userId + "/";
  const transferId = positiveId(token.transferId);
  return token.purpose === "transfer-evidence" && transferId
    ? "transfer-evidence/" + transferId + "/" + userId + "/"
    : "";
}

function extensionForMime(value) {
  return ({ "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" })[String(value || "").toLowerCase()] || "";
}

function positiveId(value) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : 0;
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

module.exports = router;
