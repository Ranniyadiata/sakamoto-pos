# User Roles

Last source scan: 2026-06-19

Primary source files: `database/schema.sql`, `backend/middleware/authMiddleware.js`, `backend/middleware/roleMiddleware.js`, `backend/routes/ownerRoutes.js`, `backend/routes/managerRoutes.js`, `backend/routes/cashierRoutes.js`, `backend/routes/customerRoutes.js`, `backend/routes/sharedRoutes.js`, `backend/services/employeeService.js`, `backend/utils/storeAccess.js`, `views/owner/assets/owner-nav.js`, `views/manager/assets/manager-nav.js`, `views/cashier/assets/cashier.js`.

## Purpose

Roles define which screens, APIs, branches, and business actions a user may access.

## How It Works

The `roles` table stores role names. `users.role_id` links each user to a role. Route groups apply role middleware:

- `/api/owner`: owner only.
- `/api/manager`: owner, manager, and admin users.
- `/api/cashier`: cashier only, plus active branch required.
- `/api/customer`: customer only.
- `/api/shared`: authenticated users, with route-specific role gates.

Branch access is resolved through `available_all_stores`, `user_stores`, and active cashier branch state.

## Business Logic

Owner users have unrestricted store access and can administer employees, products, inventory, reports, settings, and branches.

Manager users can run manager reports, product operations, inventory operations, and cashier-list management within their branch scope. Managers can create or manage cashier accounts for authorized branches, but manager accounts remain owner-managed.

Cashier users operate the POS for one active branch at a time. They can sell, hold orders, view receipt history, perform loyalty lookups, and request manager or owner authorization for restricted actions.

Customer users access their customer dashboard, loyalty points, QR code, and reward redemption.

## Important Rules

- Restricted managers and cashiers can only see assigned stores.
- Cashiers operate against the active branch, not all assigned branches at once.
- Owner-like users and all-store users return an empty access list internally, which means unrestricted access.
- Cashiers with multiple assigned branches must select an active branch before accessing cashier APIs.
- Employee creation supports owner, manager, and cashier roles. Customer users are created through customer registration.
- Owners can create manager and cashier accounts. Managers can create cashier accounts only within their allowed branch scope.
- Manager override approvals can only come from owner or manager accounts and cannot be approved by the requesting cashier.
- Shared API routes are not equally available to every role. OpenFoodFacts and store administration are owner/manager/admin scoped, while profile, authorization, product read, and store configuration routes include cashier access where needed.

## User Flow

1. User logs in.
2. The session resolves the role and branch assignments.
3. Route guards allow or deny API access.
4. Navigation renders the role-specific modules.
5. Business actions apply role and branch checks again in the service layer.

## Example Scenarios

- An owner opens all branches in sales reports.
- A restricted manager sees products and inventory only for assigned branches.
- A cashier assigned to Branch A cannot load receipt settings for Branch B.
- A cashier without an active branch cannot use cashier APIs until a branch is selected.
- A customer redeems a reward from the customer dashboard.

## Limitations

- Role permissions are distributed across middleware, service logic, and frontend navigation; update all three when changing role behavior.
- Manager-facing cashier screens are branch-scoped by backend service rules.
- The `admin` role is allowed by some middleware for compatibility but is not part of the base seeded roles.
