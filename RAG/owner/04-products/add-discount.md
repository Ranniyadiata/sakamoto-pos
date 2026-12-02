# Add Discount

## Page Information

- Document ID: owner-add-discount
- Page Name: Add Discount
- User Role: Owner
- Module: Products
- Source HTML: `views/owner/product/add-items/add-discount.html`
- Related JavaScript: Inline script in the HTML
- Backend References: `backend/api/shared/productManagementApi.js`, `backend/services/productService.js`
- Database References: `discounts`, `discount_stores`
- Verification Status: Unverified

## 1. Purpose
This standalone source appears to show a discount form, but verified form wiring is incomplete.

## 2. Page Overview
The page shows discount name, percentage/fixed type, value, and Restricted Access controls.

## 3. Available Features
- Switch percentage/fixed value mode.
- Enter discount fields.
- Cancel back to Discounts.

## 4. Available Actions
- Cancel.
- Save Discount button has no verified save handler in this HTML source.

## 5. Step-by-Step Instructions
The form can be displayed and type/value mode can be changed, but no verified save workflow exists at this route.

## 6. Required Information
The intended fields are discount name, type, value, and restricted access. Backend name/value validation is confirmed in `discounts.md`, but this standalone route does not call it.

## 7. Actual System Behavior
Only cancellation and local percentage/fixed mode switching are confirmed. The Save Discount button does not call an API in the inspected source.

## 8. Permissions and Restrictions
No Owner API action is confirmed for this standalone source.

## 9. Related Pages
- `discounts.md`

## 10. Frequently Asked Questions
- **Can I save a discount from this route?** Not from the inspected source; no save handler is present.
- **Which page saves discounts?** The canonical Discounts page loads `discount-page.js` and calls the discount APIs.

## 11. Limitations and Important Notes
Do not present this standalone form as operational until save wiring is implemented.

## 12. Source Verification
- `views/owner/product/add-items/add-discount.html`
- `views/owner/product/discount.html`
- `assets/js/discount-page.js`
- `backend/api/shared/productManagementApi.js`

## 13. Documentation Status
- [ ] Fully Verified
- [ ] Partially Verified
- [x] Unverified
