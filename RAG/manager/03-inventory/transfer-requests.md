# Transfer Requests

## Page Information

- Document ID: manager-inventory-transfer-requests
- Page Name: Transfer Requests
- User Role: Manager
- Module: inventory
- Permission Group: inventory
- Source HTML: `views/manager/inventory-management/transfer-requests.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `inventory` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
In the Manager workspace, open Inventory Management > Transfer Requests.

## 1. Purpose

Lists transfer requests and lets authorized users review pending requests, approve/reject them, or inspect generated transfer orders.

## 2. Page Overview

The page provides request search, date/store filters, request table, status, item totals, details modal, and approve/reject actions.

## 3. Available Features

- List branch transfer requests.
- Filter by date and branch access.
- View request details/items.
- Approve a pending request.
- Reject a pending request with reason.
- View generated transfer-order number after approval.

## 4. Available Actions

- Open request details.
- Approve.
- Reject and enter reason.
- Navigate to or identify the generated transfer order.
- Refresh/filter/search.

## 5. Step-by-Step Instructions

1. Open Transfer Requests.
2. Review requests visible to your branch access.
3. Open a request.
4. Approve or reject according to branch authorization.
5. If approving, confirm that a transfer order is generated.

## 6. Required Information

Rejection requires a rejection reason. Approval validates source/destination branches and available source stock.

## 7. Actual System Behavior

The page loads `GET /api/manager/inventory/transfer-requests`.

Status updates call `PATCH /api/manager/inventory/transfer-requests/:id/status`.

Approval:
- Verifies source branch access.
- Creates a transfer order from request items.
- Stores generated transfer order ID/reference.

Rejection requires a reason and valid status transition.

## 9. Related Pages

- `request-transfer-items.md`
- `transfer-items.md`
- `transfer-receiving.md`

## 10. Frequently Asked Questions

- **Who can approve a request?** Users with access to the supplying branch.
- **What happens on approval?** A transfer order is generated.
- **Is rejection allowed without a reason?** No; rejection reason is required.

## 11. Limitations and Important Notes

This is request review. Physical source stock may be deducted during approved dispatch/receiving logic rather than immediately on request submission.

## Source Verification
- `views/manager/inventory-management/transfer-requests.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
