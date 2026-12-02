# Barcode Creation

## Page Information

- Document ID: owner-barcode-creation
- Page Name: Barcode Creation
- User Role: Owner
- Module: Products
- Source HTML: `views/owner/product/barcode-creation.html`
- Related JavaScript: `assets/js/barcode-creation-page.js`, `assets/js/add-item-page.js`, `assets/js/add-item-api.js`, `assets/js/barcode-image-renderer.js`
- Backend References: `backend/api/shared/productManagementApi.js`, `backend/services/productService.js`, `backend/services/productBarcodeGenerator.js`
- Database References: `products`, `product_barcode_reservations`
- Verification Status: Fully Verified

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

## 8. Permissions and Restrictions
System-generated barcodes are immutable after creation. Barcode length is constrained to a maximum of 32 digits in this implementation.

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

## 12. Source Verification
- `views/owner/product/barcode-creation.html`
- `assets/js/barcode-creation-page.js`
- `backend/services/productBarcodeGenerator.js`
- `backend/services/productService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
