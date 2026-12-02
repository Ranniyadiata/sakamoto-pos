# Discounts

## Page Information

- Document ID: manager-reports-discounts
- Page Name: Discounts
- User Role: Manager
- Module: reports
- Permission Group: reports
- Source HTML: `views/manager/reports/Discount.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `reports` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
In the Manager workspace, open Analytics & Reports > Discounts.

## 1. Purpose

Reports discount usage, amount discounted, restricted/open access, approvers, and applied-by users.

## When to Use This Page

This is the Reports > Discounts analytics page. Product > Discounts is a separate setup page for discount definitions; this report does not edit those definitions.

Use this report when you need to review discount usage and the documented approval analytics over a selected period. Product > Discounts is a separate setup page for discount definitions.

## 2. Page Overview

The report shows discount type/value, count of transactions, amount discounted, restricted/open counts, names, and approval analytics.

## 3. Available Features

- Date/store/cashier/time filters.
- Top-limit ranking.
- Discount summary and approval analytics.
- Export/print.

## 4. Available Actions

- Apply filters.
- Review discount and approver rankings.
- Export or print.

## 5. Step-by-Step Instructions

1. Select date/store/time filters.
2. Review discount rows and approval totals.
3. Export or print if required.

## 6. Required Information

Valid date/store/time filters.

## 7. Actual System Behavior

The report includes reportable transactions where transaction discount amount is greater than zero. It groups by discount ID/name/type/value and sums transaction discount amounts. Restricted/open counts and authorization analytics come from authorization audit records.

## 9. Related Pages

- Sales Summary
- POS discount setup

## 10. Frequently Asked Questions

- **What is Amount Discounted?** Sum of transaction discount amounts for each discount row.
- **Does this show transaction lines?** It aggregates transactions and authorization names, not item-level discounts.

## 11. Limitations and Important Notes

Custom discounts are labeled Custom Discount. Approval analytics are authorization records, not sales totals.

## Source Verification
- `views/manager/reports/Discount.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
