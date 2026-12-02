# Redeem Items

## Page Information

- Document ID: manager-reports-redeem-items
- Page Name: Redeem Items
- User Role: Manager
- Module: reports
- Permission Group: reports
- Source HTML: `views/manager/reports/Redeem-items.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `reports` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
In the Manager workspace, open Analytics & Reports > Redeem Items.

## 1. Purpose

Reports completed reward redemptions and loyalty points consumed.

## When to Use This Page

Use this page when you need to review completed reward claims and the loyalty points consumed. Use Redeemable Items to manage reward offers rather than report completed claims.

## 2. Page Overview

The report shows claimed reward records, customer, points used, redemption code, cashier/branch, and claimed date. It includes summary and ranking analytics.

## 3. Available Features

- Date/store/cashier/time filters.
- Search.
- Total redemption, unique customer, and points-used summaries.
- Most-redeemed item/customer/cashier insights.

## 4. Available Actions

- Apply filters.
- Search.
- Export or print.

## 5. Step-by-Step Instructions

1. Select date and store/cashier/time filters.
2. Search reward/customer details.
3. Review claimed redemptions and analytics.

## 6. Required Information

Optional filters and date range.

## 7. Actual System Behavior

The service includes only reward claims with status `claimed`. Totals count completed redemptions, distinct customer accounts, and sum `points_used`.

## 9. Related Pages

- Redeemable Items
- Customer Loyalty
- Receipts

## 10. Frequently Asked Questions

- **Does pending redemption appear?** No; only status `claimed`.
- **Are loyalty points deducted?** Points used is captured from the completed claim record.

## 11. Limitations and Important Notes

The report does not represent pending redemption offers or customer balance totals.

## Source Verification
- `views/manager/reports/Redeem-items.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
