# Shop update

Apply [the migration](../supabase/migrations/20261215084910_order_lifecycle.sql) once before releasing the frontend and server. See the [verification steps](../README.md#upgrade-for-accounts-and-timed-orders).

## Contacts and catalog

- `src/data/siteInfo.js` and `src/components/Footer.jsx` supply clickable phone, email and Facebook links on the home page and in the footer. Guest auth links respect the session.
- `src/data/products.js`, `src/hooks/useUI.js`, `src/context/ProductContext.jsx` and `src/pages/Home.jsx` simplify product labels and preserve URLs and historical order records.
- `src/pages/Cart.jsx` uses a named trash icon.

Suggested commit — `feat(storefront): link shop contacts and simplify product names`

## Account and designs

- `src/App.jsx`, `src/components/Navbar.jsx`, `src/components/AccountNav.jsx` and `src/components/ProtectedRoute.jsx` connect the protected account pages.
- `src/pages/Profile.jsx` and `src/context/AuthContext.jsx` read and refresh contact details.
- `src/pages/DesignEditor.jsx`, `src/pages/SavedDesigns.jsx` and `src/utils/savedDesigns.js` handle saving, viewing and reopening drafts.

Suggested commit — `feat(account): edit profile and restore private design layers`

## Order processing

- `supabase/migrations/20261215084910_order_lifecycle.sql` sets deadlines, checks status transitions and restores stock. It also protects private drafts and updates sample product names. `.gitignore` excludes CLI cache files.
- `server/payments.js` checks the order deadline before invoice requests.
- `src/pages/Checkout.jsx`, `src/pages/Orders.jsx`, `src/components/OrderCard.jsx` and `src/data/orders.js` implement the countdown, cancellation confirmation, progress and history.
- `src/pages/AdminProducts.jsx` and `src/pages/Orders.jsx` add inventory and order filters, totals and completion controls.
- `src/index.css` styles the account tabs, cards and progress indicator in both themes.
- `supabase/tests/rls_tests.sql`, `tests/database.test.js` and `tests/storefront.test.js` cover permissions, inventory, deadlines, account and order actions.

Suggested commit — `feat(orders): expire unpaid reservations and track order progress`

## Print previews and simplified checkout

- `src/components/DesignCard.jsx`, `src/pages/SavedDesigns.jsx` and `src/index.css` show the product behind the print, with an enlarged detail view and side switcher. Older snapshots without a known color use selectable sample colors. The selection has no effect on inventory or print files.
- `src/pages/Checkout.jsx`, `src/components/OrderCard.jsx`, `src/pages/Orders.jsx`, `src/hooks/useUI.js` and `src/data/orders.js` replace shipping with optional order notes and a three-step progress indicator. Cancellation removes the card from both lists.
- `supabase/migrations/20261215094116_order_details_and_cancellation.sql` keeps preview metadata on new snapshots and removes cancelled unpaid orders and their lines in the same transaction as inventory restoration.
- `tests/database.test.js` and `tests/storefront.test.js` cover the migration, cancellation, saved previews, optional notes and admin completion.

Suggested commits — `fix(designs): restore product previews and enlarge print areas`, `feat(orders): replace shipping with notes and remove cancelled orders`
