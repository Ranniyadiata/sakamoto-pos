# Redeemable Items

## Page Information

- Document ID: owner-redeemable-items
- Page Name: Redeemable Items
- User Role: Owner
- Module: Products
- Source HTML: `views/owner/product/redeemable-items.html`
- Related JavaScript: `assets/js/redeemable-items-page.js`, `assets/js/api.js`
- Backend References: `backend/api/shared/productManagementApi.js`, `backend/services/redeemItemService.js`, `backend/services/customerLoyaltyService.js`
- Database References: `redeem_items`, `products`, `customer_loyalty_accounts_live`, `customer_loyalty_ledger_live`, `customer_reward_claims_live`
- Verification Status: Fully Verified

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

## 8. Permissions and Restrictions
Owner management is branch/workflow scoped. Rewards can be disabled. Eligible product and branch-stock checks apply. The reward service does not permit an enabled reward to use unavailable inventory context.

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

## 12. Source Verification
- `views/owner/product/redeemable-items.html`
- `assets/js/redeemable-items-page.js`
- `backend/api/shared/productManagementApi.js`
- `backend/services/redeemItemService.js`
- `backend/services/customerLoyaltyService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
