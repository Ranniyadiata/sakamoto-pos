const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { mapTransferItemPricing, nullableTransferDate } = require("../backend/services/transferOrderService");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("transfer item prices, costs, and margins map generic branch and product pricing values", () => {
  assert.deepEqual(
    mapTransferItemPricing({ item_price: "14.50", item_cost: "9.25" }),
    { price: 14.5, cost: 9.25, margin: 5.25 }
  );
  assert.deepEqual(
    mapTransferItemPricing({ item_price: "21.00", item_cost: "16.40" }),
    { price: 21, cost: 16.4, margin: 4.6 }
  );
  assert.deepEqual(
    mapTransferItemPricing({ item_price: "8.00", item_cost: null }),
    { price: 8, cost: null, margin: null }
  );
  assert.deepEqual(
    mapTransferItemPricing({ item_price: null, item_cost: "3.25" }),
    { price: null, cost: 3.25, margin: null }
  );
  assert.deepEqual(
    mapTransferItemPricing({ item_price: "0", item_cost: "0" }),
    { price: 0, cost: 0, margin: 0 }
  );
  assert.deepEqual(
    mapTransferItemPricing({ item_price: "10.00", item_cost: "12.35" }),
    { price: 10, cost: 12.35, margin: -2.35 }
  );
});

test("transfer detail query resolves pricing from the source branch then product defaults", () => {
  const service = read("backend/services/transferOrderService.js");
  const detailStart = service.indexOf("async function getTransferOrder");
  const detailEnd = service.indexOf("function mapInspectionItemRow", detailStart);
  const detailQuery = service.slice(detailStart, detailEnd);

  assert.match(detailQuery, /COALESCE\(source_inventory\.price, products\.price\) AS item_price/);
  assert.match(detailQuery, /source_inventory\.store_id = transfer_orders\.source_store_id/);
  assert.match(detailQuery, /source_inventory\.supplier_cost, products\.cost/);
  assert.match(detailQuery, /source_inventory\.default_purchase_cost, products\.default_purchase_cost/);
  assert.match(detailQuery, /price: pricing\.price,[\s\S]*cost: pricing\.cost,[\s\S]*margin: pricing\.margin/);
});

test("transfer item expiration date maps through the API and appears in both transfer views", () => {
  const service = read("backend/services/transferOrderService.js");
  const detailStart = service.indexOf("async function getTransferOrder");
  const detailEnd = service.indexOf("function mapInspectionItemRow", detailStart);
  const detailQuery = service.slice(detailStart, detailEnd);
  const listPage = read("assets/js/transfer-orders-list-page.js");
  const receivingPage = read("assets/js/transfer-receiving-page.js");

  assert.equal(nullableTransferDate("2026-10-07T00:00:00.000Z"), "2026-10-07");
  assert.equal(nullableTransferDate(new Date("2026-10-07T00:00:00.000Z")), "2026-10-07");
  assert.equal(nullableTransferDate(null), null);
  assert.match(detailQuery, /products\.expiration_date/);
  assert.match(detailQuery, /expirationDate: nullableTransferDate\(item\.expiration_date\)/);
  assert.match(listPage, /<th>Expiration Date<\/th>/);
  assert.match(listPage, /Expires: ' \+ escapeHtml\(view\.expirationDate\)/);
  assert.match(receivingPage, /<small>Expiration Date<\/small>/);
  assert.match(receivingPage, /transfer-master-expiration/);
});

test("transfer item pricing appears in table and compact layouts with missing values shown as dashes", () => {
  const page = read("assets/js/transfer-orders-list-page.js");

  assert.match(page, /<th>Price<\/th><th>Cost<\/th><th>Margin<\/th>/);
  assert.match(page, /<small>Price<\/small>/);
  assert.match(page, /<small>Cost<\/small>/);
  assert.match(page, /<small>Margin<\/small>/);
  assert.match(page, /if \(value === null \|\| value === undefined \|\| value === ""\) return "-";/);
  assert.match(page, /Math\.round\(Number\(price\) \* 100\) - Math\.round\(Number\(cost\) \* 100\)/);
});

test("dedicated receiving screen shows the same price, cost, and margin for every item", () => {
  const page = read("assets/js/transfer-receiving-page.js");
  const styles = read("assets/css/transfer-receiving-page.css");
  const owner = read("views/owner/inventory/transfer-receiving.html");
  const manager = read("views/manager/inventory-management/transfer-receiving.html");

  assert.match(page, /transfer-master-pricing/);
  assert.match(page, /transfer-detail-pricing/);
  assert.match(page, /margin: price === null \|\| cost === null[\s\S]*Math\.round\(Number\(price\) \* 100\)/);
  assert.match(styles, /\.transfer-detail-pricing\s*\{/);
  [owner, manager].forEach(function (template) {
    assert.match(template, /transfer-receiving-page\.js[^\n]*pricing=1/);
    assert.match(template, /transfer-receiving-page\.css[^\n]*pricing=1/);
  });
});
