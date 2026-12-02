# Inventory Counts

## Page Information

- Document ID: manager-inventory-inventory-counts
- Page Name: Inventory Counts
- User Role: Manager
- Module: inventory
- Permission Group: inventory
- Source HTML: `views/manager/inventory-management/Inventory-counts.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `inventory` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
In the Manager workspace, open Inventory Management > Inventory Counts.

## 1. Purpose

Lists saved and completed inventory counts and provides entry to adding, viewing, editing, and continuing an inventory count.

## 2. Page Overview

The page contains an Inventory Count History table with count number, date created, date completed, store, status, and notes. It includes search, store filtering, date filtering, rows-per-page controls, pagination, and an Add Inventory Count button.

## 3. Available Features

- View inventory count history.
- Search counts.
- Filter by store and date range.
- Navigate pages and change page size.
- Open count details.
- Continue an in-progress count.
- Add a new inventory count.

## 4. Available Actions

- Select Add Inventory Count.
- Search by count number, store, status, or notes.
- Select a count row or open its details.
- Continue counting for an in-progress record.
- Print or export actions may be available on the detail page rather than this list.

## 5. Step-by-Step Instructions

1. Open Inventory Counts.
2. Filter by store or date range if needed.
3. Select a count to view details.
4. Use Add Inventory Count to create a new draft count.
5. Continue an In Progress count from the detail workflow.

## 6. Required Information

The list does not require any form input. Filters are optional. Counts require a store and at least one item when created.

## 7. Actual System Behavior

The list loads `GET /api/manager/inventory/counts` and shows branch-scoped records. Restricted users cannot see counts outside their accessible stores. In-progress counts can be edited or continued; completed counts cannot be edited.

## 9. Related Pages

- `inventory-count-details.md`
- `add-inventory-count.md`
- `inventory-counting.md`
- `stock-adjustments.md`

## 10. Frequently Asked Questions

- **Where can I view previous counts?** Use the Inventory Count History table.
- **Can a completed count be edited?** No; the backend accepts edits only for In Progress counts.
- **Does saving a count change stock?** No. Saving or updating stores the count snapshot and progress only.

## 11. Limitations and Important Notes

The list is a history and navigation page. Stock changes occur only through the Complete action.

## Source Verification
- `views/manager/inventory-management/Inventory-counts.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
