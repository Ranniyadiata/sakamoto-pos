# Add Purchase Order

## Page Information

- Document ID: owner-add-purchase-order
- Page Name: Add Purchase Order
- User Role: Owner
- Module: Inventory
- Source HTML: `views/owner/inventory/add-purchase-order.html`
- Related JavaScript: Inline purchase-order form script, `assets/js/api.js`
- Backend References: `backend/api/shared/inventoryManagementApi.js`, `backend/services/purchaseOrderService.js`
- Database References: `purchase_orders`, `purchase_order_items`, `suppliers`, `stores`, `product_store_inventory`
- Verification Status: Fully Verified

## 1. Purpose
Creates or edits a purchase order for selected supplier, branch, delivery date, notes, and products.

## 2. Page Overview
The form loads suppliers, products, and stores, then provides item selection, quantities, purchase cost, totals, Save as Draft, Create, and Cancel actions.

## 3. Available Features
- Edit an existing order when opened in edit mode.
- Select supplier and branch.
- Search/add products.
- Enter quantities and costs.
- Save draft or create.
- Duplicate values when supported.

## 4. Available Actions
- Save as Draft.
- Create.
- Save Changes in edit mode.
- Add/remove items.
- Cancel.

## 5. Step-by-Step Instructions
1. Open Add Purchase Order.
2. Select supplier and destination branch.
3. Enter delivery date and notes if required by workflow.
4. Add products and quantities.
5. Review totals.
6. Save as Draft or Create.

## 6. Required Information
The service/form validates supplier, destination branch, order date, and at least one valid item. Item quantity and cost rules are validated before submission.

## 7. Actual System Behavior
Create calls `POST /api/owner/inventory/purchase-orders`. Edit calls `PUT /api/owner/inventory/purchase-orders/:id`. The service stores the order and items and may return a draft or created status according to the submitted save mode.

## 8. Permissions and Restrictions
The destination branch must be accessible and active. Unauthorized branch selection is rejected.

## 9. Related Pages
- `purchase-orders.md`
- `purchase-order-details.md`
- `suppliers.md`

## 10. Frequently Asked Questions
- **Can I save without sending?** The page provides Save as Draft.
- **Can I edit after creation?** Edit mode uses update purchase-order.

## 11. Limitations and Important Notes
Creating a draft does not receive or add stock.

## 12. Source Verification
- `views/owner/inventory/add-purchase-order.html`
- `backend/api/shared/inventoryManagementApi.js`
- `backend/services/purchaseOrderService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
