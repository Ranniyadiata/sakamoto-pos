# Store Information

## Page Information

- Document ID: manager-store-settings-store-information
- Page Name: Store Information
- User Role: Manager
- Module: store-settings
- Permission Group: store
- Source HTML: `views/manager/store/store-information.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `store` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
In the Manager workspace, open Branch > Store Information.

## 1. Purpose

Provides an inline store/branch record management page with search, details, add, edit, and delete actions.

## 2. Page Overview

The page lists store name, address, city, province, postal code, country, and description. It includes add/edit and details dialogs.

## 3. Available Features

- Search stores.
- View store details.
- Add a store.
- Edit a store.
- Delete a store.

## 4. Available Actions

- Add Store.
- Save or Save Changes.
- Open Store Details.
- Edit.
- Delete after confirmation.
- Cancel/close dialogs.

## 5. Step-by-Step Instructions

1. Open Store.
2. Use search to find a store.
3. Select Add Store or open a store row.
4. Enter required branch fields.
5. Save, edit, or delete according to permissions.

## 6. Required Information

Store name, address, city, postal code, province, and country are required. Manager and active-status fields are handled by the newer branch-management implementation, not this inline form.

## 7. Actual System Behavior

The page calls `GET /api/shared/stores`, `POST /api/shared/stores`, `PUT /api/shared/stores/:id`, and `DELETE /api/shared/stores/:id`.

Manager operations can add/update/delete branches according to the store service. Deletion is permanent and blocked when dependent records exist or selected branches cannot be deleted.

## 9. Related Pages

- `branch-management.md`
- `store-information.md`

## 10. Frequently Asked Questions

- **Is this the same as Branch Management?** It is an older inline store list. Branch Management is the canonical branch configuration module.
- **Can a referenced branch be deleted?** No, the service rejects deletion when database references remain.

## 11. Limitations and Important Notes

This page does not expose every newer branch-management field. Prefer `branch-management.md` for active assigned manager/status workflows.

## Source Verification
- `views/manager/store/store-information.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
