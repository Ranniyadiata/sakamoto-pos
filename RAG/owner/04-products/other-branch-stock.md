# Other Branch Stock

## Page Information

- Document ID: owner-other-branch-stock
- Page Name: Other Branch Stock
- User Role: Owner
- Module: Products
- Source HTML: `views/owner/product/other-branch-stock.html`
- Related JavaScript: `assets/js/other-branch-stock.js`, `assets/js/api.js`
- Backend References: `backend/api/shared/productReadApi.js`
- Database References: `products`, `product_store_inventory`, `stores`
- Verification Status: Fully Verified

## 1. Purpose
Shows read-only product availability in branches outside the signed-in limited-access user's assigned branches.

## 2. Page Overview
The page provides branch/product table, search, category/status filters, pagination, and real-time/refresh-loaded branch stock values.

## 3. Available Features
- View other branches and product stock.
- Search product name, category, barcode, or branch.
- Filter category/status.
- Compare branch availability.

## 4. Available Actions
- Refresh/load branch stock.
- Search/filter.
- Navigate pages.
- The page provides no edit or transfer action.

## 5. Step-by-Step Instructions
1. Open Other Branch Stock.
2. Search or filter products.
3. Review availability by branch.
4. Use Inventory transfer workflows for an actual transfer if authorized.

## 6. Required Information
No form input is required. Search/category/status filters are optional.

## 7. Actual System Behavior
`GET /api/shared/products/other-branch-stock` is used by the page.

The service is limited to limited-branch users; all-branch users are rejected for this read-only endpoint. It identifies branches outside the user's assigned branches and returns a branch-stock catalog.

## 8. Permissions and Restrictions
The endpoint is available only to limited-access Owner/Manager accounts with assigned branches. All-store users cannot use it. It does not edit or transfer stock.

## 9. Related Pages
- `item-list.md`
- Inventory Transfer Requests
- Inventory Transfer Items

## 10. Frequently Asked Questions
- **Can I edit another branch from this page?** No.
- **Can I transfer stock from here?** No; use verified transfer workflows.
- **Is stock up to date?** It is loaded from the current product/branch stock API, and the page refreshes by reload.

## 11. Limitations and Important Notes
The page is informational. It does not grant additional stock-management access.

## 12. Source Verification
- `views/owner/product/other-branch-stock.html`
- `assets/js/other-branch-stock.js`
- `backend/api/shared/productReadApi.js`
- `backend/services/cashierBranchStockService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
