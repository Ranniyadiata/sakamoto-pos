# Returns and Claims

## Page Information

- Document ID: owner-purchasing-returns-and-claims
- Page Name: Returns and Claims
- User Role: Owner
- Module: Purchasing
- Source HTML: `views/owner/purchasing/returns-and-claims.html`
- Related JavaScript: `assets/js/supplier-return-claims-page.js`, `assets/js/supplier-return-group-status.js`
- Backend References: `backend/api/shared/inventoryManagementApi.js`, `backend/services/supplierReturnClaimService.js`
- Database References: `supplier_return_claims`, `inventory_batches`, `inventory_history`, `product_store_inventory`
- Verification Status: Fully Verified

## 1. Purpose
Lists supplier return/claim groups and their item outcomes.

## 2. Page Overview
The page provides branch/date filters, return records, supplier, issue type, quantity, status, and navigation to details or receiving.

## 3. Available Features
- List pending and completed supplier returns.
- Filter by branch/date/status.
- Open return details.
- Open supplier-response receiving.
- Export/print or PDF actions where implemented.

## 4. Available Actions
- Create Return.
- Open Return Details.
- Receive/complete supplier response.
- Filter/search records.

## 5. Step-by-Step Instructions
1. Open Returns and Claims.
2. Filter by branch/date/status.
3. Open a return group.
4. Record supplier outcomes or complete receiving.

## 6. Required Information
No mandatory list-level input. A valid return group is required for details/receiving.

## 7. Actual System Behavior
`GET /api/owner/inventory/supplier-return-claims` lists claims grouped for the frontend. Status and receiving completion are calculated from claim response fields.

## 8. Permissions and Restrictions
The service limits claims to accessible stores. No store access returns no records.

## 9. Related Pages
- `create-return.md`
- `return-details.md`
- `return-receiving.md`

## 10. Frequently Asked Questions
- **Does creating a return immediately change inventory?** No. A physical damaged/expired batch is accounted for according to claim/response logic; final replacement receiving is applied only when receiving is completed.
- **Where do I record supplier response?** Open Return Details or Return Receiving.

## 11. Limitations and Important Notes
The page is a claim-workflow summary, not a physical stock adjustment by itself.

## 12. Source Verification
- `views/owner/purchasing/returns-and-claims.html`
- `assets/js/supplier-return-claims-page.js`
- `backend/services/supplierReturnClaimService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
