# Inventory Alerts

## Page Information

- Document ID: manager-inventory-inventory-alerts
- Page Name: Inventory Alerts
- User Role: Manager
- Module: inventory
- Permission Group: inventory
- Source HTML: `views/manager/inventory-management/inventory-alerts.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `inventory` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
In the Manager workspace, open Inventory Management > Inventory Alerts.

## 1. Purpose

Displays expiry, damage, and missing inventory alerts and records inventory dispositions.

## 2. Page Overview

The page loads expiry batches, alert settings, damage alerts, and missing-report alerts. It provides status and branch context for alert handling.

## 3. Available Features

- View expiry-batch alerts.
- View damage alerts.
- View missing inventory reports.
- Record donation, disposal, or disposition actions.
- Save disposition records that create stock-adjustment activity.

## 4. Available Actions

- Review an alert.
- Select an action/disposition.
- Enter a reason and required confirmation.
- Submit the disposition.

## 5. Step-by-Step Instructions

1. Open Inventory Alerts.
2. Review expiry, damage, and missing sections.
3. Select an alert requiring disposition.
4. Enter the required reason and confirmation.
5. Submit to record the disposition and inventory movement.

## 6. Required Information

Required fields depend on the alert action, including product/branch context, action, reason, and safety confirmation where the service requires it.

## 7. Actual System Behavior

The page calls expiry, settings, damage, and missing APIs and reports combined load failures clearly. Disposition calls are sent to the alert disposition API, and the service records an inventory disposition or stock adjustment.

## 9. Related Pages

- `inventory-valuation.md`
- `stock-adjustments.md`
- `add-stock-adjustment.md`

## 10. Frequently Asked Questions

- **What alerts are included?** Expiry batches, damage alerts, and missing reports.
- **Do alert actions update stock?** Verified disposition workflows use stock-adjustment service behavior.

## 11. Limitations and Important Notes

Exact alert thresholds come from store settings and batch data; this page does not calculate them as a universal fixed threshold.

## Source Verification
- `views/manager/inventory-management/inventory-alerts.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
