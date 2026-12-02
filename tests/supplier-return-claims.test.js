const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = function (relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
};
const service = read("backend/services/supplierReturnClaimService.js");
const schema = read("backend/services/databaseSchemaService.js");
const api = read("backend/api/shared/inventoryManagementApi.js");
const client = read("assets/js/api.js");
const page = read("assets/js/supplier-return-claims-page.js");
const createPage = read("assets/js/supplier-return-create-page.js");
const detailsPage = read("assets/js/supplier-return-details-page.js");
const receivingPage = read("assets/js/supplier-return-receiving-page.js");
const groupStatus = require("../assets/js/supplier-return-group-status");
const { renderSupplierReturnPdf } = require("../backend/services/supplierReturnPdfService");

test("supplier claims persist PO and manual purchase sources and supplier outcomes", function () {
  assert.match(schema, /CREATE TABLE IF NOT EXISTS supplier_return_claims/);
  assert.match(schema, /source_type ENUM\('purchase_order_batch', 'manual_purchase_batch', 'purchase_order_missing'\)/);
  assert.match(schema, /issue_type ENUM\('damaged', 'expired', 'near_expired', 'missing'\)/);
  assert.match(schema, /MODIFY COLUMN issue_type ENUM\('damaged', 'expired', 'near_expired', 'missing'\)/);
  assert.match(schema, /status ENUM\('pending', 'returned', 'refunded', 'replaced', 'rejected'\)/);
  assert.match(schema, /refund_amount DECIMAL/);
  assert.match(schema, /variant_id BIGINT UNSIGNED DEFAULT NULL/);
  assert.match(schema, /addColumnIfMissing\("supplier_return_claims", "variant_id", "BIGINT/);
  assert.match(schema, /addColumnIfMissing\("supplier_return_claims", "replacement_quantity", "DECIMAL/);
  assert.match(schema, /addColumnIfMissing\("supplier_return_claims", "replacement_unit_cost", "DECIMAL/);
  assert.match(schema, /addColumnIfMissing\("supplier_return_claims", "replacement_batch_id", "BIGINT/);
  assert.match(schema, /addColumnIfMissing\("supplier_return_claims", "replacement_received_date", "DATE/);
  assert.match(schema, /addColumnIfMissing\("supplier_return_claims", "replacement_expiry_date", "DATE/);
  assert.match(schema, /addColumnIfMissing\("supplier_return_claims", "replacement_applied_quantity", "DECIMAL/);
  assert.match(schema, /addColumnIfMissing\("supplier_return_claims", "response_completed_at", "TIMESTAMP/);
  assert.match(schema, /backfillCompletedSupplierReturnClaims\(\)/);
  assert.match(schema, /backfill-completed-legacy-responses-v1/);
  assert.match(schema, /status = 'refunded' AND refund_amount IS NOT NULL[\s\S]*refund_amount \+ 0\.005 >= ROUND\(quantity \* unit_cost, 2\)/);
  assert.match(schema, /status = 'replaced' AND replacement_batch_id IS NOT NULL[\s\S]*replacement_quantity \+ 0\.0001 >= quantity/);
  assert.match(schema, /ensureSupplierReturnClaimTables/);
  assert.match(service, /inventory_batches\.source_type = 'supplier_purchase_order'/);
  assert.match(service, /inventory_batches\.source_type = 'manual_purchase'/);
  assert.match(service, /resolveMissingSource/);
  assert.match(service, /sourceId: row\.source_id/);
  assert.match(service, /SELECT id, claim_number, return_group_id, source_type, source_id, purchase_reference/);
  assert.match(service, /returnGroupId: row\.return_group_id \|\| "RET-"/);
  assert.match(service, /const claims = rows\.map\(normalizeClaim\);\s*return claims;/);
  assert.doesNotMatch(service, /const returnGroups = new Map\(\)/);
  assert.match(service, /function dateOnly\(value\)[\s\S]*value\.toISOString\(\)\.slice\(0, 10\)/);
  assert.match(service, /refundDate: dateOnly\(row\.refund_date\)/);
  assert.match(service, /Items can only be added to an existing pending return for the same supplier and store/);
  assert.match(service, /assertStoreAccess\(user, source\.store_id\)/);
  assert.match(service, /Claim quantity exceeds the unclaimed quantity available/);
  assert.match(service, /Mark the items returned\/shipped before recording the supplier refund or credit/);
  assert.match(service, /!\["returned", "refunded"\]\.includes\(claim\.status\)/);
  assert.match(service, /refundAmount: nextStatus === "refunded" && updatedRows\[0\]/);
  assert.match(service, /Missing items cannot be physically returned/);
});

test("supplier return creation exposes variants for the selected product", function () {
  const alertService = read("backend/services/inventoryAlertService.js");
  assert.match(createPage, /data-return-variant/);
  assert.match(createPage, /<th>Item<\/th><th>Variant<\/th><th>Return condition<\/th><th>Batch \/ expiry and available quantity<\/th>/);
  assert.match(createPage, /<td data-label="Variant"><select[^>]*data-return-variant/);
  assert.match(createPage, /<td colspan="10">Select a branch to load eligible purchase items/);
  assert.match(createPage, /variantId: batch\.variantId == null \? "" : String\(batch\.variantId\)/);
  assert.match(createPage, /variantId: alert\.variantId == null \? "" : String\(alert\.variantId\)/);
  assert.match(createPage, /function populateVariantOptions\(row\)/);
  assert.match(createPage, /sourceVariantKey\(source\) === row\.dataset\.variantId/);
  assert.match(createPage, /Select a variant first/);
  assert.match(createPage, /variantLabel \+ " " \+ source\.sourceLabel/);
  assert.match(alertService, /purchase_order_items\.variant_id,[\s\S]*product_variants\.variant_name/);
  assert.match(alertService, /variantName: String\(row\.variant_name \|\| ""\)/);
});

test("supplier returns deduct the selected batch only when marked returned", function () {
  assert.match(service, /if \(nextStatus === "returned"\)/);
  assert.match(service, /if \(variantId\)[\s\S]*setVariantStoreStock\([\s\S]*batchId: Number\(claim\.batch_id\)[\s\S]*setStoreStock\(connection, product, Number\(claim\.store_id\), stockAfter, false, \{ batchId: Number\(claim\.batch_id\) \}\)/);
  assert.match(service, /SELECT quantity_remaining, unit_cost, stock_condition, variant_id/);
  assert.match(service, /stock_adjustments\s*\(reference, product_id, variant_id, item_name/);
  assert.match(service, /inventory_history\s*\(product_id, variant_id, item_name/);
  assert.match(service, /'Return to Supplier'/);
  assert.match(service, /-Number\(claim\.quantity\), stock\.inStock, stockAfter, returnCost/);
  assert.match(service, /if \(missingClaim\) throw httpError\(400, "Missing items cannot be physically returned/);
  assert.match(service, /if \(nextStatus === "edit"\)/);
  assert.match(service, /Only pending return items can be edited/);
  assert.match(service, /if \(nextStatus === "replaced"\)/);
  assert.match(service, /replacementQuantity > maximumQuantity \+ 0\.0001/);
  assert.match(service, /previouslyReceivedQuantity \+ replacementQuantity/);
  assert.match(service, /recordedStatus = recordedReplacementQuantity \+ 0\.0001 >= Number\(claim\.quantity\)/);
  assert.match(service, /async function completeSupplierReturnGroup\(id, user\)/);
  assert.match(service, /async function resolveSupplierReturnVariantId\(connection, claim\)/);
  assert.match(service, /replacementQuantity - appliedQuantity/);
  assert.match(service, /response_completed_at = CURRENT_TIMESTAMP/);
  assert.match(service, /stock\.inStock, quantityDifference, stockAfter, replacementCost, reference/);
  assert.match(service, /replacement_expiry_date = CASE WHEN \? = 'replaced'/);
  assert.match(service, /A claim with a partial replacement cannot be recorded as refunded/);
  assert.match(service, /A claim with a partial replacement cannot be rejected/);
  assert.match(service, /Mark this item returned\/shipped before recording its replacement/);
  assert.match(service, /sourceType: "supplier_replacement"/);
  assert.match(service, /setVariantStoreStock\([\s\S]*sourceType: "supplier_replacement"/);
  assert.match(service, /AND \$\{variantId \? "variant_id = \?" : "variant_id IS NULL"\}/);
  assert.match(service, /inventory_history\s*\(product_id, variant_id, item_name/);
  assert.match(service, /reason, notes, stock_before, adjustment, stock_after, unit_cost, reference\)[\s\S]*'Supplier Replacement'/);
  assert.match(service, /replacement_batch_id = CASE WHEN \? = 'replaced'/);
  const replacementStaging = service.slice(
    service.indexOf('} else if (nextStatus === "replaced")'),
    service.indexOf('} else if (nextStatus === "rejected")')
  );
  assert.doesNotMatch(replacementStaging, /setStoreStock|INSERT INTO inventory_history/);
  assert.match(service.slice(service.indexOf("async function completeSupplierReturnGroup"), service.indexOf("function clampedMonthWindow")), /setStoreStock/);
});

test("supplier replacement receiving updates the claim variant inventory", function () {
  const completionFlow = service.slice(
    service.indexOf("async function completeSupplierReturnGroup"),
    service.indexOf("function clampedMonthWindow")
  );
  assert.match(service, /variantId: row\.variant_id === null \? null : Number\(row\.variant_id\)/);
  assert.match(service, /store_name, product_id, variant_id, batch_id, item_name/);
  assert.match(service, /purchase_order_items\.variant_id/);
  assert.match(completionFlow, /resolveSupplierReturnVariantId\(connection, claim\)/);
  assert.match(completionFlow, /const stockOptions = \{[\s\S]*sourceType: "supplier_replacement"/);
  assert.match(completionFlow, /if \(variantId\) \{\s*await setVariantStoreStock\(/);
  assert.match(completionFlow, /inventory_history\s*\(product_id, variant_id, item_name/);
  assert.match(completionFlow, /AND \$\{variantId \? "variant_id = \?" : "variant_id IS NULL"\}/);
});

test("legacy supplier return replacements are assigned to their claimed variant", function () {
  assert.match(schema, /async function backfillSupplierReturnVariantInventory\(\)/);
  assert.match(schema, /backfill-supplier-return-variants-v1/);
  assert.match(schema, /SET claims\.variant_id = COALESCE\(source_batch\.variant_id, missing_item\.variant_id\)/);
  assert.match(schema, /SET replacement_batch\.variant_id = claims\.variant_id/);
  assert.match(schema, /SET history\.variant_id = replacement_batch\.variant_id/);
  assert.match(schema, /SET adjustments\.variant_id = claims\.variant_id/);
});

test("completed damaged-item refunds sync the alert quantity to the remaining damaged batch", function () {
  const refundFlow = service.slice(
    service.indexOf('} else if (nextStatus === "refunded")'),
    service.indexOf('} else if (nextStatus === "replaced")')
  );

  assert.match(service, /if \(nextStatus === "refunded"\) await ensureInventoryAlertDispositionTables\(\)/);
  assert.match(refundFlow, /claim\.issue_type === "damaged"/);
  assert.match(refundFlow, /claim\.source_type === "manual_purchase_batch"/);
  assert.match(refundFlow, /SELECT quantity_remaining, stock_condition[\s\S]*FOR UPDATE/);
  assert.match(refundFlow, /SET quantity_remaining = \?, updated_at = CURRENT_TIMESTAMP/);
  assert.match(refundFlow, /"Manual Purchase Batches"[\s\S]*"Purchase Order Batches"/);
});

test("supplier return remarks explain the returned quantity and completed refund credit", function () {
  const completionFlow = service.slice(
    service.indexOf("async function completeSupplierReturnGroup"),
    service.indexOf("function clampedMonthWindow")
  );

  assert.match(service, /function supplierReturnRemark\(claim, refundAmount\)/);
  assert.match(service, /" returned to supplier \("/);
  assert.match(service, /Supplier refund\/credit received: PHP /);
  assert.match(service, /supplierReturnRemark\(claim\)/);
  assert.match(service, /async function updateCompletedReturnRemark\(connection, claim\)/);
  assert.match(completionFlow, /updateCompletedReturnRemark\(connection, claim\)/);
  assert.match(completionFlow, /for \(const claim of claims\)[\s\S]*updateCompletedReturnRemark\(connection, claim\)/);
});

test("return groups stay in progress until each refund or replacement is complete", function () {
  assert.equal(groupStatus.groupStatus([
    { status: "replaced", quantity: 50, replacementQuantity: 50 },
    { status: "refunded", quantity: 100, unitCost: 6, refundAmount: 500 }
  ]), "in_progress");
  assert.equal(groupStatus.outstandingRefund([
    { status: "refunded", quantity: 100, unitCost: 6, refundAmount: 500 }
  ]), 100);
  assert.equal(groupStatus.isClaimComplete(
    { status: "refunded", quantity: 100, unitCost: 6, refundAmount: 500 }
  ), false);
  assert.equal(groupStatus.groupStatus([
    { status: "replaced", quantity: 50, replacementQuantity: 50 },
    { status: "refunded", quantity: 100, unitCost: 6, refundAmount: 600 }
  ]), "ready_to_complete");
  assert.equal(groupStatus.groupStatus([
    { status: "replaced", quantity: 50, replacementQuantity: 50, responseCompletedAt: "2026-11-01" },
    { status: "refunded", quantity: 100, unitCost: 6, refundAmount: 600, responseCompletedAt: "2026-11-01" }
  ]), "completed");
  assert.equal(groupStatus.groupStatus([
    { status: "replaced", quantity: 50, replacementQuantity: 25 }
  ]), "in_progress");
  assert.match(page, /completed: "Completed"/);
  assert.match(page, /<option value="completed">Completed<\/option>/);
  assert.match(page, /selectedStatus === "completed" && group\.status !== "completed"/);
  assert.match(page, /claim\.status === "returned" && Number\(claim\.replacementQuantity \|\| 0\) <= 0\.0001/);
  assert.match(read("backend/services/supplierReturnPdfService.js"), /ready_to_complete: "Ready to Complete"/);
});

test("returns and claims are wired into the shared inventory API and both workspaces", function () {
  assert.match(api, /router\.get\("\/supplier-return-claims"/);
  assert.match(api, /router\.get\("\/supplier-return-claims\/:id\/pdf"/);
  assert.match(api, /router\.post\("\/supplier-return-claims"/);
  assert.match(api, /router\.patch\("\/supplier-return-claims\/:id"/);
  assert.match(api, /router\.post\("\/supplier-return-claims\/:id\/complete"/);
  assert.match(client, /getSupplierReturnClaims\(\)/);
  assert.match(client, /downloadSupplierReturnPdf\(id\)/);
  assert.match(client, /createSupplierReturnClaim\(claim\)/);
  assert.match(client, /updateSupplierReturnClaim\(id, claim\)/);
  assert.match(client, /completeSupplierReturnGroup\(id\)/);
  assert.match(page, /Return Records/);
  assert.match(page, /function returnGroupingKey\(claim\)/);
  assert.match(page, /if \(claim\.returnGroupId\) return String\(claim\.returnGroupId\);[\s\S]*"RET-" \+ String\(claimId\)\.padStart\(8, "0"\)/);
  assert.match(page, /\.claim-status \{ display:inline-flex; align-items:center; min-height:26px; box-sizing:border-box; border:1px solid #d1d5db; border-radius:4px; padding:0 10px;/);
  assert.match(page, /\.status-pending \{ border-color:#FDBA74; background:#FFEDD5; color:#C2410C; \}/);
  assert.match(page, /\.status-refunded,\.status-replaced \{ border-color:#86EFAC; background:#DCFCE7; color:#15803D; \}/);
  assert.match(page, /const groupingKey = returnGroupingKey\(claim\)/);
  assert.match(page, /group\.claims\.push\(claim\)/);
  assert.match(detailsPage, /function returnGroupingKey\(claim\)/);
  assert.match(detailsPage, /if \(claim\.returnGroupId\) return String\(claim\.returnGroupId\);[\s\S]*"RET-" \+ String\(claimId\)\.padStart\(8, "0"\)/);
  assert.match(detailsPage, /returnGroupingKey\(claim\) === selectedGroupKey/);
  assert.match(detailsPage, /downloadSupplierReturnPdf\(returnId\)/);
  assert.doesNotMatch(detailsPage, /window\.print\(\)/);
  assert.match(page, /data-return-details=/);
  assert.match(page, /window\.location\.href = "return-details\.html\?id="/);
  assert.match(page, /class="return-record-row" tabindex="0" role="link"/);
  assert.match(page, /\.claims-table \.return-record-row:hover,\.claims-table \.return-record-row:focus \{ background:#e5e7eb; outline:none; \}/);
  assert.match(page, /rowsHost\.addEventListener\("keydown"/);
  assert.match(page, /<th>Return<\/th><th>PO Number<\/th><th>Supplier<\/th><th>Total Qty<\/th><th>Branch<\/th><th>Credit \(PHP\)<\/th><th>Status<\/th>/);
  const creditCellIndex = page.indexOf('"<td>" + (group.refundAmount > 0');
  const statusCellIndex = page.indexOf('"<td><span class=\\"claim-status status-"');
  assert.ok(creditCellIndex >= 0);
  assert.ok(statusCellIndex > creditCellIndex);
  assert.doesNotMatch(page, /<th>Items<\/th>/);
  assert.match(page, /colspan="7">Loading returns/);
  assert.match(page, /class="table-footer claims-pagination" aria-label="Return records pagination"/);
  assert.match(page, /data-claims-prev disabled/);
  assert.match(page, /data-claims-next disabled/);
  assert.match(page, /data-claims-page-size disabled/);
  assert.match(page, /previousPageButton\.addEventListener\("click"[\s\S]*renderClaims\(false\)/);
  assert.match(page, /nextPageButton\.addEventListener\("click"[\s\S]*renderClaims\(false\)/);
  assert.match(page, /rowsPerPageSelect\.addEventListener\("change"[\s\S]*currentPage = 1/);
  assert.match(page, /const pageGroups = visible\.slice\(startIndex, startIndex \+ rowsPerPage\)/);
  assert.match(page, /\.owner-page \.claims-pagination \.pager button,\.manager-page \.claims-pagination \.pager button \{ min-width:60px!important; height:38px!important; min-height:38px!important;/);
  assert.match(page, /\.owner-page \.claims-pagination \.small-input,\.manager-page \.claims-pagination \.small-input \{ width:50px!important; min-width:50px!important; text-align:center!important; \}/);
  assert.match(page, /selectedStatus === "in_progress"/);
  assert.match(page, /SakamotoReportDateRangePicker\.markup\("claims"/);
  assert.match(page, /data-status-filter/);
  assert.match(page, /data-claims-store-filter/);
  assert.match(page, /SakamotoReportDateRangePicker\.bind\(page/);
  assert.match(page, /\.owner-page\.owner-page\.owner-page \.claims-page \.claim-status,[\s\S]*?font-family:Arial,Helvetica,sans-serif!important; font-size:\.76rem!important; font-weight:600!important;/);
  assert.match(page, /matchesStore && matchesStart && matchesEnd/);
  assert.match(page, /\.claims-page \{ display:grid; gap:16px; min-width:0; max-width:100%; overflow-x:hidden;/);
  assert.match(page, /\.claims-filters \{ display:flex !important; align-items:center !important; gap:10px !important; min-width:0 !important; flex:1 1 720px !important; width:100% !important; flex-wrap:nowrap !important;/);
  assert.match(page, /@media\(min-width:1025px\)[\s\S]*min-height:50px !important;[\s\S]*padding-top:8px !important;/);
  assert.match(page, /getStores\(\)/);
  assert.match(page, /populateStoreFilter\(result\.stores \|\| \[\]\)/);
  assert.match(read("assets/js/owner-desktop-layout.js"), /\.owner-page :is\([^)]*\.claims-page\)/);
  assert.match(read("assets/js/owner-desktop-layout.js"), /\.claims-page > \.history-filters\.owner-profile-toolbar-host > \.claims-filters \{\s*order: 0 !important;/);
  assert.match(page, /class="primary-button system-add-button add-claim-button" type="button/);
  assert.match(page, /Create Return/);
  assert.match(page, /class="search-field" for="claims-search"/);
  assert.match(page, /window\.location\.href = "create-return\.html"/);
  assert.doesNotMatch(page, /<dialog|showModal\(/);
  assert.doesNotMatch(createPage, /Return to Seller or Merchant/);
  assert.match(createPage, /getInventoryBatches\(\)/);
  assert.match(createPage, /getInventoryMissingAlerts\(\)/);
  assert.match(createPage, /getSupplierReturnClaims\(\)/);
  assert.match(createPage, /data-return-store/);
  assert.match(createPage, /data-return-destination/);
  assert.match(createPage, /data-return-counterparty/);
  assert.match(createPage, /getSuppliers\(\)/);
  assert.match(createPage, /getManualPurchases\(\)/);
  const sourceLoader = createPage.slice(
    createPage.indexOf("async function loadSources()"),
    createPage.indexOf("function sourceMatchesIssue")
  );
  assert.ok(sourceLoader.indexOf("getStores()") < sourceLoader.indexOf("Promise.all"));
  assert.match(sourceLoader, /Unable to load accessible stores/);
  assert.match(sourceLoader, /loadReturnData\("inventory batches"/);
  assert.match(sourceLoader, /loadReturnData\("missing-item reports"/);
  assert.match(sourceLoader, /Unable to load return purchase data/);
  assert.match(createPage, /Select a supplier or merchant to start this return/);
  assert.match(createPage, /sourceMatchesCounterparty\(source\)/);
  assert.doesNotMatch(createPage, /Select one supplier or merchant per return/);
  assert.doesNotMatch(createPage, /Back to Returns &amp; Claims/);
  assert.match(createPage, /body:has\(\.return-create-page\) \.owner-notification-shell/);
  assert.match(createPage, /body:has\(\.return-create-page\) \.manager-user-card/);
  assert.match(createPage, /class="primary-button" data-return-submit/);
  assert.doesNotMatch(createPage, /system-add-button" data-return-submit/);
  assert.doesNotMatch(createPage, /returns-and-claims\.html">Cancel<\/a>/);
  assert.match(createPage, /\.owner-page\.owner-page\.owner-page \.return-create-page \.return-create-actions \[data-return-submit\],[\s\S]*\.manager-page\.manager-page\.manager-page \.return-create-page \.return-create-actions \[data-return-submit\] \{ border-radius:2px!important; \}/);
  assert.match(createPage, /\.owner-page\.owner-page\.owner-page \.return-create-page \.return-create-actions \[data-return-submit\]::before,[\s\S]*\.manager-page\.manager-page\.manager-page \.return-create-page \.return-create-actions \[data-return-submit\]::before \{ content:none!important; display:none!important; \}/);
  assert.match(createPage, /Return to Supplier \/ Seller/);
  assert.match(createPage, /Return to Merchant \/ Local Grocery/);
  assert.match(createPage, /if \(destinationSelect\.value === "merchant"\) return source\.sourceType === "manual_purchase_batch"/);
  assert.match(createPage, /return source\.sourceType === "purchase_order_batch" \|\| source\.sourceType === "purchase_order_missing"/);
  assert.match(createPage, /Return to Supplier/);
  assert.match(createPage, /data-return-add-item/);
  assert.match(createPage, /if \(canAddItems\(\)\) addItemRow\(\)/);
  assert.match(createPage, /data-return-condition/);
  assert.match(createPage, /data-return-source/);
  assert.match(createPage, /const source = selectedSource\(row\);\s*row\.querySelector\("\[data-return-quantity\]"\)\.value = source \? String\(source\.quantity\) : "";/);
  assert.match(createPage, /Search item name/);
  assert.match(createPage, /role="combobox" aria-autocomplete="list" aria-expanded="false"/);
  assert.match(createPage, /data-return-item-suggestion/);
  assert.match(createPage, /function eligibleProductOptions\(\)/);
  assert.match(createPage, /function renderItemSuggestions\(input\)/);
  assert.match(createPage, /function positionItemSuggestions\(input, suggestions\)/);
  assert.match(createPage, /itemsBody\.addEventListener\("focusin"/);
  assert.match(createPage, /itemsBody\.addEventListener\("mousedown"/);
  assert.match(createPage, /\.return-item-suggestions \{ position:fixed; z-index:20000;/);
  assert.match(createPage, /class="return-table-control return-item-search" type="text"/);
  assert.match(createPage, /\.return-create-page \.return-item-search \{ min-height:34px; padding:6px 8px; font-family:Arial,Helvetica,sans-serif; font-size:\.9rem!important; font-weight:400!important; \}/);
  assert.match(createPage, /\.return-create-page select \{ font-family:Arial,Helvetica,sans-serif!important; font-size:\.9rem!important; font-weight:400!important; \}/);
  assert.match(createPage, /\.owner-page \.return-create-page select,[\s\S]*\.manager-page \.return-create-page select \{ -webkit-appearance:none!important; appearance:none!important; padding-right:34px!important; background-color:#fff!important; background-image:url\("data:image\/svg\+xml/);
  assert.match(createPage, /background-position:right 12px center!important/);
  assert.match(createPage, /\.return-item-suggestion \{[^}]*font-size:\.9rem; font-weight:400;/);
  assert.match(createPage, /activeReturnGroupId = result\.returnGroupId \|\| activeReturnGroupId \|\| returnGroupIdFromResult\(result\)/);
  assert.match(createPage, /function returnGroupIdFromResult\(result\)[\s\S]*result\.id \|\| result\.claimId[\s\S]*"RET-" \+ String\(id\)\.padStart\(8, "0"\)/);
  assert.match(read("views/owner/purchasing/create-return.html"), /supplier-return-create-page\.js\?v=supplier-return-variant-selector-20261202-1/);
  assert.match(read("views/manager/purchasing/create-return.html"), /supplier-return-create-page\.js\?v=supplier-return-variant-selector-20261202-1/);
  assert.match(createPage, /On Hand \(Total\)<\/th><th>Quantity Adjustment<\/th><th>Item Cost<\/th><th>Total Value<\/th><th>On Hand After/);
  assert.match(createPage, /const onHandAfterValue = onHandValue === null \? null : onHandValue - quantity;[\s\S]*onHandAfterCell\.textContent = onHandAfterValue === null \? "—" : String\(onHandAfterValue\);/);
  assert.match(createPage, /getProducts\(\)/);
  assert.match(createPage, /data-return-row-status/);
  assert.match(createPage, /This purchase record is already selected in another row/);
  assert.doesNotMatch(createPage, /near_expired|Near Expired|nearExpiryAlertMonths|getStoreConfiguration\("settings"\)/);
  assert.match(createPage, /issueType === "missing"\s*\?\s*"Missing"/);
  assert.match(createPage, /issueType === "expired"\s*\?\s*"Expired"/);
  assert.match(createPage, /:\s*"Damaged";[\s\S]*conditionLabel \+ variantLabel \+ " " \+ source\.sourceLabel \+ " " \+[\s\S]*source\.quantity \+ " " \+ source\.stockUnit/);
  assert.doesNotMatch(createPage, /const expiry = source\.expirationDate/);
  assert.match(createPage, /return-form-card" aria-label="Item selection"/);
  assert.match(createPage, /\.return-create-page \{ width:100%; max-width:100%;/);
  assert.match(createPage, /\.return-create-page \{[^}]*margin-top:20px!important;/);
  assert.doesNotMatch(createPage, /Reason \/ Notes|Purchase reference \(optional\)|Notes \(optional\)|data-return-supplier-reference|data-return-notes/);
  assert.match(createPage, /<p class="return-create-message" data-return-message role="status"><\/p>/);
  assert.match(createPage, /@media\(max-width:760px\)[\s\S]*\.return-form-grid,.return-review-grid \{ grid-template-columns:1fr;/);
  assert.match(createPage, /getStores\(\)/);
  assert.match(createPage, /String\(source\.storeId\) === storeSelect\.value/);
  assert.match(createPage, /if \(issueType === "missing"\) return source\.issueType === "missing"/);
  assert.match(createPage, /source\.expirationDate < localDateString\(\)/);
  assert.match(service, /!\["damaged", "expired", "missing"\]\.includes\(issueType\)/);
  assert.doesNotMatch(service, /issueType === "near_expired"|Near-Expiry Alert Window configured in Store Settings/);
  assert.match(schema, /issue_type ENUM\('damaged', 'expired', 'near_expired', 'missing'\)/);
  assert.match(createPage, /createSupplierReturnClaim\(\{/);
  assert.match(createPage, /getSupplierReturnClaims\(\)[\s\S]*createdClaimIds\.includes\(Number\(claim\.id\)\)[\s\S]*activeReturnGroupId = createdClaim\.returnGroupId/);
  assert.match(createPage, /function returnGroupClaimId\(returnGroupId\)/);
  assert.match(createPage, /for \(const row of pendingRows\)/);
  assert.match(createPage, /row\.querySelector\("\[data-return-condition\]"\)\.value/);
  assert.match(createPage, /row\.dataset\.created = "true"/);
  assert.match(detailsPage, />Mark Returned<\/button>/);
  assert.match(detailsPage, /const receiveActionItems = items\.filter\(function \(item\) \{\s*return item\.status === "pending" \|\| item\.status === "returned" \|\|[\s\S]*item\.status === "refunded" && !window\.SakamotoSupplierReturnStatus\.isClaimComplete\(item\)/);
  assert.match(detailsPage, /receiveActionItems\.length\s*\?\s*'<button type="button" class="return-action-button" data-bulk-action="receive">Receive<\/button>'/);
  assert.match(detailsPage, /Refunded \/ Credited/);
  assert.match(detailsPage, /Items in This Return/);
  assert.match(detailsPage, /return-details-table-wrap" role="region" aria-label="Items in this return" tabindex="0"/);
  assert.match(detailsPage, /\.return-details-table-wrap \{[^}]*overflow-x:auto; overflow-y:hidden; overscroll-behavior-x:contain/);
  assert.match(detailsPage, /\.return-details-table \{ width:max-content; min-width:1100px;/);
  assert.doesNotMatch(detailsPage, /<th>Status<\/th>/);
  assert.doesNotMatch(detailsPage, /escapeHtml\(statusLabel\(claim\.status\)\)/);
  assert.match(detailsPage, /Supplier receiving return:<\/strong><br>' \+ escapeHtml\(first\.supplierName\)/);
  assert.match(detailsPage, /Branch sending return:<\/strong><br>' \+ escapeHtml\(first\.storeName\)/);
  assert.doesNotMatch(detailsPage, /Destination store/);
  assert.match(detailsPage, /class="return-cost-summary-heading"><span>Summary<\/span><span>Result<\/span>/);
  assert.match(detailsPage, /return-cost-summary-row"><dt>Return Value<\/dt><dd>/);
  assert.match(detailsPage, /return-cost-summary-row"><dt>Confirmed Refund \/ Credit<\/dt><dd>/);
  assert.match(detailsPage, /\.return-cost-summary-heading \{ min-height:47px; padding:11px 14px; background:#fff1f3;/);
  assert.match(detailsPage, /downloadSupplierReturnPdf\(returnId\)/);
  assert.match(detailsPage, /Their listed quantities will be deducted from inventory/);
  assert.match(receivingPage, /actually received/i);
  assert.match(detailsPage, />Edit<\/button>/);
  assert.match(detailsPage, /data-bulk-action="receive">Receive<\/button>/);
  assert.match(detailsPage, /return-receiving\.html\?id=/);
  assert.match(detailsPage, /function openReturnConfirmation\(button, claims\)/);
  assert.match(detailsPage, /return-confirmation-title/);
  assert.match(detailsPage, /\.return-confirmation-items \{[^}]*max-height:min\(42vh,360px\); overflow-x:hidden; overflow-y:auto;/);
  assert.doesNotMatch(detailsPage, /window\.confirm\(/);
  assert.match(detailsPage, />More<\/summary>/);
  assert.doesNotMatch(detailsPage, /Record Refund \/ Credit|Record Replacement Received/);
  assert.match(detailsPage, /class="return-bulk-actions" data-return-bulk-actions/);
  assert.match(detailsPage, /data-bulk-action="pdf">Save as PDF<\/button>/);
  assert.match(detailsPage, /\.return-more-menu \{ position:absolute; top:calc\(100% \+ 6px\); right:0;/);
  assert.match(detailsPage, /\.return-more\[open\] \.return-more-menu \{ display:grid; \}/);
  assert.doesNotMatch(detailsPage, /Reject Claims|data-bulk-action="rejected"|action === "rejected"/);
  assert.match(detailsPage, /if \(action === "pdf"\)[\s\S]*downloadSupplierReturnPdf\(returnId\)/);
  assert.match(detailsPage, /eligibleClaims\(action\)/);
  assert.match(detailsPage, /applyBulkUpdates\(claims/);
  assert.match(detailsPage, /currentClaims = items;\s*render\(items\);/);
  assert.match(detailsPage, /function findReturnClaim\(claims, requestedId\)[\s\S]*legacyClaimId && Number\(claim\.id\) === legacyClaimId/);
  assert.match(detailsPage, /data-bulk-action="returned"/);
  assert.match(detailsPage, /groupStatus === "ready_to_complete"[\s\S]*data-bulk-action="receive">Complete Receiving/);
  assert.doesNotMatch(detailsPage, /data-action-item|data-selected-item-actions|return-actions-footer|data-claim-action/);
  assert.doesNotMatch(detailsPage, /<th>Actions<\/th>|return-details-table td:last-child \{ position:sticky/);
  assert.match(detailsPage, /Edit Pending Return Items/);
  assert.match(receivingPage, /Receive Supplier Response/);
  assert.doesNotMatch(receivingPage, /Return Details|data-return-details/);
  assert.match(receivingPage, /class="return-receiving-heading"/);
  assert.match(receivingPage, /class="return-receiving-context"/);
  assert.match(receivingPage, /<h2>Items<\/h2>/);
  assert.match(receivingPage, /<th>Action<\/th>/);
  assert.match(receivingPage, /data-open-response=/);
  assert.match(receivingPage, /data-edit-refund=/);
  assert.match(receivingPage, /data-edit-replacement=/);
  assert.match(receivingPage, /completeSupplierReturnGroup\(returnId\)/);
  assert.match(receivingPage, /Replacement stock is added only when you complete receiving/);
  assert.match(receivingPage, /payload\.editReplacement = true/);
  assert.match(receivingPage, /claim\.replacementQuantity \|\| 0\) > 0 && !claim\.responseCompletedAt/);
  assert.match(receivingPage, /Edit Refund \/ Credit/);
  assert.match(receivingPage, /Number\(result\.refundAmount\) !== Number\(payload\.refundAmount\)/);
  assert.match(receivingPage, /\.return-receiving-page \{ display:grid; gap:16px;/);
  assert.match(receivingPage, /\.return-receiving-table \{ width:850px; min-width:850px; border-collapse:collapse; table-layout:fixed; \}/);
  assert.match(receivingPage, /function openResponseModal\(claim, opener, isEditingRefund, isEditingReplacement\)/);
  assert.match(receivingPage, /isEditingRefund \? "Edit Refund \/ Credit" : isEditingReplacement \? "Edit Replacement" : "Supplier Response"/);
  assert.match(receivingPage, /<option value="refunded">Refund \/ Credit/);
  assert.match(receivingPage, /<option value="replaced">Replacement item/);
  assert.match(receivingPage, /Expiry date<input name="replacementExpiryDate" data-replacement-expiry type="date"[\s\S]*escapeHtml\(claim\.replacementExpiryDate \|\| ""\)/);
  assert.doesNotMatch(receivingPage, /Notes \(optional\)|data-response-notes|data-replacement-notes|payload\.notes/);
  assert.match(read("views/manager/purchasing/return-receiving.html"), /supplier-response-notes-removed-20261103-1/);
  assert.match(read("views/owner/purchasing/return-receiving.html"), /supplier-response-notes-removed-20261103-1/);
  assert.doesNotMatch(receivingPage, /Supplier reference \(optional\)|data-supplier-reference|data-replacement-reference/);
  assert.match(receivingPage, /data-refund-amount/);
  assert.match(receivingPage, /data-replacement-quantity/);
  assert.match(receivingPage, /Received quantity this delivery/);
  assert.match(receivingPage, /Previously received:/);
  assert.match(receivingPage, /still outstanding/);
  assert.match(receivingPage, /Replacement received: ' \+ escapeHtml\(receivedQuantity\)/);
  assert.match(receivingPage, /I confirm this supplier response was actually received/);
  assert.match(receivingPage, /data-response-save>Save Response/);
  assert.doesNotMatch(receivingPage, /Confirm Supplier Response|data-response-confirm-save|confirmationOverlay/);
  assert.match(receivingPage, /form\.addEventListener\("submit", async function \(submitEvent\)[\s\S]*const payload = buildPayload\(form, outcome, isEditingReplacement\)[\s\S]*updateSupplierReturnClaim\(claim\.id, payload\)/);
  assert.match(receivingPage, /data-complete-receiving disabled>Complete Receiving/);
  assert.match(receivingPage, /function isFinalOutcome\(claim\)[\s\S]*claim\.status === "rejected"[\s\S]*claim\.status === "replaced"[\s\S]*claim\.status === "refunded"/);
  assert.match(receivingPage, /function confirmCompleteReceiving\(\)/);
  assert.match(receivingPage, /data-confirm-completion/);
  assert.match(receivingPage, /return-details\.html\?id=/);
  assert.match(detailsPage, /SakamotoSupplierReturnStatus\.groupStatus\(items\)/);
  assert.match(detailsPage, /SakamotoSupplierReturnStatus\.outstandingRefund\(items\)/);
  assert.match(page, /SakamotoSupplierReturnStatus\.groupStatus\(group\.claims\)/);
  assert.match(page, /near_expired: "Near Expired"/);
  assert.match(page, /SakamotoSupplierReturnStatus\.outstandingRefund\(group\.claims\)/);
  assert.doesNotMatch(receivingPage, /window\.confirm\(/);
  assert.match(receivingPage, /function canRecordOutcome\(claim\)/);
  assert.match(receivingPage, /function findReturnClaim\(claims, requestedId\)[\s\S]*legacyClaimId && Number\(claim\.id\) === legacyClaimId/);
  assert.match(read("backend/services/inventoryService.js"), /'Supplier Replacement'/);
  assert.match(read("views/owner/assets/owner-nav.js"), /Returns & Claims/);
  assert.match(read("views/manager/assets/manager-nav.js"), /Returns & Claims/);
  assert.match(read("views/owner/assets/owner-nav.js"), /"purchasing\/returns-and-claims\.html"/);
  assert.match(read("views/manager/assets/manager-nav.js"), /"purchasing\/returns-and-claims\.html"/);
  assert.match(read("views/owner/assets/owner-nav.js"), /"purchasing\/return-details\.html"/);
  assert.match(read("views/manager/assets/manager-nav.js"), /"purchasing\/return-details\.html"/);
  assert.match(read("views/owner/assets/owner-nav.js"), /"purchasing\/return-receiving\.html"/);
  assert.match(read("views/manager/assets/manager-nav.js"), /"purchasing\/return-receiving\.html"/);
  assert.match(read("views/owner/assets/owner-nav.js"), /"purchasing\/return-receiving\.html",/);
  assert.match(read("views/manager/assets/manager-nav.js"), /"purchasing\/return-receiving\.html",/);
  assert.doesNotMatch(read("views/owner/assets/owner-nav.js"), /"inventory\/transfer-items\.html":[\s\S]*?"purchasing\/return-receiving\.html"/);
  assert.doesNotMatch(read("views/manager/assets/manager-nav.js"), /"inventory-management\/transfer-items\.html":[\s\S]*?"purchasing\/return-receiving\.html"/);
  assert.match(read("views/owner/assets/owner-nav.js"), /"purchasing\/return-details\.html",/);
  assert.match(read("views/manager/assets/manager-nav.js"), /"purchasing\/return-details\.html",/);
  assert.match(read("views/owner/purchasing/returns-and-claims.html"), /report-date-range-picker\.js[\s\S]*supplier-return-group-status\.js\?v=supplier-response-complete-20261101-1[\s\S]*supplier-return-claims-page\.js\?v=supplier-response-complete-20261101-4/);
  assert.match(read("views/manager/purchasing/returns-and-claims.html"), /report-date-range-picker\.js[\s\S]*supplier-return-group-status\.js\?v=supplier-response-complete-20261101-1[\s\S]*supplier-return-claims-page\.js\?v=supplier-response-complete-20261101-4/);
  assert.match(read("views/manager/purchasing/returns-and-claims.html"), /<div data-manager-layout/);
  assert.match(read("views/owner/purchasing/create-return.html"), /supplier-return-create-page\.js/);
  assert.match(read("views/manager/purchasing/create-return.html"), /supplier-return-create-page\.js/);
  assert.match(read("views/owner/purchasing/return-details.html"), /supplier-return-group-status\.js\?v=supplier-response-complete-20261101-1[\s\S]*supplier-return-details-page\.js\?v=supplier-response-complete-20261101-3/);
  assert.match(read("views/manager/purchasing/return-details.html"), /supplier-return-group-status\.js\?v=supplier-response-complete-20261101-1[\s\S]*supplier-return-details-page\.js\?v=supplier-response-complete-20261101-3/);
  assert.match(read("views/owner/purchasing/return-details.html"), /owner-nav\.js/);
  assert.match(read("views/manager/purchasing/return-details.html"), /manager-nav\.js/);
  assert.match(read("views/owner/purchasing/return-details.html"), /owner-nav\.js\?v=return-receiving-flow-1/);
  assert.match(read("views/manager/purchasing/return-details.html"), /manager-nav\.js\?v=return-receiving-flow-1/);
  assert.match(read("views/manager/purchasing/return-details.html"), /<div data-manager-layout/);
  assert.match(read("views/owner/purchasing/return-receiving.html"), /supplier-return-receiving-page\.js\?v=supplier-response-notes-removed-20261103-1/);
  assert.match(read("views/manager/purchasing/return-receiving.html"), /supplier-return-receiving-page\.js\?v=supplier-response-notes-removed-20261103-1/);
  assert.match(read("views/owner/purchasing/return-receiving.html"), /owner-nav\.js\?v=return-receiving-hide-profile-2/);
  assert.match(read("views/manager/purchasing/return-receiving.html"), /manager-nav\.js\?v=return-receiving-hide-profile-2/);
  assert.match(read("views/owner/inventory/returns-and-claims.html"), /url=\.\.\/purchasing\/returns-and-claims\.html/);
  assert.match(read("views/manager/inventory-management/returns-and-claims.html"), /url=\.\.\/purchasing\/returns-and-claims\.html/);
});

test("return details explain returned value, confirmed and outstanding refunds, and replacements", function () {
  const helperStart = detailsPage.indexOf("function renderReturnCalculation(");
  const helperEnd = detailsPage.indexOf("\n    function renderItemRow(", helperStart);
  assert.ok(helperStart >= 0);
  assert.ok(helperEnd > helperStart);
  assert.match(detailsPage, /'<section class="return-calculation" data-return-calculation aria-label="Return calculation" hidden><\/section>'/);
  assert.match(detailsPage, /\.return-calculation \{ display:grid; gap:8px; margin:16px 0 20px;[^}]*border:1px solid #f5d6a5;[^}]*background:#fff8eb;[^}]*color:#694b1c;/);
  assert.match(detailsPage, /calculation\.innerHTML = renderReturnCalculation\(items, returnValue, refundTotal, outstandingRefund\);/);
  const renderCalculation = new Function(
    "money",
    "escapeHtml",
    "issueLabel",
    detailsPage.slice(helperStart, helperEnd) + "; return renderReturnCalculation;"
  )(
    value => "PHP " + Number(value || 0).toFixed(2),
    value => String(value == null ? "" : value).replace(/[&<>"']/g, character => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[character]),
    value => ({ damaged: "Damaged", expired: "Expired" }[value] || value)
  );
  const markup = renderCalculation([
    {
      itemName: "Soap",
      issueType: "damaged",
      quantity: 2,
      stockUnit: "pcs",
      unitCost: 15,
      status: "refunded",
      refundAmount: 20,
      replacementQuantity: null
    },
    {
      itemName: "Shampoo",
      issueType: "expired",
      quantity: 1,
      stockUnit: "bottle",
      unitCost: 8,
      status: "replaced",
      refundAmount: null,
      replacementQuantity: 1
    }
  ], 38, 20, 10);
  assert.match(markup, /Sum of each claim item's quantity × original unit cost = PHP 38\.00/);
  assert.match(markup, /Soap · Damaged: 2 pcs × PHP 15\.00 original unit cost = PHP 30\.00/);
  assert.match(markup, /Sum of refund amounts recorded on refunded claims = PHP 20\.00/);
  assert.match(markup, /max\(0, PHP 30\.00 expected refund − PHP 20\.00 confirmed\) = PHP 10\.00 outstanding/);
  assert.match(markup, /Shampoo: 1 bottle replacement received/);
});

test("supplier return PDF renderer produces a downloadable PDF document", async function () {
  const pdf = await renderSupplierReturnPdf([{
    id: 1,
    claimNumber: "RET-00000001",
    returnGroupId: "RET-00000001",
    supplierName: "Sample Supplier",
    storeName: "Main Branch",
    purchaseReference: "PO-1001",
    storeId: 1,
    itemName: "Sample Item",
    stockUnit: "pcs",
    issueType: "damaged",
    quantity: 2,
    unitCost: 10,
    status: "pending",
    refundAmount: null,
    refundDate: null,
    replacementQuantity: null,
    replacementBatchId: null,
    replacementReceivedDate: null,
    supplierReference: null,
    notes: null,
    createdBy: "Sample User",
    createdAt: "2026-11-01T10:00:00.000Z"
  }]);

  assert.equal(pdf.subarray(0, 5).toString("ascii"), "%PDF-");
  assert.ok(pdf.includes(Buffer.from("%%EOF")));
});

test("purchase workflows appear after Product under Purchasing, not Inventory Management", function () {
  [
    ["views/owner/assets/owner-nav.js", "inventory/purchase-orders.html"],
    ["views/manager/assets/manager-nav.js", "inventory-management/purchase-order.html"]
  ].forEach(function (entry) {
    const navigation = read(entry[0]);
    const productIndex = navigation.indexOf('label: "Product"');
    const purchasingIndex = navigation.indexOf('label: "Purchasing"');
    const inventoryIndex = navigation.indexOf('label: "Inventory Management"');

    assert.ok(productIndex >= 0);
    assert.ok(purchasingIndex > productIndex);
    assert.ok(inventoryIndex > purchasingIndex);
    assert.ok(navigation.indexOf(entry[1], purchasingIndex) < inventoryIndex);
    const manualPurchaseIndex = navigation.indexOf("Manual Purchases", purchasingIndex);
    const returnsClaimsIndex = navigation.indexOf("Returns & Claims", purchasingIndex);
    assert.ok(manualPurchaseIndex < inventoryIndex);
    assert.ok(returnsClaimsIndex < inventoryIndex);
    assert.ok(returnsClaimsIndex > manualPurchaseIndex);
    const inventoryBlockEnd = navigation.indexOf('label: "', inventoryIndex + 'label: "Inventory Management"'.length);
    const inventoryBlock = navigation.slice(inventoryIndex, inventoryBlockEnd);
    assert.equal(inventoryBlock.includes(entry[1]), false);
    assert.equal(inventoryBlock.includes("Returns & Claims"), false);
    assert.equal(inventoryBlock.includes("Manual Purchases"), false);
  });
});
