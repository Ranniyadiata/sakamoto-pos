const test = require("node:test");
const assert = require("node:assert/strict");
const pool = require("../backend/config/database");
const schemaService = require("../backend/services/databaseSchemaService");

schemaService.ensureEmployeeTables = async function () {};

const { listEmployees } = require("../backend/services/employeeService");

function withQueryStub(callback) {
  const originalQuery = pool.query;
  const queries = [];
  pool.query = async function (sql, values) {
    queries.push({ sql: String(sql), values: values || [] });
    return [[{
      id: 42,
      role: "cashier",
      available_all_stores: 1,
      is_active: 1,
      is_activated: 1,
      store_ids: null,
      store_names: null
    }]];
  };
  return Promise.resolve()
    .then(function () {
      return callback(queries);
    })
    .finally(function () {
      pool.query = originalQuery;
    });
}

test("manager cashier lists include all-branch accounts while restricting assigned accounts to authorized stores", async function () {
  await withQueryStub(async function (queries) {
    for (const storeId of [7, 8]) {
      const employees = await listEmployees({
        user: { role: "manager", available_all_stores: 0, storeIds: [storeId] },
        role: "cashier",
        includeInactive: true,
        managerCashierScope: true
      });

      assert.equal(employees.length, 1);
      assert.equal(employees[0].availableAllStores, true);
      const query = queries[queries.length - 1];
      assert.match(query.sql, /users\.available_all_stores = 1 OR/);
      assert.match(query.sql, /EXISTS \(SELECT 1 FROM user_stores scoped_user_stores/);
      assert.match(query.sql, /NOT EXISTS \(SELECT 1 FROM user_stores forbidden_user_stores/);
      assert.deepEqual(query.values, ["cashier", [storeId], [storeId]]);
    }
  });
});

test("all-branch managers keep their existing unrestricted cashier list", async function () {
  await withQueryStub(async function (queries) {
    await listEmployees({
      user: { role: "manager", available_all_stores: 1 },
      role: "cashier",
      includeInactive: true,
      managerCashierScope: true
    });

    assert.equal(queries.length, 1);
    assert.doesNotMatch(queries[0].sql, /scoped_user_stores|forbidden_user_stores/);
    assert.deepEqual(queries[0].values, ["cashier"]);
  });
});

test("managers without authorized stores receive no cashier records", async function () {
  await withQueryStub(async function (queries) {
    const employees = await listEmployees({
      user: { role: "manager", available_all_stores: 0, storeIds: [] },
      role: "cashier",
      includeInactive: true,
      managerCashierScope: true
    });

    assert.deepEqual(employees, []);
    assert.deepEqual(queries, []);
  });
});
