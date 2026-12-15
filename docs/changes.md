# Implementation by phase

The paths below are relative to the repository root. The commit subjects are suggestions. No Git commits were created.

## 1 · Inspection

The starting point was a React Router app with eight named routes plus a catch-all, four context providers, Supabase Auth, seven application tables, Storage policies, SQL tests and a two-sided Fabric editor. It had two product families, an in-memory cart and no payment functions. All six original files were matched to the attachments and the album ZIP was inspected. This step was read-only.

## 2 · Shared storefront

Suggested commit — `feat(ui): add persistent MN/EN and light/dark preferences`

- `index.html` and `public/favicon.svg` update the page identity and icon.
- `src/main.jsx` loads local Inter and the preference provider.
- `src/index.css` defines responsive layouts, theme tokens, shared controls, focus and motion behavior.
- `src/utils/styles.js` shares primary and secondary button styles.
- `src/context/Preferences.jsx` stores language and theme and updates document metadata.
- `src/hooks/useUI.js` provides shared translations and the two-language helper.
- `src/hooks/store.js` separates context declarations and hooks from components.
- `src/hooks/useRemoteLoad.js` cancels obsolete initial fetches.
- `src/components/Layout.jsx` supports navigation to named landing sections.
- `src/components/Navbar.jsx` adds compact navigation, preferences, cart and account controls.
- `src/components/Footer.jsx` shares contact links and footer navigation.
- `src/data/siteInfo.js` supports public contact overrides.
- `src/components/Notice.jsx` announces errors and status changes separately.
- `src/pages/NotFound.jsx` localizes the fallback route.

## 3 · Landing page

Suggested commit — `feat(home): introduce AG campaign, featured products and photo strip`

- `src/pages/Home.jsx` implements the hero, catalog highlights, category links, advantages, process, album, About placeholder and contact CTA.
- `public/images/shop/campaign.webp` and `sample-0.webp` through `sample-3.webp` provide the campaign and gallery imagery.

## 4 · Catalog and variants

Suggested commit — `feat(catalog): add four photo-backed families and stock-aware choices`

- `supabase/06_catalog.sql` adds translations, seed inventory, category visibility checks and atomic admin creation.
- `src/data/products.js` maps photo colors, size order and clearly labeled preview data.
- `src/context/ProductContext.jsx` reads and normalizes the active Supabase catalog.
- `src/components/CatalogState.jsx` provides loading, retry and empty states.
- `src/pages/Products.jsx` adds filtering, search and direct design selection.
- `src/components/ProductCard.jsx` previews colors and links to the chosen variant.
- `src/pages/ProductDetail.jsx` links options, two views, editor and cart.
- `src/hooks/useProductOptions.js` derives available size, variant, quantity and remaining stock.
- `src/components/ProductOptions.jsx` renders stock-aware controls.
- `src/components/ProductMockup.jsx` aligns product and transparent overlay.
- `public/images/shop/` contains the 26 isolated item images documented in [assets.md](assets.md).

## 5 · Customization

Suggested commit — `feat(editor): constrain print placement and remove solid backgrounds locally`

- `src/utils/mockups.js` maps images and side-specific print bounds.
- `src/utils/artwork.js` removes connected edge colors and constrains rotated objects.
- `src/pages/DesignEditor.jsx` keeps the existing Fabric front/back canvases, upload, transforms, previews, reset and save workflow with localized controls.
- `src/context/DesignContext.jsx` scopes signed-in temporary designs by account.

## 6 · Authentication and orders

Suggested commit — `feat(orders): connect variant cart, private artwork and transactional checkout`

- `src/App.jsx` keeps the original paths, splits heavy screens and adds protected checkout and order routes.
- `src/context/AuthContext.jsx` ignores stale profile requests and binds admin state to the current identity.
- `src/components/ProtectedRoute.jsx` localizes role checks.
- `src/pages/Auth.jsx` validates account forms and preserves the intended destination.
- `src/context/CartContext.jsx` keeps variant IDs, tab persistence, account boundaries, totals and quantity limits.
- `src/pages/Cart.jsx` provides quantity editing, previews and checkout entry.
- `src/pages/Checkout.jsx` validates shipping information, uploads private PNGs and submits a repeat-safe order.
- `src/pages/Orders.jsx` displays customer or admin orders, payment controls and authorized print downloads.
- `src/pages/AdminProducts.jsx` supports product CRUD, category labels and visibility, colors and per-variant stock.
- `supabase/07_checkout.sql` provides the order transaction, private snapshot protections and admin artwork lookup.

## 7 · Payments

Suggested commit — `feat(payments): gate Vercel invoice and webhook handlers behind merchant verification`

- `api/payments/invoice.js`, `api/payments/status.js` and `api/payments/webhook.js` expose the respective Vercel POST entry points.
- `server/payments.js` checks authorization, request ownership, invoice reuse and raw callback signatures.
- `server/gateway.js` implements Botxon Gateway v1, receipt checks and webhook verification. See [checkout and bank apps](payments.md).
- `supabase/08_payments.sql` adds RLS, invoice uniqueness and transactional settlement.
- `supabase/00_reset.sql` registers new objects in the existing destructive development reset procedure. It was not executed.
- `vercel.json` routes SPA URLs while excluding API and asset paths.
- `.env.example` and `.gitignore` separate example settings and local credentials.

## 8 · Verification and handoff

Suggested commit — `test(shop): cover database upgrades, checkout, guest flow and payment safeguards`

- `package.json` and `package-lock.json` include icons, fonts, isolated test tools and scripts.
- `vite.config.js` separates the Supabase bundle.
- `tests/database.test.js` runs the SQL upgrade and existing RLS checks in PGlite plus rollback, isolation, stock and settlement scenarios.
- `tests/shop.test.js` covers assets, Fabric transforms, logo cutout and mocked payment handlers.
- `tests/storefront.test.js` checks a guest session in a simulated DOM with a two-unit inventory fixture.
- `README.md` covers setup, staging and live-service dependencies. `docs/assets.md` records the image prompts and limitations. `docs/changes.md` is this change map.
