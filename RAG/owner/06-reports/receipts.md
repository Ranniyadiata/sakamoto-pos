# Receipts

## Page Information
- Document ID: owner-receipts
- Page Name: Receipts
- Navigation Label: Receipts & Refunds
- User Role: Owner
- Module: Reports
- Source HTML: `views/owner/reports/receipts.html`
- Related JavaScript: `assets/js/receipts-report.js`, `assets/js/receipt-renderer.js`, `assets/js/receipt-qr.js`
- Backend References: `backend/api/shared/receiptReportApi.js`, `backend/services/receiptReportService.js`, `backend/services/receiptWorkflowService.js`
- Database References: `cashier_transactions`, `cashier_transaction_items`, `refund_audit`, customer and loyalty tables
- Verification Status: Fully Verified

## 1. Purpose
Lists completed/paid/refunded/partially refunded/voided or cancelled receipt records and provides receipt detail/refund workflows.

## When to Use This Page

Use this page when you need to find and inspect an individual receipt, review its payment or refund details, or start an eligible refund workflow. Use Sales Summary for aggregated financial totals.

## 2. Page Overview
The report shows receipt number, date, store, cashier, customer, payment method/status, totals, transaction status, loyalty data, and refund information.

## 3. Available Features
- Date/store/cashier/payment/status/search filters.
- Receipt detail rendering.
- QR-related receipt features.
- Refund actions through the authorized workflow.
- Export and print.

## 4. Available Actions
- Search/filter receipts.
- Open receipt details.
- Print or export report.
- Start or authorize refund where permitted.

## 5. Step-by-Step Instructions
1. Select report filters.
2. Open a matching receipt.
3. Review payment, discount, tax, item, and refund details.
4. Use refund controls only for eligible transaction status and authorization.

## 6. Required Information
Refund actions require applicable receipt/item quantities and authorization reason/signals.

## 7. Actual System Behavior
The report includes closed receipt statuses: Completed, Paid, Partially Refunded, Refunded, Voided, Cancelled. It calculates gross sales and stored refund totals from transaction items and transaction fields. Opening a receipt loads full detail and item/refund data.

## 8. Permissions and Restrictions
Receipt access and refund authorization remain role/store restricted. A refund uses transaction status and authorization checks.

## 9. Related Pages
- Sales Summary
- Voided Sales
- Voided Items

## 10. Frequently Asked Questions
- **Does Receipts include voids?** It includes Voided and Cancelled records along with reportable and refunded sales.
- **Can I refund any receipt?** No; status, item eligibility, and authorization rules apply.

## 11. Limitations and Important Notes
The report is a receipt ledger view, not the Sales Summary calculation report.

## 12. Source Verification
- `views/owner/reports/receipts.html`
- `assets/js/receipts-report.js`
- `backend/services/receiptReportService.js`
- `backend/services/receiptWorkflowService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
