const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("purchase orders persist authenticated creator audit fields", function () {
  const schema = read("database/schema.sql");
  const bootstrap = read("backend/services/databaseSchemaService.js");
  const service = read("backend/services/purchaseOrderService.js");

  [
    "created_by_user_id",
    "created_by_name",
    "created_by_role",
    "created_by_email",
    "created_by_branch_id",
    "created_by_branch_name"
  ].forEach(function (column) {
    assert.match(schema, new RegExp(column));
    assert.match(bootstrap, new RegExp(column));
    assert.match(service, new RegExp(column));
  });

  assert.match(service, /function creatorProfile\(user, purchaseOrder\)/);
  assert.match(service, /creator\.id,\s*creator\.name,\s*creator\.role,\s*creator\.email,\s*creator\.branchId,\s*creator\.branchName/s);
  assert.match(service, /createdBy:\s*\{/);
  assert.match(service, /LEFT JOIN users AS creator_users/);
  assert.match(service, /LEFT JOIN roles AS creator_roles/);
  assert.match(service, /nullableText\(row\.created_by_name\) \|\| nullableText\(row\.creator_full_name/);
  assert.doesNotMatch(service, /orderedBy = .*"Owner"/);
});

test("purchase order pages display actual creator instead of hardcoded owner", function () {
  const sharedList = read("assets/js/purchase-orders-page.js");
  const ownerList = read("views/owner/inventory/purchase-orders.html");
  const managerList = read("views/manager/inventory-management/purchase-order.html");
  const ownerDetails = read("views/owner/inventory/purchase-order-details.html");
  const managerDetails = read("views/manager/inventory-management/purchase-order-details.html");

  [sharedList, ownerList, managerList].forEach(function (source) {
    assert.match(source, /<th>Created By<\/th>/);
    assert.match(source, /<th>Role<\/th>/);
    assert.match(source, /function creatorName\(order\)/);
  });

  [ownerDetails, managerDetails].forEach(function (source) {
    assert.match(source, /function creatorProfile\(order\)/);
    assert.match(source, /order\.createdBy\?\.name/);
    assert.match(source, /<strong>Ordered by:<\/strong> \$\{escapeHtml\(creator\.name\)\}/);
    assert.doesNotMatch(source, /<strong>Ordered by:<\/strong> Owner/);
    assert.doesNotMatch(source, /\["Ordered by", "Owner"\]/);
  });
  assert.match(managerDetails, /document\.querySelector\("\.owner-page, \.manager-page"\)/);
});

test("purchase order supplier email is a plain business document and internal notifications keep creator details", function () {
  const service = read("backend/services/purchaseOrderService.js");
  const notifications = read("backend/services/notificationService.js");

  assert.match(service, /function supplierPurchaseOrderEmailText\(order\)/);
  assert.match(service, /function supplierPurchaseOrderEmailHtml\(order\)/);
  assert.match(service, /purchaseOrderPdfAttachment\(purchaseOrder, \{ supplierCopy: true \}\)/);
  assert.match(service, /function purchaseOrderPdfAttachment\(order, options\)/);
  assert.match(service, /Please find attached Purchase Order/);
  assert.match(service, /If you have any questions regarding this order, please reply to this email/);
  assert.match(service, /businessDocument:\s*true/);
  assert.doesNotMatch(service, /function purchaseOrderEmailText|function purchaseOrderEmailHtml|emailDetailRow\("Created By"|emailDetailRow\("Contact Email"/);
  assert.match(service, /function purchaseOrderPdfFilename\(order\)/);
  assert.match(service, /"PO-" \+ orderNumber/);
  assert.match(service, /filename: purchaseOrderPdfFilename\(order\)/);
  assert.match(service, /supplierCopy\s*\?\s*\{ width: 612, height: 792 \}\s*:\s*\{ width: 792, height: 612 \}/);
  assert.match(service, /destination_stores\.contact_number AS destination_store_contact_number/);
  assert.match(service, /storeContactNumber/);
  assert.match(service, /"Contact Number: " \+ contactNumber/);
  assert.match(service, /"PO UNIT COST"/);
  assert.match(service, /"ACTUAL UNIT COST"/);
  assert.match(service, /Number\(item\.missingQuantity \|\| 0\)/);
  assert.match(service, /Number\(item\.damagedQuantity \|\| 0\)/);
  assert.match(service, /Number\(item\.expiredQuantity \|\| 0\)/);
  assert.match(service, /item\.actualUnitCost/);
  assert.match(service, /"Barcode: " \+ sku/);
  assert.match(service, /function purchaseOrderItemPurchaseCost\(item\)/);
  assert.match(service, /item\.purchaseCost \?\? item\.purchase_cost/);
  assert.match(service, /function purchaseOrderItemAmount\(item\)/);
  assert.match(service, /purchaseOrderItemQuantity\(item\) \* purchaseOrderItemPurchaseCost\(item\)/);
  assert.match(service, /providedAmount \/ quantity/);
  assert.match(service, /function assertPurchaseOrderHasSupplierPrices\(order\)/);
  assert.match(service, /Purchase order email was not sent because one or more items have no saved purchase price/);
  assert.match(service, /"No additional costs\."/);
  assert.match(service, /"Initial Order Cost", order\.totalAmount/);
  assert.match(service, /"Missing Items Value", receiptCostSummary\.missingReportedCost/);
  assert.match(service, /"Damaged Items Value", receiptCostSummary\.damagedItemsCost/);
  assert.match(service, /"Expired Items Value", receiptCostSummary\.expiredItemsCost/);
  assert.match(service, /"Accepted Items Cost", receiptCostSummary\.expectedReceivedCost/);
  assert.match(service, /"Actual Receiving Cost", receiptCostSummary\.actualReceivedCost/);
  assert.match(service, /"Price Difference"/);
  assert.match(service, /attachments:\s*\[\s*\{\s*filename: attachment\.filename,\s*content: attachment\.buffer\.toString\("base64"\),\s*content_type: attachment\.mimeType\s*\}\s*\]/s);
  assert.doesNotMatch(service, /sakamoto\.png|LOCAL_LOGO_PATH|LOGO_CONTENT_ID|content_id:\s*LOGO_CONTENT_ID/);
  assert.match(notifications, /\["Created By", firstText\(metadata\.createdByName, "Unknown"\)\]/);
  assert.match(notifications, /\["Contact Email", firstText\(metadata\.createdByEmail, ""\)\]/);
});

test("purchase order forms persist displayed line amounts and manager edit mode updates existing orders", function () {
  const ownerForm = read("views/owner/inventory/add-purchase-order.html");
  const managerForm = read("views/manager/inventory-management/add-purchase-order.html");

  [ownerForm, managerForm].forEach(function (source) {
    assert.match(source, /<th>Ordered Qty<\/th>/);
    assert.match(source, /<th>Unit Cost<\/th>/);
    assert.match(source, /<th>Search Item<\/th>\s*<th>Variant<\/th>\s*<th>In Stock<\/th>/);
    assert.match(source, /<td data-label="Variant"><select class="table-input variant-select"/);
    assert.match(source, /<td data-label="In Stock" class="stock-cell">/);
    assert.match(source, /class="item-search-field">[\s\S]*?<\/td>\s*<td data-label="Variant"/);
    assert.match(source, /\.items-table th:nth-child\(n\+2\),\s*\.manager-page \.items-table th:nth-child\(n\+2\) \{\s*text-align: center !important;/);
    assert.match(source, /\.items-table \{\s*min-width: 1040px !important;\s*table-layout: fixed !important;/);
    assert.match(source, /\.owner-page \.items-table td\.stock-cell,\s*\.manager-page \.items-table td\.stock-cell \{\s*text-align: center !important;/);
    assert.doesNotMatch(source, /<th>Incoming<\/th>|<th>Status<\/th>|<th>Purchase Cost<\/th>|<th>Quantity<\/th>/);
    assert.doesNotMatch(source, /data-label="Incoming"|data-label="Status"|data-label="Purchase Cost"|data-label="Quantity"/);
    assert.match(source, /const quantity = Number\(row\.querySelector\("\.quantity-input"\)\.value \|\| 0\)/);
    assert.match(source, /const purchaseCost = Number\(row\.querySelector\("\.cost-input"\)\.value \|\| 0\)/);
    assert.match(source, /amount: quantity \* purchaseCost/);
    assert.doesNotMatch(source, /\.filter\(isOrderProduct\)|function isOrderProduct\(product\)/);
    const matchingProducts = source.match(/function matchingProducts\(query\) \{[\s\S]*?\n      \}/)[0];
    assert.match(matchingProducts, /return products\.filter/);
    assert.doesNotMatch(matchingProducts, /\.slice\(0,\s*8\)/);
  });

  assert.match(managerForm, /const editOrderId = params\.get\("id"\)/);
  assert.match(managerForm, /isEditMode[\s\S]*window\.SakamotoApi\.updatePurchaseOrder\(editOrderId, purchaseOrder\)/);
  assert.match(managerForm, /populateEditForm\(editingOrder\)/);
});
