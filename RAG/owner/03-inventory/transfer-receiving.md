# Transfer Receiving

## Page Information

- Document ID: owner-transfer-receiving
- Page Name: Transfer Receiving
- User Role: Owner
- Module: Inventory
- Source HTML: `views/owner/inventory/transfer-receiving.html`
- Related JavaScript: `assets/js/transfer-receiving-page.js`, `assets/js/api.js`
- Backend References: `backend/api/shared/inventoryManagementApi.js`, `backend/services/transferOrderService.js`
- Database References: `transfer_orders`, `transfer_order_items`, `transfer_exceptions`, `inventory_batches`, `product_store_inventory`
- Verification Status: Fully Verified

## 1. Purpose
Receives an approved or partially received transfer and records good, damaged, and missing quantities.

## 2. Page Overview
The page loads transfer details, source/destination, item quantities, receiving inputs, inspection notes, and evidence controls where implemented.

## 3. Available Features
- Receive approved or partially received transfers.
- Record good quantity.
- Record damaged and missing quantities.
- Save inspection notes and evidence.
- Trigger status updates for complete/partial/issue outcomes.
- Dispatch, reject, or cancel according to status and access.

## 4. Available Actions
- Receive.
- Approve/dispatch.
- Cancel.
- Reject.
- Record exception resolution.

## 5. Step-by-Step Instructions
1. Open an approved or partially received transfer.
2. Enter good, damaged, and missing quantities for items.
3. Add inspection notes/evidence if required.
4. Submit receiving.
5. Review partial or issue status.

## 6. Required Information
Receiving item quantities must account correctly within the transfer total. Destination branch and receiving user access must be valid.

## 7. Actual System Behavior
`POST /api/owner/inventory/transfer-orders/:id/receive`:
- Ensures source stock was deducted if a legacy approved transfer lacked that deduction.
- Records received/damaged/missing quantities.
- Updates destination inventory for good received items.
- Stores received batches for valid received quantities.
- Updates transfer status.
- Links exception/resolution status.

Accounted quantity is received + damaged + missing. Partially accounted transfers remain partially_received until all remaining quantities are resolved.

## 8. Permissions and Restrictions
Only destination/authorized branch access can receive where service access rules allow. Closed statuses cannot be received. Source/destination active branch checks apply.

## 9. Related Pages
- `transfer-items.md`
- `add-transfer-order.md`
- `transfer-requests.md`

## 10. Frequently Asked Questions
- **What happens to source stock?** Source stock is deducted during approved dispatch or recovered before receiving for legacy approved transfers.
- **What happens if received quantity differs?** Damaged/missing quantities are accounted and issues/partial status can be created.
- **Does destination stock increase?** Good received quantities increase destination inventory.

## 11. Limitations and Important Notes
Receiving is a state-changing workflow. Evidence and resolution limits are constrained by upload and exception rules in the transfer service.

## 12. Source Verification
- `views/owner/inventory/transfer-receiving.html`
- `assets/js/transfer-receiving-page.js`
- `backend/services/transferOrderService.js`
- `backend/services/inventoryBatchService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
