# Sales by Employee

## Page Information
- Document ID: owner-sales-by-employee
- Page Name: Sales by Employee
- Navigation Label: Sales by Cashier
- User Role: Owner
- Module: Reports
- Source HTML: `views/owner/reports/sales-by-employee.html`
- Related JavaScript: `assets/js/sales-by-employee-report.js`
- Backend References: `backend/api/shared/receiptReportApi.js`, `backend/services/salesByEmployeeReportService.js`
- Database References: `cashier_transactions`, `cashier_transaction_items`, `users`, `roles`, `stores`, `user_stores`
- Verification Status: Fully Verified

## 1. Purpose
Summarizes and ranks active cashiers by receipts and sales in authorized branches.

## When to Use This Page

Use this page when you need cashier performance by branch, including receipt counts, sales measures, and rankings. The workspace navigation calls it Sales by Cashier. Use Receipts to inspect individual transactions.

## 2. Page Overview
The report shows employee-by-branch scope, receipts, gross sales, discounts, refunds, net sales, average sale, rankings, and filters.

## 3. Available Features
- Date/store/cashier/time filters.
- Cashier ranking limit.
- Search/export/table fields.

## 4. Available Actions
- Select branch/cashier.
- Review rankings.
- Export or print.

## 5. Step-by-Step Instructions
1. Select date and optional branch/cashier.
2. Review employee rows.
3. Review rankings.
4. Export if needed.

## 6. Required Information
Valid date and optional filter values.

## 7. Actual System Behavior
The report includes active cashier users and reportable transaction statuses. Net Sales = gross sales - discounts - refunds. Average Sale = net sales / distinct transaction count. The scope also merges active cashier/branch combinations with zero transaction results.

## 8. Permissions and Restrictions
Cashiers must be active and matched to branch scope. Redemptions use shared line rules and do not contribute gross sales.

## 9. Related Pages
- Sales Summary
- Receipts
- Employee Management

## 10. Frequently Asked Questions
- **Does it compare cashiers across branches?** It merges employee and branch scope, with separate employee/branch rows.
- **What is Average Sale?** Net Sales divided by distinct receipts for the employee/branch scope.

## 11. Limitations and Important Notes
It is a performance report, not an individual transaction ledger.

## 12. Source Verification
- `views/owner/reports/sales-by-employee.html`
- `assets/js/sales-by-employee-report.js`
- `backend/services/salesByEmployeeReportService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
