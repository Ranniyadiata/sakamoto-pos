# Cashier List

## Page Information

- Document ID: manager-employees-cashier-list
- Page Name: Cashier List
- User Role: Manager
- Module: employees
- Permission Group: cashierList
- Source HTML: `views/manager/cashier list/cashier.html`
- Related JavaScript: `assets/js/role-workspace.js`
- Backend References: `backend/routes/managerRoutes.js`, `backend/api/manager/managerCashiersApi.js`
- Verification Status: Fully Verified

## Access and Branch Scope

This page is available only to authenticated Managers whose server-side `cashierList` permission is allowed. Manager access is role-gated. Any cashier records and actions are limited by the authorized Manager API; this guide contains no live employee or branch records.

## Navigation

In the Manager workspace, open Cashier List.

## 1. Purpose

Cashier List lets an authorized Manager review and manage cashier accounts assigned to branches within that Manager's access.

## 2. Page Overview

The table shows cashier name, email, assigned branches, active status, and date created. A cashier details dialog also shows contact number, username when present, activation status, and assigned branches.

## 3. When to Use This Page

Use Cashier List when you need to add or update a cashier account, check its branch assignment or activation status, or activate, deactivate, or resend an invitation to a pending cashier.

## 4. Available Features

- Search by cashier name, email, branch, or status.
- Filter by branch and Active/Inactive status.
- Add a cashier with first name, last name, email, phone, and one or more permitted branch assignments.
- Edit a cashier's name, email, phone, and permitted branch assignments.
- View account details.
- Activate or deactivate one or more cashiers.
- Resend an activation email for an active, unactivated account.
- Change page and select 10, 25, 50, or 100 rows per page.

## 5. Available Actions

- Select **Add Cashier** to create a cashier account.
- Select a row to view details, then choose **Edit**, **Activate/Deactivate**, or **Resend Activation Email** when available.
- Select table rows and use the bulk status action to activate or deactivate them.
- Use the branch/status filters, search field, and pager to find an account.

## 6. Step-by-Step Instructions

1. Open **Cashier List**.
2. Search or filter by branch and status, or select **Add Cashier**.
3. Enter the cashier's first and last name, email, phone, and authorized branch assignment.
4. Save the account. The system sends an activation email when available; the page reports if email delivery fails.
5. Select a cashier row to view details or edit the account.
6. Use Activate/Deactivate or resend the invitation only when the relevant action is available.

## 7. Required Information

Creating or editing requires a first name, last name, valid email, valid phone number, and branch assignment compatible with the Manager's authorized scope. Email must be available for a new account. Managers cannot assign a cashier to a branch outside their access.

## 8. Actual System Behavior

The Manager endpoint lists cashier accounts, including inactive ones, within the Manager's authorized branch scope. The Manager API accepts cashier-account create, update, active-status, invitation-resend, and deactivation requests. Account creation creates an invitation; it does not create a password for the cashier.

## 9. Restricted Actions

- Managers can manage cashier accounts only; they cannot use this page to create or edit Owner or Manager accounts.
- Managers must assign specific authorized branches. They cannot grant a cashier all-branch access.
- The Manager flow does not allow setting or changing a cashier authorization PIN.
- The UI has no delete button; its account removal control deactivates the cashier.
- Backend branch checks remain authoritative even if a request is altered in the browser.

## Source Verification

- `views/manager/cashier list/cashier.html`
- `views/manager/assets/manager-nav.js`
- `assets/js/role-workspace.js`
- `backend/api/manager/managerCashiersApi.js`

## Documentation Status

Fully verified against the Manager page controls, Manager cashier API, employee service rules, and branch-scope enforcement.
