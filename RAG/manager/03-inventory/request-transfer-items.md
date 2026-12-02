# Request Transfer Items

## Page Information

- Document ID: manager-inventory-request-transfer-items
- Page Name: Request Transfer Items
- User Role: Manager
- Module: inventory
- Permission Group: inventory
- Source HTML: `views/manager/inventory-management/request-transfer-items-v3.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `inventory` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
This page is an associated workflow reached from the related Manager page; it is not a separate sidebar entry.

## 1. Purpose

Creates a transfer request asking one branch to supply stock to the current/requesting branch.

## 2. Page Overview

The canonical page loads source branches and product stock, selects requesting/current branch context, item quantities, reason, and submission controls.

## 3. Available Features

- Load source branches.
- Load requesting branch context.
- Select products available in the source branch.
- Enter requested quantity.
- Submit a pending transfer request.

## 4. Available Actions

- Select source/requesting branch.
- Add items and quantities.
- Enter reason.
- Submit Request.
- Cancel.

## 5. Step-by-Step Instructions

1. Open Request Transfer Items.
2. Select the supplying branch.
3. Confirm the requesting/current branch.
4. Add available products and quantities.
5. Enter reason if needed.
6. Submit the request.

## 6. Required Information

- Source branch is required.
- Requesting branch is required.
- Source and requesting branches must differ.
- At least one item is required.
- Source stock must cover requested quantity.

## 7. Actual System Behavior

`POST /api/manager/inventory/transfer-requests` validates branch access and source stock, creates status `pending`, stores requested quantities/source stock, and assigns a request number.

## 9. Related Pages

- `transfer-requests.md`
- `transfer-items.md`
- `transfer-receiving.md`

## 10. Frequently Asked Questions

- **Does submission transfer stock?** No. It creates a pending request. Approval creates a transfer order.
- **Can I request more than available source stock?** No.

## 11. Limitations and Important Notes

`request-transfer-items.html` and `request-transfer-items-v2.html` redirect or prepare to redirect to `v3`. `v3` loads the canonical v4 implementation script and is the verified active source.

## Source Verification
- `views/manager/inventory-management/request-transfer-items-v3.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
