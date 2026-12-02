# Return Details

## Page Information

- Document ID: owner-supplier-return-details
- Page Name: Return Details
- User Role: Owner
- Module: Purchasing
- Source HTML: `views/owner/purchasing/return-details.html`
- Related JavaScript: `assets/js/supplier-return-details-page.js`, `assets/js/supplier-return-group-status.js`
- Backend References: `backend/api/shared/inventoryManagementApi.js`, `backend/services/supplierReturnClaimService.js`
- Database References: `supplier_return_claims`, `inventory_batches`
- Verification Status: Fully Verified

## 1. Purpose
Displays supplier return claim items and records the supplier response for each item.

## 2. Page Overview
The page shows supplier, store, return ID, claim items, issue type, quantity, unit cost, refund/replacement details, status, and receiving actions.

## 3. Available Features
- View claim group details.
- Edit a pending claim quantity.
- Record returned, refunded, replaced, or rejected outcomes.
- Enter supplier reference/refund/replacement details.
- Download PDF.

## 4. Available Actions
- Edit pending quantity.
- Record Returned.
- Record Refunded with refund amount/date.
- Record Replaced with quantity/cost/expiry.
- Reject.
- Complete receiving.

## 5. Step-by-Step Instructions
1. Open Return Details.
2. Review each claim item.
3. Record or edit supplier outcome fields.
4. Navigate to Return Receiving to complete the group.

## 6. Required Information
- Valid return ID.
- Valid claim status.
- Refund amount/date for refund outcomes.
- Replacement quantity/cost/expiry when relevant.
- Rejection reason is handled by the receiving workflow where applicable.

## 7. Actual System Behavior
`PATCH /api/owner/inventory/supplier-return-claims/:id` updates claim outcome/status. It blocks editing after receiving completion.

Refund/replacement values are validated. Replacement receiving is applied only during group completion.

## 8. Permissions and Restrictions
Store access is enforced. Only pending claims can be edited. Responses cannot be edited after receiving completion.

## 9. Related Pages
- `create-return.md`
- `return-receiving.md`
- `returns-and-claims.md`

## 10. Frequently Asked Questions
- **Can I change a returned quantity later?** Only pending claims can be edited.
- **Is refund inventory deducted here?** Recording status does not complete replacement stock work; use completed receiving.

## 11. Limitations and Important Notes
This page prepares supplier outcome data. Complete receiving performs the final replacement stock effects.

## 12. Source Verification
- `views/owner/purchasing/return-details.html`
- `assets/js/supplier-return-details-page.js`
- `backend/services/supplierReturnClaimService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
