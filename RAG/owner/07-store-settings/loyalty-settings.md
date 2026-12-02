# Loyalty Settings

## Page Information

- Document ID: owner-loyalty-settings
- Page Name: Loyalty Settings
- User Role: Owner
- Module: Store and Settings
- Source HTML: `views/owner/store/loyalty-settings.html`
- Related JavaScript: `assets/js/owner-store-module.js`
- Backend References: `backend/api/shared/storeConfigurationApi.js`, `backend/services/storeConfigurationService.js`, `backend/services/loyaltyPolicy.js`
- Database References: `store_configuration`
- Verification Status: Fully Verified

## 1. Purpose
Controls loyalty earning, redemption, minimum purchase, earning ratio, and point expiration.

## 2. Page Overview
The page shows loyalty summary status, earning rule, minimum purchase, expiration mode, live preview, and save controls.

## 3. Available Features
- Enable/disable loyalty.
- Enable/disable point earning.
- Enable/disable point redemption.
- Set points earned for amount spent.
- Set minimum purchase.
- Set no expiration, 30/90/365/custom expiration.
- Preview points for a sample purchase.

## 4. Available Actions
- Toggle loyalty, earning, redemption.
- Enter earning ratio and minimum purchase.
- Select expiration mode.
- Enter custom expiration days.
- Save.

## 5. Step-by-Step Instructions
1. Open Loyalty Settings.
2. Configure global loyalty switches.
3. Enter points earned and amount spent.
4. Set minimum purchase.
5. Select expiration mode.
6. Review live preview.
7. Save.

## 6. Required Information
Points per amount must be a positive integer. Amount per point must be positive. Minimum purchase is nonnegative. Custom expiration must be at least 1 day.

## 7. Actual System Behavior
Settings are stored in `store_configuration.section_key = 'loyalty-settings'`.

Points earned = floor(purchase amount / amount-per-point) × points-per-amount. If loyalty or earning is disabled, no points are earned. Purchases below minimum purchase earn no points.

Expiration supports none, 30, 90, 365, or custom positive days.

## 8. Permissions and Restrictions
The backend validates custom expiration. Loyalty settings affect transaction earning and reward redemption paths after save.

## 9. Related Pages
- Customer Loyalty
- Redeemable Items
- Customer Dashboard

## 10. Frequently Asked Questions
- **What is the default earning rule?** PHP 50 = 1 point.
- **Can points expire?** Yes, depending on selected expiration mode.
- **Can custom expiration be 0 days?** No; custom expiration requires at least 1 day.

## 11. Limitations and Important Notes
Redemption toggle affects configured reward redemption availability but does not rewrite existing reward records.

## 12. Source Verification
- `views/owner/store/loyalty-settings.html`
- `assets/js/owner-store-module.js`
- `backend/services/loyaltyPolicy.js`
- `backend/services/storeConfigurationService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
