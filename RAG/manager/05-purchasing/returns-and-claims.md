# Returns and Claims

## Page Information

- Document ID: manager-purchasing-returns-and-claims
- Page Name: Returns and Claims
- User Role: Manager
- Module: purchasing
- Permission Group: inventory
- Source HTML: `views/manager/purchasing/returns-and-claims.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `inventory` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
This page is an associated workflow reached from the related Manager page; it is not a separate sidebar entry.

## 1. Purpose

Lists supplier return/claim groups and their item outcomes.

## 2. Page Overview

The page provides branch/date filters, return records, supplier, issue type, quantity, status, and navigation to details or receiving.

## 3. Available Features

- List pending and completed supplier returns.
- Filter by branch/date/status.
- Open return details.
- Open supplier-response receiving.
- Export/print or PDF actions where implemented.

## 4. Available Actions

- Create Return.
- Open Return Details.
- Receive/complete supplier response.
- Filter/search records.

## 5. Step-by-Step Instructions

1. Open Returns and Claims.
2. Filter by branch/date/status.
3. Open a return group.
4. Record supplier outcomes or complete receiving.

## 6. Required Information

No mandatory list-level input. A valid return group is required for details/receiving.

## 7. Actual System Behavior

`GET /api/manager/inventory/supplier-return-claims` lists claims grouped for the frontend. Status and receiving completion are calculated from claim response fields.

## 9. Related Pages

- `create-return.md`
- `return-details.md`
- `return-receiving.md`

## 10. Frequently Asked Questions

- **Does creating a return immediately change inventory?** No. A physical damaged/expired batch is accounted for according to claim/response logic; final replacement receiving is applied only when receiving is completed.
- **Where do I record supplier response?** Open Return Details or Return Receiving.

## 11. Limitations and Important Notes

The page is a claim-workflow summary, not a physical stock adjustment by itself.

## Source Verification
- `views/manager/purchasing/returns-and-claims.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
