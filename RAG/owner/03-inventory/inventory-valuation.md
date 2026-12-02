# Inventory Valuation

## Page Information

- Document ID: owner-inventory-valuation
- Page Name: Inventory Valuation
- User Role: Owner
- Module: Inventory
- Source HTML: `views/owner/inventory/inventory-valuation.html`
- Related JavaScript: `assets/js/inventory-valuation-math.js`, `assets/js/inventory-valuation-page.js`, `assets/js/api.js`
- Backend References: `backend/api/shared/inventoryManagementApi.js`, `backend/services/inventoryBatchService.js`, `backend/services/inventoryService.js`
- Database References: `inventory_batches`, `product_store_inventory`, `products`, `stock_adjustments`, `inventory_history`
- Verification Status: Fully Verified

## 1. Purpose
Summarizes inventory value and sellable, expired, damaged, and near-expiry quantities by branch and product.

## 2. Page Overview
The valuation page combines product stock, inventory batches, store selection, stock adjustments, and history. It provides summary cards, filtering, product-level values, and links to valuation details.

## 3. Available Features
- Calculate inventory value from active inventory batches.
- Fall back to branch stock multiplied by branch/product cost when no active batch exists.
- Separate sellable, expired, damaged, and near-expiry quantities.
- Filter by branch and product criteria.
- Open valuation details.

## 4. Available Actions
- Select a store.
- Search/filter products.
- Review value and quantity breakdown.
- Open a product's valuation details.
- Refresh valuation data.

## 5. Step-by-Step Instructions
1. Open Inventory Valuation.
2. Select a branch and optional product filters.
3. Review batch-based quantity/value summaries.
4. Open a valuation detail item for more information.

## 6. Required Information
No form submission is required. Store selection is optional and branch access applies.

## 7. Actual System Behavior
The frontend uses `inventoryValue()`:
- Active batch quantity × batch unit cost, summed across batches.
- If no active batches exist, fallback stock × fallback cost.

`summarizeStock()` categorizes damaged, expired, near-expiry, and sellable quantities. Branch stock not represented by batches is treated as sellable/unbatched quantity.

## 8. Permissions and Restrictions
- Store and inventory APIs are branch-scoped.
- The page cannot expand branch access.
- Valuation uses available unit cost data; missing cost data can produce a zero or fallback value.

## 9. Related Pages
- `inventory-valuation-details.md`
- `inventory-alerts.md`
- `inventory-history.md`
- `stock-adjustments.md`

## 10. Frequently Asked Questions
- **Is valuation based on cost or selling price?** It is based on batch unit cost or an available fallback cost, not selling price.
- **How are missing batches handled?** Remaining branch stock is treated as sellable and multiplied by fallback cost.

## 11. Limitations and Important Notes
Valuation is frontend summarized from returned batches and inventory values. It is not a separate accounting ledger.

## 12. Source Verification
- `views/owner/inventory/inventory-valuation.html`
- `assets/js/inventory-valuation-math.js`
- `assets/js/inventory-valuation-page.js`
- `backend/api/shared/inventoryManagementApi.js`
- `backend/services/inventoryBatchService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
