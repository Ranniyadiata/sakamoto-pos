const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const envConfig = fs.readFileSync(path.join(root, "backend", "config", "env.js"), "utf8");
const dbConfig = fs.readFileSync(path.join(root, "backend", "config", "database.js"), "utf8");
const app = fs.readFileSync(path.join(root, "backend", "app.js"), "utf8");
const auth = fs.readFileSync(path.join(root, "backend", "services", "authService.js"), "utf8");
const authApi = fs.readFileSync(path.join(root, "backend", "api", "auth", "authApi.js"), "utf8");

test("production config requires database TLS and a strong signing secret", function () {
  assert.match(envConfig, /NODE_ENV === "production"/);
  assert.match(envConfig, /OFFLINE_APPROVAL_SIGNING_SECRET must be at least 32 characters/);
  assert.match(envConfig, /DB_SSL=1 is required in production/);
  assert.match(dbConfig, /rejectUnauthorized: true, minVersion: "TLSv1\.2"/);
  assert.match(dbConfig, /env\.database\.sslCa \? \{ ca: env\.database\.sslCa \}/);
});

test("API CORS is allowlisted and large transfer JSON parsing stays local-only", function () {
  assert.match(app, /cors\(\{[\s\S]*env\.corsOrigins\.includes\(origin\)/);
  assert.match(app, /csrfMiddleware/);
  assert.doesNotMatch(app, /128mb/);
  assert.match(app, /express\.json\(\{ limit: "64mb" \}\)/);
  assert.match(app, /process\.env\.VERCEL !== "1"/);
  assert.match(app, /express\.json\(\{ limit: "8mb" \}\)/);
});

test("login failures use a generic credential message", function () {
  assert.match(auth, /Incorrect username or password\./);
  assert.doesNotMatch(auth, /Username, email, or name not found/);
  assert.doesNotMatch(authApi, /ACCOUNT_NOT_VERIFIED/);
});
