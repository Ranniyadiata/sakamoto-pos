# Manual Purchase Create List

## Page Information

- Document ID: manager-purchasing-manual-purchase-create-list
- Page Name: Manual Purchase Create List
- User Role: Manager
- Module: purchasing
- Permission Group: inventory
- Source HTML: `views/manager/purchasing/manual-purchase-create-list.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `inventory` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
This page is an associated workflow reached from the related Manager page; it is not a separate sidebar entry.

## 1. Purpose

Creates a planned manual purchase list for one branch or a grouped set of branch allocations.

## 2. Page Overview

The picker loads products and stores, allows quantities, notes, branch allocations, planned cost review, and save confirmation.

## 3. Available Features

- Create a one-branch purchase plan.
- Create grouped branch lists.
- Edit an existing planned list.
- Select products and planned quantities.
- Review missing quantities and planned cost.
- Download/list details after creation.

## 4. Available Actions

- Select branch allocation.
- Add/remove products.
- Enter planned quantity.
- Save and confirm.
- Edit existing plan.

## 5. Step-by-Step Instructions

1. Open Create Purchase List.
2. Select branch(es).
3. Add products and planned quantities.
4. Review the confirmation summary.
5. Confirm Save.
6. Open the generated list details.

## 6. Required Information

- At least one branch.
- At least one valid product.
- Positive planned quantity.
- Selected branch must be authorized and active.

## 7. Actual System Behavior

The page calls:
- `POST /api/manager/inventory/manual-purchase-lists` for one list.
- `POST /api/manager/inventory/manual-purchase-list-groups` for grouped allocations.
- `PUT /api/manager/inventory/manual-purchase-lists/:id` for edits.

Lists remain planning records. Creating or editing a list does not add stock.

## 9. Related Pages

- `manual-purchase-list-details.md`
- `manual-purchases.md`

## 10. Frequently Asked Questions

- **Does creating a list buy or receive items?** No. It only creates planned quantities.
- **Can I edit it later?** Yes, while status remains planned.

## 11. Limitations and Important Notes

The separately named `create-manual-purchase-list.html` is zero-byte and is not a usable source page.

## Source Verification
- `views/manager/purchasing/manual-purchase-create-list.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
