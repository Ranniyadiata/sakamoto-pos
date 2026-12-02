# Add Transfer Order

## Page Information

- Document ID: manager-inventory-add-transfer-order
- Page Name: Add Transfer Order
- User Role: Manager
- Module: inventory
- Permission Group: inventory
- Source HTML: `views/manager/inventory-management/add-transfer-order.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `inventory` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
This page is an associated workflow reached from the related Manager page; it is not a separate sidebar entry.

## 1. Purpose

Creates a direct stock transfer order between two branches.

## 2. Page Overview

The form loads products and branches, shows source/destination selection, transfer date/notes, item quantities, and save actions.

## 3. Available Features

- Select source and destination branches.
- Search/select products.
- Enter transfer quantities.
- Validate branch access.
- Save a transfer order.

## 4. Available Actions

- Select source branch.
- Select destination branch.
- Add items.
- Enter quantities.
- Save/Create Transfer.
- Cancel.

## 5. Step-by-Step Instructions

1. Open Add Transfer Order.
2. Select a valid source branch and destination branch.
3. Add products and quantities.
4. Review access and available stock.
5. Save the transfer.

## 6. Required Information

- Different source/destination branches.
- At least one valid product.
- Positive quantity.
- Branches accessible to the signed-in user.

## 7. Actual System Behavior

`POST /api/manager/inventory/transfer-orders` validates branch access and item quantities. It creates a transfer order with source/destination and item records.

## 9. Related Pages

- `transfer-items.md`
- `transfer-receiving.md`

## 10. Frequently Asked Questions

- **Does creating a transfer immediately deduct source stock?** A separate dispatch/receive workflow governs source deduction in verified transfer logic; do not assume creation alone deducts.
- **Can source equal destination?** No.

## 11. Limitations and Important Notes

Direct transfer status/dispatch behavior must be read with `transfer-receiving.md`.

## Source Verification
- `views/manager/inventory-management/add-transfer-order.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
