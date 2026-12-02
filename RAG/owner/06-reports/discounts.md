# Discounts

## Page Information
- Document ID: owner-discount-report
- Page Name: Discounts
- User Role: Owner
- Module: Reports
- Source HTML: `views/owner/reports/discounts.html`
- Related JavaScript: `assets/js/discounts-report.js`
- Backend References: `backend/api/shared/receiptReportApi.js`, `backend/services/discountReportService.js`
- Database References: `cashier_transactions`, `discounts`, `discount_authorizations`, `pos_authorization_audit_logs`
- Verification Status: Fully Verified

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

## 8. Permissions and Restrictions
Restricted discount approval applies only to eligible/authorized workflows. Branch access limits report data.

## 9. Related Pages
- Sales Summary
- POS discount setup

## 10. Frequently Asked Questions
- **What is Amount Discounted?** Sum of transaction discount amounts for each discount row.
- **Does this show transaction lines?** It aggregates transactions and authorization names, not item-level discounts.

## 11. Limitations and Important Notes
Custom discounts are labeled Custom Discount. Approval analytics are authorization records, not sales totals.

## 12. Source Verification
- `views/owner/reports/discounts.html`
- `assets/js/discounts-report.js`
- `backend/services/discountReportService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
