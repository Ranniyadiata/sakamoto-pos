# Add Purchase Order

## Page Information

- Document ID: manager-inventory-add-purchase-order
- Page Name: Add Purchase Order
- User Role: Manager
- Module: inventory
- Permission Group: inventory
- Source HTML: `views/manager/inventory-management/add-purchase-order.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `inventory` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
This page is an associated workflow reached from the related Manager page; it is not a separate sidebar entry.

## 1. Purpose

Creates or edits a purchase order for selected supplier, branch, delivery date, notes, and products.

## 2. Page Overview

The form loads suppliers, products, and stores, then provides item selection, quantities, purchase cost, totals, Save as Draft, Create, and Cancel actions.

## 3. Available Features

- Edit an existing order when opened in edit mode.
- Select supplier and branch.
- Search/add products.
- Enter quantities and costs.
- Save draft or create.
- Duplicate values when supported.

## 4. Available Actions

- Save as Draft.
- Create.
- Save Changes in edit mode.
- Add/remove items.
- Cancel.

## 5. Step-by-Step Instructions

1. Open Add Purchase Order.
2. Select supplier and destination branch.
3. Enter delivery date and notes if required by workflow.
4. Add products and quantities.
5. Review totals.
6. Save as Draft or Create.

## 6. Required Information

The service/form validates supplier, destination branch, order date, and at least one valid item. Item quantity and cost rules are validated before submission.

## 7. Actual System Behavior

Create calls `POST /api/manager/inventory/purchase-orders`. Edit calls `PUT /api/manager/inventory/purchase-orders/:id`. The service stores the order and items and may return a draft or created status according to the submitted save mode.

## 9. Related Pages

- `purchase-orders.md`
- `purchase-order-details.md`
- `suppliers.md`

## 10. Frequently Asked Questions

- **Can I save without sending?** The page provides Save as Draft.
- **Can I edit after creation?** Edit mode uses update purchase-order.

## 11. Limitations and Important Notes

Creating a draft does not receive or add stock.

## Source Verification
- `views/manager/inventory-management/add-purchase-order.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
