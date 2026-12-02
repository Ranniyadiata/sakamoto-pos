# Add Stock Adjustment

## Page Information

- Document ID: manager-inventory-add-stock-adjustment
- Page Name: Add Stock Adjustment
- User Role: Manager
- Module: inventory
- Permission Group: inventory
- Source HTML: `views/manager/inventory-management/add-stock-adjustment.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `inventory` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
This page is an associated workflow reached from the related Manager page; it is not a separate sidebar entry.

## 1. Purpose

Creates a manual stock adjustment for one selected branch and its items.

## 2. Page Overview

The Stock Adjustment Details section selects the branch. Each item row has its own reason, quantity or actual salable count, projected stock, and cost impact.

## 3. Available Features

- Select Damage, Expired, Receiving Correction, or Manual Correction for each item.
- Select exactly one branch for the adjustment.
- Add item quantities.
- Enter a signed quantity for Receiving Correction. For Manual Correction, enter the actual salable stock count; the system calculates the difference.
- Enter an expiration date in the dedicated Exp Date column or choose No expiry for positive stock changes.
- Scroll the item table horizontally on narrower screens to reach all columns.
- Enter a quantity to reclassify as expired; the system allocates salable batches by earliest expiration date.
- Review salable, total, expired, and damaged stock for the selected item or variant.

## 4. Available Actions

- Choose one branch.
- Choose a reason for each item.
- Add/remove items.
- Enter a quantity adjustment or actual count.
- Save Adjustment.
- Cancel.

## 5. Step-by-Step Instructions

1. Open Add Stock Adjustment.
2. Select one branch.
3. Add items and choose a reason for each row.
4. Enter a quantity adjustment, or enter the actual salable stock count for Manual Correction.
5. For a positive Receiving Correction or positive Manual Correction difference, enter an expiration date or choose No expiry.
6. For Expired, select the item/variant and enter the quantity to reclassify. Salable batches are allocated by earliest expiration date.
7. Review projected stock/cost impact.
8. Save Adjustment.

## 6. Required Information

- A reason is required for every item with a quantity adjustment.
- Exactly one branch is required per adjustment.
- At least one item with a non-zero adjustment is required.
- Positive corrections require an expiration date or No expiry.
- Negative corrections cannot exceed salable stock.
- Expired requires enough salable stock; eligible batches are consumed by earliest expiration date.
- Item cost must be resolvable.

## 7. Actual System Behavior

`POST /api/manager/inventory/stock-adjustments` validates active branches, branch access, each item's reason, quantities, batches, and stock availability. Each item stores its own reason in stock-adjustment and inventory-history records under the shared adjustment reference. Expired reclassifies salable batches to expired, allocating by earliest expiration date, without reducing total physical stock. Positive Receiving/Manual Corrections create a batch with the supplied expiration date; a past date is recorded as expired. Negative corrections consume salable batches. Variant adjustments remain scoped to the selected variant.

The service writes stock-adjustment and inventory-history records and updates branch inventory/batches. Return to Supplier remains in its separate workflow.

## 9. Related Pages

- `stock-adjustments.md`
- `stock-adjustment-details.md`
- `inventory-alerts.md`

## 10. Frequently Asked Questions

- **Can one adjustment include different reasons?** Yes. Choose a reason for each item row.
- **Can I adjust multiple branches at once?** No. Save one adjustment per branch.
- **Does no approval apply?** No separate approval workflow is verified in this page/API.

## 11. Limitations and Important Notes

The exact positive/negative behavior depends on the selected reason. The UI and backend must remain consistent for reason movement rules.

## Source Verification
- `views/manager/inventory-management/add-stock-adjustment.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
