# Products

Last source scan: 2026-06-13

Primary source files: `backend/services/productService.js`, `backend/services/productStockService.js`, `backend/api/shared/productManagementApi.js`, `backend/api/shared/productReadApi.js`, `backend/api/cashier/cashierProductsApi.js`, `database/schema.sql`, `assets/js/api.js`.

## Purpose

Products define the sellable catalog used by owner, manager, cashier, inventory, and reporting workflows.

## How It Works

The product record stores global identity data such as name, category, barcode, product code, description, sold-by mode, stock tracking flag, and availability. Branch-specific values are stored in `product_store_inventory` and branch registration is tracked in `product_stores`. Initial stock at product creation can be supplied only when exactly one target branch is selected.

Owner and manager product management routes can create, update, delete, search, reserve barcodes, manage categories, discounts, and reward catalog entries. Cashiers consume the product read API and complete sales through the cashier sale endpoint.

## Business Logic

- Product list responses are filtered by the current user's branch access.
- Restricted users cannot register or update products outside their assigned stores.
- A single-store restricted user is automatically scoped to that store.
- Initial stock at product creation is allowed only when exactly one target branch is selected.
- Aggregate `products.in_stock` is synchronized from branch inventory rows.
- System-generated barcodes use a `480` prefix and are reserved before assignment.
- System-generated barcodes cannot be changed later.
- Existing products can be registered to new branches when barcode, code, or name matches.

## Important Rules

- Selling price is required.
- If a primary supplier is selected, supplier cost is required.
- If no primary supplier is selected, a manual purchase cost is required globally or per branch.
- Duplicate product registration in the same branch is rejected with a conflict.
- Product identity is shared across branches; registration reuses an existing product by exact barcode first, then product code or exact name.
- Registering a shared product in a new branch inserts inventory defaults from that registration's branch-specific form values and never overwrites an existing branch inventory row.
- Stock for tracked products is branch-specific and must not go negative during sale, transfer, refund, or adjustment operations.
- Weight or volume products support decimal quantities; each-mode products are truncated to whole quantities.

## User Flow

1. Owner or manager opens the item list.
2. User creates a product or edits an existing product.
3. User chooses all stores or specific branches, subject to access rules.
4. User enters price, cost, supplier, barcode, availability, stock tracking, and optional opening stock. Opening stock can only be set when exactly one target branch is selected.
5. Backend validates the request, writes product and branch rows, and records inventory history for opening stock or generated barcodes.
6. Cashier product lists refresh through the read API and inventory sync state.

## Example Scenarios

- Owner creates a stocked snack item available in all branches with a manufacturer barcode.
- Manager registers an existing global product to an assigned branch without changing other branches.
- Owner creates a non-stock service item by disabling stock tracking.
- Cashier sells a tracked product and the branch inventory is deducted.

## Limitations

- Product behavior is split between global product rows and branch inventory rows; reports and POS must use the branch-aware values.
- Initial stock cannot be created for multiple branches in one product creation flow.
- Barcode uniqueness and reservation depend on migration/schema state.
- Cashier product access is read-only except sale, void, and disabled return routes.
- In the Owner and Manager product edit form, Branch Inventory remains hidden for regular products until variants are enabled and at least one variant is defined. During conversion, the old recorded stock is only the per-branch reconciliation baseline; it does not cap variant stock. Users enter actual physical stock as separate batches for each variant and branch. Existing batch history is shown read-only without variant assignment controls. On confirmed conversion, the original batch rows and metadata remain in history, while their remaining quantities are closed so they cannot be counted alongside the newly entered variant batches. The new variant batches determine variant and branch stock totals. The confirmation preview compares each branch's new variant total against its prior product stock and records the signed difference. Saving the conversion, retiring old remaining batch quantities, creating variant batches, and writing adjustments is atomic. Reopening a converted item shows its saved variant batches and stock per branch. Historical sales remain product-level records. Variant products are supported in Cashier/POS checkout and are shown as available according to their branch-specific variant availability and sellable stock. Conversion back to a regular product remains blocked until variant stock, batch history, and sales records are safely reconciled.

## External Barcode Lookup

Owner, manager, and admin users can use the barcode lookup endpoint. It first searches the shared product catalog by exact barcode (then product code), returning the saved product identity, category, brand, and image when available. Open Food Facts is queried only when there is no internal match. External results are returned for review and are saved to the shared catalog only when the user registers the product; a missing result leaves manual entry available.
