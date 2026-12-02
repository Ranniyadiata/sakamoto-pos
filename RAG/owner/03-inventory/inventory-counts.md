# Inventory Counts

## Page Information

- Document ID: owner-inventory-counts
- Page Name: Inventory Counts
- User Role: Owner
- Module: Inventory
- Source HTML: `views/owner/inventory/inventory-counts.html`
- Related JavaScript: Inline scripts in the page, `assets/js/workspace-tablet-toolbar-layout.js`, `assets/js/owner-desktop-layout.js`
- Backend References: `backend/api/shared/inventoryManagementApi.js`, `backend/services/inventoryCountService.js`
- Database References: `inventory_counts`, `inventory_count_items`, `inventory_count_item_reasons`, `stock_adjustments`, `product_store_inventory`
- Verification Status: Fully Verified

## 1. Purpose
Lists saved and completed inventory counts and provides entry to adding, viewing, editing, and continuing an inventory count.

## 2. Page Overview
The page contains an Inventory Count History table with count number, date created, date completed, store, status, and notes. It includes search, store filtering, date filtering, rows-per-page controls, pagination, and an Add Inventory Count button.

## 3. Available Features
- View inventory count history.
- Search counts.
- Filter by store and date range.
- Navigate pages and change page size.
- Open count details.
- Continue an in-progress count.
- Add a new inventory count.

## 4. Available Actions
- Select Add Inventory Count.
- Search by count number, store, status, or notes.
- Select a count row or open its details.
- Continue counting for an in-progress record.
- Print or export actions may be available on the detail page rather than this list.

## 5. Step-by-Step Instructions
1. Open Inventory Counts.
2. Filter by store or date range if needed.
3. Select a count to view details.
4. Use Add Inventory Count to create a new draft count.
5. Continue an In Progress count from the detail workflow.

## 6. Required Information
The list does not require any form input. Filters are optional. Counts require a store and at least one item when created.

## 7. Actual System Behavior
The list loads `GET /api/owner/inventory/counts` and shows branch-scoped records. Restricted users cannot see counts outside their accessible stores. In-progress counts can be edited or continued; completed counts cannot be edited.

## 8. Permissions and Restrictions
This page is Owner/Manager-shared at the route level but the documentation scope is Owner. Selected stores must be within branch access. The backend prevents completing a count a second time.

## 9. Related Pages
- `inventory-count-details.md`
- `add-inventory-count.md`
- `inventory-counting.md`
- `stock-adjustments.md`

## 10. Frequently Asked Questions
- **Where can I view previous counts?** Use the Inventory Count History table.
- **Can a completed count be edited?** No; the backend accepts edits only for In Progress counts.
- **Does saving a count change stock?** No. Saving or updating stores the count snapshot and progress only.

## 11. Limitations and Important Notes
The list is a history and navigation page. Stock changes occur only through the Complete action.

## 12. Source Verification
- `views/owner/inventory/inventory-counts.html`
- `backend/api/shared/inventoryManagementApi.js`
- `backend/services/inventoryCountService.js`
- `backend/utils/storeAccess.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
