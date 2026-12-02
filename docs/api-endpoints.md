# API Endpoints

Last source scan: 2026-06-19

Primary source files: `backend/app.js`, `backend/routes/authRoutes.js`, `backend/routes/ownerRoutes.js`, `backend/routes/managerRoutes.js`, `backend/routes/cashierRoutes.js`, `backend/routes/customerRoutes.js`, `backend/routes/sharedRoutes.js`, `backend/api/**/*.js`.

## Purpose

This document maps the current API surface for integration review and maintenance.

## How It Works

`backend/app.js` mounts route groups under `/api/auth`, `/api/owner`, `/api/manager`, `/api/cashier`, `/api/customer`, and `/api/shared`. Most endpoints return JSON and use shared error handling.

## Business Logic

The endpoint path alone is not the complete permission model. Authentication middleware, role middleware, branch middleware, and service-layer branch access all contribute to the effective permission.

## Important Rules

- All `/api/owner`, `/api/manager`, `/api/cashier`, `/api/customer`, and `/api/shared` routes require authentication unless noted.
- Cashier routes require active branch.
- Owner and manager route groups reuse shared product, inventory, and report APIs with different role context.
- Some shared routes have narrower method-level role restrictions.

## Endpoint Map

### Auth

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/auth/session-status` | Current session, lock, and user state. |
| POST | `/api/auth/login` | Login with username/email and password. |
| GET | `/api/auth/branches` | Branches available to current user. |
| POST | `/api/auth/select-branch` | Set active cashier branch. |
| POST | `/api/auth/change-branch` | Change active branch. |
| POST | `/api/auth/lock` | Lock current session. |
| POST | `/api/auth/unlock` | Unlock current session with password. |
| POST | `/api/auth/switch-account/hold` | Prepare/hold cart before switch. |
| POST | `/api/auth/switch-account` | Switch locked account. |
| POST | `/api/auth/customer-register/request-otp` | Start customer OTP registration. |
| GET | `/api/auth/customer-register/email-availability` | Check customer email availability. |
| POST | `/api/auth/customer-register/verify-otp` | Verify OTP and create customer. |
| GET | `/api/auth/activate-account` | Validate employee activation token. |
| POST | `/api/auth/activate-account` | Activate employee account. |
| POST | `/api/auth/logout` | End session. |

### Owner

| Method | Path | Purpose |
| --- | --- | --- |
| Any | `/api/owner/employees/*` | Owner employee management. |
| Any | `/api/owner/products/*` | Owner product, category, discount, barcode, and reward catalog management. |
| Any | `/api/owner/inventory/*` | Owner inventory workflows. |
| Any | `/api/owner/reports/*` | Owner reports and receipt workflows. |

### Employee Management

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/owner/employees` | List employees. |
| GET | `/api/owner/employees/email-availability` | Check employee email availability. |
| POST | `/api/owner/employees` | Create employee and send activation invitation. |
| PUT | `/api/owner/employees/:id` | Update employee profile, role, status, PIN, or store access. |
| POST | `/api/owner/employees/:id/resend-invitation` | Resend activation invitation. |
| DELETE | `/api/owner/employees/:id` | Delete or deactivate employee record based on service behavior. |

### Manager

| Method | Path | Purpose |
| --- | --- | --- |
| Any | `/api/manager/products/*` | Manager product, category, discount, barcode, and reward catalog management within access. |
| Any | `/api/manager/inventory/*` | Manager inventory workflows within access. |
| Any | `/api/manager/reports/*` | Manager reports within access. |
| Any | `/api/manager/employees/*` | Mounted but owner-only protected. |

### Shared Product Management

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/{owner,manager}/products` | List products. |
| GET/POST | `/{owner,manager}/products/categories` | List or create categories. |
| PUT/DELETE | `/{owner,manager}/products/categories/:id` | Update or delete category. |
| GET/POST | `/{owner,manager}/products/discounts` | List or create discounts. |
| PUT/DELETE | `/{owner,manager}/products/discounts/:id` | Update or delete discount. |
| GET/POST | `/{owner,manager}/products/redeem-items` | List or create reward catalog items. |
| DELETE | `/{owner,manager}/products/redeem-items/:id` | Soft-delete reward catalog item. |
| POST | `/{owner,manager}/products/barcodes/reserve` | Reserve generated barcode. |
| POST | `/{owner,manager}/products/similar` | Find similar products. |
| POST | `/{owner,manager}/products` | Create product. |
| PUT/DELETE | `/{owner,manager}/products/:id` | Update or delete product or branch registration. |

### Inventory

| Method | Path | Purpose |
| --- | --- | --- |
| GET/POST | `/{owner,manager}/inventory/purchase-orders` | List or create purchase orders. |
| GET/PUT | `/{owner,manager}/inventory/purchase-orders/:id` | Read or update purchase order. |
| GET | `/{owner,manager}/inventory/purchase-orders/:id/pdf` | Download purchase order PDF. |
| POST | `/{owner,manager}/inventory/purchase-orders/:id/receive` | Receive purchase order items. |
| POST | `/{owner,manager}/inventory/purchase-orders/:id/duplicate` | Duplicate purchase order. |
| POST | `/{owner,manager}/inventory/purchase-orders/:id/cancel-remaining` | Cancel remaining quantities. |
| POST | `/{owner,manager}/inventory/purchase-orders/:id/send` | Send purchase order. |
| GET/POST | `/{owner,manager}/inventory/transfer-orders` | List or create transfers. |
| GET | `/{owner,manager}/inventory/transfer-orders/:id` | Get transfer detail. |
| DELETE | `/{owner,manager}/inventory/transfer-orders` | Bulk delete/cancel transfers. |
| POST | `/{owner,manager}/inventory/transfer-orders/:id/status` | Change transfer status. |
| POST | `/{owner,manager}/inventory/transfer-orders/:id/cancel` | Cancel transfer. |
| POST | `/{owner,manager}/inventory/transfer-orders/:id/receive` | Receive transfer. |
| GET/POST | `/{owner,manager}/inventory/counts` | List or create inventory counts. |
| GET/PUT | `/{owner,manager}/inventory/counts/:number` | Read or update count. |
| POST | `/{owner,manager}/inventory/counts/:number/complete` | Complete count. |
| GET/POST | `/{owner,manager}/inventory/suppliers` | List or create suppliers. |
| POST | `/{owner,manager}/inventory/suppliers/status` | Bulk supplier status update. |
| DELETE | `/{owner,manager}/inventory/suppliers/:id` | Delete supplier. |
| GET | `/{owner,manager}/inventory/history` | Inventory movement history. |
| GET/POST | `/{owner,manager}/inventory/stock-adjustments` | List or create stock adjustments. |
| GET | `/{owner,manager}/inventory/stock-adjustments/:id` | Stock adjustment detail. |

### Owner and Manager Reports

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/{owner,manager}/reports/receipts` | Receipt list and receipt summary. |
| GET | `/{owner,manager}/reports/receipts/:identifier` | Receipt detail. |
| POST | `/{owner,manager}/reports/receipts/:identifier/refunds` | Owner or manager refund processing path. |
| GET | `/{owner,manager}/reports/sales-summary` | Sales summary, totals, and time series. |
| GET | `/{owner,manager}/reports/sales-by-employee` | Sales grouped by employee. |
| GET | `/{owner,manager}/reports/sales-by-category` | Sales grouped by category. |
| GET | `/{owner,manager}/reports/sales-by-item` | Sales grouped by product item. |
| GET | `/{owner,manager}/reports/discounts` | Discount usage report. |
| GET | `/{owner,manager}/reports/loyalty-activity` | Loyalty ledger and customer activity report. |
| GET | `/{owner,manager}/reports/voided-items` | Voided item audit report. |
| GET | `/{owner,manager}/reports/voided-sales` | Voided sale audit report. |

### Cashier

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/cashier/receipt-configuration` | Branch receipt settings for cashier. |
| GET/POST | `/api/cashier/hold-transactions` | List or save held orders. |
| GET | `/api/cashier/hold-transactions/active/resumed` | Current resumed hold. |
| POST | `/api/cashier/hold-transactions/:identifier/resume` | Resume held order. |
| GET/DELETE | `/api/cashier/hold-transactions/:identifier` | Get or delete held order. |
| POST | `/api/cashier/products/sale` | Complete sale. |
| POST | `/api/cashier/products/sale/:identifier/void` | Void sale with authorization. |
| POST | `/api/cashier/products/sale/:identifier/returns` | Disabled cashier return route. |
| GET | `/api/cashier/products` | Read available products assigned to the cashier's active branch. |
| GET | `/api/cashier/products/inventory-sync-state` | Product/category sync markers. |
| GET | `/api/cashier/products/discounts` | Read discounts. |
| GET | `/api/cashier/reports/receipts` | Cashier receipt list. |
| GET | `/api/cashier/reports/receipts/:identifier` | Receipt detail. |
| POST | `/api/cashier/reports/receipts/:identifier/reprints` | Log receipt reprint. |
| POST | `/api/cashier/reports/receipts/:identifier/refund-authorizations` | Authorize refund. |
| POST | `/api/cashier/reports/receipts/:identifier/refunds` | Process refund. |
| GET | `/api/cashier/loyalty/lookup` | Lookup customer by QR/code. |
| POST | `/api/cashier/loyalty/earn` | Manual loyalty earn. |
| POST | `/api/cashier/loyalty/redeem` | Cashier reward redemption. |
| POST | `/api/cashier/shift-summary/authorize` | Authorize shift summary. |
| GET | `/api/cashier/shift-summary/report` | Cashier shift report. |

### Customer

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/customer/dashboard` | Customer loyalty dashboard. |
| GET | `/api/customer/points` | Loyalty point history. |
| POST | `/api/customer/rewards/:id/redeem` | Redeem reward. |

### Shared

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/shared/open-food-facts/:barcode` | Barcode lookup. |
| POST | `/api/shared/authorization/manager-override` | Owner/manager PIN authorization. |
| PUT | `/api/shared/profile` | Update profile. |
| PUT | `/api/shared/profile/picture` | Update profile picture. |
| DELETE | `/api/shared/profile/picture` | Remove profile picture. |
| PUT | `/api/shared/profile/authorization-pin` | Update owner/manager PIN. |
| GET | `/api/shared/products` | Shared product read. |
| GET | `/api/shared/products/inventory-sync-state` | Shared sync markers. |
| GET | `/api/shared/products/discounts` | Shared discount read. |
| GET/POST | `/api/shared/stores` | List or create stores. |
| PUT/DELETE | `/api/shared/stores/:id` | Update or delete store. |
| GET | `/api/shared/store-configuration/:section` | Read settings section. |
| PUT | `/api/shared/store-configuration/:section` | Owner-only settings save. |

## User Flow

1. Frontend calls the API through `assets/js/api.js`.
2. API client sends credentials and bearer token.
3. Backend authenticates, checks role, checks branch, then calls service logic.
4. JSON response returns data or standardized error.

## Example Scenarios

- Cashier sale: `POST /api/cashier/products/sale`.
- Owner report: `GET /api/owner/reports/sales-summary`.
- Manager inventory: `POST /api/manager/inventory/stock-adjustments`.
- Customer reward: `POST /api/customer/rewards/5/redeem`.

## Limitations

- This map reflects current source scan and must be updated when routes are added or renamed.
- Request and response schemas are normalized in service code and are not fully represented by this endpoint list.
- Static page routes and assets are not included here.
