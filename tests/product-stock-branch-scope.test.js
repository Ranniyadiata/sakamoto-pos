const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { lockStoreStock } = require("../backend/services/productStockService");

test("stock lock reads only the requested product and branch inventory row", async function () {
  const queries = [];
  const stockByBranch = new Map([[1, 100], [3, 50]]);
  const connection = {
    async execute(sql, parameters) {
      queries.push({ sql, parameters });
      if (sql.startsWith("SELECT store_id, in_stock")) {
        const [productId, branchId] = parameters;
        return [[{
          store_id: branchId,
          in_stock: stockByBranch.get(branchId),
          default_purchase_cost: null,
          supplier_cost: null
        }]];
      }
      if (sql.startsWith("INSERT IGNORE INTO product_stores")) return [{ affectedRows: 0 }];
      throw new Error("Unexpected SQL statement: " + sql);
    }
  };

  const branchA = await lockStoreStock(connection, { id: 42 }, 1, false);
  const branchC = await lockStoreStock(connection, { id: 42 }, 3, false);

  assert.equal(branchA.inStock, 100);
  assert.equal(branchC.inStock, 50);
  assert.deepEqual(queries.filter((entry) => entry.sql.startsWith("SELECT store_id, in_stock")).map((entry) => entry.parameters), [
    [42, 1],
    [42, 3]
  ]);
  assert.ok(queries.filter((entry) => entry.sql.startsWith("SELECT store_id, in_stock")).every((entry) =>
    /WHERE product_id = \? AND store_id = \? FOR UPDATE/.test(entry.sql)
  ));
});

test("branch registration defaults never take another branch inventory row", function () {
  const service = fs.readFileSync(path.join(__dirname, "..", "backend", "services", "productStockService.js"), "utf8");

  assert.match(service, /LEFT JOIN product_store_inventory\s+ON product_store_inventory\.product_id = products\.id\s+AND product_store_inventory\.store_id = \?/);
  assert.match(service, /WHERE products\.id = \?\s+LIMIT 1/);
  assert.match(service, /SELECT store_id, in_stock, default_purchase_cost, supplier_cost FROM product_store_inventory WHERE product_id = \? AND store_id = \? FOR UPDATE/);
});

test("inventory transfer locks only the explicitly selected branch row", function () {
  const service = fs.readFileSync(path.join(__dirname, "..", "backend", "services", "transferOrderService.js"), "utf8");

  assert.match(service, /SELECT store_id, in_stock, default_purchase_cost FROM product_store_inventory WHERE product_id = \? AND store_id = \? FOR UPDATE/);
});
