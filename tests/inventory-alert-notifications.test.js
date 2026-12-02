const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

function read(relativePath) {
  return fs.readFileSync(path.join(__dirname, "..", relativePath), "utf8");
}

test("new near-expiry and expired stock rows create per-branch inventory alert notifications", function () {
  const workflow = read("backend/services/inventoryWorkflowNotificationService.js");
  const notifications = read("backend/services/notificationService.js");

  assert.match(workflow, /getStoreConfiguration\("settings", null\)/);
  assert.match(workflow, /nearExpiryAlertMonths/);
  assert.match(workflow, /listInventoryExpiryBatches\(null\)/);
  assert.match(workflow, /row\.stockCondition === "expired"/);
  assert.match(workflow, /if \(row\.stockCondition === "damaged"\) return records/);
  assert.match(workflow, /expirationDate <= cutoffDate[\s\S]*?\? "near_expiry"/);
  assert.match(workflow, /id: "batch:" \+ row\.batchId/);
  assert.match(workflow, /listMissingAlerts\(null\)/);
  assert.match(workflow, /alert\.valueDescription/);
  assert.match(workflow, /inventory_alerts: activeInventoryAlerts/);
  assert.match(workflow, /TAB_TYPES = \[[^\]]*"inventory_alerts"/);
  assert.match(notifications, /"inventory_alerts"/);
  assert.match(notifications, /'inventory_badge\.inventory_alerts'/);
});

test("owner and manager navigation show unread inventory alert counts", function () {
  const owner = read("views/owner/assets/owner-nav.js");
  const manager = read("views/manager/assets/manager-nav.js");

  assert.match(owner, /\["Inventory Alerts", "inventory\/inventory-alerts\.html", "inventory_alerts"\]/);
  assert.match(manager, /\["Inventory Alerts", "inventory-management\/inventory-alerts\.html", "inventory_alerts"\]/);
});

test("damage alerts include purchase batches and safely dispose of their remaining stock", function () {
  const service = read("backend/services/inventoryAlertService.js");
  const api = read("backend/api/shared/inventoryAlertsApi.js");
  const client = read("assets/js/api.js");
  const page = read("assets/js/inventory-alerts-page.js");
  const inventory = read("backend/services/inventoryService.js");

  assert.match(service, /transfer_receiving_inspection_items\.resolution_status = 'pending'/);
  assert.match(service, /stock_adjustments\.reason = 'Damage'/);
  assert.match(service, /inventory_batches\.stock_condition = 'damaged'/);
  assert.match(service, /inventory_batches\.source_type IN \('supplier_purchase_order', 'manual_purchase'\)/);
  assert.match(service, /sourceType: row\.source_type === "manual_purchase" \? "Manual Purchase Batches" : "Purchase Order Batches"/);
  assert.match(service, /LEAST\(inventory_alert_damage_stock\.quantity_remaining, purchase_batches\.quantity_remaining\)/);
  assert.match(service, /LEFT JOIN inventory_batches AS purchase_batches[\s\S]*purchase_batches\.stock_condition = 'damaged'[\s\S]*purchase_batches\.quantity_remaining > 0/);
  assert.match(service, /"Manual Purchase Batches", "Inventory Counts"/);
  assert.match(service, /sourceType === "Manual Purchase Batches" \? "manual_purchase" : "supplier_purchase_order"/);
  assert.match(service, /inventory_batches\.expiration_date/);
  assert.match(service, /expirationDate: dateOnly\(row\.expiration_date\)/);
  assert.match(service, /COUNT\(DISTINCT DATE\(transfer_order_batch_allocations\.expiration_date\)\) = 1/);
  assert.match(service, /COUNT\(DISTINCT DATE\(batches\.expiration_date\)\) = 1/);
  assert.match(service, /DATE_FORMAT\(products\.expiration_date, '%Y-%m-%d'\)/);
  assert.match(service, /ON DUPLICATE KEY UPDATE expiration_date = COALESCE\(VALUES\(expiration_date\), expiration_date\)/);
  assert.match(service, /SELECT inventory_alert_damage_stock\.source_type, inventory_alert_damage_stock\.source_id,[\s\S]*inventory_alert_damage_stock\.product_name AS item_name,[\s\S]*DATE_FORMAT\(inventory_alert_damage_stock\.expiration_date, '%Y-%m-%d'\) AS expiration_date/);
  assert.match(read("backend/services/databaseSchemaService.js"), /ADD COLUMN expiration_date DATE DEFAULT NULL AFTER stock_unit/);
  assert.match(service, /sourceType: row\.source_type === "manual_purchase" \? "Manual Purchase Batches" : "Purchase Order Batches"/);
  assert.match(service, /batchId: sourceId/);
  assert.match(service, /inventory_count_item_reasons\.reason = 'Damage'/);
  assert.match(service, /inventory_count_items\.reason = 'Damage'/);
  assert.match(inventory, /damageStockSourceType[\s\S]*UPDATE inventory_alert_damage_stock[\s\S]*quantity_remaining = quantity_remaining - \?/);
  assert.match(api, /router\.get\("\/damage"/);
  assert.match(client, /getInventoryDamageAlerts\(\)[\s\S]*inventory-alerts\/damage/);
  assert.match(client, /saveInventoryAlertDisposition\([\s\S]*inventory-alerts\/dispositions/);
  assert.match(api, /router\.post\("\/dispositions"/);
  assert.match(page, /getInventoryDamageAlerts\(\)/);
  assert.match(page, /stockCondition \|\| batch\.stock_condition \|\| "sellable"\)\.toLowerCase\(\) !== "damaged"/);
  assert.match(page, /function alertTypes\(row\)[\s\S]*if \(row\.type === "damaged"\) types\.push\("damaged"\)/);
  assert.match(page, /function alertDetails\(row\)[\s\S]*if \(row\.type === "damaged"\) details\.push\(row\.sourceType/);
  assert.match(page, /filteredRows\("damaged"\)/);
  assert.doesNotMatch(page, /Damaged stock records are not available yet/);
  assert.match(page, /Damage alerts: /);
  assert.match(page, /restart the POS server if this API was just added/);
});

test("branch-scoped inventory alert queries bind each store ID as its own parameter", function () {
  const service = read("backend/services/inventoryAlertService.js");

  assert.match(service, /storeIds\.map\(function \(\) \{ return "\?"; \}\)\.join\(", "\)/);
  assert.match(service, /params: storeIds/);
  assert.doesNotMatch(service, /params: \[storeIds\]/);
});

test("global missing reports appear in inventory alerts without being treated as stock", function () {
  const service = read("backend/services/inventoryAlertService.js");
  const api = read("backend/api/shared/inventoryAlertsApi.js");
  const client = read("assets/js/api.js");
  const page = read("assets/js/inventory-alerts-page.js");
  const owner = read("views/owner/inventory/inventory-alerts.html");
  const manager = read("views/manager/inventory-management/inventory-alerts.html");

  assert.match(service, /async function listMissingAlerts\(user\)/);
  assert.match(service, /FROM purchase_order_missing_reports/);
  assert.match(service, /await ensureSupplierReturnClaimTables\(\)/);
  assert.match(service, /purchase_order_missing_reports\.quantity\s*-\s*COALESCE\(purchase_order_missing_reports\.resolved_quantity, 0\)\s*-\s*COALESCE\(completed_claims\.quantity, 0\)/);
  assert.match(service, /status IN \('refunded', 'replaced'\)[\s\S]*response_completed_at IS NOT NULL/);
  assert.match(service, /completed_claims\.source_id = CONCAT\('report:', purchase_order_missing_reports\.id\)/);
  assert.match(service, /completed_claims\.source_id = CONCAT\('item:', purchase_order_items\.id\)/);
  assert.match(service, /estimatedValue: Math\.round\(quantity \* unitCost \* 100\) \/ 100/);
  assert.match(service, /const missingFilter = storeFilter\(user, "purchase_orders\.store_id"\)/);
  assert.match(service, /transfer_receiving_inspection_items\.missing_quantity > 0/);
  assert.match(service, /inventory_count_item_reasons\.reason = 'Loss'/);
  assert.match(service, /inventory_count_items\.reason IN \('Loss', 'Loss\/Missing'\)/);
  assert.match(service, /sourceLabel: "Supplier PO"/);
  assert.match(service, /sourceLabel: "Transfer"/);
  assert.match(service, /sourceLabel: "Inventory Count"/);
  assert.match(service, /function productDisplayName\(productName, variantName\)/);
  assert.match(service, /purchase_order_items\.variant_id,[\s\S]*product_variants\.variant_name/);
  assert.match(service, /transfer_order_items\.variant_id,[\s\S]*product_variants\.variant_name/);
  assert.match(service, /inventory_count_items\.variant_id,[\s\S]*product_variants\.variant_name/);
  assert.match(service, /productName: productDisplayName\(row\.product_name, row\.variant_name\),\s*productId: nullablePositiveInteger\(row\.product_id\),\s*variantId: nullablePositiveInteger\(row\.variant_id\)/);
  assert.doesNotMatch(service.slice(service.indexOf("async function listMissingAlerts"), service.indexOf("function localDateString")), /productId: null(?:,|\s*})/);
  assert.match(api, /router\.get\("\/missing"/);
  assert.match(client, /getInventoryMissingAlerts\(\)[\s\S]*inventory-alerts\/missing/);
  assert.match(page, /row\.type === "missing"/);
  assert.match(page, /function alertDetails\(row\)/);
  assert.match(page, /Estimated value: PHP/);
  assert.match(page, /\["Product", "Branch", "Alert", "Qty", "Details", "Action"\]/);
  assert.match(page, /if \(row\.type === "missing"\) return "—"/);
  assert.doesNotMatch(page, /Reported " \+ \(row\.createdAt/);
  [owner, manager].forEach(function (html) {
    assert.match(html, /<option value="missing">Missing Items<\/option>/);
    assert.match(html, /<option value="all" selected>All Alerts<\/option>/);
    assert.match(html, /data-missing-count/);
    assert.match(html, /data-missing-total/);
    assert.match(html, /inventory-alerts-grouped-13/);
    assert.match(html, /<th>Branch<\/th>[\s\S]*?<th>Alert<\/th>[\s\S]*?<th>Qty<\/th>[\s\S]*?<th>Details<\/th>[\s\S]*?<th>Action<\/th>/);
    assert.match(html, /\.alert-table td\s*\{[^}]*text-align:\s*center;/);
    assert.match(html, /\.alert-table td:first-child\s*\{\s*text-align:\s*left;/);
    assert.match(html, /\.alert-cell-list\s*\{[^}]*grid-auto-rows:\s*minmax\(42px,\s*auto\);/);
  });
});

test("all-alert view groups products while retaining one aligned entry per branch alert", function () {
  const page = read("assets/js/inventory-alerts-page.js");
  const ownerPage = read("views/owner/inventory/inventory-alerts.html");
  const managerPage = read("views/manager/inventory-management/inventory-alerts.html");

  assert.match(page, /function alertTypes\(row\)/);
  assert.match(page, /const types = alertTypes\(row\);[\s\S]*return type === "all" \? types\.length > 0 : types\.includes\(type\)/);
  assert.match(page, /function productGroupKey\(row\)/);
  assert.match(page, /return "product:" \+ productId \+ ":variant:" \+ variantId/);
  assert.match(page, /function groupAlertRows\(alertRows\)/);
  assert.match(page, /const productGroups = groupAlertRows\(visibleRows\)/);
  assert.match(page, /group\.alerts\.map\(function \(row\)/);
  assert.match(page, /const unassignedVariant = !group\.variantId && variantProductIds\.has\(group\.productId\)/);
  assert.match(page, /alert-unassigned-variant">Variant not assigned/);
  assert.match(page, /function alertLabel\(row\)/);
  assert.match(page, /if \(types\.includes\("damaged"\)\) labels\.push\("Damaged"\)/);
  assert.match(page, /if \(types\.includes\("near-expiry"\)\) labels\.push\("Near-Expiry"\)/);
  assert.match(page, /if \(types\.includes\("expired"\)\) labels\.push\("Expired"\)/);
  assert.match(page, /return labels\.join\(" · "\);/);
  assert.match(page, /tableCount\.textContent = productGroups\.length[\s\S]*visibleRows\.length/);
  assert.match(page, /function updateSummary\(\)[\s\S]*filteredRows\("near-expiry"\)[\s\S]*filteredRows\("expired"\)[\s\S]*filteredRows\("damaged"\)/);
  assert.match(page, /function searchFilteredRows\(alertRows\)[\s\S]*alertLabel\(row\)[\s\S]*alertDetails\(row\)/);
  assert.match(page, /const visibleRows = searchFilteredRows\(filteredRows\(selectedType\)\)/);
  assert.match(page, /getProducts\(\)\.catch\(function \(error\) \{\s*throw new Error\("Product variants: " \+ error\.message\)/);
  assert.match(page, /Number\(product\.has_variants\) === 1/);
  [ownerPage, managerPage].forEach(function (html) {
    assert.match(html, /class="alert-search-field search-field" for="alert-search"/);
    assert.match(html, /<input id="alert-search" type="search" placeholder="Search alerts">/);
    assert.match(html, /<h2>Inventory Alert Items<\/h2>\s*<span class="alert-table-count" data-alert-table-count>/);
    assert.match(html, /inventory-alerts-grouped-13/);
    assert.match(html, /\.alert-unassigned-variant\s*\{[^}]*font-size:\s*0\.75rem;/);
  });
});

test("low-stock notifications use sellable, unexpired batch stock instead of gross on-hand stock", function () {
  const notifications = read("backend/services/notificationService.js");

  assert.match(notifications, /await ensureInventoryBatches\(\)/);
  assert.match(notifications, /SUM\(CASE WHEN stock_condition = 'sellable'[\s\S]*expiration_date >= CURRENT_DATE[\s\S]*quantity_remaining ELSE 0 END\) AS sellable_stock/);
  assert.match(notifications, /COALESCE\(batch_stock\.sellable_stock, 0\) <= product_store_inventory\.low_stock/);
  assert.match(notifications, /const onHandStock = Number\(row\.in_stock \|\| 0\)/);
  assert.match(notifications, /const inStock = Number\(row\.sellable_stock \|\| 0\)/);
  assert.match(notifications, /sellableStock: inStock/);
});

test("inventory alerts respond to the shared store filter even when it is injected after page initialization", function () {
  const owner = read("views/owner/inventory/inventory-alerts.html");
  const manager = read("views/manager/inventory-management/inventory-alerts.html");
  const page = read("assets/js/inventory-alerts-page.js");

  [owner, manager].forEach(function (html) {
    assert.doesNotMatch(html, /id="alert-store-filter"/);
  });
  assert.match(page, /function selectedBranchId\(\) \{\s*const storeFilter = page\.querySelector\("#store-filter"\)/);
  assert.match(page, /page\.addEventListener\("change", function \(event\) \{\s*if \(event\.target && event\.target\.id === "store-filter"\)/);
  assert.match(page, /const selectedBranch = selectedBranchId\(\)/);
  assert.match(page, /selectedBranch !== "all" && selectedBranch !== "All Branches" && selectedBranch !== "All Stores"/);
});

test("inventory alerts refresh when product inventory changes locally or in another tab", function () {
  const page = read("assets/js/inventory-alerts-page.js");

  assert.match(page, /addEventListener\("sakamoto:inventory-updated", loadAlerts\)/);
  assert.match(page, /event\.key === "sakamotoInventoryUpdatedAt"\) loadAlerts\(\)/);
});

test("owner and manager inventory alerts paginate like transfer items", function () {
  const owner = read("views/owner/inventory/inventory-alerts.html");
  const manager = read("views/manager/inventory-management/inventory-alerts.html");
  const page = read("assets/js/inventory-alerts-page.js");

  [owner, manager].forEach(function (html) {
    assert.match(html, /data-alert-pagination/);
    assert.match(html, /inventory-alerts-grouped-13/);
    assert.match(html, /<th>Action<\/th>/);
    assert.match(html, /data-alert-disposition-form/);
  });
  assert.match(page, /table-pagination-pager/);
  assert.match(page, /data-alert-prev>Previous/);
  assert.match(page, /data-alert-next>Next/);
  assert.match(page, /data-alert-page-size/);
  assert.match(page, /productGroups\.slice\(start, start \+ rowsPerPage\)/);
  assert.match(page, /paginationHost\.dataset\.pagination = "manual"/);
});

test("damage quantities are tracked separately and excluded from sellable stock", function () {
  const service = read("backend/services/inventoryAlertService.js");
  const schema = read("backend/services/databaseSchemaService.js");

  assert.match(schema, /CREATE TABLE IF NOT EXISTS inventory_alert_damage_stock/);
  assert.match(schema, /quantity_remaining DECIMAL\(12,3\)/);
  assert.match(service, /INSERT INTO inventory_alert_damage_stock[\s\S]*ON DUPLICATE KEY UPDATE expiration_date/);
  assert.match(service, /UPDATE inventory_alert_damage_stock[\s\S]*quantity_remaining = quantity_remaining - \?/);
  assert.match(service, /Damage disposition recorded\. This quantity remains excluded from sellable stock/);
  assert.doesNotMatch(service, /setStoreStock\(connection, damage/);
  assert.match(service, /await listDamageAlerts\(user\)/);
});

test("disposition actions enforce status-specific safety and stock behavior", function () {
  const service = read("backend/services/inventoryAlertService.js");
  const stockAdjustments = read("backend/services/inventoryService.js");
  const page = read("assets/js/inventory-alerts-page.js");
  const ownerPage = read("views/owner/inventory/inventory-alerts.html");
  const managerPage = read("views/manager/inventory-management/inventory-alerts.html");

  assert.match(service, /"near-expiry": \["donation", "disposal"\]/);
  assert.match(service, /expired: \["disposal"\]/);
  assert.match(service, /damaged: \["donation", "disposal"\]/);
  assert.match(service, /Confirm that the item is safe and eligible/);
  assert.doesNotMatch(service, /if \(!reason\) throw httpError\(400, "Enter a reason for this action\."/);
  assert.doesNotMatch(service, /monitor/);
  assert.doesNotMatch(service, /clearance_promo|Clearance Promo/);
  assert.match(service, /await createStockAdjustment\([\s\S]*user, disposition\)/);
  assert.match(stockAdjustments, /"Donation \/ Give Away"/);
  assert.match(stockAdjustments, /"Inventory Disposition"/);
  assert.match(page, /const maxQuantity = supportsFractionalQuantity \? row\.stock : Math\.floor\(row\.stock\)/);
  assert.match(page, /quantityInput\.step = supportsFractionalQuantity \? "0\.001" : "1"/);
  assert.match(page, /Enter a whole-number quantity for items measured in pieces/);
  assert.match(service, /function validateDispositionQuantityUnit\(quantity, stockUnit\)/);
  assert.match(service, /validateDispositionQuantityUnit\(quantity, batch\.stock_unit\)/);
  assert.doesNotMatch(page, /\[name='reason'\]|Enter a reason for this action/);
  assert.match(page, /reason: action === "donation" \? "Donation \/ Give Away" : "Inventory Disposition"/);
  [ownerPage, managerPage].forEach(function (html) {
    assert.doesNotMatch(html, /<label>Reason/);
    assert.match(html, /inventory-alerts-grouped-13/);
  });
  assert.doesNotMatch(page, /clearance_promo|Clearance Promo/);
  assert.doesNotMatch(page, /Monitor Stock|monitor/);
  assert.doesNotMatch(page, /Return to Seller/);
});
