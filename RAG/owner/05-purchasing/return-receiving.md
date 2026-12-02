# Return Receiving

## Page Information

- Document ID: owner-supplier-return-receiving
- Page Name: Return Receiving
- User Role: Owner
- Module: Purchasing
- Source HTML: `views/owner/purchasing/return-receiving.html`
- Related JavaScript: `assets/js/supplier-return-receiving-page.js`
- Backend References: `backend/api/shared/inventoryManagementApi.js`, `backend/services/supplierReturnClaimService.js`
- Database References: `supplier_return_claims`, `inventory_batches`, `inventory_history`, `product_store_inventory`
- Verification Status: Fully Verified

## 1. Purpose
Completes supplier-response receiving for every item in a return group.

## 2. Page Overview
The page loads a return group and records the final supplier outcome and completion step.

## 3. Available Features
- Validate each claim has a complete outcome.
- Record replacement quantities/batches.
- Complete receiving once.
- Add replacement stock to branch inventory.
- Record receiving completion history.

## 4. Available Actions
- Complete Receiving.
- Review/refine replacement values.
- Return to details.

## 5. Step-by-Step Instructions
1. Open Return Receiving.
2. Confirm every non-rejected item has a complete refund or replacement outcome.
3. Complete Receiving.
4. Review the updated Return Details record.

## 6. Required Information
Every non-rejected claim must have:
- A complete refund amount when refunded, or
- Replacement quantity less than or equal to the claim quantity.

## 7. Actual System Behavior
`POST /api/owner/inventory/supplier-return-claims/:id/complete` validates all claims.

For replacements, it increases branch stock by newly received replacement quantity and creates supplier replacement inventory batches/history. It can reduce replacement stock if an already-applied replacement quantity is later corrected before the inventory becomes unavailable.

For already completed groups, the API is idempotent.

## 8. Permissions and Restrictions
Store access is enforced. Receiving cannot proceed if an item lacks a complete supplier outcome. Replacement quantity cannot reduce below the quantity still available in replacement batches.

## 9. Related Pages
- `returns-and-claims.md`
- `create-return.md`
- `return-details.md`

## 10. Frequently Asked Questions
- **Does completed return receiving add replacement stock?** Yes, for replacement outcomes.
- **Can I complete with missing supplier responses?** No.
- **Can the same receiving be completed twice?** The service detects already-completed groups and returns an already-completed result.

## 11. Limitations and Important Notes
Refund-only and rejected claims do not create replacement stock. Returned item physical disposition is claim/status based.

## 12. Source Verification
- `views/owner/purchasing/return-receiving.html`
- `assets/js/supplier-return-receiving-page.js`
- `backend/services/supplierReturnClaimService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
