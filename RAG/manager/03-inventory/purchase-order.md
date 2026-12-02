# Purchase Order

## Page Information

- Document ID: manager-inventory-purchase-order
- Page Name: Purchase Order
- User Role: Manager
- Module: inventory
- Permission Group: inventory
- Source HTML: `views/manager/inventory-management/purchase-order.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `inventory` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
In the Manager workspace, open Purchasing > Purchase Order.

## 1. Purpose

Lists purchase orders and provides navigation to creation, details, receiving, duplication, PDF, and cancellation workflows.

## 2. Page Overview

The page includes purchase-order search, date filters, store/supplier context, status information, rows, pagination, and an Add Purchase Order action.

## 3. Available Features

- View purchase orders.
- Filter by date and available report controls.
- Open an order's details.
- Create a purchase order.
- Duplicate or print where supported from details.

## 4. Available Actions

- Add Purchase Order.
- Open order details.
- Filter by date/store.
- Use pagination.

## 5. Step-by-Step Instructions

1. Open Purchase Orders.
2. Filter the order list if needed.
3. Select an order to open its details.
4. Use Add Purchase Order to create an order.

## 6. Required Information

No list-level form is required. Creating an order requires supplier/store/item details described in `add-purchase-order.md`.

## 7. Actual System Behavior

The page loads `GET /api/manager/inventory/purchase-orders` and renders returned order/status data. Status values include draft, created, partially received, received, refunded/resolved completion variants, and cancelled where applicable.

## 9. Related Pages

- `add-purchase-order.md`
- `purchase-order-details.md`
- `purchase-order-receiving.md`
- `suppliers.md`

## 10. Frequently Asked Questions

- **How do I create a purchase order?** Use Add Purchase Order.
- **How do I receive an order?** Open details and use Receive.
- **Can an order be partially received?** Yes; receiving supports partial quantities and the status changes to partially received.

## 11. Limitations and Important Notes

The list is a navigation/report page. Receiving and status changes occur from detail/receiving workflows.

## Source Verification
- `views/manager/inventory-management/purchase-order.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
