# Inventory Counting

## Page Information

- Document ID: manager-inventory-inventory-counting
- Page Name: Inventory Counting
- User Role: Manager
- Module: inventory
- Permission Group: inventory
- Source HTML: `views/manager/inventory-management/inventory-counting.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `inventory` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
This page is an associated workflow reached from the related Manager page; it is not a separate sidebar entry.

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

Saving calls `PUT /api/manager/inventory/counts/:number` and preserves progress only. Completing calls `POST /api/manager/inventory/counts/:number/complete`.

Before completion, the backend rechecks current stock against the saved snapshot. If current stock changed, completion is rejected until the count is saved again.

Completion:
- Validates unique items and required reason data.
- Applies stock adjustments.
- Creates adjustment/history records.
- Sets status to Completed.
- Disables further editing.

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

## Source Verification
- `views/manager/inventory-management/inventory-counting.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
