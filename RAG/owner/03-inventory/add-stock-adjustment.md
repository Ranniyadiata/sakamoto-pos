# Add Stock Adjustment

## Page Information

- Document ID: owner-add-stock-adjustment
- Page Name: Add Stock Adjustment
- User Role: Owner
- Module: Inventory
- Source HTML: `views/owner/inventory/add-stock-adjustment.html`
- Related JavaScript: `assets/js/stock-adjustment-page.js`, `assets/js/api.js`
- Backend References: `backend/api/shared/inventoryManagementApi.js`, `backend/services/inventoryService.js`, `backend/services/inventoryAlertService.js`
- Database References: `stock_adjustments`, `inventory_history`, `inventory_batches`, `product_store_inventory`
- Verification Status: Fully Verified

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
`POST /api/owner/inventory/stock-adjustments` validates active branches, branch access, each item's reason, quantities, batches, and stock availability. Each item stores its own reason in stock-adjustment and inventory-history records under the shared adjustment reference. Expired reclassifies salable batches to expired, allocating by earliest expiration date, without reducing total physical stock. Positive Receiving/Manual Corrections create a batch with the supplied expiration date; a past date is recorded as expired. Negative corrections consume salable batches. Variant adjustments remain scoped to the selected variant.

The service writes stock-adjustment and inventory-history records and updates branch inventory/batches. Return to Supplier remains in its separate workflow.

## 8. Permissions and Restrictions
Restricted users cannot select unauthorized stores. Resulting stock cannot be negative. Supplier return quantity cannot exceed the selected batch.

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

## 12. Source Verification
- `views/owner/inventory/add-stock-adjustment.html`
- `assets/js/stock-adjustment-page.js`
- `backend/services/inventoryService.js`
- `backend/services/inventoryAlertService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
