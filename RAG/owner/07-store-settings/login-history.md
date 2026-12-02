# Login History

## Page Information

- Document ID: owner-login-history
- Page Name: Login History
- User Role: Owner
- Module: Store Settings
- Source HTML: `views/owner/store/login-history.html`
- Related JavaScript: `assets/js/api.js`, `assets/js/report-date-range-picker.js`
- Backend References: `backend/api/owner/loginHistoryApi.js`, `backend/services/loginHistoryService.js`, `backend/utils/storeAccess.js`
- Verification Status: Fully Verified

## 1. Purpose

Login History is an Owner security and audit page for reviewing staff authentication and session events, including whether a recorded event succeeded or failed.

## 2. Page Overview

The table displays date and time, user, event, status, branch, and IP/device information. Supported events include login, logout, branch switch, session lock or unlock, session expiry, and account switch.

## 3. When to Use This Page

Use Login History when reviewing account access, failed sign-ins, or session and branch-switch activity. Use Activity Logs for recorded changes and actions within POS modules.

## 4. Available Features

- Date-range filtering.
- Branch filtering within the Owner's authorized scope.
- Search across user, role, event, status, branch, account identifier, IP address, and device information.
- Pagination and 10, 25, or 50 rows per page.
- Download the filtered history as a PDF.

## 5. Available Actions

- Apply a date range or branch filter.
- Search login-history records.
- Browse pages and change the page size.
- Download a PDF of the filtered records.

## 6. Step-by-Step Instructions

1. Open **Branch > Login History**.
2. Choose a date range and, if needed, a branch.
3. Search or browse the records.
4. Review the event, status, user, branch, and IP/device columns.
5. Download a PDF when a report is needed.

## 7. Required Information

No input is required to browse the page. Date range, branch, and search are optional. The page offers no event-type or status dropdown filters; those values are shown in the results and can be included in search.

## 8. Actual System Behavior

The page reads recorded staff login and session history. Branch-scoped results are filtered by the authenticated Owner's accessible stores. PDF export is limited to 500 records and asks for narrower filters when the result is larger.

## 9. Permissions and Restrictions

- The page and API are Owner-only.
- Branch results are limited to authorized branches.
- Login History is a review and export page; it does not sign users out or change account access.

## 10. Related Pages

- Activity Logs for operational actions within POS modules.
- Employee Management for staff account administration.
- Branch Management for branch configuration.

## 11. Limitations and Important Notes

The page shows events recorded by the login-history service. It does not display passwords or provide a control to modify recorded history.

## 12. Source Verification

- `views/owner/store/login-history.html`
- `views/owner/assets/owner-nav.js`
- `backend/routes/ownerRoutes.js`
- `backend/api/owner/loginHistoryApi.js`
- `backend/services/loginHistoryService.js`
- `backend/utils/storeAccess.js`

## 13. Documentation Status

- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
