# Add Promo

## Page Information

- Document ID: manager-products-add-promo
- Page Name: Add Promo
- User Role: Manager
- Module: products
- Permission Group: product
- Source HTML: `views/manager/product/add-items/add-promo.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `product` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
In the Manager workspace, open Product > Discounts > Add Promo.

## 1. Purpose

The source presents a promo setup interface, but saving behavior is not implemented or cannot be confirmed.

## 2. Page Overview

The page provides promo name/type, branch, stock type, single/bundle/mix/buy-get offer fields, schedule, and form actions.

## 3. Available Features

Verified UI features:
- Select branch.
- Load branch products.
- Select stock conditions/batches.
- Configure different promo types.
- Enter schedule dates.

## 4. Available Actions

- Cancel.
- Configure fields.
- Save as Draft and Save Promo buttons are disabled and have no verified handler.

## 5. Step-by-Step Instructions

No verified save workflow exists. The page can be configured, but save actions remain disabled.

## 6. Required Information

The UI identifies promo name, branch, item/offer details, and schedule fields, but backend-required fields are not confirmed.

## 7. Actual System Behavior

The page loads branches and branch products and can load inventory batches. Save and Save as Draft are disabled. No promo API/save route was found in the inspected implementation.

## 9. Related Pages

- `item-list.md`
- `discounts.md`

## 10. Frequently Asked Questions

- **Can I save a promo now?** No verified save implementation is present.
- **Does it apply at checkout?** Not confirmed.

## 11. Limitations and Important Notes

Do not present promo types or schedules as operational until backend persistence and checkout application are implemented and verified.

## Source Verification
- `views/manager/product/add-items/add-promo.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
