# Inventory Valuation Details

## Page Information

- Document ID: manager-inventory-inventory-valuation-details
- Page Name: Inventory Valuation Details
- User Role: Manager
- Module: inventory
- Permission Group: inventory
- Source HTML: `views/manager/inventory-management/inventory-valuation-details.html`
- Related JavaScript: `assets/js/role-workspace.js`, `views/manager/assets/manager-nav.js`
- Backend References: `backend/routes/managerRoutes.js` and the linked Manager/shared API handlers
- Verification Status: Partially Verified

## Access and Branch Scope
This guide is for authenticated Manager accounts. The chatbot retrieves this page only when the server-side Manager permission group `inventory` is allowed. Current page group defaults match the Manager workspace defaults; explicit rows in the server permission table override those defaults. This document contains no live branch records. All actions and data views must remain within the authenticated Manager's assigned branch scope.

## Navigation
This page is an associated workflow reached from the related Manager page; it is not a separate sidebar entry.

## 1. Purpose

Shows detailed inventory valuation data for the selected product or valuation context.

## 2. Page Overview

The detail source loads the valuation page script and applies a details-only visual layout that hides profile and notification controls.

## 3. Available Features

- Open detailed batch and stock context.
- Use the same batch-unit-cost and fallback-cost valuation math as the main valuation page.

## 4. Available Actions

- Review batch quantities and costs.
- Navigate back through the valuation workflow.

## 5. Step-by-Step Instructions

1. Open a valuation detail from Inventory Valuation.
2. Review detailed quantities and batch values.
3. Use the main valuation page for branch-level filters.

## 6. Required Information

The selected product/context must be supplied by the opening valuation workflow.

## 7. Actual System Behavior

The page uses the shared inventory valuation script and batch API. It does not calculate an independent valuation formula.

## 9. Related Pages

- `inventory-valuation.md`

## 10. Frequently Asked Questions

- **How is detail value calculated?** With batch quantity × unit cost, or fallback stock × fallback cost.

## 11. Limitations and Important Notes

The details page may depend on shared state/route parameters supplied by the valuation page.

## Source Verification
- `views/manager/inventory-management/inventory-valuation-details.html` (Manager page exists)
- `views/manager/assets/manager-nav.js` (Manager navigation and page-group assignment)
- `assets/js/role-workspace.js` (Manager workspace access behavior)
- `backend/routes/managerRoutes.js` (Manager role-gated API routing)

## Documentation Status
Partially verified. The Manager page, role navigation, and access group are verified from Manager sources. Workflow detail is adapted from the corresponding shared POS page guide and should be treated as unverified where the Manager implementation differs.
