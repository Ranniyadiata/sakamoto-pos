const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const pool = require("../backend/config/database");
const PDFDocument = require("pdfkit");
const {
  createLoginHistoryPdf,
  listLoginHistory,
  recordLoginHistoryEvent
} = require("../backend/services/loginHistoryService");

test("records staff authentication events without passwords, pins, or tokens", async function () {
  const originalExecute = pool.execute;
  const calls = [];
  pool.execute = async function (sql, params) {
    calls.push({ sql, params: params || [] });
    if (/INSERT INTO login_history/.test(sql)) return [{ insertId: 31 }, []];
    return [{}, []];
  };
  try {
    const id = await recordLoginHistoryEvent({
      eventType: "login",
      status: "success",
      user: {
        id: 8,
        fullName: "Test Owner",
        role: "owner",
        password: "must-not-be-recorded",
        pin: "1234",
        token: "secret-token"
      },
      storeId: 4,
      storeName: "Main Branch",
      ipAddress: "127.0.0.1",
      userAgent: "Test Browser"
    });
    assert.equal(id, 31);
    const insert = calls.find(function (call) { return /INSERT INTO login_history/.test(call.sql); });
    assert.ok(insert);
    assert.deepEqual(insert.params, [
      8, "Test Owner", "owner", "login", "success", 4, "Main Branch",
      null, null, null, "127.0.0.1", "Test Browser"
    ]);
    assert.doesNotMatch(JSON.stringify(insert.params), /must-not-be-recorded|1234|secret-token/);
  } finally {
    pool.execute = originalExecute;
  }
});

test("records an all-store Owner as All Branch only when no branch context was recorded", async function () {
  const originalExecute = pool.execute;
  const inserts = [];
  pool.execute = async function (sql, params) {
    if (/INSERT INTO login_history/.test(sql)) {
      inserts.push(params);
      return [{ insertId: 34 }, []];
    }
    return [{}, []];
  };
  try {
    await recordLoginHistoryEvent({
      eventType: "login",
      user: {
        id: 11,
        fullName: "All Stores Owner",
        role: "owner",
        allBranchAccess: true,
        assignedBranches: [{ id: 4, name: "Assigned Store" }]
      }
    });
    await recordLoginHistoryEvent({
      eventType: "logout",
      user: {
        id: 11,
        fullName: "All Stores Owner",
        role: "owner",
        allBranchAccess: true,
        assignedBranches: [{ id: 4, name: "Assigned Store" }]
      },
      storeId: 7,
      storeName: "Session Store"
    });

    assert.equal(inserts[0][5], null);
    assert.equal(inserts[0][6], "All Branch");
    assert.equal(inserts[1][5], 7);
    assert.equal(inserts[1][6], "Session Store");
  } finally {
    pool.execute = originalExecute;
  }
});

test("failed login events resolve a real staff account without persisting the attempted password", async function () {
  const originalExecute = pool.execute;
  const calls = [];
  pool.execute = async function (sql, params) {
    calls.push({ sql, params: params || [] });
    if (/FROM users/.test(sql)) {
      return [[{ id: 9, username: "cashier1", full_name: "Test Cashier", role: "cashier" }], []];
    }
    if (/INSERT INTO login_history/.test(sql)) return [{ insertId: 32 }, []];
    return [{}, []];
  };
  try {
    const id = await recordLoginHistoryEvent({
      eventType: "login",
      status: "failed",
      accountIdentifier: "cashier1"
    });
    assert.equal(id, 32);
    const lookup = calls.find(function (call) { return /FROM users/.test(call.sql); });
    assert.ok(lookup);
    assert.deepEqual(lookup.params, ["cashier1", "cashier1", "cashier1"]);
    const insert = calls.find(function (call) { return /INSERT INTO login_history/.test(call.sql); });
    assert.equal(insert.params[0], 9);
    assert.equal(insert.params[1], "Test Cashier");
    assert.equal(insert.params[2], "cashier");
    assert.equal(insert.params[3], "login");
    assert.equal(insert.params[4], "failed");
  } finally {
    pool.execute = originalExecute;
  }
});

test("Login History query applies date, branch, event, status, search, and owner branch visibility", async function () {
  const originalExecute = pool.execute;
  const originalQuery = pool.query;
  const queryCalls = [];
  pool.execute = async function () { return [{}, []]; };
  pool.query = async function (sql, params) {
    const statement = typeof sql === "string" ? sql : sql.sql;
    queryCalls.push({ sql: statement, params: params || [] });
    if (/COUNT\(\*\)/.test(statement)) return [[{ total: 26 }], []];
    return [[{
      id: 31,
      user_id: 8,
      user_name: "Test Owner",
      user_role: "owner",
      event_type: "branch_switch",
      status: "success",
      store_id: 5,
      store_name: "South Branch",
      previous_store_id: 4,
      previous_store_name: "Main Branch",
      ip_address: "127.0.0.1",
      user_agent: "Test Browser",
      created_at: new Date("2026-11-23T12:00:00.000Z")
    }], []];
  };
  try {
    const result = await listLoginHistory({
      startDate: "2026-11-23",
      endDate: "2026-11-24",
      storeId: "5",
      eventType: "branch_switch",
      status: "success",
      search: "South",
      page: 2,
      pageSize: 25
    }, { role: "owner", allBranchAccess: true });
    assert.equal(result.pagination.total, 26);
    assert.equal(result.pagination.page, 2);
    assert.equal(result.pagination.totalPages, 2);
    assert.equal(result.records[0].eventType, "branch_switch");
    assert.equal(result.records[0].storeId, 5);
    assert.equal(result.records[0].storeName, "South Branch");
    assert.equal(result.records[0].previousStoreName, "Main Branch");
    assert.match(queryCalls[0].sql, /created_at >= \?/);
    assert.match(queryCalls[0].sql, /created_at < DATE_ADD/);
    assert.match(queryCalls[0].sql, /lh\.store_id = \? OR \(lh\.event_type = 'branch_switch' AND lh\.previous_store_id = \?\)/);
    assert.match(queryCalls[0].sql, /lh\.event_type = \?/);
    assert.match(queryCalls[0].sql, /lh\.status = \?/);
    assert.match(queryCalls[0].sql, /lh\.user_agent LIKE/);
    assert.deepEqual(queryCalls[0].params.slice(0, 6), [
      "2026-11-23 00:00:00",
      "2026-11-24 00:00:00",
      5,
      5,
      "branch_switch",
      "success"
    ]);
    assert.deepEqual(queryCalls[1].params.slice(-2), [25, 25]);

    const outOfRangeResult = await listLoginHistory({
      page: 99,
      pageSize: 25
    }, { role: "owner", allBranchAccess: true });
    assert.equal(outOfRangeResult.pagination.page, 2);
    assert.equal(outOfRangeResult.pagination.totalPages, 2);
    assert.deepEqual(queryCalls[3].params.slice(-2), [25, 25]);
  } finally {
    pool.execute = originalExecute;
    pool.query = originalQuery;
  }
});

test("Login History hides records from branches the Owner cannot access", async function () {
  const originalExecute = pool.execute;
  const originalQuery = pool.query;
  let countQuery = "";
  let countParams = [];
  pool.execute = async function () { return [{}, []]; };
  pool.query = async function (sql, params) {
    const statement = typeof sql === "string" ? sql : sql.sql;
    if (/COUNT\(\*\)/.test(statement)) {
      countQuery = statement;
      countParams = params || [];
      return [[{ total: 0 }], []];
    }
    return [[], []];
  };
  try {
    await listLoginHistory({}, { role: "owner", assignedStoreIds: [4, 5] });
    assert.match(countQuery, /lh\.store_id IS NULL OR lh\.store_id IN \(\?,\?\) OR lh\.previous_store_id IN \(\?,\?\)/);
    assert.deepEqual(countParams, [4, 5, 4, 5]);
    await assert.rejects(
      listLoginHistory({ storeId: 9 }, { role: "owner", assignedStoreIds: [4, 5] }),
      { status: 403 }
    );
  } finally {
    pool.execute = originalExecute;
    pool.query = originalQuery;
  }
});

test("Login History PDF exports database records as one A4 landscape document", async function () {
  const originalExecute = pool.execute;
  const originalQuery = pool.query;
  const originalText = PDFDocument.prototype.text;
  const capturedText = [];
  pool.execute = async function () { return [{}, []]; };
  pool.query = async function (sql) {
    const statement = typeof sql === "string" ? sql : sql.sql;
    if (/COUNT\(\*\)/.test(statement)) return [[{ total: 1 }], []];
    return [[{
      id: 41,
      user_id: 8,
      user_name: "Test Owner",
      user_role: "owner",
      event_type: "login",
      status: "success",
      store_id: 4,
      store_name: "Main Branch",
      previous_store_id: null,
      previous_store_name: null,
      ip_address: "127.0.0.1",
      user_agent: "Test Browser",
      created_at: new Date("2026-11-23T12:00:00.000Z")
    }], []];
  };
  PDFDocument.prototype.text = function (text) {
    if (typeof text === "string") capturedText.push(text);
    return originalText.apply(this, arguments);
  };
  try {
    const result = await createLoginHistoryPdf({}, { role: "owner", allBranchAccess: true });
    assert.equal(result.buffer.subarray(0, 5).toString("ascii"), "%PDF-");
    assert.match(result.filename, /^login-history-/);
    assert.ok(capturedText.includes("Total exported records: 1"));
    assert.ok(capturedText.includes("Main Branch"));
    assert.ok(capturedText.some(function (text) { return text.includes("Test Browser"); }));
  } finally {
    pool.execute = originalExecute;
    pool.query = originalQuery;
    PDFDocument.prototype.text = originalText;
  }
});

test("staff auth routes integrate every covered Login History activity", function () {
  const authApi = fs.readFileSync(path.join(__dirname, "..", "backend", "api", "auth", "authApi.js"), "utf8");
  assert.match(authApi, /router\.post\("\/login"[\s\S]*?eventType:\s*"login"\s*,[\s\S]*?status:\s*"success"/);
  assert.match(authApi, /router\.post\("\/login"[\s\S]*?eventType:\s*"login"\s*,[\s\S]*?status:\s*"failed"/);
  assert.match(authApi, /router\.post\("\/logout"[\s\S]*?eventType:\s*"logout"/);
  assert.match(authApi, /router\.post\("\/select-branch"[\s\S]*?eventType:\s*"branch_switch"/);
  assert.match(authApi, /router\.post\("\/change-branch"[\s\S]*?eventType:\s*"branch_switch"/);
  assert.match(authApi, /router\.post\("\/lock"[\s\S]*?eventType:\s*"session_lock"/);
  assert.match(authApi, /router\.post\("\/unlock"[\s\S]*?eventType:\s*"session_unlock"/);
  assert.match(authApi, /router\.post\("\/switch-account"[\s\S]*?eventType:\s*"account_switch"/);

  const loginRoute = authApi.match(/router\.post\("\/login"[\s\S]*?\n\}\);\n\nrouter\.post\("\/customer-login"/)?.[0] || "";
  assert.match(loginRoute, /assertStaffLoginUser\(user\)/);
  assert.match(loginRoute, /storeId:\s*user\.activeBranchId,\s*storeName:\s*user\.activeBranchName/);
  assert.doesNotMatch(loginRoute, /storeId:\s*user\.activeBranchId\s*\|\|/);
  assert.match(authApi, /async function recordLoginHistorySafely[\s\S]*?try \{[\s\S]*?recordLoginHistoryEvent[\s\S]*?\} catch \(error\)/);
});

test("session expiration is staff-only and uses preserved Login History metadata", async function () {
  const originalExecute = pool.execute;
  const calls = [];
  pool.execute = async function (sql, params) {
    calls.push({ sql, params: params || [] });
    if (/INSERT INTO login_history/.test(sql)) return [{ insertId: 33 }, []];
    return [{}, []];
  };
  try {
    const id = await recordLoginHistoryEvent({
      eventType: "session_expired",
      status: "success",
      user: {
        id: 10,
        fullName: "Test Manager",
        role: "manager"
      },
      storeId: 4,
      storeName: "Main Branch",
      ipAddress: "192.0.2.10",
      userAgent: "Mozilla/5.0 Test"
    });
    assert.equal(id, 33);
    const insert = calls.find(function (call) { return /INSERT INTO login_history/.test(call.sql); });
    assert.ok(insert);
    assert.deepEqual(insert.params, [
      10, "Test Manager", "manager", "session_expired", "success", 4, "Main Branch",
      null, null, null, "192.0.2.10", "Mozilla/5.0 Test"
    ]);
  } finally {
    pool.execute = originalExecute;
  }

  const middleware = fs.readFileSync(path.join(__dirname, "..", "backend", "middleware", "authMiddleware.js"), "utf8");
  assert.match(middleware, /eventType:\s*"session_expired"/);
  assert.match(middleware, /isSessionExpired/);
  assert.match(middleware, /cleanupExpiredSessions/);
});

test("Login History rejects invalid filters and unsupported actor roles", async function () {
  await assert.rejects(
    listLoginHistory({ eventType: "password_reset" }, { role: "owner", allBranchAccess: true }),
    { status: 400 }
  );
  await assert.rejects(
    listLoginHistory({ status: "pending" }, { role: "owner", allBranchAccess: true }),
    { status: 400 }
  );
  await assert.rejects(
    recordLoginHistoryEvent({ eventType: "login", status: "pending" }),
    { status: 400 }
  );
  const originalExecute = pool.execute;
  const calls = [];
  pool.execute = async function (sql) {
    calls.push(sql);
    return [{ insertId: 0 }, []];
  };
  try {
    const result = await recordLoginHistoryEvent({
      eventType: "login",
      user: { id: 2, role: "customer", fullName: "Customer Account" }
    });
    assert.equal(result, null);
    assert.equal(calls.length, 0);
  } finally {
    pool.execute = originalExecute;
  }
});
