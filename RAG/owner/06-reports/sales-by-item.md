# Sales by Item

## Page Information
- Document ID: owner-sales-by-item
- Page Name: Sales by Item
- User Role: Owner
- Module: Reports
- Source HTML: `views/owner/reports/sales-by-item.html`
- Related JavaScript: `assets/js/sales-by-item-report.js`
- Backend References: `backend/api/shared/receiptReportApi.js`, `backend/services/salesByItemReportService.js`
- Database References: `cashier_transactions`, `cashier_transaction_items`, `products`, `product_store_inventory`
- Verification Status: Fully Verified

## 1. Purpose
Reports sales, quantity, cost, profit, and performance by individual registered item.

## When to Use This Page

Use this page when you need to compare performance among individual products, inspect item-level sales measures, or review the documented top-item and needs-attention rankings. Use Sales Summary for an overall financial overview.

## 2. Page Overview
The report provides item/category/barcode rows, sales metrics, top-item and needs-attention rankings, and report filters.

## 3. Available Features
- Date/store/cashier/time filters.
- Item performance ranking limit.
- Search/table fields.
- Chart and export controls.

## 4. Available Actions
- Apply filters.
- Change result ranking limit.
- Export or print.
- Review item performance details.

## 5. Step-by-Step Instructions
1. Select report filters.
2. Review item sales rows.
3. Review top-item or needs-attention rankings.
4. Export or print if required.

## 6. Required Information
Valid date and optional filter values.

## 7. Actual System Behavior
Only registered active item scope is included. Redeem lines are excluded from sales and identified separately. Shared financial line calculations determine gross, refunds, discounts, net sales, cost, profit, margin, and taxes. Performance ranks sold items by items sold/net-sales logic.

## 8. Permissions and Restrictions
Out-of-access stores are excluded or invalidate store selection according to the report filter.

## 9. Related Pages
- Sales Summary
- Sales by Category
- Redeem Items

## 10. Frequently Asked Questions
- **Which items are ranked?** Sold items, not redemption-only lines.
- **Can deleted/unavailable products appear?** The service restricts the report item scope to registered active inventory in the relevant store scope.

## 11. Limitations and Important Notes
Performance sections are derived rankings, not a direct inventory-stock forecast.

## 12. Source Verification
- `views/owner/reports/sales-by-item.html`
- `assets/js/sales-by-item-report.js`
- `backend/services/salesByItemReportService.js`
- `backend/services/reportCalculationService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
