# Add Transfer Order

## Page Information

- Document ID: owner-add-transfer-order
- Page Name: Add Transfer Order
- User Role: Owner
- Module: Inventory
- Source HTML: `views/owner/inventory/add-transfer-order.html`
- Related JavaScript: `assets/js/add-transfer-order-page.js`, `assets/js/api.js`
- Backend References: `backend/api/shared/inventoryManagementApi.js`, `backend/services/transferOrderService.js`
- Database References: `transfer_orders`, `transfer_order_items`, `product_store_inventory`, `stores`
- Verification Status: Fully Verified

## 1. Purpose
Creates a direct stock transfer order between two branches.

## 2. Page Overview
The form loads products and branches, shows source/destination selection, transfer date/notes, item quantities, and save actions.

## 3. Available Features
- Select source and destination branches.
- Search/select products.
- Enter transfer quantities.
- Validate branch access.
- Save a transfer order.

## 4. Available Actions
- Select source branch.
- Select destination branch.
- Add items.
- Enter quantities.
- Save/Create Transfer.
- Cancel.

## 5. Step-by-Step Instructions
1. Open Add Transfer Order.
2. Select a valid source branch and destination branch.
3. Add products and quantities.
4. Review access and available stock.
5. Save the transfer.

## 6. Required Information
- Different source/destination branches.
- At least one valid product.
- Positive quantity.
- Branches accessible to the signed-in user.

## 7. Actual System Behavior
`POST /api/owner/inventory/transfer-orders` validates branch access and item quantities. It creates a transfer order with source/destination and item records.

## 8. Permissions and Restrictions
Unauthorized branch selections are rejected. The service may reject inactive source/destination branches or unavailable stock.

## 9. Related Pages
- `transfer-items.md`
- `transfer-receiving.md`

## 10. Frequently Asked Questions
- **Does creating a transfer immediately deduct source stock?** A separate dispatch/receive workflow governs source deduction in verified transfer logic; do not assume creation alone deducts.
- **Can source equal destination?** No.

## 11. Limitations and Important Notes
Direct transfer status/dispatch behavior must be read with `transfer-receiving.md`.

## 12. Source Verification
- `views/owner/inventory/add-transfer-order.html`
- `assets/js/add-transfer-order-page.js`
- `backend/services/transferOrderService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
