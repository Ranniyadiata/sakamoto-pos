const path = require("path");
const cors = require("cors");
const express = require("express");
const env = require("./config/env");
const assetCompressionMiddleware = require("./middleware/assetCompressionMiddleware");
const { errorHandler } = require("./middleware/errorMiddleware");
const { requireAuth } = require("./middleware/authMiddleware");
const { hydrateSessionForRequest } = require("./middleware/authMiddleware");
const { allowRoles } = require("./middleware/roleMiddleware");
const { createRequestTimingMiddleware } = require("./utils/performanceDiagnostics");
const authRoutes = require("./routes/authRoutes");
const cashierRoutes = require("./routes/cashierRoutes");
const customerRoutes = require("./routes/customerRoutes");
const managerRoutes = require("./routes/managerRoutes");
const ownerRoutes = require("./routes/ownerRoutes");
const sharedRoutes = require("./routes/sharedRoutes");
const salesSummaryChatRoutes = require("./routes/salesSummaryChatRoutes");
const ownerRagChatRoutes = require("./routes/ownerRagChatRoutes");
const managerRagChatRoutes = require("./routes/managerRagChatRoutes");
const createStaticRoutes = require("./routes/staticRoutes");
const { transferUploadConcurrency } = require("./middleware/externalApiProtection");

const app = express();
const configuredTrustProxyHops = process.env.TRUST_PROXY_HOPS;
const trustProxyHops = configuredTrustProxyHops === undefined || configuredTrustProxyHops === ""
  ? 0
  : Number(configuredTrustProxyHops);
if (!Number.isInteger(trustProxyHops) || trustProxyHops < 0) {
  throw new Error("TRUST_PROXY_HOPS must be a non-negative integer.");
}
app.set("trust proxy", configuredTrustProxyHops === undefined || configuredTrustProxyHops === ""
  ? (process.env.NODE_ENV === "production" ? 1 : 0)
  : trustProxyHops);
app.use(createRequestTimingMiddleware());
app.use(assetCompressionMiddleware);
const publicRoot = path.join(__dirname, "..");

app.use(cors({
  origin(origin, callback) {
    if (!origin || env.corsOrigins.includes(origin)) return callback(null, true);
    return callback(null, false);
  },
  credentials: true
}));
app.use(require("./middleware/csrfMiddleware"));
app.use(hydrateSessionForRequest);
// Preserve the current local evidence workflow. Vercel uses direct object uploads
// because request bodies have a strict platform limit.
if (process.env.VERCEL !== "1") {
  app.use("/api/owner/inventory/transfer-orders/:id/receive", requireAuth, allowRoles("owner"), transferUploadConcurrency, express.json({ limit: "64mb" }));
  app.use("/api/manager/inventory/transfer-orders/:id/receive", requireAuth, allowRoles("owner", "manager", "admin"), transferUploadConcurrency, express.json({ limit: "64mb" }));
}
app.use(express.json({ limit: "8mb" }));
app.use(createStaticRoutes(publicRoot));
app.use("/api/cron", require("./api/cron/scheduledTasksApi"));
app.use("/api/shared/uploads", require("./api/shared/blobUploadApi"));
app.use("/api/shared/private-files", require("./api/shared/privateFilesApi"));
app.use("/api/auth", authRoutes);
app.use("/api/owner", ownerRoutes);
app.use("/api/manager", managerRoutes);
app.use("/api/cashier", cashierRoutes);
app.use("/api/customer", customerRoutes);
app.use("/api/shared", sharedRoutes);
app.use("/api/ai/sales-summary", salesSummaryChatRoutes);
app.use("/api/ai/owner-rag", ownerRagChatRoutes);
app.use("/api/ai/manager-rag", managerRagChatRoutes);

app.use(errorHandler);

module.exports = app;
