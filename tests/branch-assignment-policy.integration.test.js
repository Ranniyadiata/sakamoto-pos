const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");
const mysql = require("mysql2/promise");
const env = require("../backend/config/env");

const APPROVED_TEST_DATABASES = new Set(["sakamoto_pkgc_tests_20261022_0910"]);
const APPROVED_TEST_HOSTS = new Set(["127.0.0.1"]);
const APPROVED_TEST_SERVER = {
  hostname: "Ranniya",
  port: 3306,
  serverId: 1,
  version: "10.4.32-MariaDB"
};
const databaseName = String(process.env.BRANCH_ASSIGNMENT_TEST_DB || "").trim();
const databaseConfirmation = String(process.env.BRANCH_ASSIGNMENT_TEST_DB_CONFIRM || "").trim();
const databaseHost = String(process.env.BRANCH_ASSIGNMENT_TEST_DB_HOST || "").trim();
const databaseHostConfirmation = String(process.env.BRANCH_ASSIGNMENT_TEST_DB_HOST_CONFIRM || "").trim();
const EXPECTED_TEST_TABLES = [
  "branch_assignment_mismatch_cases",
  "branch_assignment_mismatch_events",
  "notification_recipients",
  "notifications",
  "roles",
  "stores",
  "user_stores",
  "users"
];
const REQUIRED_TEST_COLUMNS = {
  branch_assignment_mismatch_cases: [
    "id", "store_id", "manager_user_id", "status", "active_dedupe_key",
    "first_has_user_store_assignment", "first_store_manager_id", "occurrence_count"
  ],
  branch_assignment_mismatch_events: [
    "id", "case_id", "actor_user_id", "actor_name", "actor_role",
    "action", "resolution_action", "reason", "created_at"
  ],
  notification_recipients: ["notification_id", "user_id"],
  notifications: ["id", "title", "message", "source_type", "source_id", "store_id", "metadata_json", "dedupe_key"],
  roles: ["id", "name"],
  stores: ["id", "name", "address", "city", "province", "postal_code", "contact_number", "country", "description", "manager_id", "is_active"],
  user_stores: ["user_id", "store_id"],
  users: ["id", "role_id", "username", "email", "full_name", "available_all_stores", "is_active", "is_activated"]
};
const authMiddlewarePath = require.resolve("../backend/middleware/authMiddleware");
const databaseModulePath = require.resolve("../backend/config/database");
const schemaModulePath = require.resolve("../backend/services/databaseSchemaService");
const storeServicePath = require.resolve("../backend/services/storeService");
const mismatchServicePath = require.resolve("../backend/services/branchAssignmentMismatchService");
const sharedRoutesPath = require.resolve("../backend/routes/sharedRoutes");
const previousModules = new Map();
let pool;
let server;
let storeService;
let mismatchService;
let fixture;

function cacheEntry(filename, exports) {
  return { id: filename, filename, loaded: true, exports, children: [], paths: [] };
}

function replaceModule(filename, exports) {
  if (!previousModules.has(filename)) previousModules.set(filename, require.cache[filename]);
  require.cache[filename] = cacheEntry(filename, exports);
}

function restoreModules() {
  for (const [filename, previous] of previousModules) {
    if (previous) require.cache[filename] = previous;
    else delete require.cache[filename];
  }
  for (const filename of [storeServicePath, mismatchServicePath, sharedRoutesPath]) {
    delete require.cache[filename];
  }
}

function metadata(name) {
  return {
    name,
    address: "Synthetic Test Address",
    city: "Test City",
    province: "Test Province",
    postalCode: "00000",
    contactNumber: "000-0000",
    country: "Philippines",
    description: "Synthetic integration fixture"
  };
}

function makeApplication() {
  const users = new Map([
    [fixture.manager.id, fixture.manager],
    [fixture.otherManager.id, fixture.otherManager],
    [fixture.owner.id, fixture.owner],
    [fixture.otherOwner.id, fixture.otherOwner],
    [fixture.admin.id, fixture.admin]
  ]);
  const app = express();
  app.use(express.json());
  app.use(function setTestUser(req, res, next) {
    req.user = users.get(Number(req.headers["x-test-user-id"])) || null;
    next();
  });
  replaceModule(authMiddlewarePath, {
    requireAuth(req, res, next) {
      if (!req.user) return res.status(401).json({ message: "Test identity required." });
      next();
    }
  });
  app.use("/api", require("../backend/routes/sharedRoutes"));
  app.use(function testErrorHandler(error, req, res, next) {
    if (res.headersSent) return next(error);
    res.status(error.status || 500).json({ message: error.publicMessage || error.message });
  });
  return app;
}

function request(path, method, user, body) {
  return new Promise(function (resolve, reject) {
    const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
    const req = http.request({
      host: "127.0.0.1",
      port: server.address().port,
      path,
      method,
      headers: Object.assign({
        "x-test-user-id": String(user.id),
        ...(payload ? { "content-type": "application/json", "content-length": payload.length } : {})
      })
    }, function (res) {
      const chunks = [];
      res.on("data", chunk => chunks.push(chunk));
      res.on("end", function () {
        let responseBody = Buffer.concat(chunks).toString("utf8");
        try {
          responseBody = responseBody ? JSON.parse(responseBody) : null;
        } catch {}
        resolve({ status: res.statusCode, body: responseBody });
      });
    });
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function insertStore(id, name, managerId, assignedManagerIds, ownerIds) {
  await pool.execute(
    `INSERT INTO stores
       (id, name, address, city, province, postal_code, contact_number, country, description, manager_id, is_active)
     VALUES (?, ?, 'Synthetic Test Address', 'Test City', 'Test Province', '00000', '000-0000',
             'Philippines', 'Synthetic integration fixture', ?, 1)`,
    [id, name, managerId]
  );
  const assignments = assignedManagerIds.concat(ownerIds).map(userId => [userId, id]);
  if (assignments.length) {
    await pool.query("INSERT INTO user_stores (user_id, store_id) VALUES ?", [assignments]);
  }
}

async function assertDedicatedTestDatabaseSafe() {
  const [databaseRows] = await pool.execute("SELECT DATABASE() AS database_name");
  assert.equal(String(databaseRows[0].database_name), databaseName);

  const [tableRows] = await pool.execute(
    `SELECT table_name, engine
     FROM information_schema.tables
     WHERE table_schema = DATABASE()
       AND table_type = 'BASE TABLE'
     ORDER BY table_name`
  );
  assert.deepEqual(
    tableRows.map(row => String(row.table_name)).sort(),
    EXPECTED_TEST_TABLES.slice().sort(),
    "The database must have exactly the approved isolated test tables."
  );
  assert(tableRows.every(row => String(row.engine).toLowerCase() === "innodb"),
    "Every approved test table must use InnoDB.");

  const [columnRows] = await pool.execute(
    `SELECT table_name, column_name
     FROM information_schema.columns
     WHERE table_schema = DATABASE()`
  );
  const columnsByTable = new Map();
  for (const row of columnRows) {
    if (!columnsByTable.has(row.table_name)) columnsByTable.set(row.table_name, new Set());
    columnsByTable.get(row.table_name).add(row.column_name);
  }
  for (const [tableName, requiredColumns] of Object.entries(REQUIRED_TEST_COLUMNS)) {
    const actualColumns = columnsByTable.get(tableName);
    assert(actualColumns, "Missing required test table: " + tableName);
    for (const columnName of requiredColumns) {
      assert(actualColumns.has(columnName), "Missing required test column: " + tableName + "." + columnName);
    }
  }

  const [activeKeyRows] = await pool.execute(
    `SELECT index_name
     FROM information_schema.statistics
     WHERE table_schema = DATABASE()
       AND table_name = 'branch_assignment_mismatch_cases'
       AND index_name = 'uq_branch_assignment_mismatch_active'
       AND non_unique = 0`
  );
  assert.equal(activeKeyRows.length, 1, "The active-case deduplication key must be unique.");

  const [fixtureSafetyRows] = await pool.execute(
    `SELECT
       (SELECT COUNT(*) FROM users
        WHERE username NOT LIKE 'pkgc-%') AS unexpected_users,
       (SELECT COUNT(*) FROM stores
        WHERE name NOT LIKE 'Synthetic %'
          AND name NOT LIKE 'Owner Regression %'
          AND name NOT LIKE 'Owner Assigned %'
          AND name NOT LIKE 'Admin Regression %') AS unexpected_stores,
       (SELECT COUNT(*) FROM roles
        WHERE LOWER(name) NOT IN ('manager', 'owner', 'admin')) AS unexpected_roles,
       (SELECT COUNT(*) FROM user_stores
        LEFT JOIN users ON users.id = user_stores.user_id
        LEFT JOIN stores ON stores.id = user_stores.store_id
        WHERE users.id IS NULL OR users.username NOT LIKE 'pkgc-%'
          OR stores.id IS NULL
          OR (stores.name NOT LIKE 'Synthetic %'
            AND stores.name NOT LIKE 'Owner Regression %'
            AND stores.name NOT LIKE 'Owner Assigned %'
            AND stores.name NOT LIKE 'Admin Regression %')) AS unexpected_assignments,
       (SELECT COUNT(*) FROM branch_assignment_mismatch_cases
        LEFT JOIN users ON users.id = branch_assignment_mismatch_cases.manager_user_id
        LEFT JOIN stores ON stores.id = branch_assignment_mismatch_cases.store_id
        WHERE users.id IS NULL OR users.username NOT LIKE 'pkgc-%'
          OR stores.id IS NULL
          OR (stores.name NOT LIKE 'Synthetic %'
            AND stores.name NOT LIKE 'Owner Regression %'
            AND stores.name NOT LIKE 'Owner Assigned %'
            AND stores.name NOT LIKE 'Admin Regression %')) AS unexpected_cases,
       (SELECT COUNT(*) FROM branch_assignment_mismatch_events
        LEFT JOIN branch_assignment_mismatch_cases
          ON branch_assignment_mismatch_cases.id = branch_assignment_mismatch_events.case_id
        LEFT JOIN users ON users.id = branch_assignment_mismatch_events.actor_user_id
        WHERE branch_assignment_mismatch_cases.id IS NULL
          OR (branch_assignment_mismatch_events.actor_user_id IS NOT NULL
            AND (users.id IS NULL OR users.username NOT LIKE 'pkgc-%'))) AS unexpected_events,
       (SELECT COUNT(*) FROM notifications
        WHERE source_type <> 'branch_assignment_mismatch'
          OR source_type IS NULL
          OR source_id NOT IN (SELECT CAST(id AS CHAR) FROM branch_assignment_mismatch_cases)) AS unexpected_notifications,
       (SELECT COUNT(*) FROM notification_recipients
        LEFT JOIN users ON users.id = notification_recipients.user_id
        LEFT JOIN roles ON roles.id = users.role_id
        WHERE users.id IS NULL OR LOWER(roles.name) NOT IN ('owner', 'admin')) AS unexpected_recipients,
       (SELECT COUNT(*) FROM roles) AS role_count`
  );
  const safety = fixtureSafetyRows[0];
  for (const key of [
    "unexpected_users",
    "unexpected_stores",
    "unexpected_roles",
    "unexpected_assignments",
    "unexpected_cases",
    "unexpected_events",
    "unexpected_notifications",
    "unexpected_recipients"
  ]) {
    assert.equal(Number(safety[key]), 0, "Database contains non-test data in " + key + ".");
  }
  assert.equal(Number(safety.role_count), 3, "Only the three expected test roles may exist.");
}

function assertTestDatabaseConfiguration() {
  assert(
    APPROVED_TEST_DATABASES.has(databaseName),
    "BRANCH_ASSIGNMENT_TEST_DB must match the exact approved synthetic database name."
  );
  assert.equal(
    databaseConfirmation,
    databaseName,
    "BRANCH_ASSIGNMENT_TEST_DB_CONFIRM must exactly match the approved database name."
  );
  assert(
    APPROVED_TEST_HOSTS.has(databaseHost),
    "BRANCH_ASSIGNMENT_TEST_DB_HOST must match the exact approved test database host."
  );
  assert.equal(
    databaseHostConfirmation,
    databaseHost,
    "BRANCH_ASSIGNMENT_TEST_DB_HOST_CONFIRM must exactly match BRANCH_ASSIGNMENT_TEST_DB_HOST."
  );
}

async function assertApprovedDatabaseServer() {
  const [rows] = await pool.execute(
    `SELECT @@hostname AS hostname, @@port AS port, @@server_id AS server_id,
            @@version AS version, DATABASE() AS database_name`
  );
  const identity = rows[0];
  assert(identity, "Could not verify the connected test database server identity.");
  assert.equal(String(identity.hostname), APPROVED_TEST_SERVER.hostname, "Unexpected database server hostname.");
  assert.equal(Number(identity.port), APPROVED_TEST_SERVER.port, "Unexpected database server port.");
  assert.equal(Number(identity.server_id), APPROVED_TEST_SERVER.serverId, "Unexpected database server ID.");
  assert.equal(String(identity.version), APPROVED_TEST_SERVER.version, "Unexpected database server version.");
  assert.equal(String(identity.database_name), databaseName, "Connected to an unexpected test database.");
}

assertTestDatabaseConfiguration();

test.before(async function () {
  pool = mysql.createPool({
    host: databaseHost,
    port: env.database.port,
    user: env.database.user,
    password: env.database.password,
    database: databaseName,
    charset: "UTF8MB4_UNICODE_CI",
    waitForConnections: true,
    connectionLimit: 8
  });
  await assertApprovedDatabaseServer();
  await assertDedicatedTestDatabaseSafe();
  await pool.query("INSERT IGNORE INTO roles (name) VALUES ('manager'), ('owner'), ('admin')");

  const [[ids]] = await pool.execute(
    `SELECT
       (SELECT COALESCE(MAX(id), 0) + 100 FROM users) AS first_user_id,
       (SELECT COALESCE(MAX(id), 0) + 100 FROM stores) AS first_store_id`
  );
  const firstUserId = Number(ids.first_user_id);
  const firstStoreId = Number(ids.first_store_id);
  const [roleRows] = await pool.execute(
    "SELECT id, LOWER(name) AS name FROM roles WHERE LOWER(name) IN ('manager', 'owner', 'admin')"
  );
  const roleIds = Object.fromEntries(roleRows.map(row => [row.name, Number(row.id)]));
  for (const role of ["manager", "owner", "admin"]) {
    assert(roleIds[role], "Expected role is unavailable in the isolated database: " + role);
  }

  fixture = {
    manager: { id: firstUserId, role: "manager", available_all_stores: 1 },
    otherManager: { id: firstUserId + 1, role: "manager", available_all_stores: 0 },
    owner: { id: firstUserId + 2, role: "owner", available_all_stores: 0 },
    otherOwner: { id: firstUserId + 3, role: "owner", available_all_stores: 0 },
    admin: { id: firstUserId + 4, role: "admin", available_all_stores: 0 },
    stores: {
      matched: firstStoreId,
      managerOnly: firstStoreId + 1,
      membershipOnly: firstStoreId + 2,
      allBranchBypass: firstStoreId + 3,
      concurrent: firstStoreId + 4,
      ownerAdminRegression: firstStoreId + 5
    }
  };
  await pool.execute(
    `INSERT INTO users (id, role_id, username, email, full_name, is_active, is_activated, available_all_stores)
     VALUES (?, ?, ?, ?, ?, 1, 1, 1),
            (?, ?, ?, ?, ?, 1, 1, 0),
            (?, ?, ?, ?, ?, 1, 1, 0),
            (?, ?, ?, ?, ?, 1, 1, 0),
            (?, ?, ?, ?, ?, 1, 1, 0)`,
    [
      fixture.manager.id, roleIds.manager, "pkgc-manager-" + fixture.manager.id, "pkgc-manager-" + fixture.manager.id + "@example.test", "Synthetic Manager",
      fixture.otherManager.id, roleIds.manager, "pkgc-manager-" + fixture.otherManager.id, "pkgc-manager-" + fixture.otherManager.id + "@example.test", "Synthetic Other Manager",
      fixture.owner.id, roleIds.owner, "pkgc-owner-" + fixture.owner.id, "pkgc-owner-" + fixture.owner.id + "@example.test", "Synthetic Owner",
      fixture.otherOwner.id, roleIds.owner, "pkgc-owner-" + fixture.otherOwner.id, "pkgc-owner-" + fixture.otherOwner.id + "@example.test", "Synthetic Other Owner",
      fixture.admin.id, roleIds.admin, "pkgc-admin-" + fixture.admin.id, "pkgc-admin-" + fixture.admin.id + "@example.test", "Synthetic Admin"
    ]
  );

  const managerStoreIds = [fixture.stores.matched, fixture.stores.membershipOnly, fixture.stores.concurrent];
  fixture.manager.storeIds = managerStoreIds;
  fixture.otherManager.storeIds = [fixture.stores.managerOnly, fixture.stores.allBranchBypass, fixture.stores.ownerAdminRegression];
  fixture.owner.storeIds = [
    fixture.stores.matched,
    fixture.stores.managerOnly,
    fixture.stores.membershipOnly,
    fixture.stores.concurrent
  ];
  fixture.otherOwner.storeIds = [];
  fixture.admin.storeIds = [];

  await insertStore(fixture.stores.matched, "Synthetic Matched Branch " + fixture.manager.id, fixture.manager.id, [fixture.manager.id], [fixture.owner.id]);
  await insertStore(fixture.stores.managerOnly, "Synthetic Manager-Only Branch " + fixture.manager.id, fixture.manager.id, [], [fixture.owner.id]);
  await insertStore(fixture.stores.membershipOnly, "Synthetic Membership-Only Branch " + fixture.manager.id, fixture.otherManager.id, [fixture.manager.id], [fixture.owner.id]);
  await insertStore(fixture.stores.allBranchBypass, "Synthetic Unassigned Branch " + fixture.manager.id, fixture.otherManager.id, [], []);
  await insertStore(fixture.stores.concurrent, "Synthetic Concurrent Branch " + fixture.manager.id, fixture.otherManager.id, [fixture.manager.id], [fixture.owner.id]);
  await insertStore(fixture.stores.ownerAdminRegression, "Synthetic Owner Admin Branch " + fixture.manager.id, fixture.otherManager.id, [fixture.otherManager.id], [fixture.admin.id]);

  replaceModule(databaseModulePath, pool);
  replaceModule(schemaModulePath, { ensureStoresTable: async function () {} });
  storeService = require("../backend/services/storeService");
  mismatchService = require("../backend/services/branchAssignmentMismatchService");
  server = http.createServer(makeApplication());
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
});

test.after(async function () {
  if (server) await new Promise(resolve => server.close(resolve));
  if (pool) await pool.end();
  restoreModules();
});

test("manager metadata update requires both assignment records and preserves protected fields", async function () {
  const matchedUpdate = await request(
    "/api/stores/" + fixture.stores.matched,
    "PUT",
    fixture.manager,
    metadata("Synthetic Matched Branch Updated " + fixture.manager.id)
  );
  assert.equal(matchedUpdate.status, 200, JSON.stringify(matchedUpdate.body));
  assert.equal(matchedUpdate.body.store.managerId, fixture.manager.id);

  for (const storeId of [fixture.stores.managerOnly, fixture.stores.membershipOnly]) {
    const denied = await request(
      "/api/stores/" + storeId,
      "PUT",
      fixture.manager,
      metadata("Denied " + storeId)
    );
    assert.equal(denied.status, 403);
  }
  const [cases] = await pool.execute(
    "SELECT store_id, first_has_user_store_assignment, first_store_manager_id FROM branch_assignment_mismatch_cases WHERE manager_user_id = ? AND store_id IN (?, ?) ORDER BY store_id",
    [fixture.manager.id, fixture.stores.managerOnly, fixture.stores.membershipOnly]
  );
  assert.equal(cases.length, 2);
  assert.deepEqual(cases.map(row => [Number(row.store_id), Boolean(row.first_has_user_store_assignment)]), [
    [fixture.stores.managerOnly, false],
    [fixture.stores.membershipOnly, true]
  ]);
  assert.equal(Number(cases[0].first_store_manager_id), fixture.manager.id);
  assert.equal(Number(cases[1].first_store_manager_id), fixture.otherManager.id);

  for (const protectedField of [
    { manager_id: fixture.otherManager.id },
    { is_active: false }
  ]) {
    const protectedUpdate = await request(
      "/api/stores/" + fixture.stores.matched,
      "PUT",
      fixture.manager,
      Object.assign(metadata("Must Not Change"), protectedField)
    );
    assert.equal(protectedUpdate.status, 400);
  }
  const [matchedRows] = await pool.execute("SELECT name, manager_id FROM stores WHERE id = ?", [fixture.stores.matched]);
  assert.equal(matchedRows[0].name, matchedUpdate.body.store.name);
  assert.equal(Number(matchedRows[0].manager_id), fixture.manager.id);
});

test("Manager cannot create branches, use all-branch access to bypass assignments, or forge a branch ID", async function () {
  const create = await request("/api/stores/", "POST", fixture.manager, metadata("Forbidden synthetic branch"));
  assert.equal(create.status, 403, JSON.stringify(create.body));

  const bypass = await request(
    "/api/stores/" + fixture.stores.allBranchBypass,
    "PUT",
    fixture.manager,
    metadata("Forged all-branch access")
  );
  assert.equal(bypass.status, 403, JSON.stringify(bypass.body));

  const forged = await request(
    "/api/stores/2147483000",
    "PUT",
    fixture.manager,
    metadata("Forged branch ID")
  );
  assert([403, 404].includes(forged.status));
  const [caseRows] = await pool.execute(
    "SELECT id FROM branch_assignment_mismatch_cases WHERE manager_user_id = ? AND store_id = ?",
    [fixture.manager.id, fixture.stores.allBranchBypass]
  );
  assert.equal(caseRows.length, 0);
});

test("mismatch review API enforces Owner scope, Admin access, and Manager denial", async function () {
  await pool.execute(
    "INSERT INTO user_stores (user_id, store_id) VALUES (?, ?)",
    [fixture.manager.id, fixture.stores.allBranchBypass]
  );
  const outOfScopeCase = await mismatchService.recordBranchAssignmentMismatch(
    fixture.manager,
    fixture.stores.allBranchBypass,
    true,
    fixture.otherManager.id
  );

  const ownerList = await request("/api/branch-assignment-issues/?status=open", "GET", fixture.owner);
  assert.equal(ownerList.status, 200);
  const ownerCases = ownerList.body.cases.map(item => Number(item.storeId));
  assert(ownerCases.includes(fixture.stores.managerOnly));
  assert(!ownerCases.includes(fixture.stores.allBranchBypass));

  const restrictedOwner = await request("/api/branch-assignment-issues/", "GET", fixture.otherOwner);
  assert.equal(restrictedOwner.status, 200);
  assert.deepEqual(restrictedOwner.body.cases, []);

  const adminList = await request("/api/branch-assignment-issues/", "GET", fixture.admin);
  assert.equal(adminList.status, 200);
  const adminOutOfScopeIssue = adminList.body.cases.find(item =>
    Number(item.id) === outOfScopeCase.caseId &&
    Number(item.storeId) === fixture.stores.allBranchBypass
  );
  assert.ok(adminOutOfScopeIssue, "Admin must see the specific out-of-scope mismatch case.");
  assert.equal(Number(adminOutOfScopeIssue.storeId), fixture.stores.allBranchBypass);

  const adminDetail = await request(
    "/api/branch-assignment-issues/" + outOfScopeCase.caseId,
    "GET",
    fixture.admin
  );
  assert.equal(adminDetail.status, 200);
  assert.equal(Number(adminDetail.body.case.storeId), fixture.stores.allBranchBypass);

  const [caseRows] = await pool.execute(
    "SELECT id FROM branch_assignment_mismatch_cases WHERE manager_user_id = ? AND store_id = ? LIMIT 1",
    [fixture.manager.id, fixture.stores.managerOnly]
  );
  const caseId = Number(caseRows[0].id);
  const ownerDetail = await request("/api/branch-assignment-issues/" + caseId, "GET", fixture.owner);
  assert.equal(ownerDetail.status, 200);
  const outsideOwnerDetail = await request("/api/branch-assignment-issues/" + caseId, "GET", fixture.otherOwner);
  assert.equal(outsideOwnerDetail.status, 404);

  const [caseStateBefore] = await pool.execute(
    "SELECT status FROM branch_assignment_mismatch_cases WHERE id = ?",
    [outOfScopeCase.caseId]
  );
  const [assignmentsBefore] = await pool.execute(
    "SELECT user_id FROM user_stores WHERE store_id = ? ORDER BY user_id",
    [fixture.stores.allBranchBypass]
  );
  const [branchBefore] = await pool.execute(
    "SELECT manager_id FROM stores WHERE id = ?",
    [fixture.stores.allBranchBypass]
  );
  const [eventsBefore] = await pool.execute(
    `SELECT id, actor_user_id, action, resolution_action, reason, CAST(created_at AS CHAR) AS created_at
     FROM branch_assignment_mismatch_events
     WHERE case_id = ?
     ORDER BY id`,
    [outOfScopeCase.caseId]
  );

  const outsideOwnerReview = await request(
    "/api/branch-assignment-issues/" + outOfScopeCase.caseId + "/review",
    "POST",
    fixture.owner,
    { reason: "Unauthorized out-of-scope review" }
  );
  assert.equal(outsideOwnerReview.status, 404);
  const outsideOwnerResolution = await request(
    "/api/branch-assignment-issues/" + outOfScopeCase.caseId + "/resolve",
    "POST",
    fixture.owner,
    { action: "false_positive", reason: "Unauthorized out-of-scope resolution" }
  );
  assert.equal(outsideOwnerResolution.status, 404);

  const [caseStateAfter] = await pool.execute(
    "SELECT status FROM branch_assignment_mismatch_cases WHERE id = ?",
    [outOfScopeCase.caseId]
  );
  const [assignmentsAfter] = await pool.execute(
    "SELECT user_id FROM user_stores WHERE store_id = ? ORDER BY user_id",
    [fixture.stores.allBranchBypass]
  );
  const [branchAfter] = await pool.execute(
    "SELECT manager_id FROM stores WHERE id = ?",
    [fixture.stores.allBranchBypass]
  );
  const [eventsAfter] = await pool.execute(
    `SELECT id, actor_user_id, action, resolution_action, reason, CAST(created_at AS CHAR) AS created_at
     FROM branch_assignment_mismatch_events
     WHERE case_id = ?
     ORDER BY id`,
    [outOfScopeCase.caseId]
  );
  assert.deepEqual(caseStateAfter, caseStateBefore, "Denied Owner actions must not change case status.");
  assert.deepEqual(assignmentsAfter, assignmentsBefore, "Denied Owner actions must not change branch assignments.");
  assert.deepEqual(branchAfter, branchBefore, "Denied Owner actions must not change the branch manager.");
  assert.deepEqual(eventsAfter, eventsBefore, "Denied Owner actions must not append review history.");

  const adminReview = await request(
    "/api/branch-assignment-issues/" + outOfScopeCase.caseId + "/review",
    "POST",
    fixture.admin,
    { reason: "Authorized Admin review of out-of-scope fixture" }
  );
  assert.equal(adminReview.status, 200);

  const managerDetail = await request("/api/branch-assignment-issues/" + caseId, "GET", fixture.manager);
  assert.equal(managerDetail.status, 403);
  const managerReview = await request(
    "/api/branch-assignment-issues/" + caseId + "/review",
    "POST",
    fixture.manager,
    { reason: "Forbidden Manager review" }
  );
  assert.equal(managerReview.status, 403);
  const managerResolution = await request(
    "/api/branch-assignment-issues/" + caseId + "/resolve",
    "POST",
    fixture.manager,
    { action: "false_positive", reason: "Forbidden Manager resolution" }
  );
  assert.equal(managerResolution.status, 403);
});

test("concurrent mismatch observations deduplicate and notify only authorized recipients", async function () {
  const [first, second] = await Promise.all([
    mismatchService.recordBranchAssignmentMismatch(fixture.manager, fixture.stores.concurrent, true, fixture.otherManager.id),
    mismatchService.recordBranchAssignmentMismatch(fixture.manager, fixture.stores.concurrent, true, fixture.otherManager.id)
  ]);
  assert.equal(first.caseId, second.caseId);
  const [caseRows] = await pool.execute(
    "SELECT status, occurrence_count FROM branch_assignment_mismatch_cases WHERE id = ?",
    [first.caseId]
  );
  assert.equal(caseRows.length, 1);
  assert.equal(caseRows[0].status, "open");
  assert.equal(Number(caseRows[0].occurrence_count), 2);

  const [recipientRows] = await pool.execute(
    `SELECT DISTINCT recipients.user_id
     FROM notification_recipients AS recipients
     JOIN notifications ON notifications.id = recipients.notification_id
     WHERE notifications.source_type = 'branch_assignment_mismatch'
       AND notifications.source_id = ?`,
    [String(first.caseId)]
  );
  const actualRecipientIds = recipientRows.map(row => Number(row.user_id)).sort((a, b) => a - b);
  const [authorizedRows] = await pool.execute(
    `SELECT DISTINCT users.id
     FROM users
     JOIN roles ON roles.id = users.role_id
     LEFT JOIN user_stores ON user_stores.user_id = users.id AND user_stores.store_id = ?
     WHERE users.is_active = 1 AND users.is_activated = 1
       AND LOWER(roles.name) IN ('owner', 'admin')
       AND (LOWER(roles.name) = 'admin' OR users.available_all_stores = 1 OR user_stores.store_id = ?)`,
    [fixture.stores.concurrent, fixture.stores.concurrent]
  );
  assert.deepEqual(actualRecipientIds, authorizedRows.map(row => Number(row.id)).sort((a, b) => a - b));
  assert(actualRecipientIds.includes(fixture.owner.id));
  assert(actualRecipientIds.includes(fixture.admin.id));
  assert(!actualRecipientIds.includes(fixture.manager.id));
  assert(!actualRecipientIds.includes(fixture.otherOwner.id));
  const [notificationRows] = await pool.execute(
    "SELECT title, message, metadata_json FROM notifications WHERE source_type = 'branch_assignment_mismatch' AND source_id = ?",
    [String(first.caseId)]
  );
  assert.equal(notificationRows.length, 1);
  assert.doesNotMatch(
    [notificationRows[0].title, notificationRows[0].message, notificationRows[0].metadata_json].join(" "),
    new RegExp("Synthetic|"+ fixture.manager.id +"|"+ fixture.otherManager.id +"|"+ fixture.stores.concurrent)
  );
});

test("review and resolution require reasons, retain event history, and gate corrected resolution", async function () {
  const [caseRows] = await pool.execute(
    "SELECT id FROM branch_assignment_mismatch_cases WHERE manager_user_id = ? AND store_id = ? LIMIT 1",
    [fixture.manager.id, fixture.stores.managerOnly]
  );
  const caseId = Number(caseRows[0].id);
  const blankReview = await request(
    "/api/branch-assignment-issues/" + caseId + "/review",
    "POST",
    fixture.owner,
    { reason: " " }
  );
  assert.equal(blankReview.status, 400);

  const review = await request(
    "/api/branch-assignment-issues/" + caseId + "/review",
    "POST",
    fixture.owner,
    { reason: "Synthetic scoped Owner review" }
  );
  assert.equal(review.status, 200);
  const blockedResolution = await request(
    "/api/branch-assignment-issues/" + caseId + "/resolve",
    "POST",
    fixture.owner,
    { action: "assignment_corrected", reason: "Not yet corrected" }
  );
  assert.equal(blockedResolution.status, 409);

  const [eventsBefore] = await pool.execute(
    "SELECT actor_user_id, actor_role, action, reason, created_at FROM branch_assignment_mismatch_events WHERE case_id = ? ORDER BY id",
    [caseId]
  );
  assert.equal(eventsBefore.length, 1);
  assert.equal(Number(eventsBefore[0].actor_user_id), fixture.owner.id);
  assert.equal(eventsBefore[0].actor_role, "owner");
  assert.equal(eventsBefore[0].action, "reviewed");
  assert.equal(eventsBefore[0].reason, "Synthetic scoped Owner review");
  assert(eventsBefore[0].created_at);

  await pool.execute(
    "UPDATE stores SET manager_id = ? WHERE id = ?",
    [fixture.manager.id, fixture.stores.managerOnly]
  );
  await pool.execute(
    "INSERT INTO user_stores (user_id, store_id) VALUES (?, ?)",
    [fixture.manager.id, fixture.stores.managerOnly]
  );
  const resolution = await request(
    "/api/branch-assignment-issues/" + caseId + "/resolve",
    "POST",
    fixture.owner,
    { action: "assignment_corrected", reason: "Both assignments corrected synthetically" }
  );
  assert.equal(resolution.status, 200);
  const detail = await request("/api/branch-assignment-issues/" + caseId, "GET", fixture.owner);
  assert.equal(detail.status, 200);
  assert.equal(detail.body.case.status, "resolved");
  assert.equal(detail.body.events.length, 2);
  assert.equal(detail.body.events[1].action, "resolved");
  assert.equal(detail.body.events[1].resolutionAction, "assignment_corrected");
  assert.equal(detail.body.events[1].actorUserId, fixture.owner.id);
  assert.equal(detail.body.events[1].reason, "Both assignments corrected synthetically");
  assert(detail.body.events[1].createdAt);
});

test("recurrence preserves resolved cases and false-positive resolution does not change assignments", async function () {
  const [firstCaseRows] = await pool.execute(
    "SELECT id FROM branch_assignment_mismatch_cases WHERE manager_user_id = ? AND store_id = ? ORDER BY id DESC LIMIT 1",
    [fixture.manager.id, fixture.stores.managerOnly]
  );
  const priorCaseId = Number(firstCaseRows[0].id);
  await pool.execute("UPDATE stores SET manager_id = ? WHERE id = ?", [fixture.otherManager.id, fixture.stores.managerOnly]);
  const newCase = await mismatchService.recordBranchAssignmentMismatch(
    fixture.manager,
    fixture.stores.managerOnly,
    true,
    fixture.otherManager.id
  );
  assert.notEqual(newCase.caseId, priorCaseId);
  const [priorRows] = await pool.execute(
    "SELECT status, active_dedupe_key FROM branch_assignment_mismatch_cases WHERE id = ?",
    [priorCaseId]
  );
  assert.equal(priorRows[0].status, "resolved");
  assert.equal(priorRows[0].active_dedupe_key, null);
  const [priorEvents] = await pool.execute(
    "SELECT id FROM branch_assignment_mismatch_events WHERE case_id = ?",
    [priorCaseId]
  );
  assert.equal(priorEvents.length, 2);
  const [activeRows] = await pool.execute(
    "SELECT id, occurrence_count, status FROM branch_assignment_mismatch_cases WHERE active_dedupe_key = ?",
    [fixture.manager.id + ":" + fixture.stores.managerOnly]
  );
  assert.equal(activeRows.length, 1);
  assert.equal(Number(activeRows[0].id), newCase.caseId);
  assert.equal(Number(activeRows[0].occurrence_count), 1);

  const [beforeRows] = await pool.execute(
    `SELECT stores.manager_id,
            EXISTS (SELECT 1 FROM user_stores WHERE user_id = ? AND store_id = stores.id) AS has_manager_assignment
     FROM stores WHERE stores.id = ?`,
    [fixture.manager.id, fixture.stores.managerOnly]
  );
  const blankResolution = await request(
    "/api/branch-assignment-issues/" + newCase.caseId + "/resolve",
    "POST",
    fixture.owner,
    { action: "false_positive", reason: "" }
  );
  assert.equal(blankResolution.status, 400);
  const falsePositive = await request(
    "/api/branch-assignment-issues/" + newCase.caseId + "/resolve",
    "POST",
    fixture.owner,
    { action: "false_positive", reason: "Synthetic false-positive review" }
  );
  assert.equal(falsePositive.status, 200);
  const [afterRows] = await pool.execute(
    `SELECT stores.manager_id,
            EXISTS (SELECT 1 FROM user_stores WHERE user_id = ? AND store_id = stores.id) AS has_manager_assignment
     FROM stores WHERE stores.id = ?`,
    [fixture.manager.id, fixture.stores.managerOnly]
  );
  assert.equal(Number(afterRows[0].manager_id), Number(beforeRows[0].manager_id));
  assert.equal(Number(afterRows[0].has_manager_assignment), Number(beforeRows[0].has_manager_assignment));
});

test("Owner branch-limited and Admin all-branch store management behavior remains available", async function () {
  const ownerUpdate = await request(
    "/api/stores/" + fixture.stores.ownerAdminRegression,
    "PUT",
    fixture.owner,
    Object.assign(metadata("Owner Regression Branch " + fixture.manager.id), {
      manager_id: fixture.otherManager.id
    })
  );
  assert.equal(ownerUpdate.status, 403);

  const ownerAssignedUpdate = await request(
    "/api/stores/" + fixture.stores.matched,
    "PUT",
    fixture.owner,
    Object.assign(metadata("Owner Assigned Branch " + fixture.manager.id), {
      manager_id: fixture.manager.id
    })
  );
  assert.equal(ownerAssignedUpdate.status, 200);
  assert.equal(ownerAssignedUpdate.body.store.managerId, fixture.manager.id);

  const adminUpdate = await request(
    "/api/stores/" + fixture.stores.ownerAdminRegression,
    "PUT",
    fixture.admin,
    Object.assign(metadata("Admin Regression Branch " + fixture.manager.id), {
      manager_id: fixture.manager.id,
      status: "inactive"
    })
  );
  assert.equal(adminUpdate.status, 200);
  assert.equal(adminUpdate.body.store.managerId, fixture.manager.id);
  assert.equal(adminUpdate.body.store.isActive, false);
});
