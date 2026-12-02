# Loyalty Settings

## Page Information

- Document ID: manager-store-settings-loyalty-settings
- Page Name: Loyalty Settings
- User Role: Manager
- Module: store-settings
- Permission Group: store
- Source HTML: `views/manager/store/loyalty-settings.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `store` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
In the Manager workspace, open Branch > Loyalty Settings.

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

## Source Verification
- `views/manager/store/loyalty-settings.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
