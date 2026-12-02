# Barcode Management

## Page Information

- Document ID: owner-barcode-management
- Page Name: Barcode
- User Role: Owner
- Module: Products
- Source HTML: `views/owner/product/barcode.html`
- Related JavaScript: `assets/js/barcode-management-page.js`, `assets/js/barcode-image-renderer.js`, `assets/js/api.js`
- Backend References: `backend/api/shared/productManagementApi.js`, `backend/services/productService.js`, `backend/services/productBarcodeGenerator.js`
- Database References: `products`, `product_barcode_reservations`
- Verification Status: Fully Verified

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
Barcode data comes from `GET /api/owner/products`. Updating calls `PUT /api/owner/products/:id`.

The backend rejects changing system-generated barcode or SKU values. Manufacturer barcode values remain editable within update rules.

## 8. Permissions and Restrictions
System-generated barcodes cannot be changed. Manufacturer barcode and internal SKU/product code are distinct fields.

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

## 12. Source Verification
- `views/owner/product/barcode.html`
- `assets/js/barcode-management-page.js`
- `assets/js/barcode-image-renderer.js`
- `backend/services/productService.js`
- `backend/services/productBarcodeGenerator.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
