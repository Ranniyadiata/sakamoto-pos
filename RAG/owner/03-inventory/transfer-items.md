# Transfer Items

## Page Information

- Document ID: owner-transfer-items
- Page Name: Transfer Items
- User Role: Owner
- Module: Inventory
- Source HTML: `views/owner/inventory/transfer-items.html`
- Related JavaScript: `assets/js/transfer-orders-list-page.js`, `assets/js/api.js`, pagination/date helpers
- Backend References: `backend/api/shared/inventoryManagementApi.js`, `backend/services/transferOrderService.js`
- Database References: `transfer_orders`, `transfer_order_items`, `transfer_exceptions`, `product_store_inventory`
- Verification Status: Fully Verified

## 1. Purpose
Lists generated transfer orders and provides review, receiving, cancellation, rejection, and issue-resolution actions.

## 2. Page Overview
The page provides transfer filters, date controls, transfer table, status, source/destination branches, quantities, details modal, and transfer actions.

## 3. Available Features
- List transfer orders.
- Filter/search and paginate.
- View source/destination, quantities, status, and issues.
- Receive approved/dispatched transfers.
- Cancel, reject, or resolve exceptions where permitted.

## 4. Available Actions
- Open transfer details.
- Receive.
- Cancel.
- Reject.
- Resolve transfer exceptions.

## 5. Step-by-Step Instructions
1. Open Transfer Items.
2. Filter or search for a transfer.
3. Open transfer details.
4. Receive, cancel, reject, or resolve issues according to status and branch access.

## 6. Required Information
Receiving requires item-level received/damaged/missing quantities. Exception resolution requires resolution type and notes where applicable.

## 7. Actual System Behavior
The list loads `GET /api/owner/inventory/transfer-orders`.

Receive calls `POST /api/owner/inventory/transfer-orders/:id/receive`.

Status/cancel/resolution APIs update transfer state and linked inventory/exception records.

## 8. Permissions and Restrictions
Branch access and transfer status determine action availability. Closed transfer statuses cannot be received again.

## 9. Related Pages
- `transfer-receiving.md`
- `transfer-requests.md`
- `add-transfer-order.md`

## 10. Frequently Asked Questions
- **How do I see source and destination?** Open the transfer details.
- **Can every transfer be received?** Only approved/partially received states are receivable.
- **Can I resolve damaged/missing items?** The transfer exception workflow provides resolution types.

## 11. Limitations and Important Notes
The list merges direct transfer and request-generated transfers.

## 12. Source Verification
- `views/owner/inventory/transfer-items.html`
- `assets/js/transfer-orders-list-page.js`
- `backend/services/transferOrderService.js`
- `backend/api/shared/inventoryManagementApi.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
