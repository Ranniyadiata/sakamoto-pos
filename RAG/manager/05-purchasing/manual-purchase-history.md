# Manual Purchase History

## Page Information

- Document ID: manager-purchasing-manual-purchase-history
- Page Name: Manual Purchase History
- User Role: Manager
- Module: purchasing
- Permission Group: inventory
- Source HTML: `views/manager/purchasing/manual-purchase-history.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `inventory` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
This page is an associated workflow reached from the related Manager page; it is not a separate sidebar entry.

## 1. Purpose

Lists completed manual purchase records and allows review of purchase information.

## 2. Page Overview

The page provides date filtering, merchant/product search, store context, table rows, purchase totals, and links to add stock or create purchase lists.

## 3. Available Features

- View manual purchases.
- Filter by date.
- Search purchase information.
- Review branch, merchant, receipt, item, and total details.

## 4. Available Actions

- Add Stock/record purchase.
- Open purchase details if provided by the shared manual-purchase script.
- Filter and navigate history rows.

## 5. Step-by-Step Instructions

1. Open Manual Purchase History.
2. Select a date range or search.
3. Review the returned purchase records.
4. Use the Add Stock action for a new purchase.

## 6. Required Information

Filters are optional. Valid date filters use start/end dates.

## 7. Actual System Behavior

`GET /api/manager/inventory/manual-purchases` returns branch-scoped completed manual purchase records. Restricted users receive only permitted branch data.

## 9. Related Pages

- `manual-purchases.md`
- `manual-purchase-create-list.md`
- `manual-purchase-list-details.md`

## 10. Frequently Asked Questions

- **Can I view previous manual purchases?** Yes.
- **Does opening history change inventory?** No.

## 11. Limitations and Important Notes

This page reports records created by Manual Purchases. It does not represent formal supplier purchase orders.

## Source Verification
- `views/manager/purchasing/manual-purchase-history.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
