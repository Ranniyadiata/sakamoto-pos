# Categories

## Page Information

- Document ID: owner-categories
- Page Name: Categories
- User Role: Owner
- Module: Products
- Source HTML: `views/owner/product/categories.html`
- Related JavaScript: Inline categories script, `assets/js/api.js`
- Backend References: `backend/api/shared/productManagementApi.js`, `backend/services/productService.js`
- Database References: `categories`, `products`
- Verification Status: Fully Verified

## 1. Purpose
Lists, creates, edits, and manages product categories.

## 2. Page Overview
The page provides category search/listing, Add Category, edit, delete, status, and pagination controls.

## 3. Available Features
- Create category names.
- Restore an inactive category with the same name.
- Edit category names.
- Update existing product category text when a category name changes.
- Soft-delete/deactivate categories.

## 4. Available Actions
- Add Category.
- Save/Cancel.
- Edit category.
- Delete/deactivate category.
- Search/filter category records.

## 5. Step-by-Step Instructions
1. Open Categories.
2. Select Add Category.
3. Enter a unique category name.
4. Save.
5. Use edit/delete actions for existing categories.

## 6. Required Information
Category name is required and duplicate active names are rejected.

## 7. Actual System Behavior
`POST /api/owner/products/categories` creates or restores an inactive category. `PUT` edits and updates products that used the old category name. `DELETE` sets the category inactive; backend returns conflict if products or dependency constraints prevent deletion.

## 8. Permissions and Restrictions
Category changes affect existing products. Duplicate category names are prevented. Delete behavior is service/database constrained.

## 9. Related Pages
- `item-list.md`
- `add-items.md`

## 10. Frequently Asked Questions
- **What happens if I rename a category?** Existing products using the old category name are updated.
- **Can I delete a category assigned to products?** Deletion is restricted or soft-deactivated according to backend checks/dependencies.

## 11. Limitations and Important Notes
The current add-categories HTML alias contains a redeemable-item UI instead of category management and must not be described as the canonical category creator.

## 12. Source Verification
- `views/owner/product/categories.html`
- `backend/api/shared/productManagementApi.js`
- `backend/services/productService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
