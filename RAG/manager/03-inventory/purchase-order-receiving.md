# Purchase Order Receiving

## Page Information

- Document ID: manager-inventory-purchase-order-receiving
- Page Name: Purchase Order Receiving
- User Role: Manager
- Module: inventory
- Permission Group: inventory
- Source HTML: `views/manager/inventory-management/purchase-order-receiving.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `inventory` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
This page is an associated workflow reached from the related Manager page; it is not a separate sidebar entry.

## 1. Purpose

Records receipt of purchased products and updates branch inventory for valid received quantities.

## 2. Page Overview

The receiving page loads the order, saved receipt draft, and branch products. It displays ordered, received, and remaining quantities, plus received cost inputs.

## 3. Available Features

- Load saved receipt drafts.
- Enter received quantity/cost.
- Save receiving draft.
- Receive against the order.
- Redirect to order details after receipt.

## 4. Available Actions

- Save Draft.
- Receive.
- Adjust received quantities/costs.
- Cancel and return.

## 5. Step-by-Step Instructions

1. Open Receiving from Purchase Order Details.
2. Review items and remaining quantities.
3. Enter received quantities and costs.
4. Save the draft if leaving temporarily.
5. Select Receive to commit stock.
6. Review the resulting order status.

## 6. Required Information

The order must exist and be receivable. Received quantities cannot exceed remaining valid quantities. Cost values must be usable by the receiving service.

## 7. Actual System Behavior

The page:
- Gets order and receipt draft.
- Loads products for the destination branch.
- Saves draft item values.
- Calls receive with `useSavedDraft: true`.

Backend receiving updates inventory batches and stock and recalculates order status. Partial receipt leaves a partially_received status until total received quantity reaches total quantity.

## 9. Related Pages

- `purchase-order-details.md`
- `purchase-orders.md`

## 10. Frequently Asked Questions

- **Does receiving add stock automatically?** Yes for valid received quantities.
- **Can I receive only part?** Yes; partial receiving is supported.
- **Can I save work before receiving?** Yes, receipt drafts can be saved.

## 11. Limitations and Important Notes

Receiving may create inventory batches and alter purchase cost data according to the implemented receiving service.

## Source Verification
- `views/manager/inventory-management/purchase-order-receiving.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
