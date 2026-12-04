const assert = require("node:assert/strict");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");

const servicePath = path.resolve(__dirname, "../backend/services/redeemItemService.js");
const calls = [];
const poolMock = {
  async execute(sql, params) {
    calls.push({ sql, params });
    if (sql.includes("FROM stores WHERE is_active = 1")) return [[{ total: 2 }], []];
    if (sql.includes(") eligible_products")) return [[{ total: 1 }], []];
    return [[{
      id: 17,
      name: "Coffee",
      barcode: "1234567890123",
      product_code: "COF-17",
      total_stock: "8",
      lowest_branch_stock: "3",
      branch_count: "2"
    }], []];
  }
};

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (parent && parent.filename === servicePath) {
    if (request === "../config/database") return poolMock;
    if (request === "./databaseSchemaService") return { ensureRedeemItemsTable: async function () {} };
    if (request === "./objectStorageService") return {};
  }
  return originalLoad.call(this, request, parent, isMain);
};

const { listEligibleRedeemProducts } = require(servicePath);
Module._load = originalLoad;

test("eligible reward inventory pagination uses TiDB-compatible validated LIMIT and OFFSET literals", async function () {
  calls.length = 0;

  const result = await listEligibleRedeemProducts({ search: "coffee", page: "2", pageSize: "20" });

  assert.equal(calls.length, 3);
  assert.match(calls[2].sql, /LIMIT 20 OFFSET 20$/);
  assert.doesNotMatch(calls[2].sql, /LIMIT \? OFFSET \?/);
  assert.deepEqual(calls[2].params, [0, "%coffee%", "%coffee%", "%coffee%", 2]);
  assert.equal(result.products[0].name, "Coffee");
  assert.equal(result.pagination.page, 2);
});
