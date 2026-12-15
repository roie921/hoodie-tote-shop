# AG custom print shop

The existing React, Vite, Tailwind, React Router, Fabric and Supabase project now supports four product families. Mongolian and light mode are the defaults. The editor and admin screens load on demand.

## Local checks

Use Node 24, the version used for local checks. Run `npm ci`, then `npm run dev`. In Windows PowerShell use `npm.cmd` if script execution is disabled. Set the public Supabase URL and publishable key using the names in [.env.example](.env.example). The existing repository tracks `.env` with browser settings. Keep credentials out of that file even though new environment files are ignored.

Run `npm test`, `npm run lint` and `npm run build`. Tests use an isolated PostgreSQL instance with small Auth and Storage schema stubs, a simulated DOM and a mocked gateway. The existing `check:supabase` script targets the configured service and attempts a write as a visitor. Use it only with a test project.

## Database upgrade

Back up the target and test on a staging copy first. Review the sample prices, 20-unit stocks for new variants and names before publishing. Existing inventory and prices take precedence. Choose one path only.

### Shop with the original payments table

For the 01–03 shop with `payments.payment_id`, numeric `payments.amount` and no `orders.request_id`, use **[existing_shop.sql](supabase/upgrades/existing_shop.sql) only**. In Supabase SQL Editor, open a new query, paste the entire current file and run once. It bundles the Storage setup from 04, migrations 06 and 07 and a compatible payment upgrade. Do not run 00 or the separate 06–08 scripts on this path.

If the earlier script stopped with `P0001: Check 04_storage.sql`, replace that query with the updated file. It creates a missing private `custom-designs` bucket and missing policies, preserving existing files and bucket limits. A public bucket stops the transaction. Check whether existing public links are in use before changing its visibility. Keep Storage RLS enabled.

The transaction preserves existing orders and payment IDs. It leaves historical currency and order request keys unset. It removes the one-design-per-product constraint, allows a new invoice reservation status in legacy status checks, and limits customer payment access to reading their own records. The script checks the original triggers, private Storage setup and possible invoice conflicts. If it fails, review the error before retrying. Do not remove payment records to get past a conflict.

Confirm `checkout_ready`, `settlement_function_ready`, `payment_rls_enabled` and `design_bucket_private` all return true. These check the base database only. Complete the account and payment migrations below before testing the new frontend.

### Shop without a payments table

For an installation of scripts 01–04 without `public.payments`, run the following migrations once, in order, in a staging Supabase SQL editor.

1. [06_catalog.sql](supabase/06_catalog.sql) extends catalog translations, seeds the four families, filters disabled categories, and adds the admin product creation transaction.
2. [07_checkout.sql](supabase/07_checkout.sql) supports multiple snapshots per product and user. It links private PNGs to order items, seals submitted orders and checks the authenticated buyer, inventory, expected price and request key. It uses the existing pricing and stock triggers.
3. [08_payments.sql](supabase/08_payments.sql) adds payment records, customer and admin read policies, and the service-role-only settlement transaction.

On a new Supabase project first apply 01, 02, 03 and 04. Script 05 is optional for a trusted administrator. **Do not run 00_reset.sql during an upgrade.** It drops tables. The reset script was updated for disposable test databases only.

The old two-category schema keeps the original product CRUD path. New types appear as labeled previews until the migrations are applied. Offline preview items cannot be checked out. Change category names and visibility, variant availability and stock at `/admin/products`. New product types and color keys require matching assets and print geometry. The UI intentionally offers only mapped colors.

## Upgrade for accounts and timed orders

After either base setup, apply [the order lifecycle migration](supabase/migrations/20261215084910_order_lifecycle.sql) and then [order details and cancellation](supabase/migrations/20261215094116_order_details_and_cancellation.sql). Apply each once in a transaction. Skip previously installed migrations. The second migration removes existing cancelled unpaid orders while leaving pending and completed orders in place.

- The migration enables Supabase Cron. Check that `ag-expire-orders` is active in [Cron](https://supabase.com/dashboard/project/_/integrations/cron/jobs) and that runs succeed. The database rejects payment after the 20-minute deadline. The job checks every 10 seconds and processes up to 100 expired orders per run. Rows already present at installation keep a null deadline and can be cancelled manually while pending and unpaid.
- On staging, submit an order with a print note and one with no note. Verify that the customer and admin can see the note. The existing RPC parameter `delivery` now carries optional text for `orders.note`. No address is required.
- Confirm manual and timed cancellation delete the order and lines, return stock exactly once and retain the design. A private hash rejects checkout retries after cancellation. If an unpaid invoice exists, it retains its original reference in `payments.cancelled_order_id` for reconciliation. Paid orders cannot be cancelled. The local test runs the expiry SQL with a simulated job registry.
- Only verified payment settlement moves pending orders to processing. In `/admin/orders`, admins can cancel pending orders, download order files and complete processing orders. `/admin/products` includes inventory filters. Orders refresh automatically while the page is visible.
- Manual direct QPay cancellation uses the invoice DELETE endpoint. Botxon v1 in the supplied guide has no cancellation endpoint. Automatic expiry closes the local order only. Confirm provider-side expiry and the procedure for reviewing late receipts before taking real payments.

## Orders and artwork

Account holders can edit their name and phone at `/profile` and open drafts at `/profile/designs`. Each explicit save creates a new version. Private PNG layers and previews go in the customer's drafts folder, with positioning, color and size stored in `custom_designs`. Ordered designs remain viewable as flattened 600 × 700 print previews. Confirm physical print resolution before production. Solid-background removal preserves enclosed details. Busy photos need manual cleanup.

A guest cart lasts for the current tab, subject to session storage capacity. Signing in carries the guest cart into checkout. Guest designs stay in memory for the visit. Signing out removes the account cart.

The browser uploads order artwork to the private `custom-designs` bucket before the checkout transaction. A failed submission can leave an unreferenced object. Repeating the same checkout uses the same request key and file names. Review orphaned objects with a trusted server process before cleanup.

## Vercel and payments

The public email and phone in [siteInfo.js](src/data/siteInfo.js) can be overridden by `VITE_CONTACT_EMAIL` and `VITE_CONTACT_PHONE`. Keep private values on the server. Use an HTTPS `APP_ORIGIN` with the deployed domain. Run the checkout and account tests against a staging project, including refresh, two different accounts and private design downloads. Vite by itself does not run the serverless functions.

Apply [payment providers](supabase/migrations/20261215103253_payment_providers.sql) once after order details and cancellation. This migration supports both previous database paths. The existing unique reservation permits one active invoice per order. Server-side settlement keeps the stock, expiry and authorization checks in the previous migrations.

See [QPay and Botxon setup, verification and file changes](docs/payments.md). The [Vercel functions](https://vercel.com/docs/functions/runtimes/node-js) expose independent payment choices. QPay uses Merchant V2 directly. Botxon Gateway v1 provides its own QPay QR and bank links. Configure the three Botxon settings and register `/api/payments/webhook` with Botxon. Set `BOTXON_ENABLED=false` to disable it. Direct QPay credentials are optional for Botxon. Verify the registered URL and merchant credentials before accepting live payments.

`GET /api/payments/invoice` reports only availability flags. `POST /api/payments/invoice` accepts an orderId and provider. `POST /api/payments/status` and `POST /api/payments/cancel` accept an orderId. These POST routes require a Supabase bearer token. `POST /api/payments/qpay` and `POST /api/payments/webhook` receive provider callbacks.

See [Changes by phase](docs/changes.md) and [photo assets and prompts](docs/assets.md).
