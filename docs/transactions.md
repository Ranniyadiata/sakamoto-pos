# Transactions

Last source scan: 2026-06-13

Primary source files: `backend/services/productService.js`, `backend/services/holdTransactionService.js`, `backend/services/receiptWorkflowService.js`, `backend/services/receiptReportService.js`, `database/schema.sql`.

## Purpose

Transactions are the durable record of POS activity, including held orders, completed sales, paid sales, voids, refunds, and cancelled flows.

## How It Works

`cashier_transactions` stores the transaction header: reference, branch, cashier, status, customer, payment, discount, receipt/tax snapshots, totals, hold payload, and audit timestamps. `cashier_transaction_items` stores item-level quantities, prices, costs, stock before/after, and returned quantities.

## Business Logic

- `On Hold` transactions represent held carts and do not deduct inventory.
- `Completed` and `Paid` transactions are reportable sales and deduct tracked stock.
- `Partially Refunded` and `Refunded` remain in reports with refund-aware net metrics.
- `Voided` restores unreturned stock and reverses available loyalty points.
- Receipt reports include closed statuses such as completed, paid, partially refunded, refunded, voided, and cancelled.

## Important Rules

- Transaction references must be unique.
- Held order ownership is current cashier plus active branch.
- Void is allowed only for completed, paid, or partially refunded transactions.
- Full refund is blocked when already fully refunded.
- Refund authorizations expire after 30 minutes and are receipt-specific.
- Item returned quantities prevent double-restoring stock.

## User Flow

1. POS creates a hold or completed sale.
2. Transaction header and line items are inserted.
3. Later workflows may reprint, refund, void, or report on the transaction.
4. Status and item returned quantities are updated as the transaction changes.
5. Audit tables capture reprints, refunds, and void actions.

## Example Scenarios

- A sale begins as `On Hold`, then becomes a new completed sale when resumed and paid.
- A completed sale is partially refunded and remains reportable as `Partially Refunded`.
- A manager-approved void changes status to `Voided` and restores stock.

## Limitations

- Held and completed transactions share the same header table, so status must always be checked.
- Historical receipt/tax snapshots may differ from current settings.
- Some report calculations rely on stored line costs and returned quantities, so missing historical data can affect margins.

