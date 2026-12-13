# AG custom print shop

The existing React, Vite, Tailwind, React Router, Fabric and Supabase project now supports four product families. Mongolian and light mode are the defaults. The editor and admin screens load on demand.

## Local checks

Use Node 24, the version used for local checks. Run `npm ci`, then `npm run dev`. In Windows PowerShell use `npm.cmd` if script execution is disabled. Set the public Supabase URL and publishable key using the names in [.env.example](.env.example). The existing repository tracks `.env` with browser settings. Keep credentials out of that file even though new environment files are ignored.

Run `npm test`, `npm run lint` and `npm run build`. Tests use an isolated PostgreSQL instance with small Auth and Storage schema stubs, a simulated DOM and a mocked gateway. The existing `check:supabase` script targets the configured service and attempts a write as a visitor. Use it only with a test project.

## Database upgrade

Back up the target and review the seed prices, 20-unit sample stocks and names in [06_catalog.sql](supabase/06_catalog.sql) before use. Existing inventory and prices take precedence. For an existing installation of scripts 01–04, run the following new migrations once, in order, in a staging Supabase SQL editor.

1. [06_catalog.sql](supabase/06_catalog.sql) extends catalog translations, seeds the four families, filters disabled categories, and adds the admin product creation transaction.
2. [07_checkout.sql](supabase/07_checkout.sql) supports multiple snapshots per product and user. It links private PNGs to order items, seals submitted orders and checks the authenticated buyer, inventory, expected price and request key. It uses the existing pricing and stock triggers.
3. [08_payments.sql](supabase/08_payments.sql) adds payment records, customer and admin read policies, and the service-role-only settlement transaction.

On a new Supabase project first apply 01, 02, 03 and 04. Script 05 is optional for a trusted administrator. **Do not run 00_reset.sql during an upgrade.** It drops tables. The reset script was updated for disposable test databases only.

The old two-category schema keeps the original product CRUD path. New types appear as labeled previews until the migrations are applied. Offline preview items cannot be checked out. Change category names and visibility, variant availability and stock at `/admin/products`. New product types and color keys require matching assets and print geometry. The UI intentionally offers only mapped colors.

## Orders and artwork

A guest cart lasts for the current tab, subject to session storage capacity. Signing in carries the guest cart into checkout. Signing out removes the account cart. Editable design drafts are in React memory for the current visit. Ordered designs are flattened transparent front/back PNG previews at 600 × 700, including when the uploaded source was SVG. The original editable project is not archived. Confirm production resolution and placement against a physical print sample before fulfillment. Solid-background removal works on edge-connected colors, with enclosed details preserved. Busy photos need manual cleanup.

The browser uploads order artwork to the private `custom-designs` bucket before the checkout transaction. A failed submission can leave an unreferenced object. Repeating the same checkout uses the same request key and file names. Review orphaned objects with a trusted server process before cleanup. Pending orders reserve stock at placement. Automatic expiry and cancellation restocking are outside this version.

## Vercel and payments

Set the public configuration on Vercel, including real `VITE_CONTACT_EMAIL` and `VITE_CONTACT_PHONE` values in place of the old placeholders. Set the private values only on the server. Use an HTTPS `APP_ORIGIN` with the deployed domain. Run the checkout and account tests against a staging project, including refresh, two different accounts and private design downloads. Vite by itself does not run the serverless functions.

**Keep BOTXON_ENABLED=false until the merchant contract is verified.** The [public Botxon guide](https://botxon.chat/guide) describes merchant setup. The repository and guide did not provide verified endpoint paths or a signature specification. [server/gateway.js](server/gateway.js) isolates the following provisional assumptions for review with the merchant.

- The gateway accepts bearer authentication and `POST /invoices` with order_id, amount, currency MNT, callback_url and an Idempotency-Key. It returns invoice_id and an HTTPS checkout_url.
- `GET /invoices/{invoice_id}` returns invoice_id, order_id, an integer amount, currency and status, with `paid` for a successful receipt.
- `POST /api/payments/webhook` receives raw JSON bytes with invoice_id and a hex HMAC-SHA256 in `X-Botxon-Signature: sha256=…`. The callback only triggers an independent gateway status check. The local transaction compares the order, currency and amount and ignores repeated successful settlement.
- Compare headers, raw bytes, signing algorithm, amount units, expiry, retry and idempotency behavior against signed vendor fixtures. Adjust the adapter and tests and exercise a sandbox invoice, rejection, duplicate callback and timeout before enabling live traffic. No automatic refund or expired-invoice renewal is implemented.

The [Vercel functions](https://vercel.com/docs/functions/runtimes/node-js) accept POST requests. The user endpoints `/api/payments/invoice` and `/api/payments/status` require a Supabase bearer token and an orderId. The amount is read from the order. The callback requires a valid signature. If the gateway is disabled the functions return 503.

See [Changes by phase](docs/changes.md) and [photo assets and prompts](docs/assets.md).
