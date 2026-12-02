# Receipts

## Page Information

- Document ID: manager-reports-receipts
- Page Name: Receipts
- Navigation Label: Receipts & Refunds
- User Role: Manager
- Module: reports
- Permission Group: reports
- Source HTML: `views/manager/reports/Receipts.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `reports` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
In the Manager workspace, open Analytics & Reports > Receipts & Refunds.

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

## 9. Related Pages

- Sales Summary
- Voided Sales
- Voided Items

## 10. Frequently Asked Questions

- **Does Receipts include voids?** It includes Voided and Cancelled records along with reportable and refunded sales.
- **Can I refund any receipt?** No; status, item eligibility, and authorization rules apply.

## 11. Limitations and Important Notes

The report is a receipt ledger view, not the Sales Summary calculation report.

## Source Verification
- `views/manager/reports/Receipts.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
