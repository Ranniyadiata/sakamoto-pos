# Other Branch Stock

## Page Information

- Document ID: manager-products-other-branch-stock
- Page Name: Other Branch Stock
- User Role: Manager
- Module: products
- Permission Group: product
- Source HTML: `views/manager/product/other-branch-stock.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `product` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
In the Manager workspace, open Product > Other Branch Stock (when shown for the assigned account).

## 1. Purpose

Shows read-only product availability in branches outside the signed-in limited-access user's assigned branches.

## 2. Page Overview

The page provides branch/product table, search, category/status filters, pagination, and real-time/refresh-loaded branch stock values.

## 3. Available Features

- View other branches and product stock.
- Search product name, category, barcode, or branch.
- Filter category/status.
- Compare branch availability.

## 4. Available Actions

- Refresh/load branch stock.
- Search/filter.
- Navigate pages.
- The page provides no edit or transfer action.

## 5. Step-by-Step Instructions

1. Open Other Branch Stock.
2. Search or filter products.
3. Review availability by branch.
4. Use Inventory transfer workflows for an actual transfer if authorized.

## 6. Required Information

No form input is required. Search/category/status filters are optional.

## 7. Actual System Behavior

`GET /api/shared/products/other-branch-stock` is used by the page.

The service is limited to limited-branch users; all-branch users are rejected for this read-only endpoint. It identifies branches outside the user's assigned branches and returns a branch-stock catalog.

## 9. Related Pages

- `item-list.md`
- Inventory Transfer Requests
- Inventory Transfer Items

## 10. Frequently Asked Questions

- **Can I edit another branch from this page?** No.
- **Can I transfer stock from here?** No; use verified transfer workflows.
- **Is stock up to date?** It is loaded from the current product/branch stock API, and the page refreshes by reload.

## 11. Limitations and Important Notes

The page is informational. It does not grant additional stock-management access.

## Source Verification
- `views/manager/product/other-branch-stock.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
