# Sakamoto POS Project Structure

The project is organized around files that are already connected and working. Placeholder modules are intentionally not kept in the tree.

## Frontend

- `views/owner` - Owner pages and role-specific scripts
- `views/manager` - Manager pages and role-specific scripts
- `views/cashier` - Cashier pages, scripts, and styles
- `views/customer` - Customer pages
- `views/auth` - Login and authentication pages

## Shared Assets

- `assets/js` - Shared frontend API helpers and role workspace scripts
- `assets/css` - Shared frontend styles for common role layouts
- `assets/images` - Shared logos and image assets

## Backend

- `server.js` - Root launcher used by `npm start`
- `backend/app.js` - Express bootstrap, route registration, error handling, and server startup
- `backend/config/env.js` - Environment and system configuration
- `backend/config/database.js` - Active MySQL database connection
- `backend/routes/authRoutes.js` - Authentication API routing
- `backend/routes/ownerRoutes.js` - Owner API routing
- `backend/routes/managerRoutes.js` - Manager API routing
- `backend/routes/cashierRoutes.js` - Cashier API routing
- `backend/routes/sharedRoutes.js` - Shared API routing for common connected features
- `backend/routes/staticRoutes.js` - Shared asset and protected page routing
- `backend/api` - Role/module API entry points for currently connected features
- `backend/utils/dataHelpers.js` - Reusable data normalization helpers
- `backend/utils/httpError.js` - Reusable HTTP error helper
- `backend/middleware/authMiddleware.js` - Session cookie and bearer-token authentication
- `backend/middleware/roleMiddleware.js` - Reusable API/page role checks
- `backend/middleware/validationMiddleware.js` - Reusable required-field validation
- `backend/middleware/errorMiddleware.js` - Central Express error response handler
- `backend/services/authService.js` - Connected login/authentication business logic
- `backend/services/barcodeService.js` - Barcode lookup and local fallback logic
- `backend/services/databaseSchemaService.js` - Reusable connected table/schema setup
- `backend/services/inventoryService.js` - Inventory history logic
- `backend/services/openFoodFactsService.js` - Active OpenFoodFacts integration service
- `backend/services/productService.js` - Product, category, and discount logic
- `backend/services/purchaseOrderService.js` - Purchase order and receiving logic
- `backend/services/storeService.js` - Store CRUD logic
- `backend/services/supplierService.js` - Supplier CRUD logic

## Cashier Android Wrapper

- `cashier-android` - Capacitor 8 Android Studio project for the existing cashier web application
- `cashier-android/android` - Native Android project, runtime server configuration, fullscreen wrapper, reconnect handling, and Android printing bridge
- `cashier-android/www` - Bundled connection fallback and native print shim; it does not duplicate the cashier dashboard
- `cashier-android/README.md` - Server configuration, Android Studio, and APK build instructions

## Active Role API Files

- `backend/api/auth/authApi.js`
- `backend/api/owner/ownerProductsApi.js`
- `backend/api/owner/ownerInventoryApi.js`
- `backend/api/manager/managerProductsApi.js`
- `backend/api/manager/managerInventoryApi.js`
- `backend/api/cashier/cashierProductsApi.js`
- `backend/api/shared/productManagementApi.js`
- `backend/api/shared/inventoryManagementApi.js`
- `backend/api/shared/productReadApi.js`
- `backend/api/shared/storesApi.js`
- `backend/api/shared/openFoodFactsApi.js`

Role routes mount role-specific API entry files for clarity. Those role API files call shared API factories and services, so the backend keeps one source of truth for reusable business logic.

## Frontend Shared Source

- `assets/css/role-workspace.css` is the shared Owner/Manager layout, sidebar, table, modal, form, and button stylesheet.
- `assets/js/role-workspace.js` is the shared Owner/Manager workspace behavior.
- `assets/js/floating-ai-chatbot.js` is the shared floating POS AI Assistant widget.

Owner and Manager keep role-specific navigation config in their own role nav files, while shared behavior and styling stay in the root `assets` folder.

## Documentation
