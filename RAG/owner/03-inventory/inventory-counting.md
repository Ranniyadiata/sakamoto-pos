# Inventory Counting

## Page Information

- Document ID: owner-inventory-counting
- Page Name: Inventory Counting
- User Role: Owner
- Module: Inventory
- Source HTML: `views/owner/inventory/inventory-counting.html`
- Related JavaScript: Inline counting workflow script
- Backend References: `backend/api/shared/inventoryManagementApi.js`, `backend/services/inventoryCountService.js`
- Database References: `inventory_counts`, `inventory_count_items`, `inventory_count_item_reasons`, `stock_adjustments`, `inventory_history`
- Verification Status: Fully Verified

## 1. Purpose
Captures counted quantities and discrepancy reasons for an in-progress inventory count, then saves progress or completes the count.

## 2. Page Overview
The page shows count number, branch, count items, expected stock, counted stock, discrepancies, item costs, and stock-change previews. It includes item search, reason management, Save, Complete, and remove-item dialogs.

## 3. Available Features
- View live expected inventory.
- Enter counted quantities.
- Add discrepancy/reason details.
- Preview projected and value changes.
- Save progress without changing stock.
- Complete the count and apply adjustment records.
- Prevent editing after completion.

## 4. Available Actions
- Search for and add items.
- Enter counted quantities.
- Manage reasons for each item.
- Save reasons.
- Save progress.
- Complete count.
- Remove an item where permitted.

## 5. Step-by-Step Instructions
1. Open an in-progress inventory count.
2. Enter counted quantities.
3. Open Manage Reasons and record required discrepancy reasons.
4. Review projected stock changes.
5. Select Save to preserve progress without changing stock.
6. Select Complete only after required details are valid.
7. Confirm completion.

## 6. Required Information
The count must contain at least one counted item. Completion validates every counted item and required reason details. Manual Correction sets target stock and cannot be combined with other reasons.

## 7. Actual System Behavior
Saving calls `PUT /api/owner/inventory/counts/:number` and preserves progress only. Completing calls `POST /api/owner/inventory/counts/:number/complete`.

Before completion, the backend rechecks current stock against the saved snapshot. If current stock changed, completion is rejected until the count is saved again.

Completion:
- Validates unique items and required reason data.
- Applies stock adjustments.
- Creates adjustment/history records.
- Sets status to Completed.
- Disables further editing.

## 8. Permissions and Restrictions
- Only in-progress counts can be saved or completed.
- Branch access is enforced.
- Completed counts cannot be completed again.
- Duplicate count adjustments are blocked if an adjustment reference already exists.

## 9. Related Pages
- `inventory-counts.md`
- `inventory-count-details.md`
- `stock-adjustments.md`

## 10. Frequently Asked Questions
- **What is the difference between Save and Complete?** Save stores progress; Complete applies stock changes and locks the count.
- **Does completing update stock?** Yes.
- **Can I adjust one item after stock changed externally?** The count must be resaved if current stock changed after saving.

## 11. Limitations and Important Notes
The count UI requires discrepancy reasons before completion. The system does not treat a Save action as a stock adjustment.

## 12. Source Verification
- `views/owner/inventory/inventory-counting.html`
- `backend/api/shared/inventoryManagementApi.js`
- `backend/services/inventoryCountService.js`
- `assets/js/inventory-count-form-page.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
