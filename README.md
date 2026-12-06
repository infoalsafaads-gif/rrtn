# AL SAFA — creative studio & service store

Production domain: https://alsafa.online/ · Source: `infoalsafaads-gif/rrtn` · Review branch: `customer-accounts-store`.

An Arabic-first and English-supported service storefront with coral/violet/white branding, service search and filters, a persistent cart, quotation requests, a portfolio and the existing authenticated administration panel. The site is plain HTML, CSS and JavaScript and needs no frontend build or runtime dependencies.

## Manage the site

Open `/admin/` and sign in with an existing authorized account. Use **الخدمات** to add/edit service details, category, price mode, currency, delivery estimate, image and visibility. Use **طلبات العملاء** for quotation requests and searchable `SAFA-XXXXXXXX` references. **معرض الأعمال** manages real published work, media and optional project website links. The existing roles, media library, articles, page content and contact settings remain available.

The catalog uses existing live services and their real prices when supplied. Unpriced services request a quotation. This is not a payment checkout: no money is charged and no payment gateway is represented as connected.

## Personal identity

The homepage introduces Safa Abu Safa as a graphic designer, web developer and digital marketer based in Tulkarm, Palestine. Arabic and English defaults include a personal introduction, the creative toolkit and the three-step project process. Shared navigation and contact copy use the same voice across every public route.

CMS page-content fields still override the authored text. If a translation is empty, the matching language falls back to its authored default; missing English content never reuses an Arabic override. All CMS content remains plain text.

Public pages use the exact supplied `assets/alsafa-logo-original.jpg` for logo presentation, favicon and sharing metadata. The original JPEG bytes are preserved. Six generated catalogue images are clearly labeled illustrative concepts.

## Customer platform

The new `/account/` workspace supports email sign-in/signup/recovery, customer profiles and own request history. Facebook sign-in/linking and WhatsApp OTP integrations follow actual provider availability; their providers remain disabled until configured. See [customer-platform.md](docs/customer-platform.md) for the precise activation requirements and validation limits. The owner dashboard includes customer search, request and chat relationships, billing-period editing, quick navigation and mobile controls.

## Source layout

- `index.html`, `storefront.css`, `storefront.js`: public visual system, navigation and language.
- `store.js`: catalog, details, cart and quotation submission.
- `cms-public.js`: published portfolio, videos, project details and journal.
- `public-config.js`: CMS text, contact links and accent settings.
- `agent-chat.js`, `assistant-ui.js`: existing ElevenLabs text assistant.
- `admin/`: current Supabase authentication and refreshed management interface.
- `assets/`: original service illustrations and locally hosted licensed Arabic fonts.
- `tools/sync-pages.py`: refreshes the existing secondary pages from shared header/footer markup.
- `qa/`: isolated DOM regressions and a locked test dependency.
- `docs/service-store.md`: behavior, design decisions, verification and limits.
- `docs/schema/service_store_catalog_fields.sql`: record of the additive hosted catalog migration.

The browser includes only the existing Supabase publishable key for project `kihfrehwkbnlbizuftnz`. Keep secret/service-role keys out of source. Authorization is enforced by database role policies; hiding `/admin/` is not an access control.

## Verify

Install test tools with `npm ci --prefix qa --ignore-scripts`. Set `JSDOM_PATH` to the absolute `qa/node_modules/jsdom` directory, then run `node --test qa/*.test.cjs` and `node admin/experience.test.cjs`. Tests mock every network request and never create live leads or sign into a real account. The public site itself has no install/build step.

Preserve the repository's existing production gate: review the preview and QA, perform read-only security checks, and verify the deployed administration interface through a real owner session before production promotion. Keep this revision on the review branch until that session check is complete. The backup branch `backup-before-studio-pro` remains untouched.
