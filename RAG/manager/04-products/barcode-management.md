# Barcode Management

## Page Information

- Document ID: manager-products-barcode-management
- Page Name: Barcode Management
- User Role: Manager
- Module: products
- Permission Group: product
- Source HTML: `views/manager/product/Barcode-management.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `product` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
In the Manager workspace, open Product > Barcode Generator.

## 1. Purpose

Lists products with barcodes and supports barcode editing for eligible products, downloading/printing labels, and store context.

## 2. Page Overview

The page provides product search/filter, barcode table, barcode label rendering, and branch/product actions.

## 3. Available Features

- View manufacturer or system barcode values.
- Filter by branch/search.
- Edit a manufacturer barcode.
- Reserve/generated barcode workflow through Barcode Creation.
- Render labels and export/print barcodes.

## 4. Available Actions

- Search and filter products.
- Open Barcode Creation.
- Update eligible barcode.
- Download or print barcode labels.

## 5. Step-by-Step Instructions

1. Open Barcode.
2. Search for a product or scan/enter the lookup value.
3. Open the barcode action.
4. Manufacturer barcodes may be edited; system barcodes cannot be changed.
5. Use the verified print/download label action.

## 6. Required Information

A valid product and eligible barcode context are required. System-generated barcode fields are immutable.

## 7. Actual System Behavior

Barcode data comes from `GET /api/manager/products/`. Updating calls `PUT /api/manager/products/:id`.

The backend rejects changing system-generated barcode or SKU values. Manufacturer barcode values remain editable within update rules.

## 9. Related Pages

- `barcode-creation.md`
- `add-items.md`
- `item-list.md`

## 10. Frequently Asked Questions

- **Is SKU the same as barcode?** No. Internal product code/SKU is separate from barcode.
- **Can I change a system barcode?** No.
- **Can I change a manufacturer barcode?** Manufacturer barcodes are supported and editable according to update rules.

## 11. Limitations and Important Notes

Actual print/download availability depends on barcode-image-renderer and browser print support.

## Source Verification
- `views/manager/product/Barcode-management.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
