# Manual Purchase List Details

## Page Information

- Document ID: manager-purchasing-manual-purchase-list-details
- Page Name: Manual Purchase List Details
- User Role: Manager
- Module: purchasing
- Permission Group: inventory
- Source HTML: `views/manager/purchasing/manual-purchase-list-details.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `inventory` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
This page is an associated workflow reached from the related Manager page; it is not a separate sidebar entry.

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

`GET /api/manager/inventory/manual-purchase-lists/:id` or `/manual-purchase-list-groups/:id` loads details. The service aggregates actual purchases and receipt drafts into planned/remaining quantities.

## 9. Related Pages

- `manual-purchase-create-list.md`
- `manual-purchases.md`
- `manual-purchase-history.md`

## 10. Frequently Asked Questions

- **What does partially_purchased mean?** At least one planned quantity has been purchased, but remaining quantities exist.
- **Can I edit after recording purchase?** No.

## 11. Limitations and Important Notes

This page summarizes planning and actual receipts; it does not itself create inventory.

## Source Verification
- `views/manager/purchasing/manual-purchase-list-details.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
