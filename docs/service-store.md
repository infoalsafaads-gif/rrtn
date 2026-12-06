# AL SAFA service store

## Public experience

An Arabic-first, English-supported creative studio site with coral, vivid violet, lilac and white. The latest supplied logo JPG is used without changing its bytes or colors; the surrounding layout gives it clear space. Six original generated service visuals illustrate categories and are explicitly labeled as imagined examples, not client work. See `customer-platform.md` for the account and administration update and `catalog-pricing.md` for pricing provenance.

The service catalog loads the existing active, visible Supabase services. It supports categories, Arabic/English search, detail dialogs and a persistent cart. The cart stores only service IDs and quantities in localStorage. Contact information and the draft brief stay in memory. The current server policy supports up to fifty distinct services and ninety-nine units per service.

Services may be priced by quote, a starting price or a fixed listed price. The forty-service catalog uses editable suggested starting prices informed by published local offers, not a claimed statistical market average. Totals are separated by currency and by one-time or monthly billing. When both billing periods share a currency, an explicit initial total includes one month. Quote-only services remain outside numeric subtotals. This site creates a quote request; it does not take payment or start an automatic subscription.

The catalog is rechecked before checkout and before submission. A removed service or changed price takes the visitor back to the updated cart for explicit review. Errors preserve the cart and brief. A client UUID is reused after ambiguous network errors; an unconfirmed duplicate is never shown as a success. A receipt reference is displayed only after a successful server response.

The existing portfolio, videos, project detail and journal routes share the visual system. Published projects appear as real work; announcements are not mixed into the portfolio. The live portfolio was empty when this revision was prepared. Media opens on demand and videos do not autoplay. The existing text assistant connects only when a visitor sends a question.

## Administration

The existing `/admin/` route keeps the current accounts and role-based authorization. It is not linked in public navigation. The refreshed interface includes real database counts, recent requests, searchable content, media uploading, translated copy and visual identity settings.

The service editor supports category, visibility, price mode, nullable price, currency, billing period, estimated delivery days, and an uploaded or HTTPS image. Fixed/starting prices require an explicit valid amount; zero is allowed. Quote mode stores null. The project editor supports an optional HTTPS website link and the existing case-study fields. Authorized staff can also search customers and review their profiles, requests and signed-in assistant conversations.

Request rows and details show `SAFA-XXXXXXXX`. Staff can search that reference, its short suffix or the full UUID, inspect requested services and quantities, and update the existing request statuses. Counts are retrieved from the API, not simulated analytics.

## Data changes

`schema/service_store_catalog_fields.sql` records the original additive hosted migration. Existing visible services received categories inferred from their titles. The existing `brand_accent` setting was updated to `#ff5e52` in accordance with the requested palette. The later `schema/customer_accounts.sql` migration adds protected profiles, authoritative request snapshots and customer conversations; `schema/catalog_display_update.sql` assigns the illustrative images and billing periods while preserving service IDs and prices.

Existing RLS stays enabled on services, requests and roles. No service-role or secret key is included in the browser. The Supabase security check reported one pre-existing advisory: leaked-password protection is disabled; no policy or authentication protection was weakened by this work.

## Verification

Use `npm ci --prefix qa --ignore-scripts`, then set `JSDOM_PATH` to the absolute `qa/node_modules/jsdom` directory and run:

```sh
node --test qa/*.test.cjs
node admin/experience.test.cjs
```

These interface suites mock every network operation and use isolated data. They are not a real owner sign-in or a live customer order. Hosted database checks use synthetic records inside an explicit rollback. JavaScript syntax checks and source whitespace checks also run before release. Current desktop browser QA covers the rendered public page, original logo, service images, service selection, separated cart totals, account provider state and administration login. Actual mobile visual testing and a live owner session have not been completed. Any static dashboard fixture is local QA only and is excluded from deployment.

The repository's pre-existing production rule remains: review the preview and QA, complete the read-only security checks, and verify the administration interface with a real owner session before promoting production. A preview does not establish that final owner-session check.

## Design references

The composition draws on concise portfolio hierarchy, expressive studio presentation and clear conversion paths from [Dennis Snellenberg](https://dennissnellenberg.com/), [Lusion](https://lusion.co/) and [Buzzworthy Studio](https://buzzworthystudio.com/). The artwork, copy and layout are original adaptations for AL SAFA. No reference site's code, images, client lists or awards were copied.
