# Branch Management

## Page Information

- Document ID: owner-branch-management
- Page Name: Branch Management
- User Role: Owner
- Module: Store and Settings
- Source HTML: `views/owner/store/branch-management.html`
- Related JavaScript: `assets/js/owner-store-module.js`, `assets/js/api.js`
- Backend References: `backend/api/shared/storesApi.js`, `backend/services/storeService.js`
- Database References: `stores`, `users`, `user_stores`
- Verification Status: Fully Verified

## 1. Purpose
Manages branches, assigned manager, status, contact information, and branch details.

## 2. Page Overview
The page provides branch search, add/edit, details, active/inactive status, bulk actions, and deletion controls.

## 3. Available Features
- List active and inactive branches where Owner scope allows.
- Search branches.
- Add branch.
- Edit branch details.
- Assign an active manager.
- Activate/deactivate branch.
- Permanently delete a branch when constraints allow.

## 4. Available Actions
- Add Branch.
- Edit.
- Deactivate/Activate.
- Bulk select/delete.
- View branch details.
- Save/Cancel.

## 5. Step-by-Step Instructions
1. Open Branch Management.
2. Search or select branches.
3. Use Add Branch or open a branch for editing/details.
4. Enter branch fields and active manager.
5. Save and review status.

## 6. Required Information
Branch name/address/city/province/postal code/country/contact/description are validated according to store form rules. Assigned manager must be active and valid for branch assignment.

## 7. Actual System Behavior
`GET /api/shared/stores?includeInactive=true` loads branches for Owners. Save/update calls shared store APIs.

Managers cannot add branches. Manager updates are limited to assigned branches and cannot change branch manager/status. Only Owners can permanently delete branches.

## 8. Permissions and Restrictions
Active-branch and assigned-manager checks apply. Bulk deletion is Owner-only. Deletion is blocked for referenced records or if branch manager/related constraints remain.

## 9. Related Pages
- `store.md`
- `store-information.md`
- Employee Management

## 10. Frequently Asked Questions
- **Can a manager add a branch?** No.
- **Can a manager change active status?** No; status changes are Owner-controlled.
- **Can a branch be deleted?** Only if Owner authorized and database dependencies allow it.

## 11. Limitations and Important Notes
Inactive branch data requires includeInactive access and may not appear in normal active-only workflows.

## 12. Source Verification
- `views/owner/store/branch-management.html`
- `assets/js/owner-store-module.js`
- `backend/api/shared/storesApi.js`
- `backend/services/storeService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
