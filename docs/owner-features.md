# Owner Features

Last source scan: 2026-06-13

Primary source files: `backend/routes/ownerRoutes.js`, `backend/api/shared/productManagementApi.js`, `backend/api/shared/inventoryManagementApi.js`, `backend/api/shared/receiptReportApi.js`, `backend/api/shared/employeesApi.js`, `backend/api/shared/storesApi.js`, `backend/api/shared/storeConfigurationApi.js`, `views/owner/assets/owner-nav.js`, `assets/js/owner-store-module.js`.

## Purpose

The owner role administers the whole business: branches, employees, products, inventory, reports, receipt settings, reward catalog, and store configuration.

## How It Works

Owner APIs are mounted under `/api/owner`. The owner route requires authentication and the owner role, then exposes shared modules with owner-level access. Owner pages use the owner navigation module to open reports, product tools, inventory tools, employees, customers, stores, and settings.

## Business Logic

Owner users are treated as unrestricted for store access. They can create or edit branches, assign managers and cashiers, configure store and receipt settings, register products to any branch, manage discounts and redeem items, process inventory workflows, and view cross-branch reports.

Refunds, voids, restricted discounts, and shift summaries can use owner credentials or owner authorization PINs where the workflow requires manager-level approval.

## Important Rules

- Only owners can manage employees through `/api/owner/employees`.
- Only owners can save store configuration through `/api/shared/store-configuration/:section`.
- Owner product operations can target all stores or specific branches.
- Owners can create redeem items and branch-scoped discounts.
- Branch names cannot be `All Stores` because that label is reserved for filtering.

## User Flow

1. Owner logs in.
2. Owner opens the owner dashboard or report section.
3. Owner selects a module from the left navigation.
4. The frontend calls `/api/owner/*` or allowed `/api/shared/*` endpoints.
5. Service-layer logic applies business validation and writes audit history where required.

## Example Scenarios

- The owner creates a new branch, assigns a manager, then registers products to that branch.
- The owner creates a restricted discount that cashiers can apply only after approval.
- The owner reviews voided sales and refund audit history for all branches.
- The owner updates the receipt website URL and tax settings used when receipts are printed.

## Limitations

- Owner access is broad, so destructive operations such as branch deletion and product deletion should be used carefully.
- Store configuration is JSON-based and must stay compatible with receipt rendering code.
- Because sessions are in memory, owner sessions are lost on Node restart.

