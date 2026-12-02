# Item List

## Page Information

- Document ID: manager-products-item-list
- Page Name: Item List
- User Role: Manager
- Module: products
- Permission Group: product
- Source HTML: `views/manager/product/Item-list.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `product` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
In the Manager workspace, open Product > Item List.

## 1. Purpose

Displays the product catalog with branch stock, product status, category, barcode, cost, and selling information.

## 2. Page Overview

The page provides product search, category and status filters, branch-aware stock display, row actions, pagination, and navigation to product registration/edit workflows.

## 3. Available Features

- List products available to the Manager's authorized branch scope.
- Search and filter products.
- Filter by category and stock/status values.
- View branch-specific stock for registered branches.
- Open product edit or detail actions.
- Add a new product.

## 4. Available Actions

- Search items.
- Select category/status filters.
- Open Add Items.
- Edit or remove product records through row actions where implemented.
- Change rows per page and pagination.

## 5. Step-by-Step Instructions

1. Open Item List.
2. Use search/category/status filters.
3. Select a product row/action.
4. Use Add Items or the edit workflow as needed.

## 6. Required Information

List filtering requires no mandatory form input. Search and filter fields are optional.

## 7. Actual System Behavior

The page calls `GET /api/manager/products/`. The backend applies Manager branch access and returns product catalog plus branch stock associations.

`product-list-stock-filter.js` filters sellable branch stock and supports branch-aware visibility.

## 9. Related Pages

- `add-items.md`
- `barcode-management.md`
- `categories.md`
- `other-branch-stock.md`

## 10. Frequently Asked Questions

- **How do I update a product?** Open the product edit workflow from Item List.
- **Can I see stock by branch?** The page and related stock data expose branch-specific registration/stock where returned.
- **Can I edit another branch's stock here?** Use the implementation-provided edit/stock action only; the page does not automatically grant cross-branch authority.

## 11. Limitations and Important Notes

Sorting/export behavior is defined by the inline source and should not be assumed from navigation labels alone.

## Source Verification
- `views/manager/product/Item-list.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
