# Sales by Employee

## Page Information

- Document ID: manager-reports-sales-by-employee
- Page Name: Sales by Employee
- Navigation Label: Sales by Cashier
- User Role: Manager
- Module: reports
- Permission Group: reports
- Source HTML: `views/manager/reports/Sales-by-employee.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `reports` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
In the Manager workspace, open Analytics & Reports > Sales by Cashier.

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

## 9. Related Pages

- Sales Summary
- Receipts
- Employee Management

## 10. Frequently Asked Questions

- **Does it compare cashiers across branches?** It merges employee and branch scope, with separate employee/branch rows.
- **What is Average Sale?** Net Sales divided by distinct receipts for the employee/branch scope.

## 11. Limitations and Important Notes

It is a performance report, not an individual transaction ledger.

## Source Verification
- `views/manager/reports/Sales-by-employee.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
