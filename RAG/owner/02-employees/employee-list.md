# Employee Management

## Page Information

- Document ID: owner-employee-list
- Page Name: Employee Management
- User Role: Owner
- Module: Employees
- Source HTML: `views/owner/employees/employess.html`
- Related JavaScript: Inline page script in `employess.html`, `assets/js/role-workspace.js`, `assets/js/api.js`, `views/owner/assets/owner-nav.js`
- Backend References: `backend/api/shared/employeesApi.js`, `backend/services/employeeService.js`, `backend/services/emailService.js`, `backend/routes/ownerRoutes.js`
- Database References: `users`, `roles`, `stores`, `user_stores`, `employee_audit_trail`
- Verification Status: Fully Verified

## 1. Purpose

The Employee Management page lets an Owner view, search, create, edit, resend invitations for, and soft-delete employee accounts.

## 2. Page Overview

The page contains:

- A page title: **Employee Management**.
- Store and role filters.
- An employee table with selection checkboxes.
- Search by name, email, role, or branch.
- Pagination and rows-per-page controls.
- An Add Employee button.
- Add/Edit employee dialog.
- Employee details dialog.
- Activation email resend confirmation and status dialogs.
- Bulk Delete control.

The table includes employee name, email, phone, role, stores, status, activation status, and creation date.

## 3. Available Features

- Load all active employees with Owner, Manager, or Cashier roles.
- Filter by store and role.
- Search employee name, email, role, or branch.
- Add employee accounts.
- Validate email availability.
- Edit existing employee accounts.
- View employee details.
- Resend activation email.
- Generate a new Authorization PIN when a pending account has none.
- Bulk or individual soft-delete.
- Change pagination and rows per page.

## 4. Available Actions

- Select **Add Employee**.
- Enter first name, last name, email, phone, role, and store access.
- Use All Stores or Specific Store/Branch access.
- Submit Create Employee.
- Click or keyboard-select an employee row to open details.
- Select **Edit Employee**.
- Select **Resend Activation Email** for a pending employee.
- Confirm or cancel account deletion.
- Select multiple rows and use **Delete**.
- Filter, search, paginate, or change rows per page.

## 5. Step-by-Step Instructions

### View Employees

1. Open Owner Employee Management.
2. Use the All stores and All roles filters if needed.
3. Use the search field to find an employee.
4. Adjust pagination or rows per page.
5. Click or keyboard-select a row for details.

### Create an Employee

1. Select **Add Employee**.
2. Enter first name and last name.
3. Enter a valid email address.
4. Enter a Philippine phone number.
5. Select Owner, Manager, or Cashier.
6. Choose All Stores or Specific Store/Branch.
7. Submit the form.
8. Review the confirmation dialog and confirm create.
9. The backend creates the account and attempts to send an activation email.

### Edit an Employee

1. Open the employee details.
2. Select **Edit Employee**.
3. Change the permitted fields.
4. Confirm the update.

### Resend an Activation Email

1. Open a pending employee's details.
2. Select **Resend Activation Email**.
3. Confirm the resend.
4. If no recoverable PIN exists for a pending Owner or Manager, confirm the PIN-reset resend operation.

### Delete Employees

1. Select one or more employee rows.
2. Select **Delete**.
3. Confirm in the browser confirmation dialog.
4. The backend soft-deletes the employee accounts.

## 6. Required Information

Creation and editing require:

- First name and last name.
- Valid email address.
- Phone number matching `09` followed by 9 digits or `+639` followed by 9 digits.
- One supported role: Owner, Manager, or Cashier.
- At least one store when All Stores is not selected.

Additional frontend rule:

- Cashier accounts must have exactly one specific store.
- All Stores is available for Owner and Manager account setup.

The backend also requires:

- A valid, unique email.
- A valid role.
- Existing selected store IDs.
- A 4-to-6-digit Authorization PIN when such a PIN is supplied for Owner or Manager.

## 7. Actual System Behavior

The page loads employees and stores concurrently:

- `GET /api/owner/employees`
- `GET /api/shared/stores`

Supported roles are Owner, Manager, and Cashier. The employee list excludes inactive employees by default.

The frontend maintains the table through local filtering and pagination:

- Search matches name, email, role, and branch text.
- Store and role dropdowns filter the loaded list.
- 10, 25, 50, and 100 rows per page are available.

Creating an employee:

- Checks email availability through `GET /api/owner/employees/email-availability`.
- Generates an activation token with a 24-hour expiration.
- Creates an inactive/ unactivated employee record.
- Generates an Authorization PIN for applicable Owner or Manager accounts.
- Assigns the selected store access.
- Inserts an employee audit trail record.
- Sends an activation email.
- Returns a success or email-warning result.

Editing an employee:

- Updates role, email, name, phone, Authorization PIN information, and store access.
- Rejects duplicate email addresses.
- Validates that selected stores exist.

Deleting an employee:

- Uses soft deletion by setting `users.is_active = 0`.
- Does not remove the user row or historical records.

Resending an activation email:

- Creates a fresh 24-hour activation token.
- Resends invitation content and branch access.
- May reset and resend an Owner/Manager PIN if explicitly confirmed.

## 8. Permissions and Restrictions

- The source page is Owner-only.
- `/api/owner/employees` requires authenticated Owner role access.
- The page supports creating and managing Owner, Manager, and Cashier roles.
- Cashier employees must use exactly one store.
- Store selections must exist and be available.
- Email addresses must be unique.
- Owner/Manager Authorization PINs must contain 4 to 6 digits when provided.
- Cashiers do not receive manager override PINs.
- Employee deletion is soft deletion, not permanent database removal.
- Activation email delivery depends on email service configuration and may fail after account creation; the UI reports this separately.

## 9. Related Pages

- Owner notifications
- Manager Cashier List
- Store and branch management
- Activation Account page
- Login and role-workspace routes

## 10. Frequently Asked Questions

### How do I view registered employees?

Open Employee Management. The table lists active employees with supported Owner, Manager, and Cashier roles. Use store, role, or text filters if needed.

### What employee information is available?

The table shows name, email, phone, role, branch access, account status, activation status, and creation date.

### How do I create an employee?

Select **Add Employee**, enter the required profile fields and role, assign store access, confirm the action, and submit.

### Why might an employee receive no activation email?

The employee account may be created, but email delivery can fail if the email service is unavailable or misconfigured. The UI explicitly distinguishes account creation from activation-email success.

### Can Cashiers access all stores?

The Owner Employee form requires Cashiers to have exactly one selected store rather than All Stores.

### Is deleting an employee permanent?

The implemented delete action is soft deletion. It sets `users.is_active = 0`; historical records remain.

### Can an Owner edit any employee?

The Owner Employee API supports Owner, Manager, and Cashier records through the employee service. It validates role and store assignments before saving.

## 11. Limitations and Important Notes

- The source file name is misspelled as `employess.html`; the active route and UI use that exact path.
- The HTML contains the employee behavior inline; only shared workspace scripts are external.
- Bulk delete is implemented through multiple individual soft-delete API calls.
- The UI does not show a confirmation for every individual row edit outside the existing modal workflow.
- Historical employee records remain due to soft deletion.
- Email and PIN operations depend on service configuration.

## 12. Source Verification

- `views/owner/employees/employess.html`
- `assets/js/role-workspace.js`
- `assets/js/api.js`
- `views/owner/assets/owner-nav.js`
- `backend/routes/ownerRoutes.js`
- `backend/api/shared/employeesApi.js`
- `backend/services/employeeService.js`
- `backend/services/emailService.js`
- `backend/services/databaseSchemaService.js`
- `backend/utils/storeAccess.js`

## 13. Documentation Status

- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
