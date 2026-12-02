# Notifications

## Page Information

- Document ID: manager-notifications-notifications
- Page Name: Notifications
- User Role: Manager
- Module: notifications
- Permission Group: notifications
- Source HTML: `views/manager/notifications.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `notifications` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
In the Manager workspace, open Notifications.

## 1. Purpose

Displays, filters, marks, and refreshes notification history and unread status.

## 2. Page Overview

The page includes date range, status, module, and store filters, paginated history, unread count, per-item mark-read, and Mark All Read.

## 3. Available Features

- Filter by date, status, module, and store.
- View notification message, module, branch, and email delivery status.
- Mark one notification read.
- Mark all read.
- Refresh through date controls or realtime stream.

## 4. Available Actions

- Apply date range or quick date range.
- Change status/module/store filter.
- Mark all read.
- Open notification read action.
- Change page and rows per page.

## 5. Step-by-Step Instructions

1. Open Notifications.
2. Select date range/status/module/store.
3. Review notifications.
4. Mark items or all items read.

## 6. Required Information

Date ranges require valid start/end values. Filters are optional.

## 7. Actual System Behavior

The page calls notification list, unread count, modules, stores, mark-read, and realtime stream APIs.

Notification history is scoped to the signed-in user and branch access. Marking read updates unread count. The UI reconnects through SSE notification stream events.

## 9. Related Pages

- `settings.md`
- Inventory alerts
- Purchase/transfer notifications

## 10. Frequently Asked Questions

- **Does Mark All Read delete notifications?** No; it changes read status.
- **Can I filter unread notifications?** Yes, use Status = Unread.
- **Are notifications realtime?** The page subscribes to the notification stream and refreshes on events.

## 11. Limitations and Important Notes

The page may show fallback module names if module API loading fails. Email delivery status is history metadata, not guaranteed delivery.

## Source Verification
- `views/manager/notifications.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
