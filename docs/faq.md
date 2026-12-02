# Frequently Asked Questions

Last source scan: 2026-06-14

Primary source files: all source paths listed in the topic documents.

## Purpose

This FAQ gives concise, searchable answers to common questions about the POS system.

## How It Works

Questions are grouped around the same business topics as the rest of the documentation. For deeper answers, use the linked topic document.

## Business Logic

The answers below reflect current source behavior, not planned behavior.

## Important Rules

- Prefer topic documents for full workflows.
- Prefer [api-endpoints.md](api-endpoints.md) for route names.
- Prefer [database-relationships.md](database-relationships.md) for table relationships.
- Prefer [business-rules.md](business-rules.md) for cross-feature rules.

## User Flow

1. Search this FAQ for the direct question.
2. Follow the referenced topic document for details.
3. Check source files listed in that document before changing behavior.

## Example Scenarios

### How are loyalty points calculated?

The system uses the global loyalty settings configured by the owner, including amount per point, points earned, and minimum purchase. See [loyalty-system.md](loyalty-system.md).

### Can a cashier sell without selecting a branch?

A cashier assigned to one active branch is scoped to it automatically. A cashier with multiple authorized branches must select an active branch before using POS APIs. Cashier APIs always operate on one active branch at a time. See [multi-branch.md](multi-branch.md).

### Do held orders reserve stock?

No. Held orders validate products but do not deduct or reserve inventory. Stock is checked again when the sale is completed. See [held-orders.md](held-orders.md).

### Can cashiers process returns directly?

No. The cashier returns endpoint is disabled with 403. Refunds are processed through receipt refund workflows with owner or manager authorization. See [receipts.md](receipts.md).

### What happens during a sale?

The backend validates cart items, branch, payment, discounts, and customer. It inserts transaction rows, deducts tracked stock, writes inventory history, snapshots receipt and tax settings, and awards loyalty points. See [sales.md](sales.md).

### Are products global or branch-specific?

Both. Product identity is global, while price, cost, stock, and availability can be branch-specific through branch inventory and registration tables. See [products.md](products.md).

### Who can change settings?

Authenticated users with allowed roles can read settings, but only owners can save store configuration. See [settings.md](settings.md).

### What roles exist?

The base roles are owner, manager, cashier, and customer. Some middleware also references admin compatibility. See [user-roles.md](user-roles.md).

### How are refunds authorized?

Receipt refunds require owner or manager credentials, branch access, and a matching authorization record that is valid for 30 minutes. See [receipts.md](receipts.md).

### How are restricted discounts approved?

A cashier requests manager override. Owner or manager PIN approval is logged and can be used by the sale within the configured validity window. See [business-rules.md](business-rules.md).

### What is the customer QR code format?

Customer QR payloads use `SAKAMOTO_CUSTOMER:` followed by the customer code. See [qr-code-system.md](qr-code-system.md).

### What happens when a sale is voided?

Voiding restores eligible stock, updates transaction status, reverses eligible loyalty points, and writes void audit records when authorization details are provided. See [transactions.md](transactions.md).

## Limitations

- This FAQ is intentionally concise and does not replace source review for implementation changes.
- Behavior may change when route, service, migration, or frontend workflow code changes.
