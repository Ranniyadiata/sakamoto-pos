# Add Discount

## Page Information

- Document ID: manager-products-add-discount
- Page Name: Add Discount
- User Role: Manager
- Module: products
- Permission Group: product
- Source HTML: `views/manager/product/add-items/add-discount.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `product` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
In the Manager workspace, open Product > Discounts > Add Discount.

## 1. Purpose

This standalone source appears to show a discount form, but verified form wiring is incomplete.

## 2. Page Overview

The page shows discount name, percentage/fixed type, value, and Restricted Access controls.

## 3. Available Features

- Switch percentage/fixed value mode.
- Enter discount fields.
- Cancel back to Discounts.

## 4. Available Actions

- Cancel.
- Save Discount button has no verified save handler in this HTML source.

## 5. Step-by-Step Instructions

The form can be displayed and type/value mode can be changed, but no verified save workflow exists at this route.

## 6. Required Information

The intended fields are discount name, type, value, and restricted access. Backend name/value validation is confirmed in `discounts.md`, but this standalone route does not call it.

## 7. Actual System Behavior

Only cancellation and local percentage/fixed mode switching are confirmed. The Save Discount button does not call an API in the inspected source.

## 9. Related Pages

- `discounts.md`

## 10. Frequently Asked Questions

- **Can I save a discount from this route?** Not from the inspected source; no save handler is present.
- **Which page saves discounts?** The canonical Discounts page loads `discount-page.js` and calls the discount APIs.

## 11. Limitations and Important Notes

Do not present this standalone form as operational until save wiring is implemented.

## Source Verification
- `views/manager/product/add-items/add-discount.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
