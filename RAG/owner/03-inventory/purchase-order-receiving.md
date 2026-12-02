# Purchase Order Receiving

## Page Information

- Document ID: owner-purchase-order-receiving
- Page Name: Purchase Order Receiving
- User Role: Owner
- Module: Inventory
- Source HTML: `views/owner/inventory/purchase-order-receiving.html`
- Related JavaScript: `assets/js/purchase-order-receiving-page.js`, `assets/js/api.js`
- Backend References: `backend/api/shared/inventoryManagementApi.js`, `backend/services/purchaseOrderService.js`
- Database References: `purchase_orders`, `purchase_order_items`, `inventory_batches`, `inventory_history`, `product_store_inventory`
- Verification Status: Fully Verified

## 1. Purpose
Records receipt of purchased products and updates branch inventory for valid received quantities.

## 2. Page Overview
The receiving page loads the order, saved receipt draft, and branch products. It displays ordered, received, and remaining quantities, plus received cost inputs.

## 3. Available Features
- Load saved receipt drafts.
- Enter received quantity/cost.
- Save receiving draft.
- Receive against the order.
- Redirect to order details after receipt.

## 4. Available Actions
- Save Draft.
- Receive.
- Adjust received quantities/costs.
- Cancel and return.

## 5. Step-by-Step Instructions
1. Open Receiving from Purchase Order Details.
2. Review items and remaining quantities.
3. Enter received quantities and costs.
4. Save the draft if leaving temporarily.
5. Select Receive to commit stock.
6. Review the resulting order status.

## 6. Required Information
The order must exist and be receivable. Received quantities cannot exceed remaining valid quantities. Cost values must be usable by the receiving service.

## 7. Actual System Behavior
The page:
- Gets order and receipt draft.
- Loads products for the destination branch.
- Saves draft item values.
- Calls receive with `useSavedDraft: true`.

Backend receiving updates inventory batches and stock and recalculates order status. Partial receipt leaves a partially_received status until total received quantity reaches total quantity.

## 8. Permissions and Restrictions
Branch access and order access are enforced. Previously received quantities remain unchanged if a later delivery is cancelled or corrected according to the service rules.

## 9. Related Pages
- `purchase-order-details.md`
- `purchase-orders.md`

## 10. Frequently Asked Questions
- **Does receiving add stock automatically?** Yes for valid received quantities.
- **Can I receive only part?** Yes; partial receiving is supported.
- **Can I save work before receiving?** Yes, receipt drafts can be saved.

## 11. Limitations and Important Notes
Receiving may create inventory batches and alter purchase cost data according to the implemented receiving service.

## 12. Source Verification
- `views/owner/inventory/purchase-order-receiving.html`
- `assets/js/purchase-order-receiving-page.js`
- `backend/api/shared/inventoryManagementApi.js`
- `backend/services/purchaseOrderService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
