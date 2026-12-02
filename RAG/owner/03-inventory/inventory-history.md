# Inventory History

## Page Information

- Document ID: owner-inventory-history
- Page Name: Inventory History
- User Role: Owner
- Module: Inventory
- Source HTML: `views/owner/inventory/inventory-history.html`
- Related JavaScript: Inline inventory-history script, `assets/js/api.js`, date-range helpers
- Backend References: `backend/api/shared/inventoryManagementApi.js`, `backend/services/inventoryService.js`
- Database References: `inventory_history`, `stock_adjustments`, `users`, `stores`
- Verification Status: Fully Verified

## 1. Purpose
Shows branch inventory movement history and adjustments.

## 2. Page Overview
The page includes date-range filters, store selection, movement tables, search/pagination controls, and refresh/export behavior implemented by the inline page script.

## 3. Available Features
- View inventory movement records.
- Filter by date and branch.
- Search displayed history.
- Review adjustment type, reason, branch, actor, reference, and resulting stock.
- Refresh the report.

## 4. Available Actions
- Change date range.
- Change branch filter.
- Search history.
- Refresh data.
- Open details where the page provides row actions.

## 5. Step-by-Step Instructions
1. Open Inventory History.
2. Select the desired date range and branch.
3. Search if needed.
4. Review movement direction and resulting stock.

## 6. Required Information
Date and branch filters are optional. Valid date ranges should use start before or equal to end.

## 7. Actual System Behavior
The page calls `GET /api/owner/inventory/history`. The service scopes results to accessible stores and applies date filtering. It includes inventory movements and excludes duplicate adjustment records already represented in stock adjustments.

## 8. Permissions and Restrictions
Results are restricted by branch access. Users with no store access receive no history.

## 9. Related Pages
- `stock-adjustments.md`
- `stock-adjustment-details.md`
- `inventory-counting.md`

## 10. Frequently Asked Questions
- **Where can I see all stock movements?** Use Inventory History.
- **Are adjustments included?** Relevant stock adjustments and movements are included according to the service filters.

## 11. Limitations and Important Notes
The page does not create or reverse movements directly.

## 12. Source Verification
- `views/owner/inventory/inventory-history.html`
- `backend/api/shared/inventoryManagementApi.js`
- `backend/services/inventoryService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
