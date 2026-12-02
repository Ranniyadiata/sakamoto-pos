# Discounts

## Page Information

- Document ID: owner-discounts
- Page Name: Discounts
- User Role: Owner
- Module: Products
- Source HTML: `views/owner/product/discount.html`
- Related JavaScript: `assets/js/discount-page.js`, `assets/js/api.js`
- Backend References: `backend/api/shared/productManagementApi.js`, `backend/services/productService.js`
- Database References: `discounts`, `discount_stores`
- Verification Status: Fully Verified

## 1. Purpose
Lists and manages percentage or fixed-amount discounts for active branches.

## Page Identity

This is the Product > Discounts setup page. Reports > Discounts is a separate analytics page that reports discount usage and approval activity; it does not configure discount definitions.

## 2. Page Overview
The page provides discount search/status, store scope, discount type/value, restricted-access setting, active/inactive controls, and edit/delete actions.

## 3. Available Features
- Create percentage or fixed amount discounts.
- Restrict to selected branches or all stores.
- Mark restricted access.
- Edit discounts.
- Delete discounts as soft deactivation.
- Activate/deactivate where the UI provides status controls.

## 4. Available Actions
- Add Discount.
- Edit.
- Delete.
- Change branch scope.
- Change active status.

## 5. Step-by-Step Instructions
1. Open Discounts.
2. Select Add Discount or edit an existing row.
3. Enter name and discount type/value.
4. Select All Stores or specific branches.
5. Configure restricted access.
6. Save.

## 6. Required Information
- Discount name is required.
- Percentage or amount type is required.
- Value must be greater than zero.
- Percentage cannot exceed 100.
- Specific-store mode requires at least one branch.

## 7. Actual System Behavior
Create calls `POST /api/owner/products/discounts`. Update calls `PUT /api/owner/products/:id/discount`. Delete soft-deactivates and removes branch associations.

Backend discount data is branch-scoped and stores discount type, value, restricted access, and available-all-stores.

## 8. Permissions and Restrictions
Specific branch scope is required if All Stores is not selected. Percentage values are capped at 100. Restricted access is stored and used by checkout authorization logic.

## 9. Related Pages
- `add-discount.md`
- `add-items.md`
- Cashier POS checkout

## 10. Frequently Asked Questions
- **Can a discount be fixed amount or percentage?** Yes.
- **Can it apply to selected branches?** Yes.
- **How is it deactivated?** Delete uses soft deactivation; update can reactivate an existing record.

## 11. Limitations and Important Notes
No separate product/category applicability table was verified. Discounts are branch-scoped rather than product-list-scoped in this implementation.

## 12. Source Verification
- `views/owner/product/discount.html`
- `assets/js/discount-page.js`
- `backend/api/shared/productManagementApi.js`
- `backend/services/productService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
