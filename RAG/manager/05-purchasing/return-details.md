# Return Details

## Page Information

- Document ID: manager-purchasing-return-details
- Page Name: Return Details
- User Role: Manager
- Module: purchasing
- Permission Group: inventory
- Source HTML: `views/manager/purchasing/return-details.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `inventory` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
This page is an associated workflow reached from the related Manager page; it is not a separate sidebar entry.

## 1. Purpose

Displays supplier return claim items and records the supplier response for each item.

## 2. Page Overview

The page shows supplier, store, return ID, claim items, issue type, quantity, unit cost, refund/replacement details, status, and receiving actions.

## 3. Available Features

- View claim group details.
- Edit a pending claim quantity.
- Record returned, refunded, replaced, or rejected outcomes.
- Enter supplier reference/refund/replacement details.
- Download PDF.

## 4. Available Actions

- Edit pending quantity.
- Record Returned.
- Record Refunded with refund amount/date.
- Record Replaced with quantity/cost/expiry.
- Reject.
- Complete receiving.

## 5. Step-by-Step Instructions

1. Open Return Details.
2. Review each claim item.
3. Record or edit supplier outcome fields.
4. Navigate to Return Receiving to complete the group.

## 6. Required Information

- Valid return ID.
- Valid claim status.
- Refund amount/date for refund outcomes.
- Replacement quantity/cost/expiry when relevant.
- Rejection reason is handled by the receiving workflow where applicable.

## 7. Actual System Behavior

`PATCH /api/manager/inventory/supplier-return-claims/:id` updates claim outcome/status. It blocks editing after receiving completion.

Refund/replacement values are validated. Replacement receiving is applied only during group completion.

## 9. Related Pages

- `create-return.md`
- `return-receiving.md`
- `returns-and-claims.md`

## 10. Frequently Asked Questions

- **Can I change a returned quantity later?** Only pending claims can be edited.
- **Is refund inventory deducted here?** Recording status does not complete replacement stock work; use completed receiving.

## 11. Limitations and Important Notes

This page prepares supplier outcome data. Complete receiving performs the final replacement stock effects.

## Source Verification
- `views/manager/purchasing/return-details.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
