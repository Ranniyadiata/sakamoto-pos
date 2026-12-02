# Settings

## Page Information

- Document ID: manager-store-settings-settings
- Page Name: Settings
- User Role: Manager
- Module: store-settings
- Permission Group: store
- Source HTML: `views/manager/store/settings.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `store` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
In the Manager workspace, open Branch > Settings.

## 1. Purpose

Configures POS/store settings, branch-specific settings, security values, and notification module preferences.

## 2. Page Overview

The page loads branch settings and user notification preferences, with save actions and branch selector.

## 3. Available Features

- Configure branch settings.
- Configure notification module preferences.
- Load security settings.
- Save settings.

## 4. Available Actions

- Select branch.
- Toggle settings.
- Enter numeric/text settings.
- Save.

## 5. Step-by-Step Instructions

1. Open Settings.
2. Select the branch if applicable.
3. Change store/security/notification settings.
4. Save.

## 6. Required Information

Required fields are determined by the settings profile UI and security validation. Invalid values are blocked by service validation.

## 7. Actual System Behavior

The page reads/writes `store_configuration.section_key = 'settings'`. For Managers, only allowed branch profile keys are merged. Notification module preferences use the shared notifications preference API.

## 9. Related Pages

- `loyalty-settings.md`
- `tax-information.md`
- `notifications.md`

## 10. Frequently Asked Questions

- **Do settings apply globally or per branch?** Branch settings are branch-profiled; notification preferences are user/module based.
- **Do changes take effect immediately?** Save persists configuration and subsequent POS operations consume updated values.

## 11. Limitations and Important Notes

Some settings are manager/share implementation fields, but only fields loaded and saved by the module are documented.

## Source Verification
- `views/manager/store/settings.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
