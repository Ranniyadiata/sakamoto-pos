# Add Inventory Count

## Page Information

- Document ID: manager-inventory-add-inventory-count
- Page Name: Add Inventory Count
- User Role: Manager
- Module: inventory
- Permission Group: inventory
- Source HTML: `views/manager/inventory-management/add-inventory-count.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `inventory` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
This page is an associated workflow reached from the related Manager page; it is not a separate sidebar entry.

## 1. Purpose

Creates an inventory-count draft and defines the store, count type, notes, and initial items.

## 2. Page Overview

The form displays count details, store selection, count type/notes, product search, selected count items, expected stock, and Save Draft actions.

## 3. Available Features

- Select an accessible store.
- Set count type and notes.
- Search and add products.
- Remove selected products.
- View expected stock and unit cost.
- Save a count as In Progress.
- Load an existing count for editing.

## 4. Available Actions

- Add/remove inventory items.
- Select a store.
- Enter notes.
- Save Draft.
- Cancel and return.

## 5. Step-by-Step Instructions

1. Open Add Inventory Count.
2. Select a branch.
3. Enter count type and optional notes.
4. Add at least one product.
5. Select Save Draft.
6. Continue to Inventory Counting for counted quantities and reasons.

## 6. Required Information

- Store is required.
- At least one item is required.
- Count type/notes are normalized as optional where not required by the service.
- Editing requires an existing in-progress count.

## 7. Actual System Behavior

`POST /api/manager/inventory/counts` creates an In Progress count. The service refreshes selected items from current inventory and stores an expected-stock snapshot. It does not update actual stock. `PUT /api/manager/inventory/counts/:number` updates an existing in-progress count.

## 9. Related Pages

- `inventory-counts.md`
- `inventory-count-details.md`
- `inventory-counting.md`

## 10. Frequently Asked Questions

- **Does Save Draft update inventory?** No.
- **Can I edit a count later?** Yes while it remains In Progress.
- **Can a completed count be reopened?** No.

## 11. Limitations and Important Notes

The page is a draft setup page. Actual counted quantities and discrepancy reasons are handled in Inventory Counting.

## Source Verification
- `views/manager/inventory-management/add-inventory-count.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
