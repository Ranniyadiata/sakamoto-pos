# Tax Information

## Page Information

- Document ID: manager-store-settings-tax-information
- Page Name: Tax Information
- User Role: Manager
- Module: store-settings
- Permission Group: store
- Source HTML: `views/manager/store/tax-information.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `store` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
In the Manager workspace, open Branch > Receipt & Tax Settings.

## 1. Purpose

Configures tax type/rate/status and branch receipt text/option profiles.

## 2. Page Overview

The page has branch tax setup and optional receipt configuration, plus a live receipt preview.

## 3. Available Features

- Select VAT or Non-VAT.
- Set tax rate, TIN, VAT registration, and tax status.
- Configure branch receipt name/address/contact/email/website.
- Configure receipt header/footer/return policy/QR label.
- Toggle TIN, VAT breakdown, cashier name, and loyalty points.
- Preview a sample receipt.

## 4. Available Actions

- Select branch.
- Edit tax fields.
- Edit receipt fields.
- Toggle receipt options.
- Save.

## 5. Step-by-Step Instructions

1. Open Tax Information.
2. Select branch.
3. Configure tax profile and receipt profile.
4. Review receipt preview.
5. Save.

## 6. Required Information

Tax type/rate/TIN/tax status are required in the form. Tax rate must be 0–100. Website must use http:// or https:// if entered.

## 7. Actual System Behavior

Tax and receipt profiles are stored in `store_configuration.section_key = 'tax-info'` by branch ID. Saving changes the profile used by future checkout receipts and report tax calculations.

VAT inclusive-net tax = Net Sales - Net Sales/(1 + rate/100). Non-VAT, inactive, exempt, or zero-rate profiles yield no tax.

## 9. Related Pages

- Taxes report
- Receipts
- Store Information

## 10. Frequently Asked Questions

- **Does it affect existing receipts?** New transaction tax snapshots/use the configured profile; existing receipt snapshots remain historical.
- **Is 12% automatic?** No; tax type/rate/status are explicitly configured.

## 11. Limitations and Important Notes

The page defaults and live preview are UI convenience; backend validation and transaction tax snapshots are the operational authority.

## Source Verification
- `views/manager/store/tax-information.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
