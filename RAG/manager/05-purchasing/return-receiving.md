# Return Receiving

## Page Information

- Document ID: manager-purchasing-return-receiving
- Page Name: Return Receiving
- User Role: Manager
- Module: purchasing
- Permission Group: inventory
- Source HTML: `views/manager/purchasing/return-receiving.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `inventory` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
This page is an associated workflow reached from the related Manager page; it is not a separate sidebar entry.

## 1. Purpose

Completes supplier-response receiving for every item in a return group.

## 2. Page Overview

The page loads a return group and records the final supplier outcome and completion step.

## 3. Available Features

- Validate each claim has a complete outcome.
- Record replacement quantities/batches.
- Complete receiving once.
- Add replacement stock to branch inventory.
- Record receiving completion history.

## 4. Available Actions

- Complete Receiving.
- Review/refine replacement values.
- Return to details.

## 5. Step-by-Step Instructions

1. Open Return Receiving.
2. Confirm every non-rejected item has a complete refund or replacement outcome.
3. Complete Receiving.
4. Review the updated Return Details record.

## 6. Required Information

Every non-rejected claim must have:
- A complete refund amount when refunded, or
- Replacement quantity less than or equal to the claim quantity.

## 7. Actual System Behavior

`POST /api/manager/inventory/supplier-return-claims/:id/complete` validates all claims.

For replacements, it increases branch stock by newly received replacement quantity and creates supplier replacement inventory batches/history. It can reduce replacement stock if an already-applied replacement quantity is later corrected before the inventory becomes unavailable.

For already completed groups, the API is idempotent.

## 9. Related Pages

- `returns-and-claims.md`
- `create-return.md`
- `return-details.md`

## 10. Frequently Asked Questions

- **Does completed return receiving add replacement stock?** Yes, for replacement outcomes.
- **Can I complete with missing supplier responses?** No.
- **Can the same receiving be completed twice?** The service detects already-completed groups and returns an already-completed result.

## 11. Limitations and Important Notes

Refund-only and rejected claims do not create replacement stock. Returned item physical disposition is claim/status based.

## Source Verification
- `views/manager/purchasing/return-receiving.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
