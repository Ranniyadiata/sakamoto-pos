# Stock Adjustment Details

## Page Information

- Document ID: manager-inventory-stock-adjustment-details
- Page Name: Stock Adjustment Details
- User Role: Manager
- Module: inventory
- Permission Group: inventory
- Source HTML: `views/manager/inventory-management/stock-adjustment-details.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `inventory` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
This page is an associated workflow reached from the related Manager page; it is not a separate sidebar entry.

## 1. Purpose

Shows item and branch details for a selected stock-adjustment record.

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

`GET /api/manager/inventory/stock-adjustments/:id` loads the adjustment. The service also supports `history-*` IDs as inventory-history adjustment details.

## 9. Related Pages

- `stock-adjustments.md`
- `add-stock-adjustment.md`

## 10. Frequently Asked Questions

- **Why do positive adjustments show as positive?** The detail page calculates each signed change from Current Stock minus Previous Stock when both values are available.

## 11. Limitations and Important Notes

The page is read-only and does not reverse or approve an adjustment.

## Source Verification
- `views/manager/inventory-management/stock-adjustment-details.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
