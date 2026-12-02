# Stock Adjustment Details

## Page Information

- Document ID: owner-stock-adjustment-details
- Page Name: Stock Adjustment Details
- User Role: Owner
- Module: Inventory
- Source HTML: `views/owner/inventory/stock-adjustment-details.html`
- Related JavaScript: `assets/js/stock-adjustment-details-page.js`, `assets/js/api.js`
- Backend References: `backend/api/shared/inventoryManagementApi.js`, `backend/services/inventoryService.js`
- Database References: `stock_adjustments`, `inventory_history`, `inventory_count_items`
- Verification Status: Fully Verified

## 1. Purpose
Shows a full-page stock-adjustment record, its stock changes, and its per-item reasons.

## 2. Page Overview
Open a row from Stock Adjustments to navigate to its detail page. The page uses the Inventory Count Details layout and displays Previous Stock, Current Stock, Stock Change, Stock Value Change, and Reason Details for each item.

## 3. Available Features
- View adjustment identity and reference.
- View affected items.
- View previous and current stock and the signed stock change.
- View stock value change, per-item reason, and notes.
- Review added, removed, and net stock and value changes.
- Export the details to CSV or print them as PDF.

## 4. Available Actions
- Open from the Stock Adjustments list.
- Navigate back to Stock Adjustments.
- Export CSV or print a PDF.

## 5. Step-by-Step Instructions
1. Open a stock adjustment row.
2. Review branch, item, previous/current stock, stock and value changes, reason details, and notes.

## 6. Required Information
A valid adjustment ID or history adjustment ID is required. The details page is reached from a row in Stock Adjustments.

## 7. Actual System Behavior
`GET /api/owner/inventory/stock-adjustments/:id` loads the adjustment. The service also supports `history-*` IDs as inventory-history adjustment details.

## 8. Permissions and Restrictions
Unauthorized branch records are rejected or excluded.

## 9. Related Pages
- `stock-adjustments.md`
- `add-stock-adjustment.md`

## 10. Frequently Asked Questions
- **Why do positive adjustments show as positive?** The detail page calculates each signed change from Current Stock minus Previous Stock when both values are available.

## 11. Limitations and Important Notes
The page is read-only and does not reverse or approve an adjustment.

## 12. Source Verification
- `views/owner/inventory/stock-adjustment-details.html`
- `assets/js/stock-adjustment-details-page.js`
- `backend/services/inventoryService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
