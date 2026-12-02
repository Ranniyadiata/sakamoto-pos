# Business Rules

Last source scan: 2026-06-14

Primary source files: `backend/services/productService.js`, `backend/services/authorizationService.js`, `backend/services/receiptWorkflowService.js`, `backend/services/holdTransactionService.js`, `backend/services/customerLoyaltyService.js`, `backend/services/inventoryService.js`, `backend/services/inventoryCountService.js`, `backend/services/purchaseOrderService.js`, `backend/services/transferOrderService.js`, `backend/utils/storeAccess.js`.

## Purpose

Business rules define the conditions that keep sales, stock, discounts, authorization, loyalty, refunds, and branch access consistent.

## How It Works

Rules are enforced in service functions, not only in the frontend. API handlers pass request bodies and authenticated users into services, which validate role, branch, status, money, stock, and authorization state before writing to the database.

## Business Logic

- Sale inventory is deducted only after `Completed` or `Paid`.
- Held orders never reserve or deduct inventory.
- Tracked stock cannot go below zero.
- Product pricing requires selling price and a cost source.
- Restricted discounts require a recent approved authorization.
- Manager override is approved by owner or manager, not by the requester.
- A cashier applying a restricted discount must use the configured owner/manager approval flow when discount override is required; the approval is tied to the sale.
- Void authorization records the owner/manager approver and audit details. The current security settings force void override on.
- Voiding an eligible completed, paid, or partially refunded sale restores only unreturned tracked stock and reverses eligible loyalty points.
- Refund authorization uses owner or manager credentials and expires after 30 minutes.
- Loyalty earning uses the global loyalty configuration.
- Loyalty redemption is item-based only through redeemable items; points are never applied to sale totals.
- Voids and refunds reverse eligible loyalty points.
- Branch access filters apply to products, inventory, reports, receipts, and receipt settings.

## Important Rules

- Do not trust frontend role visibility as authorization.
- Every branch-sensitive service must apply `accessibleStoreIds` or equivalent logic.
- Write inventory history for every stock movement.
- Preserve transaction status and item returned quantities to avoid double refund or double stock restore.
- Keep receipt and tax snapshots on transaction records.
- Keep audit logs for approvals, voids, refunds, reprints, locks, and account switches.

## User Flow

1. User starts a workflow from a role-specific screen.
2. API route authenticates and checks role.
3. Service validates branch access and workflow-specific rules.
4. Database transaction writes domain rows and audit/history rows.
5. Response returns normalized data for the frontend.

## Example Scenarios

- Cashier applies restricted discount only after manager PIN approval.
- Refund restores item stock and writes refund audit log.
- Transfer approval deducts source branch stock.
- Inventory count completion writes stock adjustment records for discrepancies.

## Limitations

- Rules are implemented across multiple service files, so cross-feature changes require broad review.
- Some constraints depend on application code rather than database constraints.
- In-memory sessions can temporarily lag behind employee branch assignment changes until the session refreshes.
