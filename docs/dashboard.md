# Dashboard

Last source scan: 2026-06-13

Primary source files: `views/owner/*`, `views/manager/*`, `views/cashier/dashboard.html`, `views/customer/dashboard.html`, `assets/js/api.js`, `assets/js/report-time-series.js`, `backend/services/customerLoyaltyService.js`, `backend/services/shiftSummaryService.js`, `backend/api/shared/receiptReportApi.js`.

## Purpose

Dashboards are the role-specific starting points for daily operations, reporting, checkout, and customer loyalty.

## How It Works

Login redirects users by role. Owner and manager users land in their dashboard/report workspace. Cashiers open the POS dashboard after branch selection. Customers open a loyalty dashboard showing account details, points, QR code, and reward options.

The shared API client polls product inventory sync state and dispatches browser events so open pages can refresh product, category, and inventory data.

## Business Logic

Owner and manager dashboards rely mainly on report APIs and module pages. Cashier dashboard is operational: it builds active transactions, calls sale and hold APIs, loads receipt settings, and handles loyalty lookup. Customer dashboard auto-creates a loyalty account if one is missing.

## Important Rules

- Protected pages set no-store cache headers so locked or logged-out sessions cannot expose stale POS pages.
- Cashier dashboard requires active branch context.
- Customer dashboard requires customer role.
- Shift summary cards appear only after successful owner or manager authorization.
- Product and category update markers are written into browser storage for cross-tab refresh.

## User Flow

1. User logs in.
2. Server redirects by role and cashier branch state.
3. Dashboard page loads role-specific data.
4. User selects a module or completes a transaction workflow.
5. Shared API error handling redirects or locks the UI when the session state changes.

## Example Scenarios

- Owner opens sales summary and filters by branch and date.
- Manager reviews inventory valuation after receiving purchase orders.
- Cashier opens dashboard, resumes a held order, then completes checkout.
- Customer opens dashboard and presents the QR code to earn points.

## Limitations

- Dashboard freshness depends on polling and browser storage events, not live sockets.
- Owner and manager dashboards are module-driven rather than one single metrics endpoint.
- Cashier dashboard contains a large amount of inline logic, so POS behavior changes may require updating both frontend and service docs.

