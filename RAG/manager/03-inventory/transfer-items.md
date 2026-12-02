# Transfer Items

## Page Information

- Document ID: manager-inventory-transfer-items
- Page Name: Transfer Items
- User Role: Manager
- Module: inventory
- Permission Group: inventory
- Source HTML: `views/manager/inventory-management/transfer-items.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `inventory` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
In the Manager workspace, open Inventory Management > Transfer Items.

## 1. Purpose

Lists generated transfer orders and provides review, receiving, cancellation, rejection, and issue-resolution actions.

## 2. Page Overview

The page provides transfer filters, date controls, transfer table, status, source/destination branches, quantities, details modal, and transfer actions.

## 3. Available Features

- List transfer orders.
- Filter/search and paginate.
- View source/destination, quantities, status, and issues.
- Receive approved/dispatched transfers.
- Cancel, reject, or resolve exceptions where permitted.

## 4. Available Actions

- Open transfer details.
- Receive.
- Cancel.
- Reject.
- Resolve transfer exceptions.

## 5. Step-by-Step Instructions

1. Open Transfer Items.
2. Filter or search for a transfer.
3. Open transfer details.
4. Receive, cancel, reject, or resolve issues according to status and branch access.

## 6. Required Information

Receiving requires item-level received/damaged/missing quantities. Exception resolution requires resolution type and notes where applicable.

## 7. Actual System Behavior

The list loads `GET /api/manager/inventory/transfer-orders`.

Receive calls `POST /api/manager/inventory/transfer-orders/:id/receive`.

Status/cancel/resolution APIs update transfer state and linked inventory/exception records.

## 9. Related Pages

- `transfer-receiving.md`
- `transfer-requests.md`
- `add-transfer-order.md`

## 10. Frequently Asked Questions

- **How do I see source and destination?** Open the transfer details.
- **Can every transfer be received?** Only approved/partially received states are receivable.
- **Can I resolve damaged/missing items?** The transfer exception workflow provides resolution types.

## 11. Limitations and Important Notes

The list merges direct transfer and request-generated transfers.

## Source Verification
- `views/manager/inventory-management/transfer-items.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
