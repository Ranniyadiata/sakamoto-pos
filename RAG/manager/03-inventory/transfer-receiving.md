# Transfer Receiving

## Page Information

- Document ID: manager-inventory-transfer-receiving
- Page Name: Transfer Receiving
- User Role: Manager
- Module: inventory
- Permission Group: inventory
- Source HTML: `views/manager/inventory-management/transfer-receiving.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `inventory` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
This page is an associated workflow reached from the related Manager page; it is not a separate sidebar entry.

## 1. Purpose

Receives an approved or partially received transfer and records good, damaged, and missing quantities.

## 2. Page Overview

The page loads transfer details, source/destination, item quantities, receiving inputs, inspection notes, and evidence controls where implemented.

## 3. Available Features

- Receive approved or partially received transfers.
- Record good quantity.
- Record damaged and missing quantities.
- Save inspection notes and evidence.
- Trigger status updates for complete/partial/issue outcomes.
- Dispatch, reject, or cancel according to status and access.

## 4. Available Actions

- Receive.
- Approve/dispatch.
- Cancel.
- Reject.
- Record exception resolution.

## 5. Step-by-Step Instructions

1. Open an approved or partially received transfer.
2. Enter good, damaged, and missing quantities for items.
3. Add inspection notes/evidence if required.
4. Submit receiving.
5. Review partial or issue status.

## 6. Required Information

Receiving item quantities must account correctly within the transfer total. Destination branch and receiving user access must be valid.

## 7. Actual System Behavior

`POST /api/manager/inventory/transfer-orders/:id/receive`:
- Ensures source stock was deducted if a legacy approved transfer lacked that deduction.
- Records received/damaged/missing quantities.
- Updates destination inventory for good received items.
- Stores received batches for valid received quantities.
- Updates transfer status.
- Links exception/resolution status.

Accounted quantity is received + damaged + missing. Partially accounted transfers remain partially_received until all remaining quantities are resolved.

## 9. Related Pages

- `transfer-items.md`
- `add-transfer-order.md`
- `transfer-requests.md`

## 10. Frequently Asked Questions

- **What happens to source stock?** Source stock is deducted during approved dispatch or recovered before receiving for legacy approved transfers.
- **What happens if received quantity differs?** Damaged/missing quantities are accounted and issues/partial status can be created.
- **Does destination stock increase?** Good received quantities increase destination inventory.

## 11. Limitations and Important Notes

Receiving is a state-changing workflow. Evidence and resolution limits are constrained by upload and exception rules in the transfer service.

## Source Verification
- `views/manager/inventory-management/transfer-receiving.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
