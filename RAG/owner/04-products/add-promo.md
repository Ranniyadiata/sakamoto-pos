# Add Promo

## Page Information

- Document ID: owner-add-promo
- Page Name: Add Promo
- User Role: Owner
- Module: Products
- Source HTML: `views/owner/product/add-items/add-promo.html`
- Related JavaScript: `assets/js/add-promo-page.js`, `assets/js/api.js`
- Backend References: No confirmed promo save route identified
- Database References: No confirmed promo table implementation identified
- Verification Status: Unverified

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

## 8. Permissions and Restrictions
Branch loading is branch-scoped, but no verified promo persistence permission or business rule exists.

## 9. Related Pages
- `item-list.md`
- `discounts.md`

## 10. Frequently Asked Questions
- **Can I save a promo now?** No verified save implementation is present.
- **Does it apply at checkout?** Not confirmed.

## 11. Limitations and Important Notes
Do not present promo types or schedules as operational until backend persistence and checkout application are implemented and verified.

## 12. Source Verification
- `views/owner/product/add-items/add-promo.html`
- `assets/js/add-promo-page.js`
- `backend/api/shared/productManagementApi.js`
- `backend/services/productService.js`

## 13. Documentation Status
- [ ] Fully Verified
- [ ] Partially Verified
- [x] Unverified
