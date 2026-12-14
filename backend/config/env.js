const path = require("path");
const { resolveDatabaseConfig, missingProductionDatabaseVariables } = require("./databaseEnv");
require("dotenv").config({ path: path.join(__dirname, "..", "..", ".env") });

const offlineApprovalTtlHours = Number(process.env.OFFLINE_APPROVAL_TTL_HOURS || 8);
if (!Number.isInteger(offlineApprovalTtlHours) || offlineApprovalTtlHours < 1 || offlineApprovalTtlHours > 24) {
  throw new Error("OFFLINE_APPROVAL_TTL_HOURS must be an integer between 1 and 24.");
}
const inventorySyncStateCacheTtlMs = Number(process.env.INVENTORY_SYNC_STATE_CACHE_TTL_MS || 1000);
if (!Number.isInteger(inventorySyncStateCacheTtlMs) || inventorySyncStateCacheTtlMs < 0 || inventorySyncStateCacheTtlMs > 5000) {
  throw new Error("INVENTORY_SYNC_STATE_CACHE_TTL_MS must be an integer between 0 and 5000.");
}
const dbPoolConnectionLimit = Number(process.env.DB_POOL_CONNECTION_LIMIT || (process.env.VERCEL === "1" ? 2 : 10));
if (!Number.isInteger(dbPoolConnectionLimit) || dbPoolConnectionLimit < 1 || dbPoolConnectionLimit > 20) {
  throw new Error("DB_POOL_CONNECTION_LIMIT must be an integer between 1 and 20.");
}
const databaseConfig = resolveDatabaseConfig(process.env);

const isProduction = process.env.NODE_ENV === "production";
const configuredTimeZone = String(process.env.APP_TIMEZONE || process.env.TZ || "Asia/Manila")
  .trim()
  .replace(/^:/, "");
let timeZone = configuredTimeZone || "Asia/Manila";
try {
  new Intl.DateTimeFormat("en-GB", { timeZone }).format();
} catch (_error) {
  timeZone = "Asia/Manila";
}
const objectStorageProvider = String(process.env.OBJECT_STORAGE_PROVIDER || (process.env.VERCEL === "1" ? "vercel-blob" : "local")).trim().toLowerCase();
const blobReadWriteToken = String(process.env.BLOB_READ_WRITE_TOKEN || "").trim();
const vercelOidcToken = String(process.env.VERCEL_OIDC_TOKEN || "").trim();
const cronSecret = String(process.env.CRON_SECRET || "");
if (!["local", "vercel-blob"].includes(objectStorageProvider)) {
  throw new Error("OBJECT_STORAGE_PROVIDER must be either local or vercel-blob.");
}
if (process.env.VERCEL === "1" && objectStorageProvider !== "vercel-blob") {
  throw new Error("Vercel deployments require OBJECT_STORAGE_PROVIDER=vercel-blob.");
}
if (objectStorageProvider === "vercel-blob" && !blobReadWriteToken && !vercelOidcToken && process.env.VERCEL !== "1") {
  throw new Error("Vercel Blob requires BLOB_READ_WRITE_TOKEN or VERCEL_OIDC_TOKEN.");
}
if (process.env.VERCEL === "1" && cronSecret.length < 32) {
  throw new Error("CRON_SECRET must be at least 32 characters in Vercel.");
}
if (isProduction) {
  const missing = missingProductionDatabaseVariables(process.env);
  if (!String(process.env.OFFLINE_APPROVAL_SIGNING_SECRET || "").trim()) missing.push("OFFLINE_APPROVAL_SIGNING_SECRET");
  if (missing.length) throw new Error("Missing required production environment variables: " + missing.join(", "));
  if (String(process.env.OFFLINE_APPROVAL_SIGNING_SECRET).length < 32) {
    throw new Error("OFFLINE_APPROVAL_SIGNING_SECRET must be at least 32 characters in production.");
  }
  if (process.env.DB_SSL !== "1") throw new Error("DB_SSL=1 is required in production.");
}

const corsOrigins = String(process.env.CORS_ORIGINS || process.env.APP_BASE_URL || "http://localhost:" + (process.env.PORT || 3000))
  .split(",").map((origin) => {
    const value = origin.trim();
    try { return new URL(value).origin; } catch (_error) { return ""; }
  }).filter(Boolean);

const env = {
  port: Number(process.env.PORT || 3000),
  isProduction,
  objectStorage: {
    provider: objectStorageProvider,
    readWriteToken: blobReadWriteToken,
    storeId: String(process.env.BLOB_STORE_ID || "").trim(),
    webhookPublicKey: String(process.env.BLOB_WEBHOOK_PUBLIC_KEY || "").trim()
  },
  cronSecret,
  corsOrigins,
  database: Object.assign(databaseConfig, { poolConnectionLimit: dbPoolConnectionLimit }),
  sessionCookieName: process.env.SESSION_COOKIE_NAME || "sakamoto_session",
  offlineApproval: {
    signingSecret: process.env.OFFLINE_APPROVAL_SIGNING_SECRET || "",
    ttlMs: offlineApprovalTtlHours * 60 * 60 * 1000
  },
  performance: {
    inventorySyncStateCacheTtlMs
  },
  appBaseUrl: process.env.APP_BASE_URL || "",
  appNetworkUrl: process.env.APP_NETWORK_URL || "",
  timezone: timeZone,
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID || "",
    clientSecret: process.env.GOOGLE_CLIENT_SECRET || ""
  },
  gemini: {
    apiKey: process.env.GEMINI_API_KEY || "",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    timeoutMs: Number(process.env.GEMINI_TIMEOUT_MS || 20000)
  },
  emailLogoUrl: process.env.EMAIL_LOGO_URL || "",
  mail: {
    mailer: process.env.MAIL_MAILER || "smtp",
    host: process.env.MAIL_HOST || "smtp-relay.brevo.com",
    port: Number(process.env.MAIL_PORT || 587),
    username: process.env.MAIL_USERNAME || "",
    password: process.env.MAIL_PASSWORD || "",
    encryption: String(process.env.MAIL_ENCRYPTION || "tls").toLowerCase(),
    fromEmail: process.env.MAIL_FROM_ADDRESS || "",
    purchaseOrderFromEmail: process.env.PURCHASE_ORDER_FROM_EMAIL || process.env.PURCHASING_EMAIL || "",
    fromName: process.env.MAIL_FROM_NAME || "ConveniPOS AI",
    purchaseOrderFromName: process.env.PURCHASE_ORDER_FROM_NAME || process.env.PURCHASING_FROM_NAME || process.env.MAIL_FROM_NAME || "Sakamoto Purchasing",
    timeoutMs: Number(process.env.MAIL_TIMEOUT_MS || 15000),
    retryCount: Number(process.env.MAIL_RETRY_COUNT || 2)
  },
  notificationEmailDelivery: {
    maxAttempts: Number(process.env.NOTIFICATION_EMAIL_RETRY_MAX_ATTEMPTS || 8),
    baseDelayMs: Number(process.env.NOTIFICATION_EMAIL_RETRY_BASE_DELAY_MS || 30000),
    maxDelayMs: Number(process.env.NOTIFICATION_EMAIL_RETRY_MAX_DELAY_MS || 3600000),
    workerIntervalMs: Number(process.env.NOTIFICATION_EMAIL_WORKER_INTERVAL_MS || 15000),
    batchSize: Number(process.env.NOTIFICATION_EMAIL_WORKER_BATCH_SIZE || (process.env.VERCEL === "1" ? 2 : 100)),
    concurrency: Number(process.env.NOTIFICATION_EMAIL_WORKER_CONCURRENCY || (process.env.VERCEL === "1" ? 1 : 5)),
    lockTimeoutMs: Number(process.env.NOTIFICATION_EMAIL_LOCK_TIMEOUT_MS || 300000)
  }
};

module.exports = env;
