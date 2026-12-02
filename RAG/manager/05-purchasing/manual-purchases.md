# Manual Purchases

## Page Information

- Document ID: manager-purchasing-manual-purchases
- Page Name: Manual Purchases
- User Role: Manager
- Module: purchasing
- Permission Group: inventory
- Source HTML: `views/manager/purchasing/manual-purchases.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `inventory` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
This page is an associated workflow reached from the related Manager page; it is not a separate sidebar entry.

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

`POST /api/manager/inventory/manual-purchases` creates a completed manual purchase, inventory batch records, stock-adjustment records, and inventory-history records.

Stock is increased for the selected branch. Damaged or expired quantities are recorded in batches excluded from sellable stock. Unit cost and optional selling price are updated in branch inventory.

When linked to a purchase list, the service compares actual quantities with planned quantities and updates the list to purchased or partially_purchased.

## 9. Related Pages

- `manual-purchase-history.md`
- `manual-purchase-create-list.md`
- `manual-purchase-list-details.md`
- Related inventory implementation: [Add Stock](/C:/xampp/htdocs/CAPSTONE/RAG/manager/03-inventory/add-stock-adjustment.md)

## 10. Frequently Asked Questions

- **Does manual purchase add stock?** Yes. This operation creates inventory batches and increases branch stock.
- **Can I record damaged or expired items?** The page supports batch conditions, but damaged/expired quantities are not counted as sellable stock.
- **Can it be linked to a planning list?** Yes. Use a list's Record Purchase action.

## 11. Limitations and Important Notes

Manual Purchases is a stock-receiving record, not only a report entry. It is distinct from planned purchase lists.

## Source Verification
- `views/manager/purchasing/manual-purchases.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
