# Voided Items

## Page Information

- Document ID: manager-reports-voided-items
- Page Name: Voided Items
- User Role: Manager
- Module: reports
- Permission Group: reports
- Source HTML: `views/manager/reports/Voided-items.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `reports` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
In the Manager workspace, open Analytics & Reports > Voided Items.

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

## 9. Related Pages

- Voided Sales
- Receipts

## 10. Frequently Asked Questions

- **Does it show full-sale voids?** No; use Voided Sales for full transaction voids.
- **Does it show inventory restoration?** The record includes inventory-restored state.

## 11. Limitations and Important Notes

The report is audit-based. It does not reverse or create a transaction.

## Source Verification
- `views/manager/reports/Voided-items.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
