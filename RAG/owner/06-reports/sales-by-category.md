# Sales by Category

## Page Information
- Document ID: owner-sales-by-category
- Page Name: Sales by Category
- User Role: Owner
- Module: Reports
- Source HTML: `views/owner/reports/sales-by-category.html`
- Related JavaScript: `assets/js/sales-by-category-report.js`
- Backend References: `backend/api/shared/receiptReportApi.js`, `backend/services/salesByCategoryReportService.js`, `backend/services/reportCalculationService.js`
- Database References: `cashier_transactions`, `cashier_transaction_items`, `products`, `product_store_inventory`
- Verification Status: Fully Verified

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

## 8. Permissions and Restrictions
Branch and employee filter options are access-scoped.

## 9. Related Pages
- Sales Summary
- Sales by Item

## 10. Frequently Asked Questions
- **Are redemptions included in sales?** No; redemption rows are identified separately and contribute no revenue or discounts.
- **What if a product has no category?** It appears as Uncategorized.

## 11. Limitations and Important Notes
The report aggregates categories, not individual receipt-level records.

## 12. Source Verification
- `views/owner/reports/sales-by-category.html`
- `assets/js/sales-by-category-report.js`
- `backend/services/salesByCategoryReportService.js`
- `backend/services/reportCalculationService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
