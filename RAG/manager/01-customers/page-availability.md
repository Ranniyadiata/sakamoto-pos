# Manager Customer Pages Availability

## Page Information

- Document ID: manager-customers-page-availability
- Page Name: Manager Customer Pages Availability
- User Role: Manager
- Module: customers
- Permission Group: customers
- Source HTML: `views/manager/customer/customer.html`, `views/manager/customer/loyalty-history.html`, `views/manager/customer/point-adjustment.html`
- Backend References: Manager customer routes are role-gated in `backend/routes/managerRoutes.js`.
- Verification Status: Fully Verified

## Availability

The Manager navigation has no Customer page. The Manager `Customer List`, `Loyalty History`, and `Point Adjustment` HTML routes immediately redirect to Manager Sales Summary. They are not active Manager pages, so this chatbot cannot provide user-facing steps for those pages. Ask about an available Manager workflow instead.

## Branch Scope

No customer records or branch data are included here. Any Manager API remains subject to the authenticated role and branch authorization.

## Source Verification

- `views/manager/customer/customer.html`
- `views/manager/customer/loyalty-history.html`
- `views/manager/customer/point-adjustment.html`
- `views/manager/assets/manager-nav.js`
- `backend/routes/managerRoutes.js`

## Documentation Status

Fully verified: all three routes redirect to Manager Sales Summary and no Customer navigation group is registered.
