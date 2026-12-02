# Employee Management

Last source scan: 2026-06-13

Primary source files: `backend/api/shared/employeesApi.js`, `backend/services/employeeService.js`, `backend/services/emailService.js`, `backend/services/authService.js`, `backend/services/branchSessionService.js`, `database/schema.sql`.

## Purpose

Employee management lets owners create, update, invite, activate, deactivate, and assign employees to roles and branches.

## How It Works

Employee APIs are exposed under `/api/owner/employees` for owner employee management. Managers use the cashier-list employee route, which limits them to creating and managing cashier accounts within their authorized branches. Employee creation stores the user, role, branch assignments, activation token, and optional owner/manager authorization PIN. Activation email is sent through the email service.

## Business Logic

- Supported employee roles are owner, manager, and cashier.
- Owners can create manager and cashier accounts from Employee Management.
- Managers can create or manage cashier accounts only for branches they are allowed to access; managers cannot create manager accounts.
- New employees are created unactivated until they set a password through activation.
- Activation tokens expire after 24 hours.
- Owner and manager employees receive or can set authorization PINs.
- Cashier employees do not receive manager override PINs.
- If not all stores, at least one store assignment is required.
- Cashiers without all-store access must be assigned exactly one store.

## Important Rules

- Full name, email, phone, role, and valid store assignment are required.
- Email addresses must be unique.
- Authorization PINs must be 4 to 6 digits when supplied.
- Manager ID on a branch must point to an active manager.
- Deleting or deactivating employees affects login and future workflows but should not erase historical transaction records.

## User Flow

1. Owner opens Employee Management.
2. Owner clicks Add Employee and enters the employee name, email, phone, role, and branch assignments.
3. System generates activation token and sends activation email.
4. Employee opens activation link and sets password.
5. Owner can later edit role, store access, status, profile, or resend invitation.

## Example Scenarios

- Owner creates a cashier assigned to one branch.
- Owner creates a manager with all-store access and a PIN.
- Manager creates a cashier account for an assigned branch from the cashier list.
- Owner resends activation email when an employee misses the first invitation.
- Owner updates a manager's assigned branches.

## Limitations

- Employee emails depend on the configured Brevo SMTP credentials and verified sender.
- In-memory sessions may retain old branch metadata until refreshed by auth middleware or re-login.
- Manager-facing employee management is limited to cashier accounts and branch access.
