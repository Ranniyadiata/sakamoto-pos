# Sales Summary

## Page Information
- Document ID: owner-sales-summary
- Page Name: Sales Summary
- User Role: Owner
- Module: Reports
- Source HTML: `views/owner/reports/sales-summary.html`
- Related JavaScript: `assets/js/sales-summary-report.js`, `assets/js/report-time-series.js`, `assets/js/report-date-range-picker.js`
- Backend References: `backend/api/shared/receiptReportApi.js`, `backend/services/salesSummaryReportService.js`, `backend/services/reportCalculationService.js`
- Database References: `cashier_transactions`, `cashier_transaction_items`, `products`, `product_store_inventory`
- Verification Status: Fully Verified

## 1. Purpose
Summarizes sales financials over a selected date, store, cashier, and time period.

## When to Use This Page

Use this page when you need a high-level view of sales financials for a selected date range, branch, cashier, or time period. Use Sales by Item or Sales by Category when you need a product-level or category-level breakdown.

## 2. Page Overview
The page shows Gross Sales, Refunds, Discounts, Net Sales, and Gross Profit cards; a selectable chart; and a daily table with quantity, cost, margin, and taxes.

## 3. Available Features
- Quick ranges and custom start/end dates.
- Store and cashier filters.
- Optional custom hour range.
- Area, line, and bar chart styles.
- Displayed-fields controls.
- CSV, Excel, and PDF/browser-print exports.
- Pagination.

## 4. Available Actions
- Select metric card to chart it.
- Change chart type.
- Apply filters.
- Hide/show table columns.
- Export visible report data.

## 5. Step-by-Step Instructions
1. Select a date range.
2. Optionally select store and cashier.
3. Optionally select a custom time period.
4. Review summary cards and chart.
5. Export or adjust columns if needed.

## 6. Required Information
Start and end dates are required for manual ranges. Custom time ranges require valid start/end hours.

## 7. Actual System Behavior
Gross Sales excludes redemptions and equals sale quantity × unit price. Refunds are returned sale value less allocated discount share. Discounts are transaction discount allocated by line gross share. Net Sales = Gross Sales - Refunds - Discounts. Cost of Goods = non-returned quantity × unit cost. Gross Profit = Net Sales - Cost of Goods. Margin = Gross Profit / Net Sales × 100 when Net Sales is nonzero. Taxes use transaction/store tax profiles and VAT inclusive-net calculation.

The shared service includes Completed, Paid, Partially Refunded, and Refunded transactions.

## 8. Permissions and Restrictions
Restricted to Owner/Manager report access and authorized branch scope. Invalid/out-of-access stores return no report data.

## 9. Related Pages
- Sales by Category
- Sales by Item
- Sales by Employee
- Receipts

## 10. Frequently Asked Questions
- **How is Net Sales calculated?** Gross Sales minus refunds and discounts.
- **Does it include redemption lines?** No; redemption lines have no sales or discount contribution.
- **Does it rank cashiers?** No; use Sales by Employee for rankings.

## 11. Limitations and Important Notes
Missing chart buckets are shown as zero. Results are operational reporting totals, not an accounting-ledger balance.

## 12. Source Verification
- `views/owner/reports/sales-summary.html`
- `assets/js/sales-summary-report.js`
- `backend/services/salesSummaryReportService.js`
- `backend/services/reportCalculationService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
