const test = require("node:test");
const assert = require("node:assert/strict");
const csrfMiddleware = require("../backend/middleware/csrfMiddleware");
const env = require("../backend/config/env");

function run(method, headers) {
  let nextCalled = false;
  let statusCode = 0;
  const req = {
    method,
    headers: headers || {},
    get(name) { return this.headers[name.toLowerCase()] || ""; }
  };
  const res = {
    status(code) { statusCode = code; return this; },
    json() { return this; }
  };
  csrfMiddleware(req, res, function () { nextCalled = true; });
  return { nextCalled, statusCode };
}

test("CSRF middleware blocks cross-site writes and requires an origin for cookie writes", function () {
  assert.equal(run("POST", { "sec-fetch-site": "cross-site" }).statusCode, 403);
  assert.equal(run("POST", { cookie: env.sessionCookieName + "=token" }).statusCode, 403);
  assert.equal(run("GET", { cookie: env.sessionCookieName + "=token" }).nextCalled, true);
});

test("CSRF middleware accepts configured same-site origins and rejects unconfigured origins", function () {
  const allowed = env.corsOrigins[0];
  if (allowed) assert.equal(run("POST", { origin: allowed, cookie: env.sessionCookieName + "=token" }).nextCalled, true);
  assert.equal(run("POST", { origin: "https://attacker.invalid" }).statusCode, 403);
});
