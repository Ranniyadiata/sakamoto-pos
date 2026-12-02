# Cashier Features

Last source scan: 2026-06-13

Primary source files: `backend/routes/cashierRoutes.js`, `backend/api/cashier/cashierProductsApi.js`, `backend/api/cashier/cashierReceiptsApi.js`, `backend/api/cashier/loyaltyApi.js`, `backend/api/cashier/shiftSummaryApi.js`, `backend/services/productService.js`, `backend/services/holdTransactionService.js`, `backend/services/receiptWorkflowService.js`, `views/cashier/dashboard.html`, `views/cashier/assets/cashier.js`, `views/cashier/assets/cashier-receipts.js`, `views/cashier/assets/cashier-lock.js`.

## Purpose

Cashier features support branch POS checkout, held orders, receipt lookup, customer loyalty, session lock, account switching, and shift summaries.

## How It Works

Cashier APIs are mounted under `/api/cashier`. All cashier routes require a cashier role and an active branch. The dashboard loads available products and branch-specific inventory through read APIs, builds a cart in the browser, submits completed sales to `/api/cashier/products/sale`, and uses hold and receipt APIs for interrupted or completed transactions. Product reads and completed sales are restricted to the authenticated active branch, and each sold product must have both its branch assignment and branch inventory record. The inventory sync marker includes branch assignments and availability so the dashboard's existing polling refreshes changed items without a hard reload.

The cashier register caches its active branch's configured discounts while online. During offline checkout, it can use discounts from that cached list; discounts created while the register is offline appear after reconnecting and refreshing the discount list. The server verifies the saved discount snapshot during synchronization, so changed discounts are not silently applied at a different value.

## Business Logic

Cashier sales deduct inventory only when the sale status is `Completed` or `Paid`. Tracked-stock products are checked and deducted inside a database transaction. Customer loyalty points are awarded when a loyalty customer is attached. Restricted discounts, voids, refunds, and shift summary access require manager or owner approval.

Held orders are stored as `On Hold` cashier transactions for the current cashier and active branch. They do not deduct inventory until completed as a sale.

## Important Rules

- Cashier branch selection is required before POS APIs can run.
- Cashiers cannot process returns through `/api/cashier/products/sale/:identifier/returns`; that endpoint returns 403.
- Refunds are handled through receipt workflows with owner or manager credentials.
- Cashiers can view and reprint receipt history for their branch.
- Offline checkout supports cached configured discounts; restricted discounts still require a valid manager or owner approval.
- Cashiers can open the read-only Branch Stock page to search products and view sellable quantities and prices across active branches except their current POS branch. This stock-only view does not grant access to other branches' POS, sales, or inventory controls.
- Account switching from the lock screen requires the active cart to be held or discarded.

## User Flow

1. Cashier logs in and selects a branch if needed.
2. Cashier can use Check Other Branch Stock to search the read-only cross-branch catalog, then return to POS.
3. Cashier adds products to the cart.
4. Cashier optionally scans or enters a customer loyalty QR code.
5. Cashier applies allowed discounts and payment details.
6. Cashier completes the sale, prints the receipt, or holds the order.
7. Cashier can view receipts, reprint, request refund authorization, or review shift summary.

## Example Scenarios

- A cashier scans items, attaches a customer QR code, accepts cash, and completes the sale.
- A customer steps away, so the cashier holds the order and resumes it later.
- A cashier locks the screen during a break and unlocks with their password.
- A cashier requests a manager credential before processing a partial receipt refund.

## Limitations

- Cashier sales and inventory operations are scoped to one active branch; the Branch Stock page exposes only other branches' product availability and prices, excluding the active POS branch even for cashiers with all-branch access.
- Inventory deduction depends on product `track_stock`; non-tracked products do not reduce stock.
- Held orders are owned by the cashier who created them.
- Receipt configuration must be available for the active branch before printing branch-specific receipt details.
