# Notifications

Last source scan: 2026-10-21

Primary source files: `backend/services/notificationService.js`, `backend/api/shared/notificationsApi.js`, and `backend/services/inventoryWorkflowNotificationService.js`.

## Purpose

Notifications surface system and business events such as low or out-of-stock products, purchase order changes, transfers, sales, loyalty events, and system errors.

## How It Works

- Owner, manager, and admin users can list notifications, check unread counts, mark notifications read, and subscribe to a live event stream through the current notification route group. Cashier access is not granted by that route group.
- Inventory workflows expose separate inventory badge counts and actions for marking inventory notification groups as read.
- Notification module categories include Inventory, Purchase Orders, Transfers, Sales, Loyalty, and System.
- Owner/manager/admin users can manage notification module preferences. Individual preference defaults are disabled; module settings default enabled.
- Email preferences support instant, daily, weekly, or disabled frequency. The implementation currently sends configured instant event types and queues email deliveries; this does not imply every notification type is available in every frequency.
- Notification queries are filtered by the authenticated user's authorized branch scope where the notification is branch-specific.

## Navigation and Troubleshooting

Open the notification control in the application workspace to review alerts. If an expected alert is missing, check the relevant module preference, branch assignment, unread/read state, and whether the business event actually emitted a notification. Email delivery also depends on email configuration and delivery status.

Notification preferences are not available to every role. A user who cannot save preferences should ask an owner or manager to review access.
