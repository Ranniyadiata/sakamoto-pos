# Inventory Valuation

## Page Information

- Document ID: manager-inventory-inventory-valuation
- Page Name: Inventory Valuation
- User Role: Manager
- Module: inventory
- Permission Group: inventory
- Source HTML: `views/manager/inventory-management/Inventory-valuation.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `inventory` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
In the Manager workspace, open Inventory Management > Inventory Valuation.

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

## Source Verification
- `views/manager/inventory-management/Inventory-valuation.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
