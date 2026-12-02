# Manager Features

Last source scan: 2026-06-13

Primary source files: `backend/routes/managerRoutes.js`, `backend/api/shared/productManagementApi.js`, `backend/api/shared/inventoryManagementApi.js`, `backend/api/shared/receiptReportApi.js`, `backend/services/authorizationService.js`, `views/manager/assets/manager-nav.js`.

## Purpose

Managers operate branch-level product, inventory, reporting, and approval workflows without receiving full owner administration rights.

## How It Works

Manager APIs are mounted under `/api/manager`. The route accepts owner, manager, and compatible admin users, then sets the API role to `manager` for shared product and inventory modules. Manager navigation exposes reports, product tools, inventory tools, cashier list, and customer pages.

## Business Logic

Manager access is branch-aware. Managers with all-store access can work across branches; restricted managers can work only with assigned stores. Manager credentials and PINs can approve restricted discounts, voids, refunds, cashier shift summaries, and account-switch workflows when branch access matches. Managers can also create and manage cashier accounts for their authorized branches.

## Important Rules

- Managers can use the cashier-list employee route for cashier accounts only; manager accounts remain owner-managed.
- Restricted managers cannot target unassigned stores for products, inventory, transfers, or receipt workflows.
- Restricted managers cannot assign cashiers to branches outside their access.
- Manager override requires a 4 to 6 digit PIN, an owner or manager approver, and a valid action context.
- A manager cannot approve their own request as the same requester.

## User Flow

1. Manager logs in.
2. Manager opens product, inventory, or reports from the manager navigation.
3. The frontend calls `/api/manager/*` endpoints.
4. The service layer filters by assigned stores.
5. Approval workflows log approved and denied attempts.

## Example Scenarios

- A branch manager receives a purchase order for their branch.
- A manager approves a cashier void item request after entering a PIN.
- A manager reviews sales by employee for an assigned branch.
- A manager creates a stock adjustment with an allowed adjustment reason.
- A manager creates a cashier account for an assigned branch.

## Limitations

- Manager employee-management capability is limited to cashier accounts and branch access.
- The effective permissions depend on both role and branch assignment.
- Approval logs are business records and should not be edited manually.
