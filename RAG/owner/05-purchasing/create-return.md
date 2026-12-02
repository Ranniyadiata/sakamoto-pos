# Create Return

## Page Information

- Document ID: owner-create-supplier-return
- Page Name: Create Return
- User Role: Owner
- Module: Purchasing
- Source HTML: `views/owner/purchasing/create-return.html`
- Related JavaScript: `assets/js/supplier-return-create-page.js`
- Backend References: `backend/api/shared/inventoryManagementApi.js`, `backend/services/supplierReturnClaimService.js`
- Database References: `supplier_return_claims`, `inventory_batches`, `purchase_orders`, `manual_purchases`
- Verification Status: Fully Verified

## 1. Purpose
Creates a supplier return or missing-item claim from purchase batches or supplier missing records.

## 2. Page Overview
The page loads stores, suppliers, inventory batches, missing-item reports, existing returns, products, and manual purchases. It provides source selection and claim quantities.

## 3. Available Features
- Create damaged or expired batch claims.
- Create missing-item claims.
- Add items to an existing pending return group.
- Specify supplier/merchant, supplier reference, quantity, and notes.
- Reclassify damaged quantity in manual-purchase batches when needed.

## 4. Available Actions
- Select branch and purchase source.
- Select issue type.
- Enter quantity.
- Enter supplier/return reference.
- Save claim.

## 5. Step-by-Step Instructions
1. Open Create Return.
2. Select branch and purchase source.
3. Select damaged, expired, or missing issue.
4. Enter quantity and supplier reference.
5. Add to existing pending return or create a new group.
6. Save.

## 6. Required Information
- Valid purchase source.
- Damaged/expired/missing issue type.
- Positive quantity within unclaimed quantity.
- Authorized active branch.
- Supplier/merchant name.
- Missing claims must use missing-item records.

## 7. Actual System Behavior
`POST /api/owner/inventory/supplier-return-claims` creates a pending claim and return-group ID. Physical batch claims validate available batch quantity and issue condition. Missing claims validate remaining missing quantity.

Creating a claim alone does not complete supplier receiving or replacement stock.

## 8. Permissions and Restrictions
Store access is enforced. A batch or missing source must belong to accessible purchase data. Claims cannot exceed available unclaimed quantity.

## 9. Related Pages
- `returns-and-claims.md`
- `return-details.md`
- [Inventory stock adjustments](/C:/xampp/htdocs/CAPSTONE/RAG/owner/03-inventory/add-stock-adjustment.md)

## 10. Frequently Asked Questions
- **Does Create Return deduct stock immediately?** For some manual-purchase damaged reclassification, stock/batch data may be adjusted, but the claim is still pending until supplier outcome/receiving logic is handled.
- **Can I group items?** Yes, items can be added to an existing pending return for the same supplier and store.

## 11. Limitations and Important Notes
The claim status is pending after creation. Refund, replacement, and returned outcomes are separate detail/receiving operations.

## 12. Source Verification
- `views/owner/purchasing/create-return.html`
- `assets/js/supplier-return-create-page.js`
- `backend/services/supplierReturnClaimService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
