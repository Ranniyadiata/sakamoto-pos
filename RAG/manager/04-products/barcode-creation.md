# Barcode Creation

## Page Information

- Document ID: manager-products-barcode-creation
- Page Name: Barcode Creation
- User Role: Manager
- Module: products
- Permission Group: product
- Source HTML: `views/manager/product/barcode-creation.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `product` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
In the Manager workspace, open Product > Barcode Generator.

## 1. Purpose

Creates a product while reserving and assigning a system-generated numeric barcode.

## 2. Page Overview

The page reuses the Add Item form and locks the barcode field. It shows a barcode status explaining generation after save.

## 3. Available Features

- Register product details.
- Reserve a unique system barcode.
- Assign the barcode after save.
- Render and print/download barcode label data.
- Record barcode-created audit history.

## 4. Available Actions

- Enter product fields.
- Confirm/save item.
- View generated barcode result.
- Print/download label where supported.

## 5. Step-by-Step Instructions

1. Open Barcode Creation.
2. Enter product details.
3. Leave barcode unavailable/locked.
4. Confirm save.
5. Review the generated barcode and label.

## 6. Required Information

Normal product registration requirements apply, including item name and valid pricing/store scope.

## 7. Actual System Behavior

When no barcode is supplied, the backend reserves a unique numeric barcode beginning at 200001 and continues through available candidates. Reservations and existing product/SKU barcodes are considered occupied.

The reservation is marked used after product creation and creation audit entries are recorded. Insert conflicts retry barcode allocation up to 25 times.

## 9. Related Pages

- `barcode-management.md`
- `add-items.md`
- `item-list.md`

## 10. Frequently Asked Questions

- **What format is generated?** A unique numeric system barcode, beginning with 200001 and increasing until an unused candidate is found.
- **Can it change after saving?** No.
- **Is it an SKU?** No. It is stored as a system-generated barcode.

## 11. Limitations and Important Notes

Barcode generation depends on reservation and unique-value database constraints.

## Source Verification
- `views/manager/product/barcode-creation.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
