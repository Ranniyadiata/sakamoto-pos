# Sales by Category

## Page Information

- Document ID: manager-reports-sales-by-category
- Page Name: Sales by Category
- User Role: Manager
- Module: reports
- Permission Group: reports
- Source HTML: `views/manager/reports/Sales-by-category.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `reports` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
In the Manager workspace, open Analytics & Reports > Sales by Category.

## 1. Purpose

Ranks and summarizes sales results by product category and separates redemption activity.

## When to Use This Page

Use this page when you need to compare sales totals across product categories and distinguish sale activity from redemption activity. Use Sales by Item for individual product detail.

## 2. Page Overview

The report shows category/type rows and financial totals plus store, employee, date, and time filters.

## 3. Available Features

- Date and custom time filtering.
- Store and cashier filtering.
- Search/table controls.
- Category sales ranking and chart/table export.

## 4. Available Actions

- Apply filters.
- Change chart/table fields.
- Export CSV/Excel or print as PDF where implemented.

## 5. Step-by-Step Instructions

1. Choose date, branch, cashier, and optional time.
2. Review category totals.
3. Export or print the report.

## 6. Required Information

Date range is required by the shared report filter. Optional store/cashier/time filters must be valid.

## 7. Actual System Behavior

Only reportable sale statuses are included. Each line uses shared line calculations. Rows are grouped by category plus Sale/Redemption type and sorted by Net Sales descending. Categories missing a transaction category fall back to product category or Uncategorized.

## 9. Related Pages

- Sales Summary
- Sales by Item

## 10. Frequently Asked Questions

- **Are redemptions included in sales?** No; redemption rows are identified separately and contribute no revenue or discounts.
- **What if a product has no category?** It appears as Uncategorized.

## 11. Limitations and Important Notes

The report aggregates categories, not individual receipt-level records.

## Source Verification
- `views/manager/reports/Sales-by-category.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
