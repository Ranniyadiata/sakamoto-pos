# Settings

## Page Information

- Document ID: owner-settings
- Page Name: Settings
- User Role: Owner
- Module: Store and Settings
- Source HTML: `views/owner/store/settings.html`
- Related JavaScript: `assets/js/owner-store-module.js`
- Backend References: `backend/api/shared/storeConfigurationApi.js`, `backend/api/shared/securitySettingsApi.js`, `backend/api/shared/notificationsApi.js`
- Database References: `store_configuration`, security settings, notification preferences
- Verification Status: Fully Verified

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

## 8. Permissions and Restrictions
Managers can only merge branch settings they are assigned to. Owner can manage broader store settings. Security settings use dedicated security APIs.

## 9. Related Pages
- `loyalty-settings.md`
- `tax-information.md`
- `notifications.md`

## 10. Frequently Asked Questions
- **Do settings apply globally or per branch?** Branch settings are branch-profiled; notification preferences are user/module based.
- **Do changes take effect immediately?** Save persists configuration and subsequent POS operations consume updated values.

## 11. Limitations and Important Notes
Some settings are owner/share implementation fields, but only fields loaded and saved by the module are documented.

## 12. Source Verification
- `views/owner/store/settings.html`
- `assets/js/owner-store-module.js`
- `backend/api/shared/storeConfigurationApi.js`
- `backend/api/shared/notificationsApi.js`
- `backend/api/shared/securitySettingsApi.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
