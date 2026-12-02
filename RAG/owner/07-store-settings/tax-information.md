# Tax Information

## Page Information

- Document ID: owner-tax-information
- Page Name: Tax Information
- User Role: Owner
- Module: Store and Settings
- Source HTML: `views/owner/store/tax-information.html`
- Related JavaScript: `assets/js/owner-store-module.js`, `assets/js/receipt-renderer.js`
- Backend References: `backend/api/shared/storeConfigurationApi.js`, `backend/services/storeConfigurationService.js`, `backend/services/reportCalculationService.js`
- Database References: `store_configuration`, transaction tax-profile snapshots
- Verification Status: Fully Verified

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

## 8. Permissions and Restrictions
Managers can save only allowed branch profiles. Owners can save broader branch profiles.

## 9. Related Pages
- Taxes report
- Receipts
- Store Information

## 10. Frequently Asked Questions
- **Does it affect existing receipts?** New transaction tax snapshots/use the configured profile; existing receipt snapshots remain historical.
- **Is 12% automatic?** No; tax type/rate/status are explicitly configured.

## 11. Limitations and Important Notes
The page defaults and live preview are UI convenience; backend validation and transaction tax snapshots are the operational authority.

## 12. Source Verification
- `views/owner/store/tax-information.html`
- `assets/js/owner-store-module.js`
- `assets/js/receipt-renderer.js`
- `backend/services/storeConfigurationService.js`
- `backend/services/reportCalculationService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
