# Add Items

## Page Information

- Document ID: owner-add-items
- Page Name: Add Items
- User Role: Owner
- Module: Products
- Source HTML: `views/owner/product/add-items/add-items.html`
- Related JavaScript: `assets/js/add-item-page.js`, `assets/js/add-item-api.js`, `assets/js/api.js`
- Backend References: `backend/api/shared/productManagementApi.js`, `backend/services/productService.js`
- Database References: `products`, `categories`, `suppliers`, `stores`, `product_store_inventory`, `product_barcode_reservations`
- Verification Status: Fully Verified

## 1. Purpose
Registers a new product or reuses an existing catalog product in selected branches.

## 2. Page Overview
The form provides item name, category, barcode/SKU, description, cost/selling price, stock fields, supplier, availability, branch registration, and save actions.

## 2.1 Navigation
In the Owner workspace, open Product > Item List, then select Add Item. This opens the Add Items form.

## 3. Available Features
- Enter manufacturer barcode or allow system barcode generation.
- Search for similar existing products.
- Reuse an existing product in another branch.
- Assign an item to All Stores or selected branches.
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
1. From the Owner workspace, open Product > Item List and select Add Item.
2. Enter item name and required pricing/category details.
3. Enter manufacturer barcode or leave barcode empty for system generation.
4. Select branch registration scope.
5. Review similar-product prompts.
6. Confirm reuse or create/save.

## 6. Required Information
The backend requires an item name and valid pricing. Store registration rules require a valid target branch scope. Initial stock requires exactly one selected store; multi-store initial stock is not permitted.

## 7. Actual System Behavior
`POST /api/owner/products` normalizes and validates the product, target stores, pricing, barcode source, and branch stock.

The service:
- Checks target branches.
- Checks existing similar/duplicate branch registrations.
- Reuses an existing product and registers it to selected branches when appropriate.
- Generates a system barcode only when barcode is empty and auto-generation applies.
- Creates `products` and `product_store_inventory` records without adding initial stock to every branch.

Updating uses `PUT /api/owner/products/:id` and prevents changes to system-generated barcodes.

## 8. Permissions and Restrictions
Restricted users cannot register products outside authorized branches. A duplicate in a selected branch is rejected. Manufacturer barcode and system barcode are distinguished by source.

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

## 12. Source Verification
- `views/owner/product/add-items/add-items.html`
- `assets/js/add-item-page.js`
- `assets/js/add-item-api.js`
- `backend/services/productService.js`
- `backend/services/productBarcodeGenerator.js`
- `backend/api/shared/productManagementApi.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
