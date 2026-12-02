# Discounts

## Page Information

- Document ID: manager-products-discounts
- Page Name: Discounts
- User Role: Manager
- Module: products
- Permission Group: product
- Source HTML: `views/manager/product/discounts.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `product` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
In the Manager workspace, open Product > Discounts.

## 1. Purpose

Lists and manages percentage or fixed-amount discounts for active branches.

## Page Identity

This is the Product > Discounts setup page. Analytics & Reports > Discounts is a separate report page for discount usage and approval activity. Access to either page still depends on the Manager's corresponding server-side permission group.

## 2. Page Overview

The page provides discount search/status, store scope, discount type/value, restricted-access setting, active/inactive controls, and edit/delete actions.

## 3. Available Features

- Create percentage or fixed amount discounts.
- Restrict to selected branches or all authorized branches.
- Mark restricted access.
- Edit discounts.
- Delete discounts as soft deactivation.
- Activate/deactivate where the UI provides status controls.

## 4. Available Actions

- Add Discount.
- Edit.
- Delete.
- Change branch scope.
- Change active status.

## 5. Step-by-Step Instructions

1. Open Discounts.
2. Select Add Discount or edit an existing row.
3. Enter name and discount type/value.
4. Select all authorized branches or specific branches.
5. Configure restricted access.
6. Save.

## 6. Required Information

- Discount name is required.
- Percentage or amount type is required.
- Value must be greater than zero.
- Percentage cannot exceed 100.
- Specific-store mode requires at least one branch.

## 7. Actual System Behavior

Create calls `POST /api/manager/products/discounts`. Update calls `PUT /api/manager/products/:id/discount`. Delete soft-deactivates and removes branch associations.

Backend discount data is branch-scoped and stores discount type, value, restricted access, and available-all-stores.

## 9. Related Pages

- `add-discount.md`
- `add-items.md`
- Cashier POS checkout

## 10. Frequently Asked Questions

- **Can a discount be fixed amount or percentage?** Yes.
- **Can it apply to selected branches?** Yes.
- **How is it deactivated?** Delete uses soft deactivation; update can reactivate an existing record.

## 11. Limitations and Important Notes

No separate product/category applicability table was verified. Discounts are branch-scoped rather than product-list-scoped in this implementation.

## Source Verification
- `views/manager/product/discounts.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
