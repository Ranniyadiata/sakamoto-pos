# Manual Purchase History

## Page Information

- Document ID: owner-manual-purchase-history
- Page Name: Manual Purchase History
- User Role: Owner
- Module: Purchasing
- Source HTML: `views/owner/purchasing/manual-purchase-history.html`
- Related JavaScript: `assets/js/manual-purchases-page.js`, date-range helpers
- Backend References: `backend/api/shared/inventoryManagementApi.js`, `backend/services/manualPurchaseService.js`
- Database References: `manual_purchases`, `manual_purchase_items`, `inventory_batches`
- Verification Status: Fully Verified

## 1. Purpose
Lists completed manual purchase records and allows review of purchase information.

## 2. Page Overview
The page provides date filtering, merchant/product search, store context, table rows, purchase totals, and links to add stock or create purchase lists.

## 3. Available Features
- View manual purchases.
- Filter by date.
- Search purchase information.
- Review branch, merchant, receipt, item, and total details.

## 4. Available Actions
- Add Stock/record purchase.
- Open purchase details if provided by the shared manual-purchase script.
- Filter and navigate history rows.

## 5. Step-by-Step Instructions
1. Open Manual Purchase History.
2. Select a date range or search.
3. Review the returned purchase records.
4. Use the Add Stock action for a new purchase.

## 6. Required Information
Filters are optional. Valid date filters use start/end dates.

## 7. Actual System Behavior
`GET /api/owner/inventory/manual-purchases` returns branch-scoped completed manual purchase records. Restricted users receive only permitted branch data.

## 8. Permissions and Restrictions
The history is branch-scoped. It is read-only in terms of stock movement unless opened in a linked workflow.

## 9. Related Pages
- `manual-purchases.md`
- `manual-purchase-create-list.md`
- `manual-purchase-list-details.md`

## 10. Frequently Asked Questions
- **Can I view previous manual purchases?** Yes.
- **Does opening history change inventory?** No.

## 11. Limitations and Important Notes
This page reports records created by Manual Purchases. It does not represent formal supplier purchase orders.

## 12. Source Verification
- `views/owner/purchasing/manual-purchase-history.html`
- `assets/js/manual-purchases-page.js`
- `backend/services/manualPurchaseService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
