# Voided Items

## Page Information
- Document ID: owner-voided-items
- Page Name: Voided Items
- User Role: Owner
- Module: Reports
- Source HTML: `views/owner/reports/voided-items.html`
- Related JavaScript: `assets/js/void-reports.js`
- Backend References: `backend/api/shared/receiptReportApi.js`, `backend/services/voidReportService.js`
- Database References: `pos_void_item_audit_logs`, `pos_authorization_audit_logs`, `cashier_transactions`, `products`
- Verification Status: Fully Verified

## 1. Purpose
Reports individual authorized item void activity, quantities, amounts, inventory restoration, and void approvers.

## When to Use This Page

Use this page when you need to inspect authorized voids of individual sale items, including quantities and inventory-restoration status. Use Voided Sales for complete transaction voids.

## 2. Page Overview
The report shows void number, receipt, store, product/SKU/category, quantity, unit/total amount, cashier, authorizer, reason, inventory-restored state, date, and pagination.

## 3. Available Features
- Date/store/cashier/authorized-by/search filters.
- Voided-item analytics and rankings.
- Export/print.

## 4. Available Actions
- Filter/paginate.
- Review void analytics.
- Export or print.

## 5. Step-by-Step Instructions
1. Select date/store/cashier filters.
2. Search or page through void records.
3. Review analytics for ranking and totals.

## 6. Required Information
Optional valid report filters.

## 7. Actual System Behavior
It reads valid void-item authorization audit logs and joins transaction/product context. Totals aggregate voided quantities and distinct void transactions. Voided item and approver rankings are calculated from audit logs.

## 8. Permissions and Restrictions
Branch access is enforced. Analytics include only approved void-item authorization records where applicable.

## 9. Related Pages
- Voided Sales
- Receipts

## 10. Frequently Asked Questions
- **Does it show full-sale voids?** No; use Voided Sales for full transaction voids.
- **Does it show inventory restoration?** The record includes inventory-restored state.

## 11. Limitations and Important Notes
The report is audit-based. It does not reverse or create a transaction.

## 12. Source Verification
- `views/owner/reports/voided-items.html`
- `assets/js/void-reports.js`
- `backend/services/voidReportService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
