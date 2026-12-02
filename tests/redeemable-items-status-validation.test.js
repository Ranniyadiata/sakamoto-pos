const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

const databasePath = require.resolve("../backend/config/database");
const schemaPath = require.resolve("../backend/services/databaseSchemaService");
const servicePath = require.resolve("../backend/services/redeemItemService");

function loadRedeemItemService(pool) {
  const previousDatabase = require.cache[databasePath];
  const previousSchema = require.cache[schemaPath];

  require.cache[databasePath] = cacheEntry(databasePath, pool);
  require.cache[schemaPath] = cacheEntry(schemaPath, {
    ensureRedeemItemsTable: async function () {}
  });
  delete require.cache[servicePath];

  const service = require(servicePath);
  return {
    service,
    restore() {
      delete require.cache[servicePath];
      restoreCacheEntry(databasePath, previousDatabase);
      restoreCacheEntry(schemaPath, previousSchema);
    }
  };
}

function cacheEntry(filename, exports) {
  return {
    id: filename,
    filename,
    loaded: true,
    exports,
    children: [],
    paths: []
  };
}

function restoreCacheEntry(filename, entry) {
  if (entry) require.cache[filename] = entry;
  else delete require.cache[filename];
}

function redeemItemRow(overrides) {
  return Object.assign({
    id: 7,
    item_name: "Coffee Reward",
    product_id: 19,
    product_name: "Coffee",
    item_code: "COF-19",
    barcode: "480000000019",
    image_url: "/assets/uploads/rewards/coffee.png",
    required_points: 100,
    stock_limit: 0,
    store_id: null,
    store_name: null,
    is_available: 0,
    is_active: 1,
    created_at: null,
    updated_at: null
  }, overrides || {});
}

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("editing a reward to Disabled bypasses branch availability and stock validation", async () => {
  const sqlCalls = [];
  const pool = {
    async execute(sql) {
      sqlCalls.push(sql);
      if (/FROM redeem_items WHERE id =/.test(sql)) return [[redeemItemRow({ is_available: 1 })]];
      throw new Error("Unexpected pool.execute query: " + sql);
    },
    async query(sql) {
      sqlCalls.push(sql);
      return [[redeemItemRow()]];
    },
    async getConnection() {
      return {
        async beginTransaction() {},
        async execute(sql) {
          sqlCalls.push(sql);
          return [{ affectedRows: 1 }];
        },
        async commit() {},
        async rollback() {},
        release() {}
      };
    }
  };
  const loaded = loadRedeemItemService(pool);

  try {
    const result = await loaded.service.updateRedeemItem(7, {
      name: "Coffee Reward",
      productId: 19,
      imageUrl: "/assets/uploads/rewards/coffee.png",
      requiredPoints: 100,
      isAvailable: false
    }, null);

    assert.equal(result.redeemItem.isAvailable, false);
    assert.equal(sqlCalls.some((sql) => /product_store_inventory|COUNT\(\*\) AS total FROM stores/.test(sql)), false);
    assert.equal(sqlCalls.some((sql) => /FROM products/.test(sql)), false);
    assert.equal(sqlCalls.some((sql) => /UPDATE redeem_items/.test(sql)), true);
  } finally {
    loaded.restore();
  }
});

test("editing a reward that will be Enabled preserves all-branch stock validation", async () => {
  const sqlCalls = [];
  let connectionRequested = false;
  const pool = {
    async execute(sql) {
      sqlCalls.push(sql);
      if (/FROM redeem_items WHERE id =/.test(sql)) return [[redeemItemRow()]];
      if (/COUNT\(\*\) AS total FROM stores/.test(sql)) return [[{ total: 2 }]];
      if (/product_store_inventory/.test(sql)) return [[]];
      throw new Error("Unexpected pool.execute query: " + sql);
    },
    async getConnection() {
      connectionRequested = true;
      throw new Error("The update must not start after validation fails.");
    }
  };
  const loaded = loadRedeemItemService(pool);

  try {
    await assert.rejects(
      loaded.service.updateRedeemItem(7, {
        name: "Coffee Reward",
        productId: 19,
        imageUrl: "/assets/uploads/rewards/coffee.png",
        requiredPoints: 100,
        isAvailable: true
      }, null),
      (error) => error.status === 400 && /available and in stock in every active branch/.test(error.message)
    );

    assert.equal(sqlCalls.some((sql) => /product_store_inventory/.test(sql)), true);
    assert.equal(connectionRequested, false);
  } finally {
    loaded.restore();
  }
});

test("the status endpoint skips validation for disabling and enforces it for enabling", async () => {
  async function runStatusChange(isAvailable) {
    const sqlCalls = [];
    const pool = {
      async execute(sql) {
        sqlCalls.push(sql);
        if (/FROM redeem_items WHERE id =/.test(sql)) return [[redeemItemRow({ is_available: isAvailable ? 0 : 1 })]];
        if (/COUNT\(\*\) AS total FROM stores/.test(sql)) return [[{ total: 1 }]];
        if (/product_store_inventory/.test(sql)) {
          return [[{
            id: 19,
            name: "Coffee",
            barcode: "480000000019",
            product_code: "COF-19"
          }]];
        }
        if (/UPDATE redeem_items SET is_available/.test(sql)) return [{ affectedRows: 1 }];
        throw new Error("Unexpected pool.execute query: " + sql);
      },
      async query(sql) {
        sqlCalls.push(sql);
        return [[redeemItemRow({ is_available: isAvailable ? 1 : 0 })]];
      }
    };
    const loaded = loadRedeemItemService(pool);
    try {
      await loaded.service.updateRedeemItemStatus(7, isAvailable, null);
      return sqlCalls;
    } finally {
      loaded.restore();
    }
  }

  const disableSql = await runStatusChange(false);
  const enableSql = await runStatusChange(true);

  assert.equal(disableSql.some((sql) => /product_store_inventory/.test(sql)), false);
  assert.equal(enableSql.some((sql) => /product_store_inventory/.test(sql)), true);
});

test("reward availability is global across management, customer, and cashier flows", () => {
  const ownerRoutes = read("backend/routes/ownerRoutes.js");
  const managerRoutes = read("backend/routes/managerRoutes.js");
  const managementApi = read("backend/api/shared/productManagementApi.js");
  const rewardService = read("backend/services/redeemItemService.js");
  const customerLoyalty = read("backend/services/customerLoyaltyService.js");
  const checkout = read("backend/services/productService.js");

  assert.match(ownerRoutes, /createRedeemItemManagementApi\(\)/);
  assert.match(managerRoutes, /createRedeemItemManagementApi\(\)/);
  assert.match(managementApi, /registerRedeemItemRoutes\(router, "\/redeem-items"\)/);
  assert.match(managementApi, /registerRedeemItemRoutes\(router, ""\)/);

  assert.match(rewardService, /storeId: null/);
  assert.match(rewardService, /store_id = \?, store_name = \?, is_available = \?/);
  assert.match(customerLoyalty, /const filters = \["is_active = 1", "is_available = 1"\]/);
  assert.match(customerLoyalty, /!Number\(reward\.is_active\) \|\| !Number\(reward\.is_available\)/);
  assert.doesNotMatch(customerLoyalty, /!Number\(reward\.is_active \|\| 0\) \|\| !Number\(reward\.is_available \|\| 0\)/);
  assert.doesNotMatch(checkout, /!Number\(row\.is_active \|\| 0\) \|\| !Number\(row\.is_available \|\| 0\)/);
  assert.match(checkout, /if \(!nullablePositiveId\(row\.redeem_item_id\) &&/);
});
