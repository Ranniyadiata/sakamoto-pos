# Analytics

Last source scan: 2026-06-13

Primary source files: `backend/services/reportCalculationService.js`, `backend/services/salesSummaryReportService.js`, `backend/services/salesByItemReportService.js`, `backend/services/salesByCategoryReportService.js`, `backend/services/salesByEmployeeReportService.js`, `assets/js/report-time-series.js`, `tests/reportTimeSeries.test.js`.

## Purpose

Analytics transform report data into trends, chart series, and comparison metrics for owner and manager decision-making.

## How It Works

Backend report services calculate summary totals and grouped rows. Frontend time-series helpers choose chart granularity and fill empty buckets so charts remain continuous over the selected range.

## Business Logic

- Date ranges of 31 days or fewer use daily granularity.
- Date ranges of 32 through 180 days use weekly granularity.
- Date ranges of 181 through 730 days use monthly granularity.
- Date ranges longer than 730 days use yearly granularity.
- Empty dates or periods are preserved as zero-value buckets.
- Net sales, gross sales, discounts, refunds, tax, COGS, gross profit, and margin are computed from report calculation helpers.

## Important Rules

- Use the same filter set for cards, tables, and charts.
- Time buckets must not skip periods with no sales.
- Refunds and returned quantities must reduce net metrics.
- Inclusive VAT calculation must stay aligned with report calculation service.
- Branch access must be applied before analytics aggregation.

## User Flow

1. User opens an analytics-capable report.
2. User chooses date range and filters.
3. Backend returns grouped data.
4. Frontend selects chart granularity and fills missing buckets.
5. User reads trend cards, charts, and ranked tables.

## Example Scenarios

- Owner selects a 31-day range and sees daily sales trend.
- Manager selects a six-month range and sees weekly or monthly buckets.
- Owner reviews top 10 items by net sales.
- Manager compares gross sales, refunds, and discounts after a promotion.

## Limitations

- Analytics are historical and query-based; there is no streaming analytics layer.
- Browser chart data depends on report API response shape.
- Margins depend on unit cost captured or resolved for each item.
