# Authentication

Last source scan: 2026-06-13

Primary source files: `backend/services/authService.js`, `backend/services/branchSessionService.js`, `backend/middleware/authMiddleware.js`, `backend/middleware/roleMiddleware.js`, `backend/routes/authRoutes.js`, `backend/api/auth/authApi.js`, `backend/services/customerRegistrationService.js`, `backend/services/cashierLockPageService.js`, `assets/js/api.js`, `views/auth/forgot-password.html`, `views/auth/verify-otp.html`, `views/auth/reset-password.html`.

## Purpose

Authentication protects the POS, identifies the active user, attaches role and branch context, and enforces session lock, branch selection, and account activation rules.

## How It Works

Users log in through `/api/auth/login` with username or email plus password. The backend verifies the password hash, builds a server-side session in memory, returns public user data, and sets an HTTP-only session cookie. The frontend also stores the bearer token in browser storage for API calls through `assets/js/api.js`.

Every protected API route runs `requireAuth`. It resolves the token from the bearer header or cookie, refreshes the user from the database, attaches branch assignment metadata, and blocks locked sessions with HTTP `423 SESSION_LOCKED`.

Cashier sessions also run `requireCashierActiveBranch`. If a cashier has multiple branches and has not selected one, protected cashier APIs return HTTP `428 BRANCH_SELECTION_REQUIRED`.

## Business Logic

- Sessions are stored in process memory. Restarting the Node process clears active sessions.
- Login blocks inactive or unactivated accounts.
- Employees created by the owner receive an activation token and must set their password before login.
- Customer registration uses email OTP verification before creating a customer user and loyalty account.

Password recovery uses the Forgot Password page. The user submits a username or email, enters the six-digit OTP sent to the account email, then sets a new password after verification. Password-reset OTPs expire after 10 minutes and allow up to five attempts. Verification creates a short-lived reset session; the password is changed only after the reset form submits a valid session and matching password confirmation.
- Cashiers with one branch are automatically scoped to that branch. Cashiers with multiple branches must select a branch.
- Locked cashier sessions cannot access protected pages or APIs until unlocked with the same user password, or switched to another authorized account.
- Page-level auth redirects unauthenticated users to login and routes authenticated users to their role home.

## Important Rules

- `SESSION_LOCKED` is authoritative on the server; browser back navigation must not expose the cashier workspace.
- Cashier branch selection is required before POS APIs can run.
- A switch-account attempt cannot switch into the same user.
- Switched accounts must be authorized for the current branch unless they have all-store access.
- Owner and manager authorization PINs are separate from login passwords.
- Customer-registration OTPs and password-reset OTPs are separate workflows. Password-reset OTPs expire after 10 minutes and allow up to five attempts.

## User Flow

1. User opens login.
2. User submits credentials.
3. Server creates a session and returns the role and branch context.
4. Owner and manager users are redirected to their dashboards.
5. Cashier users either go to branch selection or the POS dashboard.
6. Customer users go to the customer dashboard.
7. On logout, the session is removed and local browser auth state is cleared.

## Password Recovery

1. User opens Forgot Password and submits a username or email.
2. For an active, activated account with an email address, the system sends a six-digit OTP. The public response is intentionally generic whether or not the account matched.
3. User enters the OTP on the verification page. An expired code or five failed attempts requires a new request.
4. After verification, the user sets and confirms a password using the reset session before its expiration.
5. The user returns to the login page for their role.

## Example Scenarios

- A cashier assigned to one branch logs in and opens the POS immediately because the branch is auto-selected.
- A cashier assigned to three branches logs in and is redirected to branch selection before checkout.
- A cashier locks the POS screen, then unlocks by entering their password.
- A customer requests OTP registration, verifies the code, and is signed in with a new loyalty account.
- A staff member who forgot a password requests an email OTP, verifies it, and submits a new password.

## Limitations

- Sessions are not persisted outside the Node process, so process restarts invalidate all sessions.
- The project uses both HTTP-only cookies and frontend token storage; frontend storage should be treated as sensitive.
- Branch context is tied to the session and must be refreshed when branch assignments change.
- Some route middleware references an `admin` role, but the base schema seeds owner, manager, cashier, and customer.
