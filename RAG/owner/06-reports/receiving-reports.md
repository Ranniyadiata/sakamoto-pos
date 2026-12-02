# Receiving Reports

## Page Information
- Document ID: owner-receiving-reports
- Page Name: Receiving Reports
- User Role: Owner
- Module: Reports
- Source HTML: `views/owner/reports/receiving-reports.html`
- Related JavaScript: `assets/js/receiving-reports.js`
- Backend References: `backend/api/shared/receiptReportApi.js`, `backend/services/receivingReportService.js`, `backend/services/receivingReportPdfService.js`
- Database References: `transfer_orders`, `transfer_order_items`, receiving inspections and evidence
- Verification Status: Fully Verified

## 1. Purpose
Reports completed/partial transfer receiving results with source/destination, quantities, status, and receiver.

## When to Use This Page

Use this page to review recorded transfer receiving outcomes, including good, damaged, and missing quantities, and to export selected reports. It is not the purchase-order receiving workflow.

## 2. Page Overview
The page shows receiving date, transfer number, sender/receiver, from/to branch, total/good/damaged/missing quantities, status, and pagination.

## 3. Available Features
- Date range and branch/status/receiver/search filters.
- Sort controls.
- Selection of report records.
- PDF export.

## 4. Available Actions
- Filter/search/sort.
- Open receiving details.
- Select rows.
- Export selected receiving reports to PDF.

## 5. Step-by-Step Instructions
1. Select date branch/status/receiver filters.
2. Review receiving rows.
3. Select required reports.
4. Export to PDF.
5. Open a row for detail.

## 6. Required Information
Optional filters. PDF export requires selected identifiers.

## 7. Actual System Behavior
Only transfer statuses partially_received, completed, completed_with_issues, resolved, and rejected are included. Totals aggregate item quantity, good, damaged, and missing quantities.

## 8. Permissions and Restrictions
Receiving reports are Owner-only and branch-access filtered. Details require Owner role.

## 9. Related Pages
- Receiving Report Details
- Transfer Items
- Transfer Receiving

## 10. Frequently Asked Questions
- **What is good quantity?** Received quantity not damaged.
- **What is accounted quantity?** Good + damaged + missing.

## 11. Limitations and Important Notes
This report is for transfer receiving, not supplier purchase receiving or physical purchase orders.

## 12. Source Verification
- `views/owner/reports/receiving-reports.html`
- `assets/js/receiving-reports.js`
- `backend/services/receivingReportService.js`
- `backend/services/receivingReportPdfService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
