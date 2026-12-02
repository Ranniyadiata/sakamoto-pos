# Store

## Page Information

- Document ID: owner-store
- Page Name: Store
- User Role: Owner
- Module: Store and Settings
- Source HTML: `views/owner/store/store.html`
- Related JavaScript: Inline store-management script, `assets/js/api.js`
- Backend References: `backend/api/shared/storesApi.js`, `backend/services/storeService.js`
- Database References: `stores`, `users`, `user_stores`
- Verification Status: Fully Verified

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

Owner operations can add/update/delete branches according to the store service. Deletion is permanent and blocked when dependent records exist or selected branches cannot be deleted.

## 8. Permissions and Restrictions
Only Owner users can permanently delete branches. Managers cannot add branches. Restricted users remain subject to branch access.

## 9. Related Pages
- `branch-management.md`
- `store-information.md`

## 10. Frequently Asked Questions
- **Is this the same as Branch Management?** It is an older inline store list. Branch Management is the canonical branch configuration module.
- **Can a referenced branch be deleted?** No, the service rejects deletion when database references remain.

## 11. Limitations and Important Notes
This page does not expose every newer branch-management field. Prefer `branch-management.md` for active assigned manager/status workflows.

## 12. Source Verification
- `views/owner/store/store.html`
- `assets/js/api.js`
- `backend/api/shared/storesApi.js`
- `backend/services/storeService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
