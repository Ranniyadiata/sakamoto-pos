# Purchase Order Details

## Page Information

- Document ID: manager-inventory-purchase-order-details
- Page Name: Purchase Order Details
- User Role: Manager
- Module: inventory
- Permission Group: inventory
- Source HTML: `views/manager/inventory-management/purchase-order-details.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `inventory` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
This page is an associated workflow reached from the related Manager page; it is not a separate sidebar entry.

## 1. Purpose

Displays a purchase order and provides receive, edit, duplicate, cancel, PDF, supplier-PDF, and email actions.

## 2. Page Overview

The detail page shows supplier, branch, order dates, status, progress, item quantities, received quantities, missing quantities, and costs.

## 3. Available Features

- View order progress and item-level received totals.
- Receive remaining items.
- Edit an order.
- Duplicate order.
- Cancel order.
- Download manager/supplier PDFs.
- Send order email.

## 4. Available Actions

- Receive
- Edit
- Duplicate
- Save PDF
- Supplier PDF
- Send Email
- Cancel Purchase Order

## 5. Step-by-Step Instructions

1. Open an order from Purchase Orders.
2. Review item and received quantities.
3. Select Receive for partial or remaining delivery.
4. Use the more menu for duplicate/PDF.
5. Cancel only according to the cancellation workflow.

## 6. Required Information

Receiving requires item quantities and costs/draft values as validated by the receiving workflow.

## 7. Actual System Behavior

The page loads `GET /api/manager/inventory/purchase-orders/:id`. It derives order completion from status or received quantity. Cancel does not revert previously received stock.

Receive calls `POST /api/manager/inventory/purchase-orders/:id/receive`.

## 9. Related Pages

- `purchase-orders.md`
- `purchase-order-receiving.md`
- `add-purchase-order.md`

## 10. Frequently Asked Questions

- **Can I receive a partial order?** Yes.
- **What happens to earlier received stock if cancellation follows?** Previously received stock remains unchanged.

## 11. Limitations and Important Notes

Refunded/resolved completion states are handled by separate purchasing workflows.

## Source Verification
- `views/manager/inventory-management/purchase-order-details.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
