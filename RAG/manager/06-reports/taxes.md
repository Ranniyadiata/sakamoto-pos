# Taxes

## Page Information

- Document ID: manager-reports-taxes
- Page Name: Taxes
- User Role: Manager
- Module: reports
- Permission Group: reports
- Source HTML: `views/manager/reports/Taxes.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `reports` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
In the Manager workspace, open Analytics & Reports > Taxes.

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

## 9. Related Pages

- Sales Summary
- Store Tax Information
- Receipts

## 10. Frequently Asked Questions

- **Is a universal 12% rate assumed?** No. The applicable transaction/store tax profile is used.
- **What is taxable sales?** Net sales associated with rows whose calculated tax is greater than zero.

## 11. Limitations and Important Notes

Tax totals are report calculations from the shared operational rules, not a separate accounting ledger.

## Source Verification
- `views/manager/reports/Taxes.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
