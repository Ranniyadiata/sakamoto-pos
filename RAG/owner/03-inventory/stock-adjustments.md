# Stock Adjustments

## Page Information

- Document ID: owner-stock-adjustments
- Page Name: Stock Adjustments
- User Role: Owner
- Module: Inventory
- Source HTML: `views/owner/inventory/stock-adjustments.html`
- Related JavaScript: `assets/js/stock-adjustments-list-page.js`, `assets/js/api.js`, date-range helpers
- Backend References: `backend/api/shared/inventoryManagementApi.js`, `backend/services/inventoryService.js`
- Database References: `stock_adjustments`, `inventory_history`, `product_store_inventory`, `inventory_batches`
- Verification Status: Fully Verified

## 1. Purpose
Lists manual stock adjustments and stock-movement adjustment records for accessible branches.

## 2. Page Overview
The page includes filters, an adjustment table, date controls, employee context, details, and navigation to Add Stock Adjustment.

## 3. Available Features
- View adjustment history.
- Filter by date and search criteria.
- Open adjustment details.
- Navigate to add adjustment.
- View branch, item, reason, before/after stock, cost, and actor context.

## 4. Available Actions
- Add Stock Adjustment.
- Filter or search.
- Open adjustment details.
- Refresh list.

## 5. Step-by-Step Instructions
1. Open Stock Adjustments.
2. Use search/date filters as needed.
3. Open a record for details.
4. Select Add Stock Adjustment for a manual adjustment.

## 6. Required Information
List filters are optional. Creating an adjustment has its own required fields.

## 7. Actual System Behavior
`GET /api/owner/inventory/stock-adjustments` combines stock-adjustment records with relevant inventory-history adjustment records. It scopes both sources to accessible stores and optionally applies date filters.

## 8. Permissions and Restrictions
No store access returns an empty list. Branch access is enforced for adjustment and detail APIs.

## 9. Related Pages
- `add-stock-adjustment.md`
- `stock-adjustment-details.md`
- `inventory-history.md`
- `inventory-alerts.md`

## 10. Frequently Asked Questions
- **How do I review prior adjustments?** Use this page and open a row.
- **Are count adjustments included?** Inventory count-linked adjustments may appear through stock-adjustment aggregation.

## 11. Limitations and Important Notes
The list merges multiple backend record sources and may represent grouped adjustments.

## 12. Source Verification
- `views/owner/inventory/stock-adjustments.html`
- `assets/js/stock-adjustments-list-page.js`
- `backend/services/inventoryService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
