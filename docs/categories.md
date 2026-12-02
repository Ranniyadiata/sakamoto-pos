# Categories

Last source scan: 2026-06-13

Primary source files: `backend/api/shared/productManagementApi.js`, `backend/services/productService.js`, `database/schema.sql`, `views/owner/products/categories.html`, `views/manager/products/categories.html`.

## Purpose

Categories group products for item management, POS filtering, sales-by-category reports, and inventory organization.

## How It Works

Categories are managed through the shared product management API under owner or manager routes. The category table stores the category name, timestamps, and active state. Product list and report logic use the product `category` value to group and filter items.

## Business Logic

- Category list responses include active category records and item counts.
- Creating a category normalizes the name and can reactivate an existing category with the same name.
- Updating validates the category id and new name.
- Deleting a category deactivates it (`is_active = 0`) rather than removing its row. Creating a category with the same name can reactivate the existing category.
- Sales-by-category reports group transaction items by the stored item category at sale/report time.

## Important Rules

- Category name is required.
- Category names are compared case-insensitively for duplicate handling.
- Inactive categories are omitted from active category lists.
- Product category values must remain consistent with category management to avoid fragmented reports.
- Categories are shared across branches rather than branch-specific records.

## User Flow

1. Owner or manager opens Product > Categories.
2. User creates or edits a category name.
3. Backend validates and saves the category.
4. Product forms and filters use the updated category list.
5. Reports can aggregate sales under the category.

## Example Scenarios

- Owner creates `Beverages` and assigns drinks to that category.
- Manager corrects capitalization for an existing category.
- A category with no active products remains available for future product registration if active.

## Limitations

- Product rows store category text, so category renaming must be handled carefully if historical consistency matters.
- Category behavior is not branch-scoped.
- If products carry free-form category values, reports may show categories not present in the active category list.
