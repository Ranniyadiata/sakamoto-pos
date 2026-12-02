# Held Orders

Last source scan: 2026-06-13

Primary source files: `backend/services/holdTransactionService.js`, `backend/routes/cashierRoutes.js`, `views/cashier/dashboard.html`, `views/cashier/assets/cashier.js`, `views/cashier/assets/cashier-lock.js`, `tests/holdTransactions.test.js`, `database/migrations/*hold*`.

## Purpose

Held orders let cashiers pause an unfinished checkout, restore it later, or preserve the cart before account switching.

## How It Works

Held orders are stored in `cashier_transactions` with status `On Hold`, line items in `cashier_transaction_items`, and cart state in `hold_payload_json`. They are branch-scoped and cashier-owned. Resume marks one hold as active with `resumed_at`; completing the sale deletes the matching hold. A hold does not reserve inventory, so stock availability is checked again when completing the sale.

## Business Logic

- Holding an order validates products but does not deduct inventory.
- Listing holds returns only current cashier, current branch, `On Hold`, and not actively resumed rows.
- Resume locks the cashier's holds to prevent multiple active resumed drafts.
- Active resumed draft can be fetched separately after refresh.
- Deleting a hold removes the held transaction row.

## Important Rules

- Held orders belong to the cashier who created them.
- Held order branch must match the active cashier branch.
- A cashier can have only one active resumed hold at a time.
- Completing a held order as a sale validates that the held transaction belongs to the same branch.
- Account switch from lock screen requires a hold or discard decision for active cart data.

## User Flow

1. Cashier builds a cart.
2. Cashier selects hold.
3. Backend saves cart, customer, discount, payment snapshot, and items.
4. Cashier later opens Held Orders and resumes one.
5. Frontend restores the draft cart.
6. Cashier completes sale, and backend deletes the hold.

## Example Scenarios

- Customer forgets wallet; cashier holds the cart and serves another customer.
- Cashier lock screen asks whether to hold an active cart before switching users.
- Browser refresh restores the currently resumed held order.

## Limitations

- Held inventory is not reserved, so stock may be unavailable when the hold is later completed.
- Holds are not shared between cashiers.
- Holds are tied to one branch and cannot be transferred to another branch.
