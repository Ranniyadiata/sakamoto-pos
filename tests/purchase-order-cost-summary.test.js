const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const {
  calculateReceiptCostBreakdown,
  calculateTotalOrderValue,
  summarizeSupplierResolutions
} = require("../backend/services/purchaseOrderService");

const root = path.join(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("purchase order detail API reports expected and actual received item costs", function () {
  const service = read("backend/services/purchaseOrderService.js");
  const start = service.indexOf("async function getPurchaseOrder(");
  const end = service.indexOf("\nasync function createPurchaseOrder(", start);
  const getPurchaseOrder = service.slice(start, end);

  assert.match(getPurchaseOrder, /await ensureInventoryBatches\(\)/);
  assert.match(getPurchaseOrder, /SUM\(batches\.quantity_received \* batches\.unit_cost\)/);
  assert.match(getPurchaseOrder, /batches\.source_type = 'supplier_purchase_order'/);
  assert.match(getPurchaseOrder, /GROUP BY batches\.product_id/);
  assert.match(getPurchaseOrder, /SUM\(CASE WHEN drafts\.stock_condition = 'missing' THEN drafts\.quantity \* drafts\.unit_cost ELSE 0 END\) AS missing_draft_cost/);
  assert.match(getPurchaseOrder, /drafts\.quantity \* COALESCE\(NULLIF\(drafts\.unit_cost, 0\), items\.purchase_cost, 0\) ELSE 0 END\) AS damaged_draft_cost/);
  assert.match(getPurchaseOrder, /drafts\.quantity \* COALESCE\(NULLIF\(drafts\.unit_cost, 0\), items\.purchase_cost, 0\) ELSE 0 END\) AS expired_draft_cost/);
  assert.match(getPurchaseOrder, /batches\.quantity_received \* COALESCE\(NULLIF\(batches\.unit_cost, 0\), \([\s\S]*?items\.purchase_order_id = \?[\s\S]*?items\.product_id = batches\.product_id[\s\S]*?\), 0\) ELSE 0 END\) AS actual_damaged_cost/);
  assert.doesNotMatch(getPurchaseOrder, /damagedCostRows|notes LIKE '%\\(damaged; excluded from sellable stock\\)%'/);
  assert.match(getPurchaseOrder, /damagedItemsCost/);
  assert.match(getPurchaseOrder, /AS actual_expired_cost/);
  assert.match(service, /function calculateReceiptCostBreakdown\(actualCostRows, itemRows, missingReportedCost, damagedDraftCost, expiredDraftCost\)/);
  assert.match(service, /const sellableQuantity = Math\.max\(0, receivedQuantity -[\s\S]*actualCost\.damagedQuantity \+ actualCost\.expiredQuantity[\s\S]*const actualUnitCost = actualCost && actualCost\.quantity > 0[\s\S]*Math\.round\(\(actualCost\.cost \/ actualCost\.quantity\) \* 100\) \/ 100[\s\S]*Number\(item\.purchase_cost \|\| 0\)[\s\S]*sellableQuantity \* actualUnitCost/);
  assert.match(getPurchaseOrder, /\[purchaseOrderId, purchaseOrderId, rows\[0\]\.order_number, rows\[0\]\.store_id\]/);
  assert.match(service, /sellableItemsCost: receiptCostBreakdown\.sellableItemsCost/);
  assert.match(service, /totalExceptionItemsCost: receiptCostBreakdown\.totalExceptionItemsCost/);
  assert.match(getPurchaseOrder, /expiredItemsCost/);
  assert.match(getPurchaseOrder, /stock_condition = 'missing'/);
  assert.match(getPurchaseOrder, /missingDraftCostByItemId\.get\(Number\(item\.id\)\)/);
  assert.match(getPurchaseOrder, /damaged_draft_quantity/);
  assert.match(getPurchaseOrder, /stock_condition = 'damaged'/);
  assert.match(getPurchaseOrder, /actual_damaged_quantity/);
  assert.match(getPurchaseOrder, /actual_expired_quantity/);
  assert.match(getPurchaseOrder, /expiredDraftQuantityByItemId\.get\(Number\(item\.id\)\)/);
  assert.match(getPurchaseOrder, /damagedDraftQuantityByItemId\.get\(Number\(item\.id\)\)/);
  assert.match(getPurchaseOrder, /FROM purchase_order_missing_reports/);
  assert.match(getPurchaseOrder, /missingReportsByItemId\.get\(Number\(item\.id\)\)/);
  assert.match(service, /damagedQuantity: Number\(row\.damaged_quantity \|\| 0\)/);
  assert.match(service, /missingReports: Array\.isArray\(row\.missing_reports\)/);
  assert.match(getPurchaseOrder, /actual_unit_cost:/);
  assert.match(service, /actualUnitCost: row\.actual_unit_cost/);
  assert.match(service, /actualReceivedAmount: row\.actual_received_amount/);
  assert.match(service, /finalAmount: Number\(row\.final_amount \|\| 0\)/);
  assert.match(getPurchaseOrder, /expectedReceivedCost/);
  assert.match(getPurchaseOrder, /actual_received_amount: actualCost && actualCost\.quantity > 0[\s\S]*actualCost\.cost \* Number\(item\.received_quantity \|\| 0\) \/ actualCost\.quantity/);
  assert.match(getPurchaseOrder, /final_amount: Math\.round\(\([\s\S]*item\.received_quantity \|\| 0\)[\s\S]*item\.missing_actual_cost[\s\S]*item\.missing_quantity \|\| 0\)[\s\S]*\* 100\) \/ 100/);
  assert.match(getPurchaseOrder, /const finalOrderCost = purchaseOrder\.items\.reduce\([\s\S]*item\.finalAmount[\s\S]*purchaseOrder\.additionalCosts\.reduce\([\s\S]*cost\.amount/);
  assert.match(getPurchaseOrder, /finalOrderCost: Math\.round\(finalOrderCost \* 100\) \/ 100/);
  assert.match(getPurchaseOrder, /missing_actual_cost/);
  assert.match(getPurchaseOrder, /missing_quantity[\s\S]*purchase_cost/);
  assert.match(getPurchaseOrder, /missingReportedCost/);
  assert.match(getPurchaseOrder, /actualReceivedCost/);
  assert.match(getPurchaseOrder, /actualReceivedCost - expectedReceivedCost/);
  assert.match(getPurchaseOrder, /purchaseOrder\.receiptCostSummary =/);
  assert.match(getPurchaseOrder, /await ensureSupplierReturnClaimTables\(\)/);
  assert.match(getPurchaseOrder, /SELECT id, issue_type, status, product_id, item_name, quantity, refund_amount, stock_unit,[\s\S]*replacement_applied_quantity, response_completed_at[\s\S]*FROM supplier_return_claims[\s\S]*purchase_reference = \?[\s\S]*supplier_name = \?[\s\S]*store_id = \?[\s\S]*source_type IN \('purchase_order_batch', 'purchase_order_missing'\)/);
  assert.match(getPurchaseOrder, /totalOrderValue: calculateTotalOrderValue\(finalOrderCost, supplierResolutions\.totalRefundAmount\)/);
  assert.match(service, /if \(claim\.status === "refunded" && completed &&[\s\S]*claim\.refund_amount !== null && claim\.refund_amount !== undefined\)/);
  assert.match(service, /const amount = Number\(claim\.refund_amount \|\| 0\)/);
  assert.match(service, /const quantity = Number\(claim\.replacement_applied_quantity \|\| 0\)/);
  assert.match(service, /if \(!Number\.isFinite\(quantity\) \|\| quantity <= 0\) return/);
  assert.match(service, /if \(seenClaimIds\.has\(claimId\)\) return/);
  assert.match(getPurchaseOrder, /SUM\(replacement_quantity\) AS replacement_quantity[\s\S]*SUM\(replacement_quantity \* COALESCE\(replacement_unit_cost, unit_cost\)\) AS replacement_value[\s\S]*status = 'replaced'[\s\S]*response_completed_at IS NOT NULL[\s\S]*GROUP BY issue_type, stock_unit/);
  assert.match(getPurchaseOrder, /replacementItems: replacementItemsByIssue/);
  assert.match(getPurchaseOrder, /damagedRefundAmount/);
  assert.match(getPurchaseOrder, /missingRefundAmount/);
  assert.match(getPurchaseOrder, /expiredRefundAmount/);
  assert.match(getPurchaseOrder, /nearExpiredRefundAmount/);
});

test("receiving cost breakdown uses actual unit cost times received quantity", function () {
  const scenarios = [
    {
      name: "fully received item",
      rows: [{ product_id: 1, actual_received_quantity: 10, actual_received_cost: 100 }],
      items: [{ product_id: 1, received_quantity: 10, purchase_cost: 8 }],
      missing: 0,
      expected: { actualReceivedCost: 100, sellableItemsCost: 100, damagedItemsCost: 0, expiredItemsCost: 0, missingReportedCost: 0, totalExceptionItemsCost: 0 }
    },
    {
      name: "missing",
      rows: [],
      items: [],
      missing: 20,
      expected: { actualReceivedCost: 0, sellableItemsCost: 0, damagedItemsCost: 0, expiredItemsCost: 0, missingReportedCost: 20, totalExceptionItemsCost: 20 }
    },
    {
      name: "damaged",
      rows: [{ product_id: 2, actual_received_quantity: 1, actual_received_cost: 30, actual_damaged_cost: 30, actual_damaged_quantity: 1 }],
      items: [{ product_id: 2, received_quantity: 1, purchase_cost: 10 }],
      missing: 0,
      expected: { actualReceivedCost: 30, sellableItemsCost: 0, damagedItemsCost: 30, expiredItemsCost: 0, missingReportedCost: 0, totalExceptionItemsCost: 30 }
    },
    {
      name: "expired",
      rows: [{ product_id: 3, actual_received_quantity: 1, actual_received_cost: 40, actual_expired_cost: 40, actual_expired_quantity: 1 }],
      items: [{ product_id: 3, received_quantity: 1, purchase_cost: 10 }],
      missing: 0,
      expected: { actualReceivedCost: 40, sellableItemsCost: 0, damagedItemsCost: 0, expiredItemsCost: 40, missingReportedCost: 0, totalExceptionItemsCost: 40 }
    },
    {
      name: "combined conditions",
      rows: [
        { product_id: 4, actual_received_quantity: 1, actual_received_cost: 100 },
        { product_id: 5, actual_received_quantity: 1, actual_received_cost: 25, actual_damaged_cost: 25, actual_damaged_quantity: 1 },
        { product_id: 6, actual_received_quantity: 1, actual_received_cost: 15, actual_expired_cost: 15, actual_expired_quantity: 1 }
      ],
      items: [
        { product_id: 4, received_quantity: 1, purchase_cost: 10 },
        { product_id: 5, received_quantity: 1, purchase_cost: 10 },
        { product_id: 6, received_quantity: 1, purchase_cost: 10 }
      ],
      missing: 20,
      expected: { actualReceivedCost: 140, sellableItemsCost: 100, damagedItemsCost: 25, expiredItemsCost: 15, missingReportedCost: 20, totalExceptionItemsCost: 60 }
    },
    {
      name: "PO 37 accepted sellable quantities",
      rows: [
        { product_id: 41, actual_received_quantity: 30, actual_received_cost: 690, actual_damaged_cost: 230, actual_damaged_quantity: 10, actual_expired_cost: 230, actual_expired_quantity: 10 },
        { product_id: 44, actual_received_quantity: 50, actual_received_cost: 400 },
        { product_id: 43, actual_received_quantity: 50, actual_received_cost: 2500 }
      ],
      items: [
        { product_id: 41, received_quantity: 30, purchase_cost: 23 },
        { product_id: 44, received_quantity: 50, purchase_cost: 8 },
        { product_id: 43, received_quantity: 50, purchase_cost: 30 }
      ],
      missing: 0,
      expected: { actualReceivedCost: 3590, sellableItemsCost: 3130, damagedItemsCost: 230, expiredItemsCost: 230, missingReportedCost: 0, totalExceptionItemsCost: 460 }
    },
    {
      name: "PO 36 excludes KERATIN damaged and expired items from sellable value",
      rows: [
        { product_id: 38, actual_received_quantity: 50, actual_received_cost: 1000 },
        { product_id: 95, actual_received_quantity: 50, actual_received_cost: 500, actual_damaged_cost: 100, actual_damaged_quantity: 10, actual_expired_cost: 100, actual_expired_quantity: 10 },
        { product_id: 43, actual_received_quantity: 50, actual_received_cost: 1500 },
        { product_id: 44, actual_received_quantity: 50, actual_received_cost: 400 },
        { product_id: 41, actual_received_quantity: 50, actual_received_cost: 1150 }
      ],
      items: [
        { product_id: 38, received_quantity: 50, purchase_cost: 15 },
        { product_id: 95, received_quantity: 50, purchase_cost: 6 },
        { product_id: 43, received_quantity: 50, purchase_cost: 30 },
        { product_id: 44, received_quantity: 50, purchase_cost: 8 },
        { product_id: 41, received_quantity: 50, purchase_cost: 23 }
      ],
      missing: 0,
      expected: { actualReceivedCost: 4550, sellableItemsCost: 4350, damagedItemsCost: 100, expiredItemsCost: 100, missingReportedCost: 0, totalExceptionItemsCost: 200 }
    }
  ];

  for (const scenario of scenarios) {
    const breakdown = calculateReceiptCostBreakdown(scenario.rows, scenario.items, scenario.missing, 0, 0);
    assert.deepEqual({
      actualReceivedCost: breakdown.actualReceivedCost,
      sellableItemsCost: breakdown.sellableItemsCost,
      damagedItemsCost: breakdown.damagedItemsCost,
      expiredItemsCost: breakdown.expiredItemsCost,
      missingReportedCost: breakdown.missingReportedCost,
      totalExceptionItemsCost: breakdown.totalExceptionItemsCost
    }, scenario.expected, scenario.name);
  }
});

test("supplier resolutions deduct confirmed refund or credit amounts once", function () {
  const claims = [
    { id: 1, issue_type: "missing", status: "refunded", product_id: 1, item_name: "Cotton Rolls", quantity: 5, refund_amount: 100, response_completed_at: "2026-11-02" },
    { id: 2, issue_type: "damaged", status: "refunded", product_id: 2, item_name: "Rebisco", quantity: 5, refund_amount: 40, response_completed_at: "2026-11-02" },
    { id: 3, issue_type: "expired", status: "replaced", product_id: 3, item_name: "Keratin", replacement_applied_quantity: 5, stock_unit: "pcs", response_completed_at: "2026-11-02" },
    { id: 12, issue_type: "damaged", status: "replaced", product_id: 4, item_name: "Shampoo", replacement_applied_quantity: 2, stock_unit: "pcs", response_completed_at: "2026-11-02" },
    { id: 13, issue_type: "damaged", status: "replaced", product_id: 2, item_name: "Rebisco", replacement_applied_quantity: 3, stock_unit: "pcs", response_completed_at: "2026-11-02" },
    { id: 4, issue_type: "damaged", status: "pending", refund_amount: null, response_completed_at: null },
    { id: 5, issue_type: "missing", status: "rejected", response_completed_at: "2026-11-02" },
    { id: 6, issue_type: "expired", status: "refunded", product_id: 3, item_name: "Keratin", quantity: 2, refund_amount: 70, response_completed_at: null },
    { id: 7, issue_type: "missing", status: "returned", response_completed_at: null },
    { id: 8, issue_type: "expired", status: "returned", response_completed_at: null },
    { id: 9, issue_type: "near_expired", status: "refunded", product_id: 3, item_name: "Keratin", quantity: 1, refund_amount: 15, response_completed_at: "2026-11-02" },
    { id: 10, issue_type: "damaged", status: "replaced", replacement_applied_quantity: 3, stock_unit: "pcs", response_completed_at: null },
    { id: 11, issue_type: "expired", status: "replaced", replacement_applied_quantity: 0, stock_unit: "pcs", response_completed_at: "2026-11-02" },
    { id: 1, issue_type: "missing", status: "refunded", product_id: 1, item_name: "Cotton Rolls", quantity: 5, refund_amount: 100, response_completed_at: "2026-11-02" }
  ];

  const summary = summarizeSupplierResolutions(claims);
  assert.equal(summary.totalRefundAmount, 155);
  assert.equal(calculateTotalOrderValue(500, summary.totalRefundAmount), 345);
  assert.equal(calculateTotalOrderValue(500, summarizeSupplierResolutions(claims).totalRefundAmount), 345);
  assert.equal(summary.byIssue.missing.refundedAmount, 100);
  assert.equal(summary.byIssue.damaged.refundedAmount, 40);
  assert.deepEqual(summary.byIssue.damaged.replacementQuantitiesByUnit, { pcs: 5 });
  assert.deepEqual(summary.byIssue.expired.replacementQuantitiesByUnit, { pcs: 5 });
  assert.equal(summary.byIssue.expired.refundedAmount, 0);
  assert.deepEqual(summary.byIssue.damaged.refundedItems, [
    { productId: 2, itemName: "Rebisco", quantity: 5, amount: 40, unit: "pcs" }
  ]);
  assert.deepEqual(summary.byIssue.damaged.replacementItems, [
    { productId: 4, itemName: "Shampoo", quantity: 2, amount: 0, unit: "pcs" },
    { productId: 2, itemName: "Rebisco", quantity: 3, amount: 0, unit: "pcs" }
  ]);
});

test("owner and manager PO details show the original total, received costs, and variance summary", function () {
  const pages = [
    read("views/owner/inventory/purchase-order-details.html"),
    read("views/manager/inventory-management/purchase-order-details.html")
  ];

  for (const page of pages) {
    assert.match(page, /\.details-page \{[^}]*width: 100%;[^}]*max-width: 100%;[^}]*min-width: 0;/);
    assert.match(page, /\.details-table-wrap \{[^}]*overflow-x: auto;/);
    assert.match(page, /\.details-table-wrap \{[^}]*min-width: 0;[^}]*overflow-x: auto;/);
    assert.match(page, /\.details-table-wrap \{[^}]*width: calc\(100% \+ 48px\);/);
    assert.match(page, /\.details-table-wrap \{[^}]*max-width: none;/);
    assert.match(page, /\.details-table-wrap \{[^}]*width: calc\(100% \+ 32px\) !important;/);
    assert.doesNotMatch(page, /\.owner-page \.details-section \{[^}]*overflow-x: auto !important;/);
    assert.doesNotMatch(page, /\.manager-page \.details-section \{[^}]*overflow-x: auto !important;/);
    assert.match(page, /\.details-table th \{[^}]*white-space: nowrap;/);
    assert.match(page, /\.details-items-table-wrap \{\s*max-height: 70vh;\s*overflow: auto;/);
    assert.match(page, /\.details-items-table thead th \{\s*position: sticky;\s*top: 0;/);
    assert.match(page, /\.receive-overlay \{\s*position: fixed;\s*inset: 0;\s*z-index: 20000;/);
    assert.match(page, /\.details-items-table \{\s*min-width: 1400px;/);
    assert.match(page, /\.details-items-table th:not\(:first-child\),\s*\.details-items-table td:not\(:first-child\) \{\s*white-space: nowrap;/);
    assert.match(page, /\.details-items-table th:first-child,[\s\S]*?min-width: 220px;/);
    assert.match(page, /\.details-items-table th:nth-child\(n\+2\):nth-child\(-n\+7\),[\s\S]*?text-align: center;/);
    assert.equal((page.match(/<div class="details-table-wrap/g) || []).length, 2);
    assert.match(page, /<div class="details-table-wrap details-items-table-wrap">/);
    assert.match(page, /<table class="details-table details-items-table">/);
    assert.match(page, /<section class="details-section details-items-section" aria-label="Purchase order items">/);
    assert.doesNotMatch(page, /<h2>Items<\/h2>/);
    assert.match(page, /<section class="po-cost-summary" aria-label="Purchase order cost summary">/);
    assert.match(page, /<div class="po-cost-summary-heading"><span>Summary<\/span><span>Value<\/span><\/div>/);
    assert.match(page, /page\.innerHTML = '<section class="details-page" data-details-page>[\s\S]*?<\/section><section class="po-cost-calculation" data-po-calculation aria-label="Purchase order summary calculation" hidden><\/section>';/);
    assert.match(page, /calculation\.innerHTML = renderPurchaseOrderCalculation\(order, receivedQuantity\);/);
    assert.match(page, /function renderPurchaseOrderCalculation\(order, receivedQuantity\)/);
    assert.match(page, /\.po-cost-calculation\s*\{[^}]*margin:\s*16px 0 20px;[^}]*border:\s*1px solid #f5d6a5;[^}]*background:\s*#fff8eb;[^}]*color:\s*#694b1c;/s);
    assert.match(page, /\.po-cost-calculation h3 \{[^}]*color:\s*#50370f;/);
    assert.match(page, /\.po-cost-calculation strong \{[^}]*color:\s*#50370f;/);
    assert.match(page, /\.po-cost-summary-heading \{[^}]*font-size: 0\.9rem;[^}]*font-weight: 700;/);
    assert.match(page, /\.po-cost-summary-row dt \{[^}]*font-size: 0\.9rem;[^}]*font-weight: 400;/);
    assert.match(page, /\.po-cost-summary-row dd \{[^}]*font-size: 0\.9rem;[^}]*font-weight: 400;/);
    assert.match(page, /<dl class="po-cost-summary-rows">/);
    const summaryRows = page.match(/<div class="po-cost-summary-row(?: [^"]+)?"><dt>.*?<\/dt><dd>.*?<\/dd><\/div>/g) || [];
    assert.deepEqual(summaryRows.map(function (row) {
      return row.match(/<dt>(.*?)<\/dt>/)[1].replace(
        /\$\{formatSupplierResolution\(order\.receiptCostSummary\.supplierResolutions\.(missing|damaged|expired)\)\}/,
        ""
      );
    }), [
      "Initial Order Cost",
      "Final Order Cost",
      "Salable Items Value",
      "Missing Items Value",
      "Damaged Items Value",
      "Expired Items Value",
      "Total Exception Items Value",
      "Total Physical Items Received",
      "Total Order Value"
    ]);
    assert.match(page, /<div class="po-cost-summary-row"><dt>Initial Order Cost<\/dt><dd>\$\{formatSummaryPeso\(order\.totalAmount\)\}<\/dd><\/div>/);
    assert.match(page, /receiptCostSummary\.sellableItemsCost/);
    assert.match(page, /receiptCostSummary\.missingReportedCost/);
    assert.match(page, /receiptCostSummary\.damagedItemsCost/);
    assert.match(page, /receiptCostSummary\.expiredItemsCost/);
    assert.match(page, /receiptCostSummary\.totalExceptionItemsCost/);
    assert.match(page, /const receivedQuantity = \(order\.items \|\| \[\]\)\.reduce\(function \(sum, item\) \{\s*return sum \+ Number\(item\.receivedQuantity \|\| 0\);/);
    assert.match(page, /<dt>Total Physical Items Received<\/dt><dd>\$\{receivedQuantity\.toLocaleString\("en-PH"\)\} units<\/dd>/);
    assert.match(page, /Missing Items Value\$\{formatSupplierResolution\(order\.receiptCostSummary\.supplierResolutions\.missing\)\}/);
    assert.match(page, /Damaged Items Value\$\{formatSupplierResolution\(order\.receiptCostSummary\.supplierResolutions\.damaged\)\}/);
    assert.match(page, /Expired Items Value\$\{formatSupplierResolution\(order\.receiptCostSummary\.supplierResolutions\.expired\)\}/);
    assert.match(page, /function formatSupplierResolution\(resolution\)/);
    assert.match(page, /"Refunded: " \+ formatResolutionPeso\(resolution\.refundedAmount\)/);
    assert.match(page, /"Replaced: " \+ formattedQuantity \+ " " \+ entry\[0\]/);
    assert.match(page, /formatSupplierResolutionPopover\("Refunded", refundedItems, true\)/);
    assert.match(page, /formatSupplierResolutionPopover\("Replaced", replacementItems, false\)/);
    assert.match(page, /includeRefundAmount \? "Refunded: " : "Replaced: "/);
    assert.match(page, /escapeHtml\(item\.itemName\)/);
    assert.match(page, /quantity \+ unit \+ amount/);
    assert.match(page, /data-resolution-toggle aria-expanded="false"/);
    assert.match(page, /function handleSupplierResolutionClick\(event\)/);
    assert.match(page, /function closeSupplierResolutionPopovers\(\)/);
    assert.match(page, /\.po-cost-summary-resolution-popover \{[^}]*position: fixed;[^}]*z-index: 12000;/);
    assert.match(page, /\.po-cost-summary-resolution-trigger \{[^}]*white-space: nowrap;/);
    assert.doesNotMatch(page, /Refund\/Credit Issued|Credit Applied|statuses\.push\("Pending"\)|statuses\.push\("Rejected"\)/);
    assert.match(page, /\.po-cost-summary-resolution \{[^}]*white-space: nowrap;/);
    assert.match(page, /class="po-cost-summary-row grand-total-row"><dt>Total Order Value<\/dt><dd>\$\{formatSummaryPeso\(order\.receiptCostSummary\.totalOrderValue\)\}<\/dd><\/div>/);
    assert.match(page, /function formatSummaryPeso\(value\) \{\s*return "₱ " \+ Number\(value \|\| 0\)\.toLocaleString\("en-PH", \{/);
    assert.match(page, /\.po-cost-summary-row\.exception-total-row \{/);
    assert.match(page, /\.po-cost-summary-row\.grand-total-row \{/);
    assert.doesNotMatch(page, /Final Cost Status/);
    assert.doesNotMatch(page, /po-cost-summary-table|<table class="keep-table">/);
    assert.match(page, /<th>PO Unit Cost<\/th>/);
    assert.match(page, /<th>Actual Unit Cost<\/th>/);
    assert.match(page, /<th>Amount<\/th>\s*<th>Final Amount<\/th>/);
    assert.match(page, /<td>\$\{formatPeso\(item\.finalAmount\)\}<\/td>/);
    assert.match(page, /<th>Received Qty<\/th>/);
    assert.match(page, /<td>\$\{Number\(item\.receivedQuantity \|\| 0\)\}<\/td>/);
    assert.match(page, /<th>Received Qty<\/th>\s*<th>Salable Stock Qty<\/th>/);
    assert.match(page, /Math\.max\(0, Number\(item\.receivedQuantity \|\| 0\) - Number\(item\.damagedQuantity \|\| 0\) - Number\(item\.expiredQuantity \|\| 0\)\)/);
    assert.match(page, /<td colspan="11">No items recorded\.<\/td>/);
    assert.match(page, /<th>Ordered Qty<\/th>/);
    assert.match(page, /<th>Damaged received<\/th>/);
    assert.match(page, /<th>Expired received<\/th>/);
    assert.match(page, /item\.damagedQuantity/);
    assert.match(page, /item\.expiredQuantity/);
    assert.match(page, /<td>\$\{Number\(item\.missingQuantity \|\| 0\)\}<\/td>/);
    assert.doesNotMatch(page, /missing-report-records|renderMissingReports|Records \(/);
    assert.match(page, /item\.actualUnitCost/);
    assert.doesNotMatch(page, /data-more-item="csv"|Save as CSV|exportPurchaseOrderCsv|function csvRow/);
  }
});

test("PO summary calculation uses the current order values and explains empty receiving data", function () {
  const pages = [
    read("views/owner/inventory/purchase-order-details.html"),
    read("views/manager/inventory-management/purchase-order-details.html")
  ];
  const escapeHtml = function (value) {
    return String(value || "").replace(/[&<>"']/g, function (character) {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      }[character];
    });
  };
  const formatSummaryPeso = function (value) {
    return "₱ " + Number(value || 0).toFixed(2);
  };

  for (const page of pages) {
    const helperStart = page.indexOf("function renderPurchaseOrderCalculation(");
    const helperEnd = page.indexOf("\n      function formatSummaryPeso(", helperStart);
    assert.ok(helperStart >= 0);
    assert.ok(helperEnd > helperStart);
    const renderCalculation = new Function(
      "formatSummaryPeso",
      "escapeHtml",
      page.slice(helperStart, helperEnd) + "; return renderPurchaseOrderCalculation;"
    )(formatSummaryPeso, escapeHtml);
    const markup = renderCalculation({
      totalAmount: 38,
      items: [
        {
          itemName: "Item <A>",
          quantity: 2,
          purchaseCost: 10,
          amount: 20,
          receivedQuantity: 1,
          actualReceivedAmount: 12,
          actualUnitCost: 12,
          missingAmount: 10,
          finalAmount: 22,
          damagedQuantity: 0,
          expiredQuantity: 0
        },
        {
          itemName: "Item B",
          quantity: 3,
          purchaseCost: 5,
          amount: 15,
          receivedQuantity: 2,
          actualReceivedAmount: null,
          actualUnitCost: null,
          missingAmount: 0,
          finalAmount: 10,
          damagedQuantity: 0,
          expiredQuantity: 0
        }
      ],
      additionalCosts: [{ label: "Delivery", amount: 3 }],
      receiptCostSummary: {
        finalOrderCost: 35,
        totalOrderValue: 30,
        sellableItemsCost: 22,
        missingReportedCost: 10,
        damagedItemsCost: 0,
        expiredItemsCost: 0,
        totalExceptionItemsCost: 10
      }
    }, 3);

    assert.match(markup, /Item costs ₱ 35\.00 \+ additional costs ₱ 3\.00 = ₱ 38\.00/);
    assert.match(markup, /2 × ₱ 10\.00 = ₱ 20\.00/);
    assert.match(markup, /Item &lt;A&gt;: actual received cost ₱ 12\.00 \+ recorded missing cost ₱ 10\.00; final item amount ₱ 22\.00/);
    assert.match(markup, /2 received × PO unit cost ₱ 5\.00 = ₱ 10\.00/);
    assert.match(markup, /Final item amounts ₱ 32\.00 \+ additional costs ₱ 3\.00 = ₱ 35\.00/);
    assert.match(markup, /<strong>Salable Items Value:<\/strong> ₱ 22\.00 from salable quantities × actual unit costs/);
    assert.match(markup, /Recorded missing costs ₱ 10\.00 \+ saved draft missing costs ₱ 0\.00 = ₱ 10\.00/);
    assert.match(markup, /₱ 35\.00 final order cost − ₱ 5\.00 completed supplier refunds or credits = ₱ 30\.00/);

    const emptyMarkup = renderCalculation({
      totalAmount: 0,
      items: [],
      additionalCosts: [],
      receiptCostSummary: {}
    }, 0);
    assert.match(emptyMarkup, /Item costs ₱ 0\.00 \+ additional costs ₱ 0\.00 = ₱ 0\.00/);
    assert.match(emptyMarkup, /There are no received items to include in the salable value calculation yet\./);
    assert.match(emptyMarkup, /0 units, including damaged and expired items/);
    assert.ok(
      emptyMarkup.indexOf("Total Order Value:") <
      emptyMarkup.indexOf("There are no received items to include in the salable value calculation yet.")
    );
  }
});

test("purchase order PDFs paginate all item and additional cost rows", function () {
  const service = read("backend/services/purchaseOrderService.js");
  const routes = read("backend/api/shared/inventoryManagementApi.js");
  const api = read("assets/js/api.js");
  const start = service.indexOf("function purchaseOrderPdfContent(order, options)");
  const end = service.indexOf("\nfunction purchaseOrderItemName(", start);
  const pdfContent = service.slice(start, end);

  assert.match(pdfContent, /const pages = \[\[\]\]/);
  assert.match(pdfContent, /rightText\(commands, "ORDERED QTY", columns\.quantity, y, 8, "F2"\)/);
  assert.match(pdfContent, /function ensureSpace\(height, title, includeItemHeader\)/);
  assert.match(pdfContent, /startContinuationPage\(title, includeItemHeader\)/);
  assert.match(pdfContent, /ensureSpace\(rowHeight, "Items \(continued\)", true\)/);
  assert.match(pdfContent, /Number\(item\.missingQuantity \|\| 0\)/);
  assert.match(pdfContent, /Number\(item\.damagedQuantity \|\| 0\)/);
  assert.match(pdfContent, /Number\(item\.expiredQuantity \|\| 0\)/);
  assert.match(pdfContent, /item\.actualUnitCost/);
  assert.match(pdfContent, /"Missing Items Value", receiptCostSummary\.missingReportedCost/);
  assert.match(pdfContent, /"Damaged Items Value", receiptCostSummary\.damagedItemsCost/);
  assert.match(pdfContent, /"Expired Items Value", receiptCostSummary\.expiredItemsCost/);
  assert.match(pdfContent, /"Missing Items Value \(Refund \/ Credit\)", receiptCostSummary\.missingRefundAmount/);
  assert.match(pdfContent, /"Damaged Items Value \(Refund \/ Credit\)", receiptCostSummary\.damagedRefundAmount/);
  assert.match(pdfContent, /"Expired Items Value \(Refund \/ Credit\)", receiptCostSummary\.expiredRefundAmount/);
  assert.match(pdfContent, /"Near-Expired Items Value \(Refund \/ Credit\)", receiptCostSummary\.nearExpiredRefundAmount/);
  assert.match(pdfContent, /"Final Order Cost", receiptCostSummary\.finalOrderCost/);
  assert.match(pdfContent, /"Sellable Items Value", receiptCostSummary\.sellableItemsCost/);
  assert.match(pdfContent, /text\(commands, "RESULT", amountValueX, rowY, 9, "F2"\)/);
  assert.match(pdfContent, /text\(commands, "AMOUNT", amountValueX, rowY, 9, "F2"\)/);
  assert.match(pdfContent, /"Total Exception Items Value", receiptCostSummary\.totalExceptionItemsCost/);
  assert.match(pdfContent, /function purchaseOrderPdfContent\(order, options\) \{\s*const supplierCopy = Boolean\(options && options\.supplierCopy\);/);
  assert.match(pdfContent, /if \(supplierCopy\) \{[\s\S]*?"TOTAL COST"[\s\S]*?moneyText\(commands, order\.totalAmount, amountValueX/);
  assert.match(pdfContent, /\} else \{\s*rowY -= 8;\s*const summaryContinued/);
  assert.match(pdfContent, /"Missing Items Value", receiptCostSummary\.missingReportedCost/);
  assert.match(pdfContent, /wrapPdfText\(note, 132\)/);
  assert.match(service, /minimalPdf\(content, supplierCopy\s*\?\s*\{ width: 612, height: 792 \}\s*:\s*\{ width: 792, height: 612 \}\)/);
  assert.match(service, /async function downloadSupplierPurchaseOrderPdf\(id, user\)[\s\S]*?assertPurchaseOrderHasSupplierPrices\(purchaseOrder\)[\s\S]*?purchaseOrderPdfAttachment\(purchaseOrder, \{ supplierCopy: true \}\)/);
  assert.match(routes, /router\.get\("\/purchase-orders\/:id\/supplier-pdf"[\s\S]*?downloadSupplierPurchaseOrderPdf\(req\.params\.id, req\.user \|\| null\)/);
  assert.match(api, /downloadSupplierPurchaseOrderPdf\(id\) \{\s*return download\(roleBase \+ "\/inventory\/purchase-orders\/" \+ encodeURIComponent\(id\) \+ "\/supplier-pdf"\);/);
  assert.match(service, /function wrapPdfText\(value, maxLength\)/);
  assert.match(pdfContent, /const amountValueX = supplierCopy \? 465 : 690/);
  assert.match(pdfContent, /const columns = supplierCopy\s*\?\s*\{ quantity: 330, purchaseCost: 430, actualCost: 480, amount: page\.right \}\s*:\s*\{\s*quantity: 255,\s*received: 350,\s*missing: 410,\s*damaged: 465,\s*expired: 520,\s*purchaseCost: 590,\s*actualCost: 670,/);
  assert.match(pdfContent, /rightText\(commands, "AMOUNT", columns\.amount, y, 8, "F2"\)/);
  assert.match(pdfContent, /centerText\(commands, "PHP " \+ formatPdfMoney\(purchaseOrderItemPurchaseCost\(item\)\), itemColumnCenter\(columns\.purchaseCost, "PO UNIT COST"\), rowY, 9, "F1"\)/);
  assert.match(pdfContent, /centerText\(commands, String\(purchaseOrderItemQuantity\(item\)\), itemColumnCenter\(columns\.quantity, "ORDERED QTY"\), rowY, 9, "F1"\)/);
  assert.match(pdfContent, /centerText\(commands, String\(Number\(item\.receivedQuantity \|\| 0\)\), itemColumnCenter\(columns\.received, "RECEIVED QTY"\), rowY, 9, "F1"\)/);
  assert.match(pdfContent, /centerText\(commands, String\(Number\(item\.missingQuantity \|\| 0\)\), itemColumnCenter\(columns\.missing, "MISSING"\), rowY, 9, "F1"\)/);
  assert.match(pdfContent, /centerText\(commands, String\(Number\(item\.damagedQuantity \|\| 0\)\), itemColumnCenter\(columns\.damaged, "DAMAGED"\), rowY, 9, "F1"\)/);
  assert.match(pdfContent, /centerText\(commands, String\(Number\(item\.expiredQuantity \|\| 0\)\), itemColumnCenter\(columns\.expired, "EXPIRED"\), rowY, 9, "F1"\)/);
  assert.match(pdfContent, /centerText\(commands, "PHP " \+ formatPdfMoney\(purchaseOrderItemPurchaseCost\(item\)\), itemColumnCenter\(columns\.purchaseCost, "PO UNIT COST"\), rowY, 9, "F1"\)/);
  assert.match(pdfContent, /centerText\(commands, "PHP " \+ formatPdfMoney\(item\.actualUnitCost\), itemColumnCenter\(columns\.actualCost, "ACTUAL UNIT COST"\), rowY, 9, "F1"\)/);
  assert.match(service, /function centerText\(commands, value, centerX, y, size, font\)/);
  assert.match(pdfContent, /if \(!supplierCopy\) rightText\(commands, "ACTUAL UNIT COST", columns\.actualCost, y, 8, "F2"\)/);
  assert.match(pdfContent, /if \(!supplierCopy\) \{\s*rightText\(commands, "RECEIVED QTY", columns\.received, y, 8, "F2"\);\s*rightText\(commands, "MISSING", columns\.missing, y, 8, "F2"\);\s*rightText\(commands, "DAMAGED", columns\.damaged, y, 8, "F2"\);\s*rightText\(commands, "EXPIRED", columns\.expired, y, 8, "F2"\);/);
  assert.match(pdfContent, /if \(!supplierCopy\) \{\s*centerText\(commands, String\(Number\(item\.receivedQuantity \|\| 0\)\), itemColumnCenter\(columns\.received, "RECEIVED QTY"\), rowY, 9, "F1"\);\s*centerText\(commands, String\(Number\(item\.missingQuantity \|\| 0\)\), itemColumnCenter\(columns\.missing, "MISSING"\), rowY, 9, "F1"\);\s*centerText\(commands, String\(Number\(item\.damagedQuantity \|\| 0\)\), itemColumnCenter\(columns\.damaged, "DAMAGED"\), rowY, 9, "F1"\);\s*centerText\(commands, String\(Number\(item\.expiredQuantity \|\| 0\)\), itemColumnCenter\(columns\.expired, "EXPIRED"\), rowY, 9, "F1"\);/);
  assert.match(pdfContent, /itemHeaderY: 535,[\s\S]*?itemRowY: 507,[\s\S]*?continuationHeaderY: 715/);
  assert.match(pdfContent, /if \(!supplierCopy\) \{\s*if \(item\.actualUnitCost === null \|\| item\.actualUnitCost === undefined\)/);
  assert.match(pdfContent, /centerText\(commands, "PHP " \+ formatPdfMoney\(item\.actualUnitCost\), itemColumnCenter\(columns\.actualCost, "ACTUAL UNIT COST"\), rowY, 9, "F1"\)/);
  assert.match(pdfContent, /moneyText\(commands, purchaseOrderItemAmount\(item\), amountValueX, rowY, 9, "F1"\)/);
  assert.match(pdfContent, /moneyText\(commands, purchaseOrderCostAmount\(cost\), amountValueX, rowY, 9, "F1"\)/);
  assert.match(pdfContent, /summaryMoneyRow\(commands, entry\[0\], Number\(entry\[1\] \|\| 0\), 42, amountValueX, rowY\)/);
  assert.match(pdfContent, /text\(\s*commands,\s*\(variance > 0 \? "\+" : variance < 0 \? "-" : ""\) \+ "PHP " \+ formatPdfMoney\(Math\.abs\(variance\)\),\s*amountValueX,/);
  assert.match(service, /function moneyText\(commands, value, valueX, y, size, font\) \{\s*text\(commands, "PHP " \+ formatPdfMoney\(value\), valueX, y, size, font\);/);
  assert.match(service, /function rightMoneyText\(commands, value, rightX, y, size, font\) \{\s*rightText\(commands, "PHP " \+ formatPdfMoney\(value\), rightX, y, size, font\);/);
  assert.doesNotMatch(service, /function pesoSymbol\(/);
  assert.match(pdfContent, /return pages\.map/);
  assert.match(service, /const pages = Array\.isArray\(pageContent\) \? pageContent : \[pageContent\]/);
  assert.match(service, /\/Count " \+ pages\.length/);
  assert.match(api, /async function download\(path, options\)[\s\S]*?cache: "no-store"/);
});

test("send supplier modal downloads the same supplier PDF as its email attachment", function () {
  for (const page of [
    read("views/owner/inventory/purchase-order-details.html"),
    read("views/manager/inventory-management/purchase-order-details.html")
  ]) {
    assert.match(page, /data-download-pdf[\s\S]*?downloadSupplierPurchaseOrderPdf\(order\.id \|\| orderId\)/);
    assert.match(page, /if \(action === "pdf"\) \{\s*await window\.SakamotoApi\.downloadPurchaseOrderPdf\(order\.id \|\| orderId\)/);
  }
});
