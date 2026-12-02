# Database Relationships

Last source scan: 2026-06-13

Primary source files: `database/schema.sql`, `database/migrations/*.sql`, `backend/services/databaseSchemaService.js`, `backend/services/*Service.js`.

## Purpose

This document summarizes the main database entities and relationships used by authentication, POS, inventory, loyalty, reports, and settings.

## How It Works

The app uses MySQL through `mysql2`. The baseline schema is in `database/schema.sql`, and runtime guards in `databaseSchemaService.js` create or alter tables needed by newer features. Service functions use transactions for stock, sale, refund, void, transfer, count, and loyalty workflows.

## Business Logic

Core relationships:

- `roles` 1-to-many `users`.
- `users` many-to-many `stores` through `user_stores`.
- `stores` 1-to-many branch-scoped operational records.
- `products` has branch inventory in `product_store_inventory`.
- `products` has branch availability/registration in `product_stores`.
- `products` belongs to category by stored category text.
- `cashier_transactions` has many `cashier_transaction_items`.
- `cashier_transactions` can reference customer user, loyalty account, cashier, store, discount, receipt profile, and tax profile.
- `inventory_history` records stock movements linked to product, store, employee, and reference.
- `purchase_orders` has many `purchase_order_items` and optional costs.
- `transfer_orders` has many `transfer_order_items`.
- `inventory_counts` has many `inventory_count_items`.
- `inventory_count_items` has many `inventory_count_item_reasons`, scoped to the count and store.
- `stock_adjustments` records manual or generated stock changes.
- `customer_loyalty_accounts` belongs to customer `users`.
- `customer_loyalty_ledger` belongs to a loyalty account and records point movement.
- `redeem_items` defines loyalty rewards.
- `discounts` can be scoped to stores through `discount_stores`.
- `store_configuration` stores JSON settings by section.
- Audit tables record authorization, voids, refunds, reprints, session locks, and account switches.

## Important Rules

- Branch stock lives in `product_store_inventory`; do not treat `products.in_stock` as the only source of branch stock truth.
- Historical transactions store names, costs, receipt profiles, and tax profiles to preserve past context.
- Stock-changing workflows should write `inventory_history`.
- Loyalty balances should be derived consistently from account balance and ledger changes.
- Audit logs should be append-only business records.

## User Flow

1. User action reaches a service.
2. Service validates role and branch context.
3. Service opens a database transaction where consistency matters.
4. Domain table rows are inserted or updated.
5. History, ledger, or audit rows are inserted.
6. Transaction commits and response returns normalized data.

## Example Scenarios

- Sale inserts `cashier_transactions`, inserts `cashier_transaction_items`, updates `product_store_inventory`, writes `inventory_history`, and writes loyalty ledger.
- Refund updates transaction status and item returned quantities, restores stock, writes refund audit, and adjusts loyalty ledger.
- Transfer creates `transfer_orders` and `transfer_order_items`, deducts source stock, then receives destination stock later.
- Employee creation inserts `users` and `user_stores`, then activation updates password and activation fields.

## Limitations

- Some relationships are enforced by application logic rather than foreign keys in every table.
- Runtime schema patching means production schema may include columns not obvious from the baseline SQL alone.
- JSON columns store flexible receipt, tax, hold, and audit details.
