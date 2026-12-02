# Add Categories

## Page Information

- Document ID: manager-products-add-categories
- Page Name: Add Categories
- User Role: Manager
- Module: products
- Permission Group: product
- Source HTML: `views/manager/product/add-items/add-categories.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `product` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
In the Manager workspace, open Product > Categories > Add Category.

## 1. Purpose

This source file is not a category creation implementation. It renders an Item Redeem interface.

## 2. Page Overview

The HTML displays an Item Redeem table and add-redeem modal instead of category fields.

## 3. Available Features

The visible interface includes search/status filters and an add-redeem modal, but it has no loading or save API integration.

## 4. Available Actions

The page can open/close the modal and apply local table filters. The Save button closes the modal; it does not save a record.

## 5. Step-by-Step Instructions

No verified category creation workflow exists at this route.

## 6. Required Information

No category fields or backend validation are implemented in this source.

## 7. Actual System Behavior

The page has static placeholder rows and local-only UI behavior. It does not call a category or redeem backend API.

## 9. Related Pages

- `categories.md`
- `redeemable-items.md`

## 10. Frequently Asked Questions

- **How do I create a category?** Use the canonical Categories page, not this misnamed source.
- **Can this page save a redeem item?** No; Save only closes the modal in the verified source.

## 11. Limitations and Important Notes

This is a miswired legacy/placeholder HTML file. Do not use it as category documentation or operational implementation evidence.

## Source Verification
- `views/manager/product/add-items/add-categories.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
