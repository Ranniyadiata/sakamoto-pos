# Stock Adjustments

## Page Information

- Document ID: manager-inventory-stock-adjustments
- Page Name: Stock Adjustments
- User Role: Manager
- Module: inventory
- Permission Group: inventory
- Source HTML: `views/manager/inventory-management/stock-adjustments.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `inventory` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
In the Manager workspace, open Inventory Management > Stock Adjustments.

## 1. Purpose

Lists manual stock adjustments and stock-movement adjustment records for accessible branches.

## 2. Page Overview

The page includes filters, an adjustment table, date controls, employee context, details, and navigation to Add Stock Adjustment.

## 3. Available Features

- View adjustment history.
- Filter by date and search criteria.
- Open adjustment details.
- Navigate to add adjustment.
- View branch, item, reason, before/after stock, cost, and actor context.

## 4. Available Actions

- Add Stock Adjustment.
- Filter or search.
- Open adjustment details.
- Refresh list.

## 5. Step-by-Step Instructions

1. Open Stock Adjustments.
2. Use search/date filters as needed.
3. Open a record for details.
4. Select Add Stock Adjustment for a manual adjustment.

## 6. Required Information

List filters are optional. Creating an adjustment has its own required fields.

## 7. Actual System Behavior

`GET /api/manager/inventory/stock-adjustments` combines stock-adjustment records with relevant inventory-history adjustment records. It scopes both sources to accessible stores and optionally applies date filters.

## 9. Related Pages

- `add-stock-adjustment.md`
- `stock-adjustment-details.md`
- `inventory-history.md`
- `inventory-alerts.md`

## 10. Frequently Asked Questions

- **How do I review prior adjustments?** Use this page and open a row.
- **Are count adjustments included?** Inventory count-linked adjustments may appear through stock-adjustment aggregation.

## 11. Limitations and Important Notes

The list merges multiple backend record sources and may represent grouped adjustments.

## Source Verification
- `views/manager/inventory-management/stock-adjustments.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
