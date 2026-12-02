# POS Documentation Index

Last source scan: 2026-06-19

This folder is the canonical Markdown documentation set for the Sakamoto POS project. It was generated from the current Express, MySQL, and frontend source code in this repository, including `backend/`, `assets/`, `views/`, `database/schema.sql`, migration files, and tests.

## Synchronization Rules

Update these docs whenever behavior changes in source code. Do not add duplicate documents for the same topic; edit the existing topic file.

- Route changes: update [api-endpoints.md](api-endpoints.md) and the matching feature document.
- Database or migration changes: update [database-relationships.md](database-relationships.md) and affected feature documents.
- Role, branch, session, or authorization changes: update [authentication.md](authentication.md), [user-roles.md](user-roles.md), [multi-branch.md](multi-branch.md), and [business-rules.md](business-rules.md).
- Chat UI changes: update [POS Chat Interface](ai-assistant.md) and the affected frontend documentation.
- POS sale, refund, void, hold, loyalty, or receipt changes: update the commerce documents and [business-rules.md](business-rules.md).
- Frontend workflow changes: update the relevant role-feature document and [dashboard.md](dashboard.md).

## Topic Files

- [Authentication](authentication.md)
- [User Roles](user-roles.md)
- [Owner Features](owner-features.md)
- [Manager Features](manager-features.md)
- [Cashier Features](cashier-features.md)
- [Dashboard](dashboard.md)
- [Products](products.md)
- [Categories](categories.md)
- [Inventory](inventory.md)
- [Sales](sales.md)
- [Transactions](transactions.md)
- [Receipts](receipts.md)
- [Held Orders](held-orders.md)
- [Loyalty System](loyalty-system.md)
- [QR Code System](qr-code-system.md)
- [Rewards](rewards.md)
- [Reports](reports.md)
- [Analytics](analytics.md)
- [POS Chat Interface](ai-assistant.md)
- [Notifications](notifications.md)
- [PWA and Offline Behavior](pwa.md)
- [Multi-Branch](multi-branch.md)
- [Employee Management](employee-management.md)
- [Settings](settings.md)
- [Business Rules](business-rules.md)
- [API Endpoints](api-endpoints.md)
- [Database Relationships](database-relationships.md)
- [Activity Diagram](activity-diagram.md)
- [Frequently Asked Questions](faq.md)
