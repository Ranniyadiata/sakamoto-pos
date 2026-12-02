# Request Transfer Items

## Page Information

- Document ID: owner-request-transfer-items
- Page Name: Request Transfer Items
- User Role: Owner
- Module: Inventory
- Source HTML: `views/owner/inventory/request-transfer-items-v3.html`
- Related JavaScript: `assets/js/request-transfer-items-page-v4.js`, `assets/js/api.js`
- Backend References: `backend/api/shared/inventoryManagementApi.js`, `backend/services/transferRequestService.js`
- Database References: `transfer_requests`, `transfer_request_items`, `stores`, `product_store_inventory`
- Verification Status: Fully Verified

## 1. Purpose
Creates a transfer request asking one branch to supply stock to the current/requesting branch.

## 2. Page Overview
The canonical page loads source branches and product stock, selects requesting/current branch context, item quantities, reason, and submission controls.

## 3. Available Features
- Load source branches.
- Load requesting branch context.
- Select products available in the source branch.
- Enter requested quantity.
- Submit a pending transfer request.

## 4. Available Actions
- Select source/requesting branch.
- Add items and quantities.
- Enter reason.
- Submit Request.
- Cancel.

## 5. Step-by-Step Instructions
1. Open Request Transfer Items.
2. Select the supplying branch.
3. Confirm the requesting/current branch.
4. Add available products and quantities.
5. Enter reason if needed.
6. Submit the request.

## 6. Required Information
- Source branch is required.
- Requesting branch is required.
- Source and requesting branches must differ.
- At least one item is required.
- Source stock must cover requested quantity.

## 7. Actual System Behavior
`POST /api/owner/inventory/transfer-requests` validates branch access and source stock, creates status `pending`, stores requested quantities/source stock, and assigns a request number.

## 8. Permissions and Restrictions
The requesting branch must match the current branch for Owner/branch context rules. Managers are restricted to assigned branches. Source and destination must differ.

## 9. Related Pages
- `transfer-requests.md`
- `transfer-items.md`
- `transfer-receiving.md`

## 10. Frequently Asked Questions
- **Does submission transfer stock?** No. It creates a pending request. Approval creates a transfer order.
- **Can I request more than available source stock?** No.

## 11. Limitations and Important Notes
`request-transfer-items.html` and `request-transfer-items-v2.html` redirect or prepare to redirect to `v3`. `v3` loads the canonical v4 implementation script and is the verified active source.

## 12. Source Verification
- `views/owner/inventory/request-transfer-items-v3.html`
- `assets/js/request-transfer-items-page-v4.js`
- `views/owner/inventory/request-transfer-items.html`
- `views/owner/inventory/request-transfer-items-v2.html`
- `backend/services/transferRequestService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
