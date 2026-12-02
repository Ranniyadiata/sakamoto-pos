# Add Items

## Page Information

- Document ID: manager-products-add-items
- Page Name: Add Items
- User Role: Manager
- Module: products
- Permission Group: product
- Source HTML: `views/manager/product/add-items/add-items.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `product` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
In the Manager workspace, open Product > Item List > Add Item.

## 1. Purpose

Registers a new product or reuses an existing catalog product in selected branches.

## 2. Page Overview

The form provides item name, category, barcode/SKU, description, cost/selling price, stock fields, supplier, availability, branch registration, and save actions.

## 3. Available Features

- Enter manufacturer barcode or allow system barcode generation.
- Search for similar existing products.
- Reuse an existing product in another branch.
- Assign an item to all authorized branches or selected branches.
- Update an existing product in edit mode.
- Create branch inventory registration without duplicating the catalog record incorrectly.

## 4. Available Actions

- Enter item details.
- Scan/enter barcode.
- Select category and supplier.
- Select branches.
- Save or update.
- Cancel.

## 5. Step-by-Step Instructions

1. From the Manager workspace, open Product > Item List and select Add Item.
2. Enter item name and required pricing/category details.
3. Enter manufacturer barcode or leave barcode empty for system generation.
4. Select branch registration scope.
5. Review similar-product prompts.
6. Confirm reuse or create/save.

## 6. Required Information

The backend requires an item name and valid pricing. Store registration rules require a valid target branch scope. Initial stock requires exactly one selected store; multi-store initial stock is not permitted.

## 7. Actual System Behavior

`POST /api/manager/products/` normalizes and validates the product, target stores, pricing, barcode source, and branch stock.

The service:
- Checks target branches.
- Checks existing similar/duplicate branch registrations.
- Reuses an existing product and registers it to selected branches when appropriate.
- Generates a system barcode only when barcode is empty and auto-generation applies.
- Creates `products` and `product_store_inventory` records without adding initial stock to every branch.

Updating uses `PUT /api/manager/products/:id` and prevents changes to system-generated barcodes.

## 9. Related Pages

- `item-list.md`
- `barcode-creation.md`
- `barcode-management.md`
- `categories.md`

## 10. Frequently Asked Questions

- **Can I reuse an existing product in another branch?** Yes. The backend registers an existing product to selected branches instead of creating a duplicate catalog record.
- **What if I cannot find the product?** Review the similar-product prompts. The documentation supports creating and saving a new product or reusing an existing catalog product in another branch; it does not describe a separate recovery procedure for a product that is missing from the search.
- **Does registration add stock to every branch?** No. Initial stock rules require exactly one branch and branch inventory actions are used for stock updates.
- **Can a system barcode be changed?** No. System-generated barcodes cannot be changed after creation.

## 11. Limitations and Important Notes

Manufacturer-provided barcode and system-generated barcode are separate sources. Product code/SKU is distinct from barcode and is not guaranteed to be the same value.

## Source Verification
- `views/manager/product/add-items/add-items.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
