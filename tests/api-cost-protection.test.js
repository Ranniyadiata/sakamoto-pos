const test = require("node:test");
const assert = require("node:assert/strict");
const {
  createRateLimitMiddleware,
  acquireConcurrencyLease,
  consumeLimit,
  recordProgressiveAccountFailure
} = require("../backend/services/apiUsageProtectionService");
const { fetchOpenFoodFactsProduct } = require("../backend/services/openFoodFactsService");
const { createBarcodeService } = require("../backend/services/barcodeService");

function createRateLimitDb() {
  const buckets = new Map();
  const leases = new Map();
  return {
    buckets,
    leases,
    async execute(sql, params) {
      if (/^CREATE TABLE/i.test(sql.trim())) return [{ affectedRows: 0 }];
      if (/^INSERT INTO api_rate_limit_buckets/i.test(sql.trim())) {
        const [key, windowStarted, expiresAt, maxCount] = params;
        const current = buckets.get(key);
        buckets.set(key, {
          windowStarted,
          expiresAt,
          requestCount: current && current.windowStarted === windowStarted ? Math.min(current.requestCount + 1, maxCount) : 1
        });
        return [{ affectedRows: 1, insertId: buckets.get(key).requestCount }];
      }
      if (/^DELETE FROM api_concurrency_leases WHERE bucket_key/i.test(sql.trim())) {
        for (const [id, lease] of leases) if (lease.bucketKey === params[0] && lease.expiresAt < params[1]) leases.delete(id);
        return [{ affectedRows: 0 }];
      }
      if (/^DELETE FROM api_concurrency_leases WHERE lease_id/i.test(sql.trim())) {
        leases.delete(params[0]);
        return [{ affectedRows: 1 }];
      }
      return [{ affectedRows: 0 }];
    },
    async getConnection() {
      return {
        async beginTransaction() {},
        async commit() {},
        async rollback() {},
        release() {},
        async execute(sql, params) {
          if (/^SELECT COUNT\(\*\)/i.test(sql.trim())) {
            const count = Array.from(leases.values()).filter((lease) => lease.bucketKey === params[0]).length;
            return [[{ active_count: count }]];
          }
          if (/^INSERT INTO api_concurrency_leases/i.test(sql.trim())) {
            leases.set(params[0], { bucketKey: params[1], expiresAt: params[2] });
            return [{ affectedRows: 1 }];
          }
          return [{ affectedRows: 0 }];
        }
      };
    }
  };
}

test("shared rate limit store counts calls by account across middleware instances", async () => {
  const database = createRateLimitDb();
  const policy = { name: "chat", dimension: "user", max: 2, windowMs: 60000 };
  const req = { user: { id: 17 } };
  assert.equal((await consumeLimit(req, policy, database)).allowed, true);
  assert.equal((await consumeLimit(req, policy, database)).allowed, true);
  assert.equal((await consumeLimit(req, policy, database)).allowed, false);
  assert.equal(database.buckets.size, 1);
});

test("atomic rate limit upserts count concurrent requests without losing increments", async () => {
  const database = createRateLimitDb();
  const req = { user: { id: 29 } };
  const policy = { name: "parallel-check", dimension: "user", max: 17, windowMs: 60000 };
  const results = await Promise.all(Array.from({ length: 64 }, () => consumeLimit(req, policy, database)));
  assert.equal(results.filter((result) => result.allowed).length, 17);
  assert.equal(Math.max(...results.map((result) => result.count)), policy.max + 1);
  assert.equal(Math.max(...results.map((result) => result.count)), 18);
});

test("known account aliases are scoped by source IP and another IP is not locked out", async () => {
  const database = createRateLimitDb();
  const middleware = createRateLimitMiddleware("auth-account-ip", [
    { dimension: "ip", max: 20, windowMs: 60000 },
    { dimension: "accountIp", max: 3, windowMs: 60000 }
  ], { database });
  async function attempt(ip, accountId) {
    const res = {
      statusCode: 200,
      set() { return this; },
      status(code) { this.statusCode = code; return this; },
      json() { return this; }
    };
    let nextCalls = 0;
    await middleware({ ip, body: { username: "Alias" }, authRateLimitAccountId: accountId }, res, () => { nextCalls += 1; });
    return { status: res.statusCode, nextCalls };
  }
  assert.equal((await attempt("198.51.100.10", "user:420")).status, 200);
  assert.equal((await attempt("198.51.100.10", "user:420")).status, 200);
  assert.equal((await attempt("198.51.100.10", "user:420")).status, 200);
  assert.equal((await attempt("198.51.100.10", "user:420")).status, 429);
  assert.equal((await attempt("198.51.100.11", "user:420")).status, 200);
  assert.equal((await attempt("198.51.100.10", "user:421")).status, 200);
});

test("progressive account risk adds bounded delay without a hard account lock", async () => {
  const database = createRateLimitDb();
  const req = { ip: "198.51.100.22", body: { username: "victim@example.invalid" }, authRateLimitAccountId: "user:510" };
  const options = { database, threshold: 5, riskRange: 3, stepDelayMs: 10, maxDelayMs: 25 };
  const results = [];
  for (let index = 0; index < 12; index += 1) {
    results.push(await recordProgressiveAccountFailure(req, "login-risk-test", options));
  }
  assert.equal(results[5].delayMs, 10);
  assert.equal(results[7].delayMs, 25);
  assert.equal(results[11].delayMs, 25);
  assert.equal(results[11].count, 9);
});

test("rate limit counters reset at the next fixed-window boundary", async () => {
  const database = createRateLimitDb();
  const originalNow = Date.now;
  Date.now = () => 100000;
  try {
    const req = { user: { id: 18 } };
    const policy = { name: "reset-check", dimension: "user", max: 1, windowMs: 60000 };
    assert.equal((await consumeLimit(req, policy, database)).count, 1);
    assert.equal((await consumeLimit(req, policy, database)).allowed, false);
    Date.now = () => 160000;
    const reset = await consumeLimit(req, policy, database);
    assert.equal(reset.allowed, true);
    assert.equal(reset.count, 1);
  } finally {
    Date.now = originalNow;
  }
});

test("rate limit middleware returns 429 with Retry-After and fails closed on store errors", async () => {
  const database = createRateLimitDb();
  const middleware = createRateLimitMiddleware("barcode", [
    { dimension: "ip", max: 1, windowMs: 60000 }
  ], { database });
  function response() {
    return {
      statusCode: 200,
      headers: {},
      set(name, value) { this.headers[name] = value; return this; },
      status(code) { this.statusCode = code; return this; },
      json(value) { this.body = value; return this; }
    };
  }
  let nextCount = 0;
  await middleware({ ip: "192.0.2.1" }, response(), () => { nextCount += 1; });
  const limited = response();
  await middleware({ ip: "192.0.2.1" }, limited, () => { nextCount += 1; });
  assert.equal(nextCount, 1);
  assert.equal(limited.statusCode, 429);
  assert.ok(Number(limited.headers["Retry-After"]) > 0);

  const failing = createRateLimitMiddleware("barcode", [{ dimension: "ip", max: 1, windowMs: 60000 }], {
    database: { async execute() { throw new Error("storage unavailable"); } }
  });
  const unavailable = response();
  await failing({ ip: "192.0.2.2" }, unavailable, () => { nextCount += 1; });
  assert.equal(unavailable.statusCode, 503);
  assert.equal(nextCount, 1);
});

test("concurrency lease caps simultaneous work and releases its slot", async () => {
  const database = createRateLimitDb();
  const req = { user: { id: 9 } };
  const policy = { name: "ai", dimension: "user", max: 1, leaseMs: 30000 };
  const first = await acquireConcurrencyLease(req, policy, database);
  const second = await acquireConcurrencyLease(req, policy, database);
  assert.equal(first.allowed, true);
  assert.equal(second.allowed, false);
  await first.release();
  const third = await acquireConcurrencyLease(req, policy, database);
  assert.equal(third.allowed, true);
  await third.release();
});

test("Open Food Facts uses a bounded single mirror retry and does not duplicate fetch via HTTPS", async () => {
  const urls = [];
  const result = await fetchOpenFoodFactsProduct("0012345678905", {
    timeoutMs: 25,
    fetchImpl: async (url, options) => {
      urls.push(url);
      assert.ok(options.signal instanceof AbortSignal);
      if (urls.length === 1) return { status: 503, async text() { return "busy"; } };
      return { status: 200, async text() { return JSON.stringify({ status: 1, product: { product_name: "Test" } }); } };
    }
  });
  assert.equal(result.product.product_name, "Test");
  assert.equal(urls.length, 2);
  assert.match(urls[0], /openfoodfacts\.org\/api\/v2/);
  assert.match(urls[1], /openfoodfacts\.net\/api\/v2/);
});

test("Open Food Facts does not retry invalid JSON", async () => {
  let calls = 0;
  await assert.rejects(fetchOpenFoodFactsProduct("1234567890123", {
    fetchImpl: async () => {
      calls += 1;
      return { status: 200, async text() { return "not-json"; } };
    }
  }), /temporarily unavailable/i);
  assert.equal(calls, 1);
});

test("Open Food Facts treats HTTP 404 as a missing product, not an outage", async () => {
  let calls = 0;
  const result = await fetchOpenFoodFactsProduct("480392506114", {
    fetchImpl: async () => {
      calls += 1;
      return { status: 404, async text() { return "not found"; } };
    }
  });
  assert.deepEqual(result, { status: 0, status_verbose: "product not found" });
  assert.equal(calls, 1);
});

test("concurrent barcode lookups for the same item share one external request", async () => {
  let externalCalls = 0;
  const service = createBarcodeService({
    pool: { async execute() { return [[]]; } },
    ensureProductVariantTables: async function () {},
    async fetchOpenFoodFactsProduct() {
      externalCalls += 1;
      await new Promise((resolve) => setTimeout(resolve, 5));
      return { status: 1, product: { product_name: "Shared result" } };
    }
  });
  const [first, second] = await Promise.all([
    service.lookupBarcodeProduct("1234567890123"),
    service.lookupBarcodeProduct("1234567890123")
  ]);
  assert.equal(externalCalls, 1);
  assert.deepEqual(first, second);
});
