# Reports

Last source scan: 2026-06-13

Primary source files: `backend/api/shared/receiptReportApi.js`, `backend/services/receiptReportService.js`, `backend/services/reportCalculationService.js`, `backend/services/discountReportService.js`, `backend/services/loyaltyReportService.js`, `backend/services/voidReportService.js`, `backend/services/salesByEmployeeReportService.js`, `backend/services/salesByCategoryReportService.js`, `backend/services/salesByItemReportService.js`, `assets/js/receipts-report.js`, `assets/js/report-time-series.js`.

## Purpose

Reports give owner and manager users operational visibility into sales, receipts, discounts, loyalty activity, refunds, voids, employees, categories, and items.

## How It Works

Report APIs are exposed under `/api/owner/reports` and `/api/manager/reports`. Each report accepts query filters such as date range, store, employee, search, sort, and time range. Service-layer access filters restrict managers to assigned branches.

Owner and manager navigation includes the Redeem Items report. It reports reward-claim/redemption activity from the loyalty report service; it is separate from the Redeemable Items catalog used to configure rewards. Current business records and filter values come from the authorized report API, not this static guide.

## Business Logic

- Reportable sale statuses include `Completed`, `Paid`, `Partially Refunded`, and `Refunded`.
- Receipt reports also include closed statuses such as `Voided` and `Cancelled`.
- Tax calculations use the tax profile snapshot stored on the transaction, or configured tax settings when a snapshot is unavailable. The default profile is Non-VAT at 0%; there is no universal 12 percent rate for every branch.
- Net sales subtract discounts and refunds from gross sales.
- Item, category, and employee metrics prorate transaction-level discounts across line items.
- COGS and margin use item unit cost and non-refunded quantity.
- Void reports read item and sale void audit logs.

## Important Rules

- Branch access filters must be applied to every report.
- Refund-aware metrics should use returned quantities and refund audit where available.
- Historical receipt profile and tax profile snapshots may differ from current settings.
- Owner users can see all stores; restricted managers see only assigned stores.
- Date and time filters should be applied consistently across chart and table data.

## User Flow

1. Owner or manager opens a report page.
2. Frontend requests filter options and report rows.
3. User selects store, employee, date, or search filters.
4. Backend calculates summary, rows, and chart series.
5. Frontend renders tables, cards, and charts.

## Example Scenarios

- Owner reviews sales summary for all branches this month.
- Manager views sales by employee for one assigned branch.
- Owner checks all voided sales with approver and reason details.
- Manager filters receipt history by cashier and date range.

## Limitations

- Reports depend on transaction and item data being complete at the time of sale.
- Tax reports reflect transaction tax-profile snapshots and are not a source of current per-branch tax settings. Use authorized current settings for present-day branch configuration.
- Some report services calculate from transaction records rather than a separate accounting ledger.
