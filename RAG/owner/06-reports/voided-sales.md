# Voided Sales

## Page Information
- Document ID: owner-voided-sales
- Page Name: Voided Sales
- User Role: Owner
- Module: Reports
- Source HTML: `views/owner/reports/voided-sales.html`
- Related JavaScript: `assets/js/void-reports.js`
- Backend References: `backend/api/shared/receiptReportApi.js`, `backend/services/voidReportService.js`
- Database References: `pos_void_sale_audit_logs`, `pos_authorization_audit_logs`, `cashier_transactions`
- Verification Status: Fully Verified

## 1. Purpose
Reports complete-sale void activity and the original transaction financial snapshot.

## When to Use This Page

Use this page when you need to inspect an authorized void of an entire sale and its recorded financial snapshot. Use Voided Items for voids limited to individual lines.

## 2. Page Overview
The report shows void number, receipt, store, original/final amount, discount/tax, cashier, authorizer, reason, and void date.

## 3. Available Features
- Date/store/cashier/time/search filters.
- Voided-sale summary/rankings.
- Export/print.

## 4. Available Actions
- Filter/paginate.
- Review voided sale records.
- Export or print.

## 5. Step-by-Step Instructions
1. Select report filters.
2. Search or page through voided sale records.
3. Review snapshot financial values and authorization context.

## 6. Required Information
Valid optional report filters.

## 7. Actual System Behavior
The service reads valid full-sale void audit records and resolves matching transaction context where possible. Values include original total, discount, tax, and final amount captured or derived from audit detail.

## 8. Permissions and Restrictions
Branch access is enforced. The report does not grant void or reversal permissions.

## 9. Related Pages
- Voided Items
- Receipts

## 10. Frequently Asked Questions
- **Does this show line voids?** No; line voids are in Voided Items.
- **Can it void a sale?** No; it is read-only reporting.

## 11. Limitations and Important Notes
It reports audit snapshots and resolved transaction fields; it does not recompute or execute a void.

## 12. Source Verification
- `views/owner/reports/voided-sales.html`
- `assets/js/void-reports.js`
- `backend/services/voidReportService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
