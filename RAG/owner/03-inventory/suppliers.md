# Suppliers

## Page Information

- Document ID: owner-suppliers
- Page Name: Suppliers
- User Role: Owner
- Module: Inventory
- Source HTML: `views/owner/inventory/suppliers.html`
- Related JavaScript: Inline suppliers script
- Backend References: `backend/api/shared/inventoryManagementApi.js`, `backend/services/supplierService.js`
- Database References: `suppliers`
- Verification Status: Fully Verified

## 1. Purpose
Creates and maintains supplier records used by purchasing and inventory workflows.

## 2. Page Overview
The page includes supplier search/filter, table rows, status, bulk selection, Add Supplier, edit, delete, and status controls.

## 3. Available Features
- List suppliers.
- Search suppliers.
- Add supplier.
- Edit supplier.
- Activate/deactivate or bulk update status.
- Delete selected suppliers where allowed.

## 4. Available Actions
- Add Supplier.
- Save or Save Changes.
- Edit row.
- Select rows.
- Delete selected supplier(s).
- Update status.

## 5. Step-by-Step Instructions
1. Open Suppliers.
2. Search or filter if needed.
3. Add/Edit supplier and complete required fields.
4. Save.
5. Use status/delete controls only when appropriate.

## 6. Required Information
Supplier name and required contact fields are validated by the supplier service/form. Exact optional fields should follow the inline form.

## 7. Actual System Behavior
The page calls supplier list/create/update/status/delete APIs. Saving closes the modal and refreshes supplier data. Delete/status operations update the supplier records.

## 8. Permissions and Restrictions
Owner route access applies. Supplier deletion may be restricted when dependent records exist because of foreign keys/workflow constraints.

## 9. Related Pages
- `purchase-orders.md`
- `add-purchase-order.md`

## 10. Frequently Asked Questions
- **Can I deactivate instead of delete?** The page provides status controls.
- **Can suppliers be used in purchase orders?** Yes, supplier records are loaded by purchase-order workflows.

## 11. Limitations and Important Notes
The supplier form's exact required fields should be treated according to the inline source and backend service, not guessed.

## 12. Source Verification
- `views/owner/inventory/suppliers.html`
- `backend/api/shared/inventoryManagementApi.js`
- `backend/services/supplierService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
