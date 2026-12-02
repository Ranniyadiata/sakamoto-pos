# Inventory Count Details

## Page Information

- Document ID: manager-inventory-inventory-count-details
- Page Name: Inventory Count Details
- User Role: Manager
- Module: inventory
- Permission Group: inventory
- Source HTML: `views/manager/inventory-management/inventory-count-details.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Fully Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `inventory` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
This page is an associated workflow reached from the related Manager page; it is not a separate sidebar entry.

## 1. Purpose

Displays the header and item-level details of a selected inventory count.

## 2. Page Overview

The detail page shows count number, store, created/completed dates, creator, status, notes, count type, and counted-item discrepancies. It includes navigation back to Inventory Counts and printing.

## 3. Available Features

- View count summary.
- View item discrepancies and reasons.
- Print/count details.
- Continue counting an in-progress count.
- Edit an in-progress count.
- Refresh details for an in-progress count.

## 4. Available Actions

- Back to All Inventory Counts.
- Count Stock for an in-progress count.
- Edit an in-progress count.
- Print the count.
- View or hide item rows based on table controls.

## 5. Step-by-Step Instructions

1. Open an inventory count from Inventory Counts.
2. Review header information and item discrepancies.
3. Select Count Stock to continue in progress.
4. Select Edit for an editable in-progress count.
5. Use Print only when the count is viewable.

## 6. Required Information

A valid count number is required in the page URL/query. The detail page reports an error if no count was selected.

## 7. Actual System Behavior

The page requests `GET /api/manager/inventory/counts/:number`. The response is rejected if the count is outside Manager/branch access or the count is not found.

Completed counts cannot be edited or continued. In-progress counts receive live refresh behavior.

## 8. Net Stock Change, Reason Movements, and Stock Value

**Net Stock Change is a quantity, measured in pieces (pcs), not money.** It summarizes the net change to counted salable stock across counted items. For each counted item, the underlying variance is:

`item net change = final counted salable stock − live salable stock used as the count baseline`

The displayed summary is calculated as:

`Net Stock Change = Total Stock Added − Total Stock Removed + Unattributed Net Change`

The backend derives the item variance from `counted − liveStock` and validates it against saved reason movements. With complete, reconcilable reason details, adding every item variance gives the same net total. If an older or otherwise unreliable item has no usable saved reason details, the backend puts its actual variance under **Unattributed Net Change**; it is still included in Net Stock Change but excluded from the Added and Removed subtotals. The summary also reports how many items are unattributed.

### Which stock is compared

Inventory Counts compares **salable stock**. Where inventory batches exist, the count baseline is their sellable quantity: batches marked sellable and not past their expiration date. When batch stock is unavailable, the service uses the saved branch stock fallback. Before completion the details page labels the baseline **Current Stock** and the target **Adjustment Stock**. After completion those labels become **Previous Stock** and **Current Stock**. The saved original Expected Stock snapshot is distinct from the live/validated baseline used for the final variance; completion refreshes and rechecks live stock and can be rejected if it changed since review.

### How discrepancy reasons affect the count

- **Found Stock** adds its quantity to salable stock and to Total Stock Added.
- **Loss / Loss-Missing** removes its quantity from salable stock and adds it to Total Stock Removed.
- **Damage** and **Expired** each reduce salable stock and add their quantities to Total Stock Removed. On completion, the service consumes those units from salable batches and records them in batches with `damaged` or `expired` condition. Therefore, a damage or expiry reason lowers Net Stock Change in salable pieces, but does not necessarily lower total physical batch quantity by the same amount.
- **Counting Error** is a corrected actual-stock target, not a movement quantity. The service first compares that target with the live baseline; the difference is the increase or decrease. Other compatible reasons, such as Found Stock or Loss, Damage, and Expired, are then applied to that corrected target.
- **Manual Correction** is also a final target. Its movement is target stock minus live baseline, and it cannot be combined with other reasons.

The reason names explain why salable stock changes; they do not replace the counted-stock comparison. The final target must reconcile with the saved reason movements. A difference without a required reason cannot be completed. Saving a count only saves progress; the stock change is applied when the count is completed.

### Examples from the implemented formula

**Positive:** Live salable stock is 40 pcs and the corrected counted target is 46 pcs. The variance is `46 − 40 = +6 pcs`; Stock Added is 6, Stock Removed is 0, and Net Stock Change is **+6 pcs**.

**Negative due to damage:** Live salable stock is 50 pcs and 7 pcs are recorded as Damage. The final salable target is 43 pcs, so `43 − 50 = −7 pcs`. Stock Removed is 7 and Net Stock Change is **−7 pcs**. Those 7 pcs are classified as damaged batches at completion; they are not treated as 7 missing units.

**No net change with offsetting reasons:** From 100 pcs, Found Stock of 6 and Loss of 6 produce a final target of 100 pcs. The reason subtotals show 6 added and 6 removed, so Net Stock Change is **0 pcs**. Since the final stock movement is zero, completion does not create a stock-adjustment or inventory-history movement for that item.

**Mixed reasons:** Start with 100 pcs. A Counting Error corrected target of 110 adds 10 relative to the baseline; Found Stock adds 5; Damage removes 8; Loss removes 2. The resulting target is 105 pcs. Stock Added is 15, Stock Removed is 10, and Net Stock Change is **+5 pcs**.

**Stock value is calculated separately.** Net Stock Value Change is the sum, for counted items, of `(final counted salable stock − live salable baseline) × unit cost`. For example, a +5 pcs variance at PHP 20 per piece gives a **+PHP 100.00** value change. A −7 pcs variance at PHP 12 per piece gives **−PHP 84.00**. These currency amounts are not piece counts or cash transactions, and the value metric is not a total valuation of every sellable and non-sellable batch.

### Relationship to a Stock Adjustment and completion

Net Stock Change is the aggregate summary, not itself a Stock Adjustment record. On completion the service applies each nonzero final salable-stock movement, updates branch stock/batch conditions, and writes the corresponding `stock_adjustments` and `inventory_history` records. An unchanged item has no stock movement record. The completed count is then locked from further edits. This is why a negative Net Stock Change can reflect a verified salable-stock decrease (for example, Damage or Expired), not only missing stock.

## 9. Related Pages

- `inventory-counts.md`
- `inventory-counting.md`
- `add-inventory-count.md`

## 10. Frequently Asked Questions

- **Why is Edit hidden?** The count is completed or no longer viewable.
- **Can I continue after saving?** Yes, while status is In Progress.
- **What is Net Stock Change?** The net salable quantity added minus removed, plus any actual variance that could not be attributed to reliable saved reason details.
- **Why is Net Stock Change negative?** The final counted salable stock is lower than its live baseline, for example because of Loss, Damage, or Expired quantities.
- **Is Net Stock Change the same as Net Stock Value Change?** No. Net Stock Change is pcs; Net Stock Value Change is the signed quantity variance multiplied by unit cost and displayed in PHP.
- **Does Damage mean the units disappeared?** No. Damage reduces salable stock; on completion those units are recorded as damaged batches.

## 11. Limitations and Important Notes

The page itself does not complete a count; completion is performed in Inventory Counting.

## Source Verification
- `views/manager/inventory-management/inventory-count-details.html` (Manager page exists)
- `views/manager/inventory-management/inventory-counting.html` (Manager counting workflow and reason inputs)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)
- `backend/api/manager/managerInventoryApi.js` (Manager inventory API role context)
- `backend/api/shared/inventoryManagementApi.js` (count detail/completion endpoints)
- `backend/services/inventoryCountService.js` (variance, reason reconciliation, summary, and adjustment logic)
- `backend/services/productStockService.js` (salable-stock comparison and application)
- `backend/services/inventoryBatchService.js` (damaged/expired batch recording)

## Documentation Status
Fully verified against the Manager pages and the shared inventory-count APIs and services. The same verified stock calculation is used for authorized Manager and Owner counts; Manager retrieval remains filtered by the `inventory` permission and assigned branch access.
