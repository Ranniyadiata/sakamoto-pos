# Add Inventory Count

## Page Information

- Document ID: owner-add-inventory-count
- Page Name: Add Inventory Count
- User Role: Owner
- Module: Inventory
- Source HTML: `views/owner/inventory/add-inventory-count.html`
- Related JavaScript: `assets/js/inventory-count-form-page.js`, `assets/js/api.js`
- Backend References: `backend/api/shared/inventoryManagementApi.js`, `backend/services/inventoryCountService.js`
- Database References: `inventory_counts`, `inventory_count_items`, `stores`, `products`
- Verification Status: Fully Verified

## 1. Purpose
Creates an inventory-count draft and defines the store, count type, notes, and initial items.

## 2. Page Overview
The form displays count details, store selection, count type/notes, product search, selected count items, expected stock, and Save Draft actions.

## 3. Available Features
- Select an accessible store.
- Set count type and notes.
- Search and add products.
- Remove selected products.
- View expected stock and unit cost.
- Save a count as In Progress.
- Load an existing count for editing.

## 4. Available Actions
- Add/remove inventory items.
- Select a store.
- Enter notes.
- Save Draft.
- Cancel and return.

## 5. Step-by-Step Instructions
1. Open Add Inventory Count.
2. Select a branch.
3. Enter count type and optional notes.
4. Add at least one product.
5. Select Save Draft.
6. Continue to Inventory Counting for counted quantities and reasons.

## 6. Required Information
- Store is required.
- At least one item is required.
- Count type/notes are normalized as optional where not required by the service.
- Editing requires an existing in-progress count.

## 7. Actual System Behavior
`POST /api/owner/inventory/counts` creates an In Progress count. The service refreshes selected items from current inventory and stores an expected-stock snapshot. It does not update actual stock. `PUT /api/owner/inventory/counts/:number` updates an existing in-progress count.

## 8. Permissions and Restrictions
- Restricted users cannot select unauthorized branches.
- A count must have at least one item.
- Only In Progress counts can be updated.
- Deactivated or missing stores are rejected.

## 9. Related Pages
- `inventory-counts.md`
- `inventory-count-details.md`
- `inventory-counting.md`

## 10. Frequently Asked Questions
- **Does Save Draft update inventory?** No.
- **Can I edit a count later?** Yes while it remains In Progress.
- **Can a completed count be reopened?** No.

## 11. Limitations and Important Notes
The page is a draft setup page. Actual counted quantities and discrepancy reasons are handled in Inventory Counting.

## 12. Source Verification
- `views/owner/inventory/add-inventory-count.html`
- `assets/js/inventory-count-form-page.js`
- `assets/js/api.js`
- `backend/services/inventoryCountService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
