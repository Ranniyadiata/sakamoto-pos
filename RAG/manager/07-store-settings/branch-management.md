# Branch Management

## Page Information

- Document ID: manager-store-settings-branch-management
- Page Name: Branch Management
- User Role: Manager
- Module: store-settings
- Permission Group: store
- Source HTML: `views/manager/store/branch-management.html`
- Related JavaScript: `assets/js/owner-store-module.js`, `assets/js/api.js`
- Backend References: `backend/api/shared/storesApi.js`, `backend/services/storeService.js`
- Verification Status: Fully Verified

## Access and Branch Scope

Managers can view active branches in their assigned branch scope and edit only a branch assigned to them as manager. The server checks this scope on every update; the chatbot does not receive branch records.

## Navigation

In the Manager workspace, open Branch > Branch Management.

## Purpose

View assigned branch details and update permitted branch information.

## When to Use This Page

Use Branch Management when you need to review a branch assigned to you or update its permitted contact or location details. It is not used to create or deactivate branches.

## Page Overview

The page lists accessible branches with branch name, location, and status. Search narrows the list. Selecting a branch opens details including description, address, city, province, postal code, contact number, country, and status.

## Available Actions

- View and search accessible active branches.
- Edit permitted branch details, including name, address, contact details, country, and description.
- Save or cancel an edit.

## Related Pages

- Store Information for the shared company profile.
- Tax Information for receipt and tax settings.
- Cashier List for cashier assignments to authorized branches.

## Restricted Actions

Managers cannot add or delete branches. Manager updates cannot change branch manager assignment or active status. An update is accepted only for a branch assigned to the authenticated Manager.

## Source Verification

- `views/manager/store/branch-management.html`
- `assets/js/owner-store-module.js`
- `backend/api/shared/storesApi.js`
- `backend/services/storeService.js`

## Documentation Status

Fully verified against the Manager page, shared branch API role gates, and Manager update validation.
