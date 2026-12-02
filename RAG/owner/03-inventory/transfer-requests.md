# Transfer Requests

## Page Information

- Document ID: owner-transfer-requests
- Page Name: Transfer Requests
- User Role: Owner
- Module: Inventory
- Source HTML: `views/owner/inventory/transfer-requests.html`
- Related JavaScript: `assets/js/transfer-requests-page.js`, `assets/js/api.js`, date-range and table pagination scripts
- Backend References: `backend/api/shared/inventoryManagementApi.js`, `backend/services/transferRequestService.js`, `backend/services/transferOrderService.js`
- Database References: `transfer_requests`, `transfer_request_items`, `transfer_orders`
- Verification Status: Fully Verified

## 1. Purpose
Lists transfer requests and lets authorized users review pending requests, approve/reject them, or inspect generated transfer orders.

## 2. Page Overview
The page provides request search, date/store filters, request table, status, item totals, details modal, and approve/reject actions.

## 3. Available Features
- List branch transfer requests.
- Filter by date and branch access.
- View request details/items.
- Approve a pending request.
- Reject a pending request with reason.
- View generated transfer-order number after approval.

## 4. Available Actions
- Open request details.
- Approve.
- Reject and enter reason.
- Navigate to or identify the generated transfer order.
- Refresh/filter/search.

## 5. Step-by-Step Instructions
1. Open Transfer Requests.
2. Review requests visible to your branch access.
3. Open a request.
4. Approve or reject according to branch authorization.
5. If approving, confirm that a transfer order is generated.

## 6. Required Information
Rejection requires a rejection reason. Approval validates source/destination branches and available source stock.

## 7. Actual System Behavior
The page loads `GET /api/owner/inventory/transfer-requests`.

Status updates call `PATCH /api/owner/inventory/transfer-requests/:id/status`.

Approval:
- Verifies source branch access.
- Creates a transfer order from request items.
- Stores generated transfer order ID/reference.

Rejection requires a reason and valid status transition.

## 8. Permissions and Restrictions
Only Owner/Manager/Admin-style roles can update request status. A restricted user must have access to the supplying branch. Invalid status transitions are rejected.

## 9. Related Pages
- `request-transfer-items.md`
- `transfer-items.md`
- `transfer-receiving.md`

## 10. Frequently Asked Questions
- **Who can approve a request?** Users with access to the supplying branch.
- **What happens on approval?** A transfer order is generated.
- **Is rejection allowed without a reason?** No; rejection reason is required.

## 11. Limitations and Important Notes
This is request review. Physical source stock may be deducted during approved dispatch/receiving logic rather than immediately on request submission.

## 12. Source Verification
- `views/owner/inventory/transfer-requests.html`
- `assets/js/transfer-requests-page.js`
- `backend/api/shared/inventoryManagementApi.js`
- `backend/services/transferRequestService.js`
- `backend/services/transferOrderService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
