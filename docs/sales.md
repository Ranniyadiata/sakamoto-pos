# Sales

Last source scan: 2026-10-26

Primary source files: `backend/services/productService.js`, `backend/api/cashier/cashierProductsApi.js`, `backend/services/customerLoyaltyService.js`, `backend/services/authorizationService.js`, `views/cashier/dashboard.html`, `assets/js/receipt-renderer.js`.

## Purpose

Sales convert a cashier cart into a completed POS transaction, deduct branch inventory, apply discounts, award loyalty points, and generate receipt data.

## How It Works

Online cashier checkout posts sale data to `/api/cashier/products/sale`. The service resolves the active branch, validates sale status, aggregates duplicate cart lines, resolves the customer and discount, checks payment amount, inserts a `cashier_transactions` row, inserts item rows, deducts tracked inventory, writes inventory history, and awards loyalty points.

When disconnected, the cashier dashboard can complete cash and cashier-confirmed e-wallet sales without discounts, loyalty customers, held orders, or reward redemptions. After the cashier page has loaded online under the active service worker, the worker caches its HTML shell and linked local scripts, stylesheets, and images so a hard reload can reopen the POS offline. The dashboard then loads the cashier's branch catalog, prices, and register-scoped stock from IndexedDB. It stores each completed offline sale and the selected branch's tracked-stock deductions together in IndexedDB with `pending_sync` status. Each offline sale gets a cryptographically generated client transaction ID, which remains its private idempotency key; the local receipt is labeled pending until the server assigns its final number. Branch receipt and tax settings loaded while online are cached locally per branch; printing uses the saved branch profile when available and sale-specific branch information with renderer defaults otherwise, without requiring an online API. The cashier can reprint the latest locally saved offline receipt in the active cashier/branch/register scope after reload, including after it has synchronized; sync updates its status, server ID, and receipt number without deleting the receipt data. The local catalog key includes cashier, branch, and a persistent browser-register identity; branches and separate register installations therefore do not share cached stock. Replacing a catalog from the server preserves deductions for unsynchronized sales on that same register and branch. On reconnection and once the active branch scope is refreshed, pending sales for that cashier, branch, and register are automatically retried. Each success is marked `synced` in IndexedDB; failures remain pending with the sale reference and server error visible to the cashier. Stable client transaction IDs make retries idempotent; if a prior attempt committed the sale before the browser recorded success, an exact match on the existing transaction reference or stable client ID, branch, cashier, payment details, totals, and items reconciles to that transaction without another insert or stock deduction. Conflicting details remain pending for reconciliation. The server validates each sale against current branch stock, so competing offline registers cannot both oversell server inventory. Offline receipts do not represent a server-confirmed transaction.

Service-worker updates are installed as waiting workers and do not force-reload active cashier tabs or access IndexedDB. The update notice asks staff to finish active work and close all POS tabs; the waiting worker activates naturally once old clients are closed. Old cache versions are removed only when no window clients remain. Offline sales and queued records are stored separately in IndexedDB and are not removed by service-worker cache cleanup.

The pending banner reflects only unresolved local sales for the active cashier, branch, and register, and clears when their synchronization is confirmed. The server response must identify the sale by its stable client transaction ID or a matching legacy reference, return a server transaction ID and receipt number, and confirm a completed sale before the local record is marked synced. Connectivity restoration triggers an automatic retry without a page refresh. A saved "transaction reference already completed" conflict gets one reconciliation retry per page load so an interrupted successful response can be confirmed on the next dashboard refresh; other permanent conflicts remain pending with supervisor guidance. Unchanged failures remain visible without repeatedly re-announcing the same notification. A single notification renderer displays the unresolved count and its first actionable error, avoiding duplicated sync messages.

## Business Logic

- Only `Completed` and `Paid` statuses can deduct inventory.
- New internal POS sale receipt numbers use `POS-YYMMDD-NNNNNN` (for example, `POS-261026-000001`), allocated atomically from one shared MySQL sequence for each `Asia/Manila` business date. The sequence is global across branches, terminals, and cashiers; historical references are retained and remain searchable. Official sales invoice numbering remains separate.
- Subtotal is line price times quantity.
- Discount is subtracted from subtotal to produce total.
- Loyalty points are calculated by the centralized global loyalty configuration.
- Receipt and tax configuration are snapshotted on the transaction at sale time.
- If the sale completes a held transaction, the matching hold is deleted.

## Important Rules

- A sale requires at least one valid item.
- Payment amount must cover the discounted total.
- E-wallet sales require the cashier to confirm that payment was received. The recorded payment status is `received`; the system does not verify the transaction through a payment gateway.
- E-wallet provider, reference details, and cashier-confirmed payment status are stored on the sale.
- Offline checkout is limited to cash and e-wallet. The sale, payment details, and branch-scoped inventory deduction are persisted locally before a success receipt is shown; local sales remain marked pending until synchronization succeeds.
- Local offline inventory is isolated by cashier, branch, and browser-register identity. Branch switching does not substitute stock from another branch; independent register copies are reconciled against shared branch inventory during server sync.
- The server uses the offline client transaction ID and saved sale details to make synchronization retry-safe. Replaying a different sale or payment under the same identity is rejected.
- Product must exist and be available.
- Each-mode quantities are whole numbers; weight/volume quantities allow decimals.
- Tracked stock is locked and validated before deduction.
- Restricted discounts require a valid manager or owner authorization log.

## User Flow

1. Cashier builds a cart.
2. Cashier optionally attaches a customer and discount.
3. Cashier enters payment information.
4. Cashier submits checkout.
5. Backend creates the online sale, deducts stock, and awards loyalty, or the browser durably saves a supported offline sale and branch stock update.
6. Frontend renders and prints the receipt. Pending offline sales synchronize when connectivity returns.

## Example Scenarios

- Cash sale with no loyalty customer deducts stock and prints a receipt.
- E-wallet sale stores wallet provider, reference details, and a cashier-confirmed `received` payment status. Checkout is blocked unless the cashier confirms receipt; no gateway verification is claimed.
- Loyalty customer spends PHP 250. If the global earning rule is PHP 50 = 1 point, the sale earns 5 points.
- Sale from a held order deletes the hold after completion.

## Limitations

- Sale completion is branch-scoped to the active cashier branch.
- Non-tracked products do not change inventory quantity.
- Loyalty earning can be zero if point earning is disabled or the total is below the configured minimum purchase.
- Manual cashier returns are disabled; refunds use receipt workflows.
