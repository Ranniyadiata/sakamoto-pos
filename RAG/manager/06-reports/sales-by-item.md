# Sales by Item

## Page Information

- Document ID: manager-reports-sales-by-item
- Page Name: Sales by Item
- User Role: Manager
- Module: reports
- Permission Group: reports
- Source HTML: `views/manager/reports/Sale-by-item.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `reports` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
In the Manager workspace, open Analytics & Reports > Sales by Item.

## 1. Purpose

Reports sales, quantity, cost, profit, and performance by individual registered item.

## When to Use This Page

Use this page when you need to compare performance among individual products, inspect item-level sales measures, or review the documented top-item and needs-attention rankings. Use Sales Summary for an overall financial overview.

## 2. Page Overview

The report provides item/category/barcode rows, sales metrics, top-item and needs-attention rankings, and report filters.

## 3. Available Features

- Date/store/cashier/time filters.
- Item performance ranking limit.
- Search/table fields.
- Chart and export controls.

## 4. Available Actions

- Apply filters.
- Change result ranking limit.
- Export or print.
- Review item performance details.

## 5. Step-by-Step Instructions

1. Select report filters.
2. Review item sales rows.
3. Review top-item or needs-attention rankings.
4. Export or print if required.

## 6. Required Information

Valid date and optional filter values.

## 7. Actual System Behavior

Only registered active item scope is included. Redeem lines are excluded from sales and identified separately. Shared financial line calculations determine gross, refunds, discounts, net sales, cost, profit, margin, and taxes. Performance ranks sold items by items sold/net-sales logic.

## 9. Related Pages

- Sales Summary
- Sales by Category
- Redeem Items

## 10. Frequently Asked Questions

- **Which items are ranked?** Sold items, not redemption-only lines.
- **Can deleted/unavailable products appear?** The service restricts the report item scope to registered active inventory in the relevant store scope.

## 11. Limitations and Important Notes

Performance sections are derived rankings, not a direct inventory-stock forecast.

## Source Verification
- `views/manager/reports/Sale-by-item.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
