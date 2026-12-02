const crypto = require("crypto");
const pool = require("../config/database");

let schemaPromise = null;
const thresholdLogTimes = new Map();

async function ensureSchema(database) {
  if (!schemaPromise) {
    schemaPromise = Promise.all([
      database.execute(`CREATE TABLE IF NOT EXISTS api_rate_limit_buckets (
        bucket_key CHAR(64) NOT NULL PRIMARY KEY,
        window_started_ms BIGINT UNSIGNED NOT NULL,
        request_count INT UNSIGNED NOT NULL,
        expires_at_ms BIGINT UNSIGNED NOT NULL,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        KEY idx_api_rate_limit_expiry (expires_at_ms)
      ) ENGINE=InnoDB`),
      database.execute(`CREATE TABLE IF NOT EXISTS api_usage_events (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        provider VARCHAR(32) NOT NULL,
        integration VARCHAR(64) NOT NULL,
        user_id BIGINT UNSIGNED NULL,
        user_role VARCHAR(32) NULL,
        status_code SMALLINT UNSIGNED NOT NULL,
        duration_ms INT UNSIGNED NOT NULL,
        provider_request_count SMALLINT UNSIGNED NOT NULL DEFAULT 0,
        input_tokens INT UNSIGNED NULL,
        output_tokens INT UNSIGNED NULL,
        total_tokens INT UNSIGNED NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY idx_api_usage_created (created_at),
        KEY idx_api_usage_provider_created (provider, created_at),
        KEY idx_api_usage_user_created (user_id, created_at)
      ) ENGINE=InnoDB`),
      database.execute(`CREATE TABLE IF NOT EXISTS api_concurrency_buckets (
        bucket_key CHAR(64) NOT NULL PRIMARY KEY,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY idx_api_concurrency_bucket_created (created_at)
      ) ENGINE=InnoDB`),
      database.execute(`CREATE TABLE IF NOT EXISTS api_concurrency_leases (
        lease_id CHAR(36) NOT NULL PRIMARY KEY,
        bucket_key CHAR(64) NOT NULL,
        expires_at_ms BIGINT UNSIGNED NOT NULL,
        KEY idx_api_concurrency_bucket (bucket_key),
        KEY idx_api_concurrency_expiry (expires_at_ms)
      ) ENGINE=InnoDB`)
    ]).then(async () => {
      const [indexRows] = await database.execute(
        `SELECT COUNT(*) AS index_count FROM information_schema.STATISTICS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'api_concurrency_buckets'
           AND INDEX_NAME = 'idx_api_concurrency_bucket_created'`
      );
      if (Number(indexRows && indexRows[0] && indexRows[0].index_count || 0) === 0) {
        try {
          await database.execute("ALTER TABLE api_concurrency_buckets ADD KEY idx_api_concurrency_bucket_created (created_at)");
        } catch (error) {
          // Another application instance may have created the same index concurrently.
          if (!error || error.code !== "ER_DUP_KEYNAME" && error.errno !== 1061) throw error;
        }
      }
    }).catch((error) => {
      schemaPromise = null;
      throw error;
    });
  }
  return schemaPromise;
}

function stableKey(value) {
  return crypto.createHash("sha256").update(String(value || "unknown")).digest("hex");
}

function identity(req, dimension) {
  if (dimension === "user") {
    const user = req.user || {};
    return user.id || user.userId || user.employeeId || "";
  }
  if (dimension === "account" || dimension === "accountIp" || dimension === "accountRisk") {
    const body = req.body || {};
    const raw = req.authRateLimitAccountId || body.account || body.username || body.email || body.identifier || "";
    const normalized = String(raw).normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
    if (dimension === "account") return normalized;
    if (dimension === "accountRisk") return normalized;
    if (dimension === "accountIp") {
      const ip = req.ip || req.socket && req.socket.remoteAddress || "unknown";
      return JSON.stringify([normalized || "unknown", ip]);
    }
  }
  if (dimension === "global") return "global";
  return req.ip || req.socket && req.socket.remoteAddress || "unknown";
}

async function consumeLimit(req, policy, database) {
  const value = identity(req, policy.dimension || "ip");
  if (!value) return { allowed: true };
  await ensureSchema(database);
  const now = Date.now();
  const windowStarted = Math.floor(now / policy.windowMs) * policy.windowMs;
  const expiresAt = windowStarted + policy.windowMs;
  const stableBucketKey = stableKey([policy.name, policy.dimension || "ip", policy.windowMs, value].join(":"));
  const [counterResult] = await database.execute(
    `INSERT INTO api_rate_limit_buckets (bucket_key, window_started_ms, request_count, expires_at_ms)
     VALUES (?, ?, LAST_INSERT_ID(1), ?)
     ON DUPLICATE KEY UPDATE
       request_count = LAST_INSERT_ID(IF(window_started_ms = VALUES(window_started_ms), LEAST(request_count + 1, ?), 1)),
       expires_at_ms = VALUES(expires_at_ms),
       window_started_ms = VALUES(window_started_ms)`,
    [stableBucketKey, windowStarted, expiresAt, policy.max + (Number(policy.riskRange) || 0) + 1]
  );
  const count = Number(counterResult && counterResult.insertId || 0);
  return {
    allowed: count <= policy.max,
    count,
    retryAfterSeconds: Math.max(1, Math.ceil((expiresAt - now) / 1000))
  };
}

async function recordProgressiveAccountFailure(req, name, options) {
  const settings = options || {};
  const database = settings.database || pool;
  const windowMs = Number(settings.windowMs) || 15 * 60 * 1000;
  const threshold = Number(settings.threshold) || 5;
  const riskRange = Number(settings.riskRange) || 20;
  const maxDelayMs = Number(settings.maxDelayMs) || 2000;
  const stepDelayMs = Number(settings.stepDelayMs) || 100;
  const result = await consumeLimit(req, {
    name: name + "-account-risk",
    dimension: "accountRisk",
    max: threshold,
    riskRange,
    windowMs
  }, database);
  const delayMs = Math.min(maxDelayMs, Math.max(0, result.count - threshold) * stepDelayMs);
  if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
  return { count: result.count, delayMs };
}

async function cleanupExpiredRecords(database) {
  const selectedDatabase = database || pool;
  await ensureSchema(selectedDatabase);
  const now = Date.now();
  await selectedDatabase.execute("DELETE FROM api_rate_limit_buckets WHERE expires_at_ms < ?", [now]);
  await selectedDatabase.execute("DELETE FROM api_concurrency_leases WHERE expires_at_ms < ?", [now]);
  await selectedDatabase.execute("DELETE FROM api_concurrency_buckets WHERE created_at < DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 7 DAY) AND NOT EXISTS (SELECT 1 FROM api_concurrency_leases WHERE api_concurrency_leases.bucket_key = api_concurrency_buckets.bucket_key)");
  await selectedDatabase.execute("DELETE FROM api_usage_events WHERE created_at < DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 90 DAY)");
}

function startApiUsageCleanupWorker(options) {
  const settings = options || {};
  const database = settings.database || pool;
  const intervalMs = Math.max(60000, Number(settings.intervalMs) || 60 * 60 * 1000);
  let running = false;
  let stopped = false;
  const run = async () => {
    if (running || stopped) return;
    running = true;
    try {
      await cleanupExpiredRecords(database);
    } catch (error) {
      console.error("[api-protection] Expired record cleanup failed", { message: error && error.message || "unknown" });
    } finally {
      running = false;
    }
  };
  const timer = setInterval(run, intervalMs);
  if (typeof timer.unref === "function") timer.unref();
  run();
  return async function stopApiUsageCleanupWorker() {
    stopped = true;
    clearInterval(timer);
    while (running) await new Promise((resolve) => setTimeout(resolve, 10));
  };
}

async function getUsageSummary(database) {
  const selectedDatabase = database || pool;
  await ensureSchema(selectedDatabase);
  const [rows] = await selectedDatabase.execute(
    `SELECT provider, integration, COUNT(*) AS request_count,
            SUM(CASE WHEN status_code >= 200 AND status_code < 400 THEN 1 ELSE 0 END) AS successful_count,
            SUM(CASE WHEN status_code >= 400 OR status_code = 0 THEN 1 ELSE 0 END) AS failed_count,
            SUM(provider_request_count) AS provider_request_count,
            AVG(duration_ms) AS average_duration_ms,
            SUM(input_tokens) AS provider_input_tokens,
            SUM(output_tokens) AS provider_output_tokens,
            SUM(total_tokens) AS provider_total_tokens
     FROM api_usage_events
     WHERE created_at >= DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 24 HOUR)
     GROUP BY provider, integration
     ORDER BY request_count DESC, provider, integration`
  );
  return (rows || []).map((row) => ({
    provider: String(row.provider || ""),
    integration: String(row.integration || ""),
    requestCount: Number(row.request_count || 0),
    successfulCount: Number(row.successful_count || 0),
    failedCount: Number(row.failed_count || 0),
    providerRequestCount: Number(row.provider_request_count || 0),
    averageDurationMs: Math.round(Number(row.average_duration_ms || 0)),
    providerInputTokens: Number(row.provider_input_tokens || 0),
    providerOutputTokens: Number(row.provider_output_tokens || 0),
    providerTotalTokens: Number(row.provider_total_tokens || 0)
  }));
}

async function acquireConcurrencyLease(req, policy, database) {
  const value = identity(req, policy.dimension || "ip");
  if (!value) return { allowed: true, release() {} };
  await ensureSchema(database);
  const bucketKey = stableKey([policy.name, policy.dimension || "ip", value].join(":"));
  const leaseId = crypto.randomUUID();
  const now = Date.now();
  const connection = await database.getConnection();
  try {
    let acquired = false;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        // Create the lock row in its own autocommit statement. Concurrent first
        // requests can otherwise deadlock while inserting the same missing key.
        await connection.execute("INSERT IGNORE INTO api_concurrency_buckets (bucket_key) VALUES (?)", [bucketKey]);
        await connection.beginTransaction();
        await connection.execute("SELECT bucket_key FROM api_concurrency_buckets WHERE bucket_key = ? FOR UPDATE", [bucketKey]);
        await connection.execute("DELETE FROM api_concurrency_leases WHERE bucket_key = ? AND expires_at_ms < ?", [bucketKey, now]);
        const [rows] = await connection.execute("SELECT COUNT(*) AS active_count FROM api_concurrency_leases WHERE bucket_key = ?", [bucketKey]);
        if (Number(rows && rows[0] && rows[0].active_count || 0) >= policy.max) {
          await connection.rollback();
          return { allowed: false };
        }
        await connection.execute("INSERT INTO api_concurrency_leases (lease_id, bucket_key, expires_at_ms) VALUES (?, ?, ?)", [leaseId, bucketKey, now + policy.leaseMs]);
        await connection.commit();
        acquired = true;
        break;
      } catch (error) {
        await connection.rollback().catch(() => {});
        const retryableLockError = error && (error.code === "ER_LOCK_DEADLOCK" || error.code === "ER_LOCK_WAIT_TIMEOUT" || error.errno === 1213 || error.errno === 1205);
        if (!retryableLockError || attempt === 2) throw error;
        await new Promise((resolve) => setTimeout(resolve, 10 + Math.floor(Math.random() * 20) * (attempt + 1)));
      }
    }
    if (!acquired) return { allowed: false };
  } catch (error) {
    throw error;
  } finally {
    connection.release();
  }
  let released = false;
  return {
    allowed: true,
    release: async function () {
      if (released) return;
      released = true;
      await database.execute("DELETE FROM api_concurrency_leases WHERE lease_id = ?", [leaseId]);
    }
  };
}

function createConcurrencyLimitMiddleware(name, policies, options) {
  const database = options && options.database || pool;
  return async function persistentConcurrencyLimit(req, res, next) {
    const acquired = [];
    try {
      for (const policy of policies || []) {
        const lease = await acquireConcurrencyLease(req, Object.assign({ name }, policy), database);
        if (!lease.allowed) {
          await Promise.all(acquired.map((entry) => entry.release().catch(() => {})));
          return res.status(429).json({ message: "Too many requests are already running. Please wait for one to finish." });
        }
        if (lease.release) acquired.push(lease);
      }
      let released = false;
      const releaseAll = () => {
        if (released) return;
        released = true;
        Promise.all(acquired.map((entry) => entry.release().catch(() => {})));
      };
      res.once("finish", releaseAll);
      res.once("close", releaseAll);
      next();
    } catch (error) {
      await Promise.all(acquired.map((entry) => entry.release().catch(() => {})));
      console.error("[api-protection] Concurrency store unavailable", { route: name, message: error && error.message || "unknown" });
      return res.status(503).json({ message: "This service is temporarily unavailable. Please try again shortly." });
    }
  };
}

function createRateLimitMiddleware(name, policies, options) {
  const settings = options || {};
  const database = settings.database || pool;
  return async function persistentRateLimit(req, res, next) {
    try {
      for (const policy of policies || []) {
        const result = await consumeLimit(req, Object.assign({ name }, policy), database);
        if (!result.allowed) {
          const logKey = name + ":" + (policy.dimension || "ip");
          const lastLoggedAt = thresholdLogTimes.get(logKey) || 0;
          if (result.count === policy.max + 1 && Date.now() - lastLoggedAt >= 60000) {
            thresholdLogTimes.set(logKey, Date.now());
            console.warn("[api-protection] Rate threshold reached", {
              route: name,
              dimension: policy.dimension || "ip",
              userId: req.user && (req.user.id || req.user.userId) || null,
              role: req.user && req.user.role || null
            });
          }
          res.set("Retry-After", String(result.retryAfterSeconds));
          return res.status(429).json({ message: "Too many requests. Please wait before trying again." });
        }
      }
      next();
    } catch (error) {
      console.error("[api-protection] Rate limit storage unavailable", { route: name, message: error && error.message || "unknown" });
      return res.status(503).json({ message: "This service is temporarily unavailable. Please try again shortly." });
    }
  };
}

function createUsageTrackingMiddleware(provider, integration, options) {
  const settings = options || {};
  const database = settings.database || pool;
  return function trackExternalApiUsage(req, res, next) {
    const startedAt = Date.now();
    let recorded = false;
    const record = () => {
      if (recorded) return;
      recorded = true;
      const user = req.user || {};
      const usage = res.locals && res.locals.providerUsage || {};
      ensureSchema(database).then(() => database.execute(
        `INSERT INTO api_usage_events
          (provider, integration, user_id, user_role, status_code, duration_ms, provider_request_count, input_tokens, output_tokens, total_tokens)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [provider, integration, Number(user.id || user.userId) || null,
          String(user.role || "").slice(0, 32) || null, Number(res.statusCode || 0),
          Math.min(4294967295, Math.max(0, Date.now() - startedAt)),
          positiveIntOrNull(res.locals && res.locals.providerRequestCount) || 0,
          positiveIntOrNull(usage.promptTokenCount), positiveIntOrNull(usage.candidatesTokenCount),
          positiveIntOrNull(usage.totalTokenCount)]
      )).catch((error) => {
        console.error("[api-usage] Could not record usage", { provider, integration, message: error && error.message || "unknown" });
      });
    };
    res.once("finish", record);
    res.once("close", record);
    next();
  };
}

function positiveIntOrNull(value) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? Math.min(4294967295, Math.floor(number)) : null;
}

module.exports = {
  createRateLimitMiddleware,
  createConcurrencyLimitMiddleware,
  createUsageTrackingMiddleware,
  ensureSchema,
  consumeLimit,
  recordProgressiveAccountFailure,
  acquireConcurrencyLease,
  getUsageSummary,
  cleanupExpiredRecords,
  startApiUsageCleanupWorker
};
