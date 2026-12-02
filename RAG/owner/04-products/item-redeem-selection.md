# Item Redeem Selection

## Page Information

- Document ID: owner-item-redeem-selection
- Page Name: Item Redeem Selection
- User Role: Owner
- Module: Products
- Source HTML: `views/owner/product/item-redeem-selection.html`
- Related JavaScript: No canonical JS is loaded by this alias
- Backend References: `backend/api/shared/productManagementApi.js`, `backend/services/redeemItemService.js`
- Database References: `redeem_items`, `products`
- Verification Status: Partially Verified

## 1. Purpose
This source is a redirect alias to the canonical Redeemable Items page.

## 2. Page Overview
The HTML immediately redirects to `redeemable-items.html` using meta refresh and JavaScript.

## 3. Available Features
Verified: redirection to the redeemable-items implementation.

## 4. Available Actions
No independent page action is implemented.

## 5. Step-by-Step Instructions
1. Open Item Redeem Selection.
2. The browser redirects to Redeemable Items.
3. Use the canonical add/edit/reward controls.

## 6. Required Information
None for the redirect itself.

## 7. Actual System Behavior
The source uses a meta refresh and `window.location.replace("redeemable-items.html")`.

## 8. Permissions and Restrictions
After redirect, Owner workspace access and redeem-item API restrictions apply.

## 9. Related Pages
- `redeemable-items.md`

## 10. Frequently Asked Questions
- **Is this a separate reward selector?** No; it redirects to Redeemable Items.

## 11. Limitations and Important Notes
Do not create separate reward-selection behavior until canonical route behavior is changed.

## 12. Source Verification
- `views/owner/product/item-redeem-selection.html`
- `views/owner/product/redeemable-items.html`

## 13. Documentation Status
- [ ] Fully Verified
- [x] Partially Verified
- [ ] Unverified
