# Inventory History

## Page Information

- Document ID: manager-inventory-inventory-history
- Page Name: Inventory History
- User Role: Manager
- Module: inventory
- Permission Group: inventory
- Source HTML: `views/manager/inventory-management/Inventory-History.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `inventory` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
In the Manager workspace, open Inventory Management > Inventory History.

## 1. Purpose

Shows branch inventory movement history and adjustments.

## 2. Page Overview

The page includes date-range filters, store selection, movement tables, search/pagination controls, and refresh/export behavior implemented by the inline page script.

## 3. Available Features

- View inventory movement records.
- Filter by date and branch.
- Search displayed history.
- Review adjustment type, reason, branch, actor, reference, and resulting stock.
- Refresh the report.

## 4. Available Actions

- Change date range.
- Change branch filter.
- Search history.
- Refresh data.
- Open details where the page provides row actions.

## 5. Step-by-Step Instructions

1. Open Inventory History.
2. Select the desired date range and branch.
3. Search if needed.
4. Review movement direction and resulting stock.

## 6. Required Information

Date and branch filters are optional. Valid date ranges should use start before or equal to end.

## 7. Actual System Behavior

The page calls `GET /api/manager/inventory/history`. The service scopes results to accessible stores and applies date filtering. It includes inventory movements and excludes duplicate adjustment records already represented in stock adjustments.

## 9. Related Pages

- `stock-adjustments.md`
- `stock-adjustment-details.md`
- `inventory-counting.md`

## 10. Frequently Asked Questions

- **Where can I see all stock movements?** Use Inventory History.
- **Are adjustments included?** Relevant stock adjustments and movements are included according to the service filters.

## 11. Limitations and Important Notes

The page does not create or reverse movements directly.

## Source Verification
- `views/manager/inventory-management/Inventory-History.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
