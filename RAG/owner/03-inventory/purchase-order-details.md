# Purchase Order Details

## Page Information

- Document ID: owner-purchase-order-details
- Page Name: Purchase Order Details
- User Role: Owner
- Module: Inventory
- Source HTML: `views/owner/inventory/purchase-order-details.html`
- Related JavaScript: Inline purchase-order detail script, `assets/js/api.js`
- Backend References: `backend/api/shared/inventoryManagementApi.js`, `backend/services/purchaseOrderService.js`
- Database References: `purchase_orders`, `purchase_order_items`, `supplier_returns`, `inventory_history`
- Verification Status: Fully Verified

## 1. Purpose
Displays a purchase order and provides receive, edit, duplicate, cancel, PDF, supplier-PDF, and email actions.

## 2. Page Overview
The detail page shows supplier, branch, order dates, status, progress, item quantities, received quantities, missing quantities, and costs.

## 3. Available Features
- View order progress and item-level received totals.
- Receive remaining items.
- Edit an order.
- Duplicate order.
- Cancel order.
- Download owner/supplier PDFs.
- Send order email.

## 4. Available Actions
- Receive
- Edit
- Duplicate
- Save PDF
- Supplier PDF
- Send Email
- Cancel Purchase Order

## 5. Step-by-Step Instructions
1. Open an order from Purchase Orders.
2. Review item and received quantities.
3. Select Receive for partial or remaining delivery.
4. Use the more menu for duplicate/PDF.
5. Cancel only according to the cancellation workflow.

## 6. Required Information
Receiving requires item quantities and costs/draft values as validated by the receiving workflow.

## 7. Actual System Behavior
The page loads `GET /api/owner/inventory/purchase-orders/:id`. It derives order completion from status or received quantity. Cancel does not revert previously received stock.

Receive calls `POST /api/owner/inventory/purchase-orders/:id/receive`.

## 8. Permissions and Restrictions
Unauthorized branches and invalid order IDs are rejected. Receive is hidden when the order is already complete.

## 9. Related Pages
- `purchase-orders.md`
- `purchase-order-receiving.md`
- `add-purchase-order.md`

## 10. Frequently Asked Questions
- **Can I receive a partial order?** Yes.
- **What happens to earlier received stock if cancellation follows?** Previously received stock remains unchanged.

## 11. Limitations and Important Notes
Refunded/resolved completion states are handled by separate purchasing workflows.

## 12. Source Verification
- `views/owner/inventory/purchase-order-details.html`
- `backend/api/shared/inventoryManagementApi.js`
- `backend/services/purchaseOrderService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
