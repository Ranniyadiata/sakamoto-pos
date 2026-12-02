# Purchase Orders

## Page Information

- Document ID: owner-purchase-orders
- Page Name: Purchase Orders
- User Role: Owner
- Module: Inventory
- Source HTML: `views/owner/inventory/purchase-orders.html`
- Related JavaScript: Inline purchase-order page script, `assets/js/purchase-orders-page.js`, date-range helpers
- Backend References: `backend/api/shared/inventoryManagementApi.js`, `backend/services/purchaseOrderService.js`
- Database References: `purchase_orders`, `purchase_order_items`, `suppliers`, `stores`, `inventory_batches`, `inventory_history`
- Verification Status: Fully Verified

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
The page loads `GET /api/owner/inventory/purchase-orders` and renders returned order/status data. Status values include draft, created, partially received, received, refunded/resolved completion variants, and cancelled where applicable.

## 8. Permissions and Restrictions
Purchase order records are branch-scoped through the purchase-order service and restricted users cannot access unauthorized branches.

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

## 12. Source Verification
- `views/owner/inventory/purchase-orders.html`
- `assets/js/purchase-orders-page.js`
- `backend/api/shared/inventoryManagementApi.js`
- `backend/services/purchaseOrderService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
