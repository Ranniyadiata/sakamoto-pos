const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");

const root = path.resolve(__dirname, "..");
const pages = [
  "views/owner/inventory/purchase-orders.html",
  "views/manager/inventory-management/purchase-order.html"
];

test("purchase order pages color each real status without coloring table rows", () => {
  pages.forEach((relativePath) => {
    const page = fs.readFileSync(path.join(root, relativePath), "utf8");

    assert.match(page, /\.status-pill\.draft[\s\S]*?background:\s*#f1f3f5/);
    assert.match(page, /\.status-pill\.created[\s\S]*?background:\s*#eaf3ff/);
    assert.match(page, /\.status-pill\.partially_received[\s\S]*?background:\s*#fff3cd/);
    assert.match(page, /\.status-pill\.received[\s\S]*?background:\s*#e8f5ee/);
    assert.match(page, /\.status-pill\.completed_refunded[\s\S]*?background:\s*#e8f5ee/);
    assert.match(page, /\.status-pill\.completed_resolved[\s\S]*?background:\s*#e8f5ee/);
    assert.match(page, /\.status-pill\.completed_missing[\s\S]*?background:\s*#e8f5ee/);
    assert.match(page, /\.status-pill\.cancelled[\s\S]*?background:\s*#f1f3f5/);
    assert.match(page, /\.status-pill[\s\S]*?border-radius:\s*2px !important/);
    assert.doesNotMatch(page, /\.po-row\.(?:draft|created|partially_received|received|completed_missing|completed_refunded|completed_resolved)\s*\{/);
  });
});

test("purchase order records show receipt progress with consistent status labels", () => {
  const service = fs.readFileSync(path.join(root, "backend/services/purchaseOrderService.js"), "utf8");
  const schema = fs.readFileSync(path.join(root, "backend/services/databaseSchemaService.js"), "utf8");
  const api = fs.readFileSync(path.join(root, "backend/api/shared/inventoryManagementApi.js"), "utf8");
  assert.match(service, /const totalQuantity = Number\(row\.total_quantity \|\| 0\);[\s\S]*const receivedQuantity = Number\(row\.total_received \|\| 0\);[\s\S]*if \(receivedQuantity >= totalQuantity\) status = "received";[\s\S]*else if \(totalMissing > 0 &&[\s\S]*receivedQuantity \+ totalMissing \+ 0\.0001 >= totalQuantity &&[\s\S]*resolvedMissingQuantity \+ 0\.0001 >= totalMissing &&[\s\S]*resolvedClaimCount === supplierReturnClaimCount\)[\s\S]*"completed_refunded"[\s\S]*"completed_resolved"[\s\S]*else if \(totalMissing > 0 &&[\s\S]*receivedQuantity \+ totalMissing \+ 0\.0001 >= totalQuantity\)[\s\S]*"completed_missing"[\s\S]*else if \(receivedQuantity > 0\) status = "partially_received";/);
  assert.match(service, /refund_amount \+ 0\.005 >= ROUND\(quantity \* unit_cost, 2\)/);
  assert.match(service, /fully_refunded_missing_quantity/);
  assert.match(service, /replacement_quantity \+ 0\.0001 >= quantity/);
  assert.match(service, /resolved_missing_quantity/);
  assert.match(service, /status = 'refunded' AND response_completed_at IS NOT NULL AND refund_amount IS NOT NULL/);
  assert.equal((service.match(/AND issue_type = 'missing'\s+GROUP BY purchase_reference, store_id/g) || []).length, 1);
  assert.equal((service.match(/AND issue_type = 'missing'`/g) || []).length, 1);

  pages.forEach((relativePath) => {
    const page = fs.readFileSync(path.join(root, relativePath), "utf8");
    assert.match(page, /purchaseOrderStatusLabel\(order\.status\)/);
    assert.match(page, /draft: "Draft"/);
    assert.match(page, /created: "Pending"/);
    assert.match(page, /partially_received: "Partially Received"/);
    assert.match(page, /completed_refunded: "Completed \(Refunded\)"/);
    assert.match(page, /completed_resolved: "Completed \(Resolved\)"/);
    assert.match(page, /completed_missing: "Completed \(Missing Reported\)"/);
  });

  test("completed purchase orders use completion date when expected delivery is blank", () => {
    const service = fs.readFileSync(path.join(root, "backend/services/purchaseOrderService.js"), "utf8");
    const pageScript = fs.readFileSync(path.join(root, "assets/js/purchase-orders-page.js"), "utf8");
    const pages = [
      "views/manager/inventory-management/purchase-order.html",
      "views/owner/inventory/purchase-orders.html"
    ].map((relativePath) => fs.readFileSync(path.join(root, relativePath), "utf8"));
    assert.match(service, /MAX\(response_completed_at\) AS completed_at/);
    assert.match(service, /supplier_claim_completed_at/);
    assert.match(service, /const completedAt = \["received", "completed_missing"\]\.includes\(status\)[\s\S]*row\.updated_at[\s\S]*completed_refunded", "completed_resolved"\]\.includes\(status\)[\s\S]*row\.supplier_claim_completed_at/);
    assert.match(pageScript, /function expectedDeliveryDateFor\(order\) \{[\s\S]*if \(order\.expectedDeliveryDate\) return order\.expectedDeliveryDate;[\s\S]*\["received", "completed_missing", "completed_refunded", "completed_resolved"\]\.includes\(order\.status\)[\s\S]*order\.completedAt/);
    assert.match(pageScript, /formatDate\(expectedDeliveryDateFor\(order\)\)/);
    pages.forEach((page) => {
      assert.match(page, /function expectedDeliveryDateFor\(order\) \{[\s\S]*if \(order\.expectedDeliveryDate\) return order\.expectedDeliveryDate;[\s\S]*order\.completedAt/);
      assert.match(page, /data-label="Expected Delivery">\$\{formatDate\(expectedDeliveryDateFor\(order\)\)\}/);
    });
  });

  const pageScript = fs.readFileSync(path.join(root, "assets/js/purchase-orders-page.js"), "utf8");
  assert.match(pageScript, /<th>PO Number<\/th>\s*<th>Created By<\/th>\s*<th>Role<\/th>\s*<th>Supplier<\/th>\s*<th>Branch<\/th>\s*<th>Items<\/th>\s*<th>Total<\/th>\s*<th>Order Date<\/th>\s*<th>Expected Delivery<\/th>\s*<th>Status<\/th>/);
  assert.match(pageScript, /<td data-label="Expected Delivery">[\s\S]*?<td data-label="Status">[\s\S]*?statusInfo\.badgeLabel/);
  assert.match(pageScript, /\{ value: "draft", label: "Draft", aliases: \["draft"\] \}/);
  assert.match(pageScript, /\{ value: "pending", label: "Pending", aliases: \["pending", "created"\] \}/);
  assert.match(pageScript, /if \(order\.status === "draft"\)[\s\S]*value: "draft"[\s\S]*badgeLabel: "Draft"/);
  assert.match(pageScript, /value: "completed_refunded", label: "Completed \(Refunded\)"/);
  assert.match(pageScript, /if \(order\.status === "completed_refunded"\)/);
  assert.match(pageScript, /value: "completed_resolved", label: "Completed \(Resolved\)"/);
  assert.match(pageScript, /if \(order\.status === "completed_resolved"\)/);
  assert.match(pageScript, /value: "completed_missing", label: "Completed \(Missing Reported\)"/);
  assert.match(pageScript, /if \(order\.status === "completed_missing"\)/);
  assert.match(pageScript, /if \(order\.status === "cancelled"\)[\s\S]*value: "cancelled"[\s\S]*label: "Cancelled"/);
  assert.match(service, /cancelPurchaseOrder/);
  assert.match(service, /SET status = 'cancelled'/);
  assert.match(service, /A cancelled purchase order cannot receive more items/);
  assert.match(service, /A cancelled purchase order cannot be edited/);
  assert.match(schema, /status ENUM\('draft', 'created', 'partially_received', 'received', 'cancelled'\)/);
  assert.match(api, /router\.post\("\/purchase-orders\/:id\/cancel"/);

  [
    "views/owner/inventory/purchase-order-details.html",
    "views/manager/inventory-management/purchase-order-details.html"
  ].forEach((relativePath) => {
    const page = fs.readFileSync(path.join(root, relativePath), "utf8");
    assert.match(page, /Completed \(Refunded\)/);
    assert.match(page, /Completed \(Resolved\)/);
    assert.match(page, /resolvedMissingQuantity = \["completed_missing", "completed_refunded", "completed_resolved"\]/);
    assert.match(page, /progressQuantity = Math\.min\(totalQuantity, receivedQuantity \+ resolvedMissingQuantity\)/);
    assert.match(page, /Accounted .* of .*Received .* Missing/);
    assert.match(page, /orderComplete = \["received", "completed_missing", "completed_refunded", "completed_resolved"\]\.includes\(order\.status\)[\s\S]*receivedQuantity >= totalQuantity/);
    assert.match(page, /\$\{orderComplete \? "" : '<button class="action-button" type="button" data-action="receive">RECEIVE<\/button>'\}/);
    assert.doesNotMatch(page, /receiveButton\.textContent = "RECEIVED"/);
    assert.doesNotMatch(page, /missing resolved/);
    if (relativePath.includes("owner")) {
      assert.match(page, /data-more-item="cancel"[\s\S]*Cancel purchase order/);
      assert.match(page, /SakamotoApi\.cancelPurchaseOrder/);
    }
  });
  const receivingPage = fs.readFileSync(path.join(root, "assets/js/purchase-order-receiving-page.js"), "utf8");
  assert.match(receivingPage, /order\.status === "cancelled"[\s\S]*No further receiving is allowed/);
});
