# Categories

## Page Information

- Document ID: manager-products-categories
- Page Name: Categories
- User Role: Manager
- Module: products
- Permission Group: product
- Source HTML: `views/manager/product/categories.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `product` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
In the Manager workspace, open Product > Categories.

## 1. Purpose

Lists, creates, edits, and manages product categories.

## 2. Page Overview

The page provides category search/listing, Add Category, edit, delete, status, and pagination controls.

## 3. Available Features

- Create category names.
- Restore an inactive category with the same name.
- Edit category names.
- Update existing product category text when a category name changes.
- Soft-delete/deactivate categories.

## 4. Available Actions

- Add Category.
- Save/Cancel.
- Edit category.
- Delete/deactivate category.
- Search/filter category records.

## 5. Step-by-Step Instructions

1. Open Categories.
2. Select Add Category.
3. Enter a unique category name.
4. Save.
5. Use edit/delete actions for existing categories.

## 6. Required Information

Category name is required and duplicate active names are rejected.

## 7. Actual System Behavior

`POST /api/manager/products/categories` creates or restores an inactive category. `PUT` edits and updates products that used the old category name. `DELETE` sets the category inactive; backend returns conflict if products or dependency constraints prevent deletion.

## 9. Related Pages

- `item-list.md`
- `add-items.md`

## 10. Frequently Asked Questions

- **What happens if I rename a category?** Existing products using the old category name are updated.
- **Can I delete a category assigned to products?** Deletion is restricted or soft-deactivated according to backend checks/dependencies.

## 11. Limitations and Important Notes

The current add-categories HTML alias contains a redeemable-item UI instead of category management and must not be described as the canonical category creator.

## Source Verification
- `views/manager/product/categories.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
