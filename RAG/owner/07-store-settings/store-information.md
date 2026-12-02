# Store Information

## Page Information

- Document ID: owner-store-information
- Page Name: Store Information
- User Role: Owner
- Module: Store and Settings
- Source HTML: `views/owner/store/store.html` or [canonical mode] `views/owner/store/store.html` / shared owner-store module mode `info`
- Related JavaScript: `assets/js/owner-store-module.js`
- Backend References: `backend/api/shared/storeConfigurationApi.js`, `backend/services/storeConfigurationService.js`
- Database References: `store_configuration`
- Verification Status: Partially Verified

## 1. Purpose
Displays/edits centralized business and branch profile information.

## 2. Page Overview
The Store page has inline branch CRUD, while Store Information is implemented through `owner-store-module.js` in `info` mode. It covers business name, email, contact number, office address, description, rules, and branch profiles.

## 3. Available Features
- Edit global business information.
- Maintain branch-specific business profile fields.
- Save and reload configuration.
- Managers receive only branch-profile fields allowed by assigned branch access.

## 4. Available Actions
- Select branch.
- Edit business fields.
- Save.

## 5. Step-by-Step Instructions
1. Open Store Information.
2. Review branch/global business fields.
3. Edit the applicable profile.
4. Save.

## 6. Required Information
Fields are normalized as text and optional unless the UI marks them required. Website URLs, if exposed, require http/https format.

## 7. Actual System Behavior
The backend reads/writes `store_configuration.section_key = 'business-info'` and supports legacy `store-info` migration. Branch-specific profiles are stored in `branchProfiles`.

## 8. Permissions and Restrictions
Restricted Manager updates merge only allowed branch profiles. Owners may manage global/branch information.

## 9. Related Pages
- `branch-management.md`
- `tax-information.md`

## 10. Frequently Asked Questions
- **Does store information update branches?** Branch-specific profiles apply by selected branch.
- **Does it change inventory or stock?** No.

## 11. Limitations and Important Notes
No Owner HTML file named `store-information.html` exists in the verified Owner `store/` directory. The exact route is represented by shared Store module modes and needs route confirmation for a separate canonical page.

## 12. Source Verification
- `assets/js/owner-store-module.js`
- `backend/services/storeConfigurationService.js`
- `backend/api/shared/storeConfigurationApi.js`

## 13. Documentation Status
- [ ] Fully Verified
- [x] Partially Verified
- [ ] Unverified
