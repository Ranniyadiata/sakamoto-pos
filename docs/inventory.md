# Inventory

Last source scan: 2026-06-13

Primary source files: `backend/api/shared/inventoryManagementApi.js`, `backend/services/productStockService.js`, `backend/services/inventoryService.js`, `backend/services/purchaseOrderService.js`, `backend/services/supplierReturnClaimService.js`, `backend/services/transferOrderService.js`, `backend/services/inventoryCountService.js`, `backend/services/inventoryCostService.js`, `backend/services/supplierService.js`, `database/schema.sql`, `database/migrations/*`.

## Purpose

Inventory manages branch stock, purchase orders, transfer orders, stock adjustments, inventory counts, suppliers, inventory valuation, and stock movement history.

## How It Works

Inventory APIs are mounted under owner and manager routes. Stock is stored per product and branch in `product_store_inventory`. Every stock movement should write an `inventory_history` row with product, store, employee, reason, quantity change, before and after stock, unit cost, and reference.

The system supports purchase receiving, branch transfers, manual adjustments, cycle/full counts, supplier management, and history reporting.

Returns & Claims is available to owners and managers for supplier-related issues from purchase-order batches, local manual-purchase batches, and missing purchase-order items. The Return to Seller form selects a store and reason first, then lists only eligible purchase records for that store and reason. Supported reasons are Damaged, Expired, Near Expired, and Missing. The Near Expired cutoff follows the Near-Expiry Alert Window in Store Settings (3–6 months; defaults to 3 months if unset); whether a supplier accepts a near-expired return remains subject to that supplier's policy. New claims remain Pending without changing on-hand quantity. Damaged manual-purchase quantities are reclassified into a damaged batch to keep them out of sellable stock. Marking a physical claim Returned / Shipped deducts its exact batch quantity and records stock adjustment and inventory-history rows. Missing claims never deduct inventory. Refund/Credit status requires the confirmed amount and is tracked separately from the original unit cost; the original purchase cost/history is retained. Replaced records the supplier outcome only; replacement goods must be received separately to add them to stock.

Supplier management is available to owner and manager users in the inventory area. A user can create or update supplier contact and address details, activate or deactivate suppliers, and select a supplier when creating a purchase order. Product setup can also associate a primary supplier and requires a supplier cost when one is selected.

## Purchase Order Receiving

An owner or manager can open a purchase order for an authorized branch and record received quantities for its items. Submit at least one positive whole-number quantity, and do not exceed the remaining quantity on any item. Each received quantity increases that branch's stock, updates its unit cost, and writes stock-adjustment and inventory-history records. The purchase order becomes `partially_received` while only some items are received and `received` when all ordered quantities are received. Purchase order quantities cannot be reduced below quantities already received.

## Transfer Requests

A transfer request records products and quantities requested by one branch from a source branch. An authorized approver can approve a pending request; approval validates the source stock, creates a linked transfer order, and records the approver. The generated transfer then follows the normal transfer send/receive workflow. If source stock is no longer sufficient, approval fails rather than creating an overdrawn transfer.

## Business Logic

- `productStockService` locks branch inventory rows and synchronizes aggregate product stock.
- Stock adjustments enforce allowed reasons and signed movement rules.
- Purchase order receiving increases branch stock and updates branch unit cost.
- Transfer creation can deduct source stock when the order is sent or approved.
- Transfer receiving increases destination stock and can auto-register the destination branch product.
- Inventory counts compare expected stock with counted stock and create stock adjustment records for discrepancies.
- A count item can store multiple reason entries with informational quantities and optional remarks; only the physical counted-minus-expected difference determines the stock adjustment.
- Inventory counts preserve whether each item was physically counted, including an explicit count of zero.
- Inventory history normalizes transfer reason labels to `Transfer Out` and `Transfer In`.

## Important Rules

- Tracked stock cannot become negative.
- Restricted managers can only manage assigned branches.
- Stock adjustment reasons include Damage, Expired, Return to Supplier, Receiving Correction, Manual Correction, and System Correction.
- Each stock adjustment is limited to one branch; mixed adjustment reasons are recorded per item row under the shared reference.
- Stock-adjustment reasons are recorded per item row; one saved adjustment may include multiple reasons under the same reference.
- Manual Correction takes the actual salable stock count; the system calculates the signed difference from current salable stock.
- Positive Receiving Corrections and positive Manual Correction differences create an inventory batch and require an expiration date or an explicit No expiry selection; past-dated batches are excluded from salable stock.
- Negative Receiving Corrections and negative Manual Correction differences consume salable stock only.
- An Expired adjustment reclassifies salable batches to expired stock for the selected branch and exact variant, automatically consuming the earliest-expiring eligible batches first without reducing total physical on-hand stock.
- Count discrepancy reasons include Loss, Damage, Expired, Counting Error, Found Stock, and Manual Correction.
- Count reason quantities do not independently change stock and do not have to equal the physical count difference.
- Completing a count requires saved reasons only for items with a stock difference; zero-difference items may be completed without reasons.
- Completion applies saved adjustments only when branch stock still matches the count's saved current-stock snapshot; otherwise the count must be reviewed and saved again.
- Completed inventory counts cannot be edited.
- Purchase order quantities cannot be reduced below already received quantities.
- Transfers require different source and destination branches.

## User Flow

1. Owner or manager opens an inventory module.
2. User chooses purchase order, transfer, stock adjustment, count, supplier, or history.
3. Backend validates branch access and stock constraints.
4. The service writes transaction rows and inventory movement history.
5. Product stock and reports reflect the updated branch inventory.

## Example Scenarios

- Manager receives 20 units from a purchase order, increasing branch stock.
- Owner transfers 5 units from Branch A to Branch B.
- Manager records expired stock as a negative adjustment.
- Staff completes an inventory count and the system writes corrections for discrepancies.

## Limitations

- Inventory accuracy depends on all stock-changing workflows writing history consistently.
- Some transfer statuses are normalized for display, so use stored status values when integrating.
- Purchase order PDF/email behavior depends on configured external services.
- Inventory operations are branch-sensitive and can fail if product branch registration is missing or invalid.
