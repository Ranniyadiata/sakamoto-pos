# Inventory Alerts

## Page Information

- Document ID: owner-inventory-alerts
- Page Name: Inventory Alerts
- User Role: Owner
- Module: Inventory
- Source HTML: `views/owner/inventory/inventory-alerts.html`
- Related JavaScript: `assets/js/inventory-alerts-page.js`, `assets/js/api.js`
- Backend References: `backend/api/shared/inventoryAlertsApi.js`, `backend/api/shared/inventoryManagementApi.js`, `backend/services/inventoryAlertService.js`
- Database References: `inventory_batches`, `products`, `product_store_inventory`, `inventory_alert_dispositions`, `stock_adjustments`
- Verification Status: Fully Verified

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

## 8. Permissions and Restrictions
Branch access is enforced by the alert and inventory services. Alert action availability depends on active stores and valid batch/product context.

## 9. Related Pages
- `inventory-valuation.md`
- `stock-adjustments.md`
- `add-stock-adjustment.md`

## 10. Frequently Asked Questions
- **What alerts are included?** Expiry batches, damage alerts, and missing reports.
- **Do alert actions update stock?** Verified disposition workflows use stock-adjustment service behavior.

## 11. Limitations and Important Notes
Exact alert thresholds come from store settings and batch data; this page does not calculate them as a universal fixed threshold.

## 12. Source Verification
- `views/owner/inventory/inventory-alerts.html`
- `assets/js/inventory-alerts-page.js`
- `backend/api/shared/inventoryAlertsApi.js`
- `backend/services/inventoryAlertService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
