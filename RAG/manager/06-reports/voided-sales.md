# Voided Sales

## Page Information

- Document ID: manager-reports-voided-sales
- Page Name: Voided Sales
- User Role: Manager
- Module: reports
- Permission Group: reports
- Source HTML: `views/manager/reports/Voided-sales.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `reports` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
In the Manager workspace, open Analytics & Reports > Voided Sales.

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

## 9. Related Pages

- Voided Items
- Receipts

## 10. Frequently Asked Questions

- **Does this show line voids?** No; line voids are in Voided Items.
- **Can it void a sale?** No; it is read-only reporting.

## 11. Limitations and Important Notes

It reports audit snapshots and resolved transaction fields; it does not recompute or execute a void.

## Source Verification
- `views/manager/reports/Voided-sales.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
