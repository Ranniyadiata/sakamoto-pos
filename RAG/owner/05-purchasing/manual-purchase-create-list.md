# Manual Purchase Create List

## Page Information

- Document ID: owner-manual-purchase-create-list
- Page Name: Manual Purchase Create List
- User Role: Owner
- Module: Purchasing
- Source HTML: `views/owner/purchasing/manual-purchase-create-list.html`
- Related JavaScript: `assets/js/manual-purchase-list-picker.js`, `assets/js/api.js`
- Backend References: `backend/api/shared/inventoryManagementApi.js`, `backend/services/manualPurchaseListService.js`
- Database References: `manual_purchases`, `manual_purchase_items`, `manual_purchase_list_groups`
- Verification Status: Fully Verified

## 1. Purpose
Creates a planned manual purchase list for one branch or a grouped set of branch allocations.

## 2. Page Overview
The picker loads products and stores, allows quantities, notes, branch allocations, planned cost review, and save confirmation.

## 3. Available Features
- Create a one-branch purchase plan.
- Create grouped branch lists.
- Edit an existing planned list.
- Select products and planned quantities.
- Review missing quantities and planned cost.
- Download/list details after creation.

## 4. Available Actions
- Select branch allocation.
- Add/remove products.
- Enter planned quantity.
- Save and confirm.
- Edit existing plan.

## 5. Step-by-Step Instructions
1. Open Create Purchase List.
2. Select branch(es).
3. Add products and planned quantities.
4. Review the confirmation summary.
5. Confirm Save.
6. Open the generated list details.

## 6. Required Information
- At least one branch.
- At least one valid product.
- Positive planned quantity.
- Selected branch must be authorized and active.

## 7. Actual System Behavior
The page calls:
- `POST /api/owner/inventory/manual-purchase-lists` for one list.
- `POST /api/owner/inventory/manual-purchase-list-groups` for grouped allocations.
- `PUT /api/owner/inventory/manual-purchase-lists/:id` for edits.

Lists remain planning records. Creating or editing a list does not add stock.

## 8. Permissions and Restrictions
Only authorized branches can be allocated. Existing lists can be edited only while status is planned.

## 9. Related Pages
- `manual-purchase-list-details.md`
- `manual-purchases.md`

## 10. Frequently Asked Questions
- **Does creating a list buy or receive items?** No. It only creates planned quantities.
- **Can I edit it later?** Yes, while status remains planned.

## 11. Limitations and Important Notes
The separately named `create-manual-purchase-list.html` is zero-byte and is not a usable source page.

## 12. Source Verification
- `views/owner/purchasing/manual-purchase-create-list.html`
- `assets/js/manual-purchase-list-picker.js`
- `backend/services/manualPurchaseListService.js`
- `backend/api/shared/inventoryManagementApi.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
