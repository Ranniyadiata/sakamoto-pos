# Manual Purchases

## Page Information

- Document ID: owner-manual-purchases
- Page Name: Manual Purchases
- User Role: Owner
- Module: Purchasing
- Source HTML: `views/owner/purchasing/manual-purchases.html`
- Related JavaScript: `assets/js/manual-purchases-page.js`, `assets/js/api.js`
- Backend References: `backend/api/shared/inventoryManagementApi.js`, `backend/services/manualPurchaseService.js`
- Database References: `manual_purchases`, `manual_purchase_items`, `manual_purchase_receipt_drafts`, `inventory_batches`, `stock_adjustments`, `inventory_history`
- Verification Status: Fully Verified

## 1. Purpose
Records a physical manual purchase received from a grocery or merchant and immediately updates branch inventory.

## 2. Page Overview
The page provides merchant, purchase date, receipt reference, notes, branch, purchased items, quantity, unit cost, selling price, batch/expiry details, and save actions.

## 3. Available Features
- Record one or more purchased items.
- Split a purchased item into sellable, damaged, or expired batches.
- Enter printed expiry dates where required.
- Save a receipt draft when linked to a planned purchase list.
- Complete a standalone manual purchase.
- Update branch stock, unit cost, and selling price.

## 4. Available Actions
- Select branch.
- Enter merchant, date, receipt reference, and notes.
- Add/remove purchased items.
- Enter quantity and unit cost.
- Enter batch conditions and expiry dates.
- Save the purchase.

## 5. Step-by-Step Instructions
1. Open Manual Purchases or use Record Purchase from a planned list.
2. Select the branch and enter merchant and purchase date.
3. Add purchased products and quantities.
4. Enter unit cost and optional selling price.
5. Enter expiry/batch information when required.
6. Save the purchase.
7. Review the resulting Manual Purchase History record.

## 6. Required Information
- A store/branch.
- Grocery or merchant name.
- Valid purchase date.
- At least one purchased item.
- A positive quantity and cost.
- Printed expiry date for products that require expiry information.
- If linked to a planned list, the actual branch must match the list branch and items must belong to the planned list.

## 7. Actual System Behavior
`POST /api/owner/inventory/manual-purchases` creates a completed manual purchase, inventory batch records, stock-adjustment records, and inventory-history records.

Stock is increased for the selected branch. Damaged or expired quantities are recorded in batches excluded from sellable stock. Unit cost and optional selling price are updated in branch inventory.

When linked to a purchase list, the service compares actual quantities with planned quantities and updates the list to purchased or partially_purchased.

## 8. Permissions and Restrictions
Restricted users cannot select unauthorized branches. Product and list items must match. A linked list cannot be recorded for a different branch or after it has already been completed.

## 9. Related Pages
- `manual-purchase-history.md`
- `manual-purchase-create-list.md`
- `manual-purchase-list-details.md`
- Related inventory implementation: [Add Stock](/C:/xampp/htdocs/CAPSTONE/RAG/owner/03-inventory/add-stock-adjustment.md)

## 10. Frequently Asked Questions
- **Does manual purchase add stock?** Yes. This operation creates inventory batches and increases branch stock.
- **Can I record damaged or expired items?** The page supports batch conditions, but damaged/expired quantities are not counted as sellable stock.
- **Can it be linked to a planning list?** Yes. Use a list's Record Purchase action.

## 11. Limitations and Important Notes
Manual Purchases is a stock-receiving record, not only a report entry. It is distinct from planned purchase lists.

## 12. Source Verification
- `views/owner/purchasing/manual-purchases.html`
- `assets/js/manual-purchases-page.js`
- `backend/api/shared/inventoryManagementApi.js`
- `backend/services/manualPurchaseService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
