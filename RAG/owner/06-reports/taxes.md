# Taxes

## Page Information
- Document ID: owner-taxes
- Page Name: Taxes
- User Role: Owner
- Module: Reports
- Source HTML: `views/owner/reports/taxes.html`
- Related JavaScript: `assets/js/taxes-report.js`
- Backend References: `backend/api/shared/receiptReportApi.js`, `backend/services/taxReportService.js`, `backend/services/reportCalculationService.js`
- Database References: `cashier_transactions`, `cashier_transaction_items`, tax profiles and store configuration
- Verification Status: Fully Verified

## 1. Purpose
Reports taxable/non-taxable sales and calculated tax amounts by date/store/tax profile.

## When to Use This Page

Use this page when you need to review taxable and non-taxable sales and calculated tax by date, branch, or tax profile. Use Tax Information to manage store tax configuration.

## 2. Page Overview
The report shows tax name/rate/status/type, gross sales, refunds, discounts, net sales, taxable/non-taxable sales, tax amount, and pagination.

## 3. Available Features
- Date/store/cashier/time/search filters.
- Tax-profile grouping.
- Page size and pagination.
- Export/print.

## 4. Available Actions
- Filter/search.
- Change pages.
- Export or print.

## 5. Step-by-Step Instructions
1. Select date and optional branch/cashier/time.
2. Search tax rows if needed.
3. Review taxable and tax amounts.
4. Export or print.

## 6. Required Information
Valid date range and optional valid filters.

## 7. Actual System Behavior
Only reportable statuses are included. For VAT, tax is inclusive-net formula: Net Sales - Net Sales/(1 + rate/100). Non-VAT, inactive, exempt, or zero-rate profiles calculate zero tax. Rows are grouped by date/store/tax profile.

## 8. Permissions and Restrictions
Store/profile scope remains branch-authorized. Tax settings are fallback data; transaction tax snapshot/profile takes precedence as implemented.

## 9. Related Pages
- Sales Summary
- Store Tax Information
- Receipts

## 10. Frequently Asked Questions
- **Is a universal 12% rate assumed?** No. The applicable transaction/store tax profile is used.
- **What is taxable sales?** Net sales associated with rows whose calculated tax is greater than zero.

## 11. Limitations and Important Notes
Tax totals are report calculations from the shared operational rules, not a separate accounting ledger.

## 12. Source Verification
- `views/owner/reports/taxes.html`
- `assets/js/taxes-report.js`
- `backend/services/taxReportService.js`
- `backend/services/reportCalculationService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
