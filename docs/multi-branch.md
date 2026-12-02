# Multi-Branch

Last source scan: 2026-10-07

Primary source files: `backend/services/branchSessionService.js`, `backend/utils/storeAccess.js`, `backend/services/storeService.js`, `backend/services/productService.js`, `backend/services/transferOrderService.js`, `backend/routes/cashierRoutes.js`, `backend/api/shared/storesApi.js`, `database/schema.sql`.

## Purpose

Multi-branch logic lets the POS operate across several stores while keeping cashier, manager, product, inventory, receipt, and report data scoped correctly.

## How It Works

Branches are stored in `stores`. Employee access is stored through `user_stores`; `available_all_stores` explicitly grants access to every active branch. Owners, managers, and cashiers use the same authorization data to determine their branch scope. `accessibleStoreIds` returns the assigned branch IDs, or an empty array for an explicit all-branches grant.

## Business Logic

- Owners, managers, and cashiers may have all-branch access or access to assigned branches; role alone does not grant all-branch access.
- A user with exactly one authorized active branch has no Store/Branch filter; that branch is selected automatically and all branch-dependent APIs and queries remain scoped to it.
- A user with multiple authorized branches can filter by those branches and aggregate only those branches with All Stores.
- Cashier checkout operates on one active branch at a time, even when the cashier has access to multiple branches.
- Product inventory is branch-specific in `product_store_inventory`.
- Transfers move stock from one branch to another.
- Receipt settings can be branch-specific through receipt profiles.
- Reports apply branch filters based on user access.

## Important Rules

- Cashier active branch is required for cashier APIs.
- A cashier with one assigned branch is auto-selected into that branch.
- A cashier with multiple assigned branches must select a branch.
- The shared store list exposes only active branches authorized for the current user; unauthenticated or unassigned branches are not a fallback to All Stores.
- Users cannot target unassigned branches in report, inventory, or transfer-source requests.
- Transfer source and destination branches must be different.
- Branch name `All Stores` is reserved and cannot be used as a real store name.

## User Flow

1. Owner creates stores and assigns employees.
2. Manager or cashier logs in with assigned branch metadata.
3. Cashier selects active branch if required.
4. Products, inventory, receipts, and reports filter by branch access.
5. Transfers and cross-branch reports use owner or authorized manager scope.

## Example Scenarios

- Cashier assigned to Branch A and Branch B selects Branch A before checkout.
- Manager assigned to Branch B cannot receive inventory for Branch C.
- Owner transfers stock from Main Branch to Mall Branch.
- Receipt printout uses the profile matching the sale branch.

## Limitations

- Cashier active branch is session state, not a permanent user preference.
- Some global catalog data, such as category names, is not branch-specific.
- An empty `accessibleStoreIds` array means unrestricted access only when the user's all-branch grant is explicit; use `noStoreAccess` to distinguish users without any branch authorization.
