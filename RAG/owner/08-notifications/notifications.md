# Notifications

## Page Information

- Document ID: owner-notifications
- Page Name: Notifications
- User Role: Owner
- Module: Notifications
- Source HTML: `views/owner/notifications.html`
- Related JavaScript: `assets/js/notifications-page.js`, `assets/js/api.js`
- Backend References: `backend/api/shared/notificationsApi.js`, `backend/services/notificationService.js`, `backend/services/inventoryWorkflowNotificationService.js`
- Database References: notification tables, user notification preferences, inventory workflow records
- Verification Status: Fully Verified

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

## 8. Permissions and Restrictions
Notifications are user-scoped and store/module filtered. Email preference delivery does not expose other users' notification data.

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

## 12. Source Verification
- `views/owner/notifications.html`
- `assets/js/notifications-page.js`
- `backend/api/shared/notificationsApi.js`
- `backend/services/notificationService.js`
- `backend/services/inventoryWorkflowNotificationService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
