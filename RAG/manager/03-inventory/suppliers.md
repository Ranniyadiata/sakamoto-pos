# Suppliers

## Page Information

- Document ID: manager-inventory-suppliers
- Page Name: Suppliers
- User Role: Manager
- Module: inventory
- Permission Group: inventory
- Source HTML: `views/manager/inventory-management/suppliers.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `inventory` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
In the Manager workspace, open Inventory Management > Suppliers.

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

## 9. Related Pages

- `purchase-orders.md`
- `add-purchase-order.md`

## 10. Frequently Asked Questions

- **Can I deactivate instead of delete?** The page provides status controls.
- **Can suppliers be used in purchase orders?** Yes, supplier records are loaded by purchase-order workflows.

## 11. Limitations and Important Notes

The supplier form's exact required fields should be treated according to the inline source and backend service, not guessed.

## Source Verification
- `views/manager/inventory-management/suppliers.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
