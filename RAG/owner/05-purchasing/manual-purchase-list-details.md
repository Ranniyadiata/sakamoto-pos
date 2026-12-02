# Manual Purchase List Details

## Page Information

- Document ID: owner-manual-purchase-list-details
- Page Name: Manual Purchase List Details
- User Role: Owner
- Module: Purchasing
- Source HTML: `views/owner/purchasing/manual-purchase-list-details.html`
- Related JavaScript: `assets/js/manual-purchase-lists-page.js`
- Backend References: `backend/api/shared/inventoryManagementApi.js`, `backend/services/manualPurchaseListService.js`
- Database References: `manual_purchases`, `manual_purchase_items`, `manual_purchase_list_groups`, `manual_purchase_receipt_drafts`
- Verification Status: Fully Verified

## 1. Purpose
Displays planned quantities, actual quantities, remaining quantities, cost summaries, and grouped branch purchase-list status.

## 2. Page Overview
The page shows list/group number, branch, status, item-level planned/actual quantities, damaged/expired quantities, and receipt summary. It provides edit, record purchase, and PDF actions.

## 3. Available Features
- View a single list or grouped lists.
- View remaining planned quantities.
- Show actual received quantities.
- Show damaged/expired quantities.
- Calculate receipt summaries.
- Download PDF.
- Link to Record Purchase or Edit.

## 4. Available Actions
- Edit planned list.
- Record Purchase.
- Record Remaining Purchase.
- Download PDF.

## 5. Step-by-Step Instructions
1. Open a purchase list or group details.
2. Review planned and actual quantities.
3. Use Record Purchase or Record Remaining Purchase.
4. Use Edit only if status is planned.
5. Download PDF if needed.

## 6. Required Information
The list or group ID must be valid and authorized.

## 7. Actual System Behavior
`GET /api/owner/inventory/manual-purchase-lists/:id` or `/manual-purchase-list-groups/:id` loads details. The service aggregates actual purchases and receipt drafts into planned/remaining quantities.

## 8. Permissions and Restrictions
Store access is enforced. A planned list is editable only before actual purchase. Completed records are not editable.

## 9. Related Pages
- `manual-purchase-create-list.md`
- `manual-purchases.md`
- `manual-purchase-history.md`

## 10. Frequently Asked Questions
- **What does partially_purchased mean?** At least one planned quantity has been purchased, but remaining quantities exist.
- **Can I edit after recording purchase?** No.

## 11. Limitations and Important Notes
This page summarizes planning and actual receipts; it does not itself create inventory.

## 12. Source Verification
- `views/owner/purchasing/manual-purchase-list-details.html`
- `assets/js/manual-purchase-lists-page.js`
- `backend/services/manualPurchaseListService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
