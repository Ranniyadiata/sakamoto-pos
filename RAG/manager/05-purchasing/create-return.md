# Create Return

## Page Information

- Document ID: manager-purchasing-create-return
- Page Name: Create Return
- User Role: Manager
- Module: purchasing
- Permission Group: inventory
- Source HTML: `views/manager/purchasing/create-return.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `inventory` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
This page is an associated workflow reached from the related Manager page; it is not a separate sidebar entry.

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

`POST /api/manager/inventory/supplier-return-claims` creates a pending claim and return-group ID. Physical batch claims validate available batch quantity and issue condition. Missing claims validate remaining missing quantity.

Creating a claim alone does not complete supplier receiving or replacement stock.

## 9. Related Pages

- `returns-and-claims.md`
- `return-details.md`
- [Inventory stock adjustments](/C:/xampp/htdocs/CAPSTONE/RAG/manager/03-inventory/add-stock-adjustment.md)

## 10. Frequently Asked Questions

- **Does Create Return deduct stock immediately?** For some manual-purchase damaged reclassification, stock/batch data may be adjusted, but the claim is still pending until supplier outcome/receiving logic is handled.
- **Can I group items?** Yes, items can be added to an existing pending return for the same supplier and store.

## 11. Limitations and Important Notes

The claim status is pending after creation. Refund, replacement, and returned outcomes are separate detail/receiving operations.

## Source Verification
- `views/manager/purchasing/create-return.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
