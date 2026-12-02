const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { consumeInventoryBatches } = require("../backend/services/inventoryBatchService");

const root = path.join(__dirname, "..");
const page = fs.readFileSync(path.join(root, "assets/js/stock-adjustment-page.js"), "utf8");
const service = fs.readFileSync(path.join(root, "backend/services/inventoryService.js"), "utf8");
const batchService = fs.readFileSync(path.join(root, "backend/services/inventoryBatchService.js"), "utf8");
const adjustmentsListPage = fs.readFileSync(path.join(root, "assets/js/stock-adjustments-list-page.js"), "utf8");
const ownerPage = fs.readFileSync(path.join(root, "views/owner/inventory/add-stock-adjustment.html"), "utf8");
const managerPage = fs.readFileSync(path.join(root, "views/manager/inventory-management/add-stock-adjustment.html"), "utf8");

test("supplier returns require a batch while Expired adjustments hide the batch selector", function () {
  [ownerPage, managerPage].forEach(function (html) {
    assert.match(html, /stock-adjustment-actual-count-ui-10/);
  });
  assert.doesNotMatch(page, /<option value="Return to Supplier">/);
  assert.match(page, /aria-label="Stock Adjustment Details"[\s\S]*<label for="store-search">Branch \(select one\)<\/label>[\s\S]*aria-label="Item Selection"/);
  assert.doesNotMatch(page, /<label for="reason">Reason<\/label>/);
  assert.match(page, /<th>Item<\/th>[\s\S]*<th>Reason<\/th>[\s\S]*<th class="adjustment-expiry-header" hidden>Exp Date<\/th>[\s\S]*<th>Salable Stock<\/th>[\s\S]*<th class="quantity-adjustment-header">Quantity Adjustment<\/th>/);
  assert.match(page, /<td data-label="Reason" class="item-reason-cell">[\s\S]*class="table-control item-reason"/);
  assert.doesNotMatch(page, /Default reason \(optional\)|Apply to all|default-reason-toolbar/);
  assert.match(page, /<label for="store-search">Branch \(select one\)<\/label>/);
  assert.match(page, /type="radio" name="adjustment-branch"/);
  assert.doesNotMatch(page, /<input type="checkbox" value=/);
  assert.match(page, /\.items-table \{\s*width: max-content;\s*min-width: 1200px;\s*table-layout: fixed/);
  assert.match(page, /\.items-table th:nth-child\(2\),[\s\S]*\.items-table td\.item-reason-cell \{\s*text-align: center/);
  assert.match(page, /<th>Salable Stock<\/th>/);
  assert.match(page, /<th>Current Salable Stock<\/th>/);
  assert.match(page, /data-label="Current Salable Stock" class="stock-after-cell"/);
  assert.match(page, /row\.querySelector\("\.adjustment-expiry-cell"\)\.hidden = !expiryMode/);
  assert.match(page, /row\.querySelector\("\.return-condition-cell"\)\.hidden = !isReturn/);
  assert.match(page, /row\.querySelector\("\.return-batch-cell"\)\.hidden = !batchMode/);
  assert.match(page, /function calculateSalableStockAfter\(salableStock, quantity, reason, row\)/);
  assert.match(page, /remove-item-button"\)\.addEventListener\("click", function \(\) \{[\s\S]*row\.remove\(\);[\s\S]*renderReturnColumns\(\)/);
  assert.match(page, /<td data-label="Exp Date" class="adjustment-expiry-cell" hidden>[\s\S]*class="adjustment-expiry-field"/);
  assert.match(page, /\.table-wrap \{[\s\S]*overflow-x: auto/);
  assert.match(page, /min-width: 1200px/);
  assert.match(page, /<th class="return-condition-header" hidden>Return condition<\/th>/);
  assert.match(page, /<th class="return-batch-header" hidden>Batch \/ expiry and available quantity<\/th>/);
  assert.match(page, /const batchMode = isReturn/);
  assert.match(page, /if \(reason === "Expired" && Math\.abs\(movement\) > Number\(row\.dataset\.salableStock \|\| 0\)\)/);
  assert.match(page, /batches are allocated by earliest expiration date/);
  assert.doesNotMatch(page, /Select the salable batch to mark as expired/);
  assert.match(page, /classList\.toggle\("supplier-return-mode", isReturn\)/);
  assert.match(page, /\.items-table\.supplier-return-mode \{[\s\S]*min-width: 1645px !important;[\s\S]*table-layout: fixed !important/);
  assert.match(page, /\.items-table\.supplier-return-mode th \{[\s\S]*white-space: nowrap !important;[\s\S]*overflow-wrap: normal !important/);
  assert.match(page, /return-condition-cell/);
  assert.match(page, /return-batch-cell/);
  assert.match(page, /\.items-table \.return-batch-cell select \{[\s\S]*min-width: 300px/);
  assert.match(page, /\.owner-page \.items-table \.return-batch-cell select,[\s\S]*min-width: 300px !important/);
  assert.match(page, /\.items-table \.return-batch-header \{[\s\S]*min-width: 300px;[\s\S]*text-align: left !important/);
  assert.match(page, /\.items-table \.return-batch-cell \{[\s\S]*padding-left: 48px;[\s\S]*text-align: left !important/);
  assert.match(page, /\.owner-page \.items-table \.return-batch-cell,[\s\S]*padding-left: 48px !important/);
  assert.match(page, /\.items-table \.return-condition-header,[\s\S]*\.items-table \.return-condition-cell \{[\s\S]*padding-left: 36px;[\s\S]*text-align: left !important/);
  assert.match(page, /\.owner-page \.items-table \.return-condition-cell,[\s\S]*padding-left: 36px !important/);
  assert.match(page, /appearance: none !important;[\s\S]*background-position: right 12px center !important;[\s\S]*padding-right: 32px !important/);
  assert.match(page, /stroke='%23222222'/);
  assert.match(page, /min-width: 1580px !important/);
  assert.match(page, /display: table-cell !important/);
  assert.match(page, /\.items-table td \{[\s\S]*vertical-align: top/);
  assert.match(page, /\.owner-page \.items-table th,[\s\S]*vertical-align: top !important/);
  assert.match(page, /height: 36px !important;[\s\S]*min-height: 36px !important/);
  assert.match(page, /line-height: 36px !important/);
  assert.match(page, /\.items-table td\.in-stock-cell,[\s\S]*\.items-table td\.stock-after-cell \{[\s\S]*text-align: center !important/);
  assert.match(page, /\.owner-page \.items-table \.adjustment-input,[\s\S]*width: 110px !important/);
  assert.match(page, /breakdown\.textContent = "Total: " \+ stock\.total \+ " · Expired: " \+ stock\.expired/);
  assert.match(page, /return-condition/);
  assert.match(page, /return-batch/);
  assert.match(page, /SakamotoApi\.getInventoryBatches\(\)/);
  assert.match(page, /Number\(batch\.productId\) !== Number\(product\.id\) \|\| Number\(batch\.storeId\) !== Number\(selectedStores\[0\]\.id\)/);
  assert.match(page, /if \(condition === "Expired"\) return isExpiredBatch\(batch\) && stockCondition !== "damaged";[\s\S]*if \(condition === "Damaged"\) return stockCondition === "damaged"/);
  assert.match(page, /const conditionLabel = batchCondition === "damaged"[\s\S]*isExpiredBatch\(batch\)[\s\S]*"Expired"[\s\S]*"Salable"/);
  assert.match(page, /"Expiry date " \+ batch\.expirationDate/);
  assert.match(page, /escapeHtml\(conditionLabel \+ " · " \+ expiry \+ " · Items " \+ batch\.stock \+ " · " \+ source\)/);
  assert.match(page, /returnCondition: reason === "Return to Supplier"/);
  assert.match(page, /batchId: batch \? batch\.batchId : null/);
  assert.match(page, /quantityInput\.value = batch \? String\(batch\.stock\) : "0"/);
  assert.match(page, /quantityInput\.max = batch \? String\(batch\.stock\) : ""/);
  assert.match(page, /batchQuantity > Number\(batch\.stock\)/);
});

test("supplier return batches are validated and consumed server-side", function () {
  assert.match(service, /adjustment\.storeIds\.length !== 1[\s\S]*Stock adjustment can only be made for one branch at a time/);
  assert.match(service, /WHERE id = \? AND product_id = \? AND store_id = \?/);
  assert.match(service, /SELECT id, quantity_remaining, unit_cost, expiration_date, stock_condition/);
  assert.match(service, /expiration_date < CURRENT_DATE/);
  assert.match(service, /item\.returnCondition === "Expired" &&[\s\S]*Number\(adjustmentBatch\.is_expired\) !== 1[\s\S]*stock_condition \|\| ""\)\.toLowerCase\(\) === "damaged"/);
  assert.match(service, /item\.returnCondition === "Damaged" && String\(adjustmentBatch\.stock_condition \|\| ""\)\.toLowerCase\(\) !== "damaged"/);
  assert.match(service, /Math\.abs\(effectiveMovement\) > Number\(adjustmentBatch\.quantity_remaining \|\| 0\)/);
  assert.match(service, /setStoreStock\(connection, product, store\.id, stockAfter, false, \{ batchId: item\.batchId \}\)/);
  assert.match(service, /Return condition: " \+ item\.returnCondition \+ "; batch ID: " \+ item\.batchId/);
});

test("quick adjustment reasons track expiry batches and keep variant stock isolated", function () {
  assert.match(page, /<option value="Expired">Expired<\/option>/);
  assert.match(page, /<option value="Manual Correction">Manual Correction<\/option>/);
  assert.match(page, /class="table-control adjustment-expiry-date" type="date"/);
  assert.match(page, /class="adjustment-no-expiry" type="checkbox"> No expiry/);
  assert.doesNotMatch(page, /item-selection-cell \.adjustment-expiry-field/);
  assert.match(page, /variantStoreStocks: variant\.storeStocks \|\| \[\]/);
  assert.match(page, /Number\(batch\.productId\) === Number\(product\.id\)[\s\S]*String\(batch\.variantId \|\| ""\) === String\(product\.variantId\)/);
  assert.match(page, /salableStockBefore: branchExactStock \? Number\(row\.dataset\.salableStock \|\| 0\) : null/);
  assert.match(page, /if \(reason === "Expired"\) return inStock/);

  assert.match(service, /Enter an expiration date or select No expiry/);
  assert.match(service, /adjustment\.storeIds\.length !== 1[\s\S]*Stock adjustment can only be made for one branch at a time/);
  assert.doesNotMatch(service, /item\.reason === "Expired" && !item\.batchId/);
  assert.match(service, /strictVariant: true,[\s\S]*quantity: Math\.abs\(movement\),[\s\S]*sellableOnly: true/);
  assert.match(service, /unitCost: allocation\.unitCost,[\s\S]*expirationDate: allocation\.expirationDate,[\s\S]*stockCondition: "expired"/);
  assert.match(batchService, /ORDER BY CASE WHEN expiration_date IS NULL THEN 1 ELSE 0 END,[\s\S]*expiration_date ASC, received_at ASC, id ASC/);
  assert.match(service, /stockCondition: "expired"[\s\S]*sourceType: "stock_adjustment"/);
  assert.match(service, /CAST\(\? AS DATE\) < CURRENT_DATE/);
  assert.match(service, /quantity is higher than salable stock/);
  assert.match(service, /allocatedUnassignedBatches = await allocateUnassignedBatchesToSoleVariant/);
  assert.match(service, /variant_id IS NULL AND quantity_remaining > 0[\s\S]*Unassigned inventory batches must be reconciled/);
  assert.match(service, /if \(!item\.reason\) throw httpError\(400, "Select a reason for each item\."/);
  assert.match(service, /adjustment\.storeIds\.length !== 1[\s\S]*Stock adjustment can only be made for one branch at a time/);
  assert.match(service, /const reason = item\.reason;[\s\S]*calculateStockChange\(0, requestedAdjustment, reason\)/);
  assert.match(service, /reason: row\.reason \|\| ""/);
  assert.match(service, /reasons\.length > 1 \? "Multiple reasons"/);
});

test("Manual Correction takes an actual salable count and submits its signed difference", function () {
  const movementSource = page.match(/function movementForReason\(reason, quantity, salableStock\) \{[\s\S]*?\n    \}/);
  assert.ok(movementSource, "stock adjustment movement helper should exist");
  const movementForReason = vm.runInNewContext("(" + movementSource[0].trim() + ")", {
    isAutoDeductReason: function (reason) {
      return ["Damage", "Expired", "Return to Supplier"].includes(reason);
    }
  });

  assert.equal(movementForReason("Manual Correction", 70, 74), -4);
  assert.equal(movementForReason("Manual Correction", 80, 74), 6);
  assert.equal(movementForReason("Manual Correction", 0, 74), -74);
  assert.match(page, /quantityInput\.min = "0"/);
  assert.match(page, /Actual salable count cannot be negative/);
  assert.match(page, /adjustment: movement,[\s\S]*quantityAdjustment: movement/);
  assert.match(page, /For Manual Correction, enter the actual salable stock count/);
});

test("stock adjustment defaults a single accessible branch and scopes item variants to the selected branch", function () {
  assert.match(page, /branches = uniqueStoresById\(results\[1\]\.stores \|\| \[\]\);[\s\S]*if \(branches\.length === 1\) branches\[0\]\.selected = true/);
  assert.match(page, /branchPicker\.classList\.toggle\("single-branch", hasSingleBranch\);[\s\S]*branchToggle\.disabled = hasSingleBranch/);
  assert.match(page, /const selectedStores = selectedBranchRecords\(\);[\s\S]*selectedIds\.every\(function \(storeId\) \{ return productAvailableInBranch\(entry, storeId\); \}\)/);
  assert.match(page, /const branchStock = variantStocks\.find\(function \(stock\) \{[\s\S]*Number\(stock\.storeId \|\| stock\.store_id\) === Number\(storeId\)/);
  assert.match(page, /return Boolean\(branchStock\) && branchStock\.isAvailable !== false[\s\S]*String\(branchStock\.isAvailable\)\.toLowerCase\(\) !== "false"/);
  assert.match(page, /if \(branches\.length === 1\) branches\[0\]\.selected = true/);
});

test("stock adjustment form selects and saves a reason on each item row", function () {
  const detailsPage = fs.readFileSync(path.join(root, "assets/js/stock-adjustment-details-page.js"), "utf8");
  const ownerDetailsPage = fs.readFileSync(path.join(root, "views/owner/inventory/stock-adjustment-details.html"), "utf8");
  const managerDetailsPage = fs.readFileSync(path.join(root, "views/manager/inventory-management/stock-adjustment-details.html"), "utf8");
  assert.match(detailsPage, /page\.dataset\.databaseConnected = "true"/);
  assert.match(page, /row\.querySelector\("\.item-reason"\)\.addEventListener\("change"/);
  assert.match(page, /reason: reason,[\s\S]*productId: product\.id/);
  assert.match(page, /saveStockAdjustment\(\{[\s\S]*storeIds:[\s\S]*items\s*\n\s*\}\)/);
  assert.doesNotMatch(page, /saveStockAdjustment\(\{\s*reason:/);
  assert.doesNotMatch(page, /defaultReasonSelect|applyDefaultReasonButton/);
  assert.match(adjustmentsListPage, /window\.location\.href = "stock-adjustment-details\.html\?id="/);
  assert.match(detailsPage, /<th>Previous Stock<\/th>[\s\S]*<th>Current Stock<\/th>[\s\S]*<th>Quantity Adjustment<\/th>[\s\S]*<th>Stock Value Change<\/th>[\s\S]*<th>Reason Details<\/th>/);
  assert.match(detailsPage, /const change = Number\(after\) - Number\(before\)/);
  assert.match(detailsPage, /function setSummaryValues\(value\)[\s\S]*data-stock-added[\s\S]*data-stock-removed[\s\S]*data-net-stock-change[\s\S]*data-net-stock-value-change/);
  assert.match(detailsPage, /function renderItemsPage\(emptyMessage\)[\s\S]*itemsBody\.innerHTML = visibleItems\.length/);
  assert.match(detailsPage, /itemsTotalLabel\.textContent = "of " \+ totalPages/);
  assert.match(detailsPage, /data-stock-calculation aria-label="Stock change calculation"/);
  assert.match(detailsPage, /<h3>How the totals are calculated<\/h3>/);
  const pageErrorIndex = detailsPage.indexOf("'<p class=\"count-page-error\" data-page-error");
  const detailsCardEndIndex = detailsPage.indexOf("'</section>',", pageErrorIndex);
  const calculationIndex = detailsPage.indexOf("'<div class=\"stock-change-calculation\" data-stock-calculation");
  assert.ok(pageErrorIndex < detailsCardEndIndex && detailsCardEndIndex < calculationIndex);
  assert.match(detailsPage, /min-width: 1200px !important/);
  assert.match(detailsPage, /stock-change-summary-table tbody th \{\s*background: #FFFFFF !important/);
  assert.match(detailsPage, /inventory-adjustment-pagination \.pager button[\s\S]*min-width: 88px !important/);
  const errorRenderer = detailsPage.match(/function renderError\(message\) \{([\s\S]*?)\n    \}/);
  assert.ok(errorRenderer);
  assert.match(errorRenderer[1], /data-page-error\]"\)\.textContent = message/);
  assert.doesNotMatch(errorRenderer[1], /itemsPagination\.setRows/);
  [ownerDetailsPage, managerDetailsPage].forEach(function (html) {
    assert.doesNotMatch(html, /table-pagination\.js/);
    assert.match(html, /stock-adjustment-details-page-8/);
  });
});

test("strict adjustment batch consumption stays within the selected variant", async function () {
  const statements = [];
  const connection = {
    execute: async function (sql, params) {
      statements.push({ sql, params });
      if (/^SELECT id, quantity_remaining/.test(sql.trim())) {
        return [[{
          id: 55,
          quantity_remaining: 10,
          unit_cost: 2,
          expiration_date: null,
          stock_condition: "sellable"
        }], []];
      }
      return [{ affectedRows: 1 }, []];
    }
  };

  await consumeInventoryBatches(connection, {
    productId: 7,
    storeId: 3,
    variantId: 33,
    strictVariant: true,
    batchId: 55,
    quantity: 4,
    sellableOnly: true
  });

  const select = statements.find(function (statement) {
    return /^SELECT id, quantity_remaining/.test(statement.sql.trim());
  });
  assert.match(select.sql, /variant_id = \?/);
  assert.deepEqual(select.params, [7, 3, 33, 55]);
  assert.deepEqual(statements[1].params, [4, 55, 4]);
});

test("expired adjustment can consume multiple batches in earliest-expiry order without a selected batch", async function () {
  const statements = [];
  const connection = {
    execute: async function (sql, params) {
      statements.push({ sql, params });
      if (/^SELECT id, quantity_remaining/.test(sql.trim())) {
        return [[
          { id: 61, quantity_remaining: 3, unit_cost: 2, expiration_date: "2026-12-10", stock_condition: "sellable" },
          { id: 62, quantity_remaining: 5, unit_cost: 2.5, expiration_date: "2026-12-20", stock_condition: "sellable" }
        ], []];
      }
      return [{ affectedRows: 1 }, []];
    }
  };

  const allocations = await consumeInventoryBatches(connection, {
    productId: 7,
    storeId: 3,
    variantId: 33,
    strictVariant: true,
    quantity: 5,
    sellableOnly: true
  });

  const select = statements.find(function (statement) {
    return /^SELECT id, quantity_remaining/.test(statement.sql.trim());
  });
  assert.deepEqual(select.params, [7, 3, 33]);
  assert.doesNotMatch(select.sql, /AND id = \?/);
  assert.deepEqual(allocations.map(function (allocation) {
    return [allocation.batchId, allocation.quantity, allocation.expirationDate];
  }), [
    [61, 3, "2026-12-10"],
    [62, 2, "2026-12-20"]
  ]);
});
