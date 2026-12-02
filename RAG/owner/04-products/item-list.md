# Item List

## Page Information

- Document ID: owner-item-list
- Page Name: Item List
- User Role: Owner
- Module: Products
- Source HTML: `views/owner/product/item-list.html`
- Related JavaScript: Inline item-list behavior, `assets/js/product-list-stock-filter.js`, `assets/js/api.js`
- Backend References: `backend/api/shared/productManagementApi.js`, `backend/services/productService.js`
- Database References: `products`, `categories`, `product_store_inventory`, `stores`
- Verification Status: Fully Verified

## 1. Purpose
Displays the product catalog with branch stock, product status, category, barcode, cost, and selling information.

## 2. Page Overview
The page provides product search, category and status filters, branch-aware stock display, row actions, pagination, and navigation to product registration/edit workflows.

## 3. Available Features
- List products available to the Owner/branch scope.
- Search and filter products.
- Filter by category and stock/status values.
- View branch-specific stock for registered branches.
- Open product edit or detail actions.
- Add a new product.

## 4. Available Actions
- Search items.
- Select category/status filters.
- Open Add Items.
- Edit or remove product records through row actions where implemented.
- Change rows per page and pagination.

## 5. Step-by-Step Instructions
1. Open Item List.
2. Use search/category/status filters.
3. Select a product row/action.
4. Use Add Items or the edit workflow as needed.

## 6. Required Information
List filtering requires no mandatory form input. Search and filter fields are optional.

## 7. Actual System Behavior
The page calls `GET /api/owner/products`. The backend applies Owner branch access and returns product catalog plus branch stock associations.

`product-list-stock-filter.js` filters sellable branch stock and supports branch-aware visibility.

## 8. Permissions and Restrictions
Products outside branch access are excluded. Store registration and editing remain subject to store access checks.

## 9. Related Pages
- `add-items.md`
- `barcode-management.md`
- `categories.md`
- `other-branch-stock.md`

## 10. Frequently Asked Questions
- **How do I update a product?** Open the product edit workflow from Item List.
- **Can I see stock by branch?** The page and related stock data expose branch-specific registration/stock where returned.
- **Can I edit another branch's stock here?** Use the implementation-provided edit/stock action only; the page does not automatically grant cross-branch authority.

## 11. Limitations and Important Notes
Sorting/export behavior is defined by the inline source and should not be assumed from navigation labels alone.

## 12. Source Verification
- `views/owner/product/item-list.html`
- `assets/js/product-list-stock-filter.js`
- `assets/js/api.js`
- `backend/api/owner/ownerProductsApi.js`
- `backend/api/shared/productManagementApi.js`
- `backend/services/productService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
