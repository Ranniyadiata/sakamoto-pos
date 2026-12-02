# Receiving Report Details

## Page Information
- Document ID: owner-receiving-report-details
- Page Name: Receiving Report Details
- User Role: Owner
- Module: Reports
- Source HTML: `views/owner/reports/receiving-report-details.html`
- Related JavaScript: `assets/js/receiving-report-details.js`
- Backend References: `backend/api/shared/receiptReportApi.js`, `backend/services/receivingReportService.js`
- Database References: `transfer_orders`, `transfer_order_items`, receiving inspections/evidence, `inventory_history`
- Verification Status: Fully Verified

## 1. Purpose
Displays item-level and timeline details for one receiving report.

## When to Use This Page

Use this page when you need the item-level inspection, evidence, resolution, or timeline for a specific transfer receiving report. Use Receiving Reports to search and select report records.

## 2. Page Overview
The page shows transfer metadata, sender/receiver, source/destination branches, item quantities, inspection notes/issues, evidence, resolution, and timeline.

## 3. Available Features
- View item good/damaged/missing totals.
- View inspections.
- View evidence paths.
- View resolution status/notes.
- View timeline.
- Download/print where implemented.

## 4. Available Actions
- Open from Receiving Reports.
- Review details.
- Navigate back.

## 5. Step-by-Step Instructions
1. Open a transfer report row.
2. Review transfer/item totals.
3. Review inspections and resolutions.
4. Review timeline.

## 6. Required Information
A valid transfer ID or transfer number identifier.

## 7. Actual System Behavior
`GET /api/owner/reports/receiving-reports/:identifier` loads transfer, item totals, inspections/evidence, resolutions, and inventory timeline. Owner branch access is enforced.

## 8. Permissions and Restrictions
Owner-only route. Receiving status and identifier must match an authorized transfer.

## 9. Related Pages
- Receiving Reports
- Transfer Receiving
- Transfer Items

## 10. Frequently Asked Questions
- **Does it change receiving status?** No; it is detail/report viewing.
- **Does it show evidence?** Yes, when inspection evidence records are available.

## 11. Limitations and Important Notes
The detail page does not execute receiving or exception resolution.

## 12. Source Verification
- `views/owner/reports/receiving-report-details.html`
- `assets/js/receiving-report-details.js`
- `backend/services/receivingReportService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
