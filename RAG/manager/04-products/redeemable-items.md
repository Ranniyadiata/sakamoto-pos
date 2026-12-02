# Redeemable Items

## Page Information

- Document ID: manager-products-redeemable-items
- Page Name: Redeemable Items
- User Role: Manager
- Module: products
- Permission Group: product
- Source HTML: `views/manager/product/redeemable-items.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `product` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
In the Manager workspace, open Product > Redeemable Items.

## 1. Purpose

Registers and manages products that customers can redeem using loyalty points.

## 2. Page Overview

The page lists redeemable rewards, required points, availability, linked product inventory, image, and add/edit/delete controls.

## 3. Available Features

- Search/link eligible inventory products.
- Set reward display name and required loyalty points.
- Upload reward image.
- Enable or disable availability.
- Edit reward details.
- Delete or deactivate a reward.

## 4. Available Actions

- Add Redeem Item.
- Select inventory product.
- Enter required points.
- Upload image.
- Save/Update.
- Enable/disable.
- Delete.

## 5. Step-by-Step Instructions

1. Open Redeemable Items.
2. Select Add Redeem Item.
3. Select a linked inventory product.
4. Enter required positive loyalty points.
5. Upload an image.
6. Set availability.
7. Save.

## 6. Required Information

- Reward name is required.
- A linked product is required for new rewards.
- Required points must be greater than zero.
- Reward image is required for new rewards.

## 7. Actual System Behavior

The frontend calls eligible-product, create, update, status, image, and delete APIs.

The backend stores `redeem_items` and requires available inventory context when enabling. Customer redemption creates a pending reward claim, decrements loyalty points, records a redeemed ledger entry, and later cashier claim validation may complete it.

## 9. Related Pages

- `item-redeem-selection.md`
- `item-list.md`
- Customer My Points
- Cashier redemption/claim workflow

## 10. Frequently Asked Questions

- **How many points are required?** The configured positive Required Points value.
- **Does redemption deduct stock automatically?** Reward redemption creates a loyalty/claim workflow; physical stock/claim behavior is handled in the redemption and cashier claim services, not merely by saving the reward.
- **Can a reward be disabled?** Yes.

## 11. Limitations and Important Notes

The Stock Limit field is not the verified stock-deduction authority. Availability depends on linked product/inventory and redemption configuration.

## Source Verification
- `views/manager/product/redeemable-items.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
