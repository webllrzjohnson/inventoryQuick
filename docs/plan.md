> **Living status:** see [STATUS.md](./STATUS.md) for what is shipped.
> This document is the approved product and architecture plan (2026-07-25).
> Do not delete historical sections; update STATUS instead when implementation progresses.

# Building Inventory App — Product & Implementation Plan

## 1. Executive product summary

A cross-platform (iOS/Android) inventory app for building superintendents, maintenance teams, landlords, and property managers. Core loop: scan or search a part → see quantity and location → record use/receipt in two taps → balances, low-stock alerts, and audit history update automatically, even with zero connectivity in a basement. Multi-tenant workspaces with roles support solo supers through small management companies. Freemium: free single-building plan with ads; Pro removes ads and unlocks multi-building/reporting; Team adds seats, roles, and admin. Architecture is a modular monolith on Supabase designed so work orders, purchasing, and an AI assistant can be added later without rework.

## 2. Assumptions

- **Backend is Supabase** (Postgres + RLS + Auth + Storage + Edge Functions). Section 8 of the brief names Supabase RLS; it is the lowest-cost, fastest path that satisfies every backend requirement. Free tier covers MVP development; ~USD $25/mo at launch.
- Solo development or a very small team; budget-sensitive; Canadian launch first, international later.
- English-only at launch, but all strings externalized (i18n-ready).
- Inventory quantities are integers or simple decimals; no lot/serial tracking, no multi-currency (CAD assumed, currency code stored).
- Photos are optional and Pro-gated per the brief's freemium sketch.
- No web app in MVP; the schema and API must not preclude one.
- "Production-ready" means store-published, monitored, and monetized — not enterprise SSO/SOC2.

## 3. Questions / decisions to confirm eventually

1. Free-plan ads at launch, or launch ad-free and add ads later? (Recommendation: **launch without ads**, add in a later release — removes ATT/consent work from the critical path and improves early reviews. Plan below still includes the full ad architecture.)
2. Should the free plan include cloud sync (brief says yes)? Confirm — sync for free users has real infra cost but is the key retention hook. Recommendation: yes, with the 200-item cap.
3. Negative-stock policy default: block (recommended) vs allow-with-flag per workspace.
4. Team plan seat model: flat tier (e.g., up to 10 users) vs per-seat. Recommendation: flat tier initially — simpler with RevenueCat.
5. Do transfers between buildings require two-sided confirmation or single-action? Recommendation: single-action for MVP.
6. Apple sign-in is **mandatory** on iOS if Google sign-in is offered (App Store Guideline 4.8) — confirm both social logins ship together or neither in v1.
7. Unit-of-measure list: fixed enum vs workspace-editable. Recommendation: seeded defaults + workspace-custom.

## 4. Recommended system architecture

**Stack (confirming/improving the proposal):**

- **Mobile**: Expo (SDK latest stable) + React Native + strict TypeScript + Expo Router. Use **EAS Dev Builds** from day one (required anyway for AdMob, RevenueCat, and vision-camera-quality scanning; Expo Go is insufficient).
- **Backend**: Supabase — Postgres 15+, RLS for tenant isolation, Supabase Auth (email/password, Apple, Google), Storage for photos, **Edge Functions** for RevenueCat webhooks, CSV export generation, and any privileged logic. All inventory writes go through **Postgres functions (RPC)**, never direct table writes, so balance updates and validation are atomic and server-authoritative.
- **Local/offline**: **expo-sqlite** as the local store + a purpose-built **outbox/cache sync layer** (detailed in §10), with **TanStack Query** for online reads and cache orchestration. *Why not WatermelonDB*: its sync protocol still requires a fully custom server implementation, adds a heavy abstraction, and its Expo support requires config-plugin maintenance. Our domain (append-only transactions + read cache) fits a simpler, more debuggable outbox pattern.
- **Scanning**: `expo-camera` barcode scanning for MVP (EAN/UPC/Code128/QR). Revisit `react-native-vision-camera` only if scan performance in dim rooms proves inadequate.
- **State**: TanStack Query (server state) + Zustand (small client state: session, sync status, UI). No Redux.
- **Validation**: Zod schemas shared between client forms and Edge Functions.
- **Monetization**: RevenueCat (subscriptions) + `react-native-google-mobile-ads` (AdMob) + Google UMP for consent + ATT prompt on iOS. Entitlements validated **server-side** via RevenueCat webhook → `entitlements` table; RLS/limit checks read that table.
- **Analytics**: PostHog (privacy-conscious, EU/self-host options, generous free tier). Crash/error: **Sentry** (`sentry-expo`).
- **CI/CD**: GitHub Actions + EAS Build/Submit + EAS Update (OTA for JS-only fixes).

## 5. Architecture diagram

```mermaid
flowchart TB
    subgraph device [Mobile App - Expo React Native]
        UI[Screens - Expo Router]
        TQ[TanStack Query]
        SYNC[Sync Engine - outbox plus pull cursor]
        SQLITE[(expo-sqlite cache and outbox)]
        SCAN[Camera scanner]
        ADS[AdMob SDK plus UMP consent]
        RC[RevenueCat SDK]
        UI --> TQ --> SYNC --> SQLITE
        UI --> SCAN
        UI --> ADS
        UI --> RC
    end

    subgraph supabase [Supabase]
        AUTH[Auth - email, Apple, Google]
        PGRST[PostgREST plus RPC functions]
        PG[(Postgres with RLS)]
        STORE[Storage - item photos]
        EDGE[Edge Functions - webhooks, exports]
        PGRST --> PG
        EDGE --> PG
    end

    subgraph thirdparty [Third parties]
        RCS[RevenueCat backend]
        ADMOB[Google AdMob]
        PH[PostHog analytics]
        SENTRY[Sentry crash and errors]
    end

    SYNC -->|"push outbox / pull changes (HTTPS)"| PGRST
    UI --> AUTH
    UI --> STORE
    RC --> RCS
    RCS -->|entitlement webhook| EDGE
    ADS --> ADMOB
    UI --> PH
    UI --> SENTRY
```

## 6. Repository structure

Single repo, pnpm workspace (light monorepo — shared types justify it, nothing heavier):

```
inventoryQuick/
  apps/mobile/            # Expo app
    app/                  # Expo Router routes
    src/features/         # auth, workspace, buildings, inventory, transactions, scan, sync, billing, ads
    src/lib/              # supabase client, sqlite, query client, analytics
    src/components/       # shared UI kit (theme, buttons, lists)
  packages/shared/        # Zod schemas, TS types, constants, plan limits
  supabase/
    migrations/           # SQL migrations (supabase CLI)
    functions/            # Edge Functions (revenuecat-webhook, export-csv, delete-account)
    seed/                 # seed data (categories, units)
    tests/                # pgTAP / RLS tests
  .github/workflows/      # CI
  docs/                   # ADRs, this plan
```

## 7. Mobile navigation structure

- **Public stack**: Welcome → Sign in / Register → Verify email → Forgot password → Privacy & Terms → Create-or-join workspace (post-auth gate).
- **Main tabs (5)**: Dashboard, Inventory, **Scan (center, prominent)**, Transactions, More.
  - Reorder list and Buildings live under Dashboard cards and More (7 tabs is too many for gloved one-handed use).
- **Inventory stack**: List (search/filter) → Item details → Edit / Receive / Use / Transfer / Adjust → Item history → Photo.
- **Scan flow**: full-screen scanner → matched item action sheet (Use / Receive / View) → unmatched barcode → "Create item with this barcode".
- **More stack**: Workspace settings, Team members & roles, Buildings, Subscription, Ads & privacy choices, Export data, Account settings, Delete account.
- Global elements: offline/sync status pill in the header; large touch targets; light/dark themes via system preference with manual override.

## 8. Database schema

Conventions: all PKs `uuid` (client-generatable, UUIDv7 preferred); all tenant tables carry `org_id uuid not null`; timestamps `created_at`, `updated_at` (trigger-maintained, server clock); soft archive via `archived_at timestamptz null` (no hard deletes except account erasure); every tenant table indexed on `(org_id, updated_at)` for sync pulls.

- **profiles** — app-level user data. PK `id` = `auth.users.id` FK. Cols: display_name, avatar_url, locale, notification defaults. RLS: self read/write; org co-members read display fields via view.
- **organizations** — the tenant/workspace. PK id. Cols: name, plan (free/pro/team), settings jsonb (allow_negative_stock, currency), created_by. RLS: members read; owner/admin update.
- **organization_members** — membership + role. PK id; FKs org_id, user_id. Cols: role enum (owner/admin/staff/readonly), invited_by, status. Unique (org_id, user_id). Indexes: user_id. RLS: members read own org's rows; owner/admin manage. This table is the root of tenant isolation — a `is_org_member(org_id)` SQL helper (security definer) is reused by every other policy.
- **subscriptions** — raw RevenueCat state per org. PK id; FK org_id. Cols: rc_app_user_id, product_id, store, status, period_end, raw payload jsonb. Written only by webhook Edge Function (service role). RLS: members read.
- **entitlements** — derived capabilities per org (source of truth for gating). PK id; FK org_id. Cols: key (no_ads, max_buildings, max_items, max_users, advanced_export...), value jsonb, expires_at. Written by webhook function only. RLS: members read.
- **buildings** — PK id; FK org_id. Cols: name, address, code, unit_count, notes, archived_at. Unique (org_id, code) where code not null. RLS: org members read; staff+ write.
- **building_members** — per-building assignment. PK id; FKs org_id, building_id, user_id. Unique (building_id, user_id). Used for building-scoped visibility on Team plan; on Free/Pro everyone sees all buildings.
- **storage_locations** — hierarchy via `parent_id` self-FK (adjacency list; depth ≤ 4: room→shelf→bin). PK id; FKs org_id, building_id, parent_id. Cols: name, kind (room/cabinet/shelf/bin/vehicle), path_cache text, archived_at. Index (building_id, parent_id). RLS: org members.
- **categories** — seeded defaults + custom. PK id; FK org_id nullable (null = global seed). Cols: name, icon, sort. Unique (org_id, name). RLS: read global+own org; write own org.
- **inventory_items** — PK id; FKs org_id, category_id, default_location_id, preferred_building_id, supplier_id. Cols: name, description, barcode, internal_qr (unique per org, generated), manufacturer, model_number, supplier_item_number, unit_of_measure, unit_cost numeric(12,2), min_stock, reorder_qty, notes, photo_path, archived_at, created_by. Indexes: (org_id, name), (org_id, barcode), (org_id, category_id); trigram index on name for fuzzy search. Unique (org_id, internal_qr). RLS: org members read; staff+ write.
- **inventory_balances** — cached per item **per location**. PK id; FKs org_id, item_id, location_id, building_id. Cols: quantity. Unique (item_id, location_id). Updated **only** inside the `apply_inventory_transaction` Postgres function. RLS: org members read; **no direct client writes** (no insert/update policy).
- **inventory_transactions** — append-only ledger; **client generates the PK uuid = idempotency key**. FKs org_id, item_id, building_id, location_id, dest_location_id, dest_building_id, performed_by. Cols: type enum (initial/received/used/returned/transfer/damaged/disposed/count_adjustment/correction), quantity_delta, resulting_balance (server-computed), unit_number, work_order_ref, notes, occurred_at (client), recorded_at (server), client_device_id. Indexes: (org_id, item_id, recorded_at), (org_id, recorded_at). **Insert-only** — no update/delete policies; corrections are new rows. RLS: org members read; staff+ insert via RPC only.
- **suppliers** — PK id; FK org_id. Cols: name, contact, phone, email, website, notes, archived_at. Unique (org_id, name).
- **item_suppliers** — many-to-many with per-supplier cost/SKU (future purchasing module). PK id; unique (item_id, supplier_id).
- **item_photos** — PK id; FKs org_id, item_id. Cols: storage_path, width, height, created_by. Storage bucket path prefix = org_id; Storage RLS mirrors org membership. (MVP: one photo per item via inventory_items.photo_path; this table lands with Pro photo attachments.)
- **notification_preferences** — PK id; FKs user_id, org_id. Cols: low_stock_push, low_stock_email, quiet_hours. RLS: self only.
- **saved_filters** — PK id; FKs user_id, org_id. Cols: name, filter jsonb. RLS: self only.
- **audit_logs** — non-inventory admin events (role changes, exports, deletions, settings changes). PK id; FK org_id, actor_id. Cols: action, target_table, target_id, metadata jsonb, ip (Edge-function-written events only). Insert via triggers/functions; RLS: admin+ read, nobody updates/deletes.
- **sync_operations** — *client-side SQLite table, not Postgres*: outbox rows (op id, payload, status pending/synced/failed, attempt count, last error). Server side needs no equivalent — idempotency lives on transaction PKs.
- **app_settings** — global key/value (min supported app version, feature flags). RLS: authenticated read; service-role write.

**Balance strategy decision — option 2 (cached balance, atomically maintained), with the ledger as source of truth.**
- Option 1 (compute from history) makes every list view an aggregate query — too slow for a 200–5,000-item list on mobile and hard to cache offline.
- Option 3 (external counter service/CRDT) is speculative complexity.
- Chosen: `apply_inventory_transaction(...)` Postgres function inserts the ledger row and upserts `inventory_balances` **in one DB transaction**, with row-level locking (`select ... for update`) preventing races, negative-stock enforcement, and `on conflict (id) do nothing` on the ledger PK for idempotency. A nightly (later: on-demand) reconciliation job re-derives balances from the ledger and alerts on drift. This gives fast reads, a perfect audit trail, and safe concurrency.

## 9. Row Level Security strategy

- Every tenant table: `org_id` column + policy `using (is_org_member(org_id))` for select; write policies additionally check `has_org_role(org_id, 'staff')` (role hierarchy: owner > admin > staff > readonly).
- `is_org_member` / `has_org_role`: `security definer` SQL functions querying `organization_members`, marked `stable`, so policies stay fast and avoid recursive RLS on the members table itself.
- `organization_members` gets carefully separated policies (members read; owner/admin insert/update/delete; a user may delete their own row = leave workspace; last-owner protection via trigger).
- Mutations to inventory go through RPCs (`security definer`, but **re-validating org membership and role explicitly inside the function**) — clients get no direct insert on `inventory_transactions` or any write on `inventory_balances`.
- Storage: bucket `item-photos`, object path `org_id/item_id/...`; storage policies parse the first path segment and check membership.
- Service-role key exists only in Edge Functions/CI secrets — never in the app bundle. The mobile app ships only the anon key.
- RLS tests (pgTAP or supabase-test-helpers) assert cross-tenant reads/writes fail for every table — these tests **block deployment**.

## 10. Offline synchronization design

**Model: read-cache + append-only outbox.** This is the crucial simplification — inventory *transactions* are deltas, and deltas commute, so most "conflicts" merge naturally.

- **Local store**: SQLite mirrors of items, balances, locations, buildings, categories (per active org), plus an `outbox` table.
- **Writes offline**: recording a transaction inserts the ledger row locally with a client-generated UUID, optimistically updates the local balance, and queues the outbox row. UI marks it "pending".
- **Push**: on connectivity (NetInfo listener + foreground + manual pull-to-sync), batch outbox rows to RPC `apply_inventory_transactions(jsonb[])`. Server applies each idempotently (PK conflict = already applied = success), returns per-row status. Retries use exponential backoff; the batch is safe to resend at any time.
- **Pull**: per-table incremental sync using server `updated_at > last_cursor` (cursors stored locally per table per org). Archived rows sync normally (archive = tombstone). After a push, pull runs to fetch server-authoritative `resulting_balance` values, replacing optimistic ones.
- **Status UI**: header pill (green synced / amber N pending / red failed); transaction rows badge pending/failed; a sync details screen lists failures with reasons and a retry/edit path.
- **Duplicate prevention**: client UUID as PK (idempotency key) + submit-button debounce + confirmation step on quantity entry.
- **Two users offline on the same item**: User A uses 3, User B uses 4, starting balance 10. Both sync whenever; server applies both deltas under row lock → balance 3, ledger shows both rows with correct `resulting_balance` in server apply order. No conflict, no data loss. If the combined deltas would go negative and the workspace blocks negatives, the *later-applied* transaction is rejected with `insufficient_stock`; it lands in the client's "failed" list, where the user can convert it to a stock-count adjustment or correct the quantity. (Rationale: silently clamping falsifies the audit trail; rejecting-with-guided-fix keeps humans in control.)
- **Item field edits offline** (name, min_stock, etc.): last-write-wins at row level by server receipt time, audit-logged. Rare in practice and low-stakes; per-field merge is deferred (documented as a known limitation).
- **Post-sync validation**: reconciliation job compares ledger sums to cached balances; drift raises a Sentry alert.

## 11. Authentication & authorization design

- Supabase Auth: email/password + email verification (blocking before workspace access), password reset deep links, **Sign in with Apple and Google together** (Guideline 4.8), session tokens in `expo-secure-store` (never AsyncStorage), auto-refresh.
- Post-signup flow: verify email → create-or-join workspace (join via invite code/link) → seed default categories.
- Authorization: role from `organization_members` drives both RLS (server truth) and UI gating (client convenience). Permission checks are centralized in one shared `can(role, action)` helper in `packages/shared` so new roles slot in later.
- Account deletion: in-app flow (Apple requirement 5.1.1(v)) → Edge Function deletes auth user, anonymizes `performed_by` in ledgers (retain audit integrity), removes personal data, cancels org if last owner (with warning), emails confirmation.
- Rate limiting: Supabase Auth built-ins + per-user rate limit checks inside sensitive RPCs (export, invite).

## 12. Advertising architecture

- `react-native-google-mobile-ads`, initialized **lazily and only when** entitlement `no_ads` is absent — the SDK is never initialized for paying users.
- Placements: adaptive banner on Dashboard (bottom, non-overlapping) and Reports/Export screen only. **No ads** on scan, transaction entry, sync, auth, or dialogs. No interstitials, no rewarded ads in MVP.
- Consent: Google UMP flow at first ad exposure (not first launch); iOS ATT prompt only if serving personalized ads — otherwise configure non-personalized ads and skip ATT. Canadian users: PIPEDA-aligned consent copy; EEA: UMP handles GDPR.
- `tagForChildDirectedTreatment=false`, `maxAdContentRating=G`, app marked not-child-directed in AdMob and both store listings.
- Purchase → RevenueCat listener fires → local entitlement cache updates → ad components unmount **immediately** (no restart needed).
- Ads & Privacy screen: re-open consent form, links to policies, "remove ads" upsell.

## 13. Subscription & entitlement architecture

- RevenueCat SDK with **org-scoped app user ID** (`org:<uuid>`) so a Team subscription benefits the whole workspace regardless of who purchased.
- Products: `pro_monthly`, `pro_annual`, `team_monthly`, `team_annual` (App Store + Play, managed in RevenueCat offerings for pricing tests).
- Server truth: RevenueCat webhook → Edge Function (verifies webhook auth header) → upserts `subscriptions` + recomputes `entitlements`. Client reads entitlements from Supabase (synced offline) and from the RC SDK for instant post-purchase UX; **limit enforcement happens server-side** (RPCs check entitlements before creating buildings/items/members over the cap).
- Plan limits (initial): Free = 1 building, 1 user, 200 active items, ads. Pro = 1 user, unlimited buildings, 5,000 items, no ads, photos, QR labels, advanced exports. Team = Pro + up to 10 users, roles, building assignments, activity history. Pricing hypothesis: Pro CAD $7.99/mo or $79/yr; Team CAD $24.99/mo or $249/yr. Validate with RevenueCat paywall experiments before locking in; grandfather early users.
- Downgrade behavior: data is never deleted — over-limit resources become read-only (e.g., extra buildings lock, items over 200 stay visible but new creates are blocked).

## 14. MVP feature list

Auth (email/password + Apple + Google, verification, reset, deletion); workspace create/join with 4 roles; buildings CRUD + archive; storage-location hierarchy; inventory items (all listed fields, 1 photo, seeded categories); transactional stock changes (all 10 types) with audit ledger and negative-stock guard; barcode/QR scan → item actions; internal QR assignment (label *printing* deferred); search + filters incl. low-stock; low-stock dashboard + reorder list + local notifications; dashboard stats; CSV export (inventory, transactions, low-stock); offline-first cache + outbox sync with status UI; freemium gating + RevenueCat purchases; ads on free plan (or ad-ready, per open question 1); light/dark themes; PostHog + Sentry; privacy policy & ToS screens.

## 15. Explicitly excluded from MVP

Work orders; preventive maintenance; inspections; unit turnover; purchase requests/orders; supplier price comparison; tool checkout; warranty tracking; document storage; AI assistant (no strong MVP justification — the ledger schema is AI-ready later); web dashboard; QR label PDF generation; email notifications; approval workflows; per-field offline merge; multi-currency; localization beyond en; tablet-optimized layouts.

## 16. Phase-by-phase roadmap (with complexity, §25)

- **Phase 0 — Foundations** (complexity: low-medium, ~1 wk): repo scaffold, pnpm workspace, Expo app + EAS dev builds, Supabase project + CLI + first migration, CI (lint, typecheck, unit, RLS tests), Sentry, envs (local/staging/prod), theme + UI kit skeleton.
- **Phase 1 — Vertical slice** (medium-high, ~2-3 wks): the ten-point slice in §28. Proves auth, tenancy, ledger, balances, offline outbox end-to-end. Highest-risk phase; everything after is additive.
- **Phase 2 — Full inventory MVP** (medium, ~3 wks): remaining transaction types, location hierarchy, scanning, search/filters, categories, suppliers, item photos, dashboard, reorder list, CSV export, local notifications.
- **Phase 3 — Offline hardening** (high, ~2 wks): pull-cursor sync for all tables, failure/retry UX, reconciliation job, conflict test suite, poor-network and multi-device testing.
- **Phase 4 — Monetization** (medium, ~2 wks): RevenueCat integration + webhook, entitlements, plan-limit enforcement, paywall, ads + consent (if launching with ads), downgrade behavior.
- **Phase 5 — Teams** (medium, ~1-2 wks): invites, roles UI, building assignments, activity history, last-owner protections.
- **Phase 6 — Launch** (medium, ~2 wks): accessibility pass, store assets, privacy labels/data-safety forms, TestFlight + Play internal testing, beta feedback, review submissions, monitoring dashboards, backup/restore drill.

## 17. Testing strategy

- **Unit** (Vitest/Jest): shared Zod schemas, permission helper, plan limits, sync engine reducers, balance math. *Blocks deploy.*
- **Component** (RN Testing Library): forms, scanner action sheet, sync status UI. *Blocks deploy.*
- **Database/RLS** (pgTAP + supabase test helpers in CI against ephemeral db): cross-tenant isolation per table, RPC role checks, idempotency, negative-stock rejection, balance atomicity under concurrent apply. *Blocks deploy.*
- **Integration**: sync engine against local Supabase — offline queue → push → pull → reconcile; duplicate resend; two-client conflict scenarios. *Blocks deploy.*
- **E2E** (Maestro on EAS): critical flows — register→workspace→item→receive→use→low-stock; offline airplane-mode flow. *Blocks release builds.*
- **Manual matrix**: low-end Android (e.g., 3GB RAM device), iPhone SE, dim-light scanning, throttled network (Charles/Network Link Conditioner), subscription sandbox (StoreKit sandbox + Play license testers), ad test units, VoiceOver/TalkBack pass. *Release checklist, not CI.*

## 18. Security & privacy checklist

RLS on every tenant table with tests; RPC-only inventory writes; anon key only in app; secrets in EAS/GitHub secrets; sessions in SecureStore; input validation (Zod client + constraints/checks in Postgres); barcode payloads treated as inert strings (length-capped, never executed/linked/auto-navigated); photo uploads restricted by MIME/size, bucket-scoped policies; rate limits on invites/exports/auth; audit logs for admin actions; in-app account deletion with data erasure + ledger anonymization; CSV export = data portability; privacy policy + ToS (PIPEDA: consent, purpose limitation, openness; GDPR-ready: lawful basis, DSAR path via export+delete); no tenant PII fields anywhere — notes fields carry inline hint "Don't record tenant personal details"; analytics events carry IDs only, never notes/unit numbers/names; dependency audit in CI.

## 19. App Store / Google Play compliance checklist

- Apple: Sign in with Apple (4.8, since Google login present); in-app account deletion (5.1.1); ATT only if personalized ads; privacy nutrition labels (identifiers, usage data if ads); IAP only via StoreKit (RevenueCat compliant); camera usage description strings; export compliance (standard HTTPS = exempt).
- Google: Data Safety form; UMP consent for EEA/UK; Families policy n/a (mark not child-directed); Play Billing via RevenueCat; background/foreground network usage disclosure n/a; target API level current.
- Both: subscription management links, restore purchases button, terms/privacy URLs in listings, demo account for review teams (seeded staging workspace), content rating questionnaires.

## 20. Analytics plan

PostHog (EU cloud host for privacy posture), anonymous device ID pre-auth, user ID post-auth, org ID as group. Events (properties limited to IDs, counts, categories — never notes/unit numbers/names/descriptions): `registration_completed`, `workspace_created`, `building_created`, `item_created`, `barcode_scanned` (hit/miss), `stock_received`, `stock_used`, `low_stock_viewed`, `export_completed`, `sync_completed` (pending count, duration), `sync_failed` (reason code), `paywall_viewed`, `subscription_started/cancelled`, `ad_impression/ad_clicked` (screen only). Funnels: activation (register→first transaction), conversion (paywall→purchase). Respect a user-facing analytics opt-out toggle.

## 21. Deployment strategy

Three environments = three Supabase projects (local via CLI, staging, prod) + three EAS build profiles/app variants (bundle IDs suffixed `.dev`/`.staging`). Migrations via `supabase db push` gated by CI (migrations run against a shadow db in CI first). Seed scripts for categories/units + staging demo data. GitHub Actions: PR = lint/typecheck/unit/RLS/integration; main = staging deploy + EAS staging build; tagged release = prod migration + EAS prod build + store submit. EAS Update for JS-only hotfixes (policy: never OTA a change involving native modules, billing logic, or permission prompts; store versions track native changes). Sentry release tagging + sourcemaps. Backups: Supabase PITR (Pro tier at launch) + weekly logical dump to external storage; quarterly restore drill documented.

## 22-24. Risks and mitigations

**Technical**
- Offline sync correctness (highest risk) → append-only delta design, idempotent RPCs, conflict integration tests, reconciliation job, Phase 3 dedicated to hardening.
- RLS misconfiguration leaking tenant data → deny-by-default, per-table RLS tests blocking CI, RPC-only writes, periodic security review with the security-review agent.
- Scanning reliability in dim rooms → torch toggle in scanner, manual barcode entry fallback, evaluate vision-camera if expo-camera underperforms.
- Native module churn (AdMob/RevenueCat/Expo SDK upgrades) → EAS dev builds from day one, pinned versions, upgrade only between phases.
- Balance drift under concurrency → single RPC path with row locks + nightly reconciliation + Sentry alert on drift.

**Business**
- Low willingness to pay in a blue-collar niche → free plan genuinely useful; convert on multi-building and no-ads; pricing experiments via RevenueCat; annual discount.
- Ad revenue negligible + UX damage → treat ads as secondary; open question 1 recommends launching ad-free.
- Churn from onboarding friction → CSV import of items considered early (fast follow), demo/sample data on first run, activation funnel monitored in PostHog.
- App review rejections delaying launch → compliance checklist (§19) executed in Phase 6 with buffer; TestFlight/internal track first.
- Solo-dev bus factor / scope creep → phased roadmap, "excluded from MVP" list enforced, ADRs for decisions.

## 26. Definition of done for the MVP

All Phase 0–4 features shipped and E2E-tested on physical iOS + Android devices; RLS test suite green with 100% tenant-table coverage; offline flow (airplane mode → 10 transactions → sync) passes with zero loss or duplication; balances reconcile exactly against the ledger; subscription purchase/restore/cancel verified in both sandboxes; ads render on free and vanish instantly post-purchase (if shipping ads); account deletion erases personal data verifiably; crash-free rate >99.5% in beta; accessibility pass (labels, contrast, touch targets ≥44pt); privacy policy/ToS live; both store listings approved.

## 27. First 20 development tasks (dependency order)

1. Init pnpm workspace, Expo app (strict TS, Expo Router), lint/format config.
2. Supabase project + CLI wiring; local dev stack; env management for 3 environments.
3. CI pipeline: typecheck, lint, unit test job, Supabase migration check.
4. Migration 001: profiles, organizations, organization_members + role enum + `is_org_member`/`has_org_role` helpers + RLS.
5. RLS test harness (pgTAP) + first isolation tests for the tables in task 4.
6. Auth screens (register, sign-in, verify, reset) + SecureStore session + auth gate routing.
7. Create-or-join workspace flow + default category seeding.
8. Migration 002: buildings, storage_locations, categories + RLS + tests.
9. Buildings CRUD screens + archive.
10. Migration 003: inventory_items, inventory_balances, inventory_transactions + enums + indexes + RLS (read-only where applicable) + tests.
11. `apply_inventory_transaction(s)` Postgres function: idempotency, row-lock balance upsert, negative-stock guard, role check + concurrency/idempotency tests.
12. Item create/edit/list screens (name, category, min stock, unit, cost, location).
13. Receive-stock and use-stock flows calling the RPC online; item detail with balance + history.
14. Low-stock derivation (balance ≤ min) + dashboard card + reorder list.
15. SQLite layer: schema mirror, outbox table, storage adapters.
16. Sync engine v1: outbox push with retry/backoff, pull cursors for items/balances/transactions, NetInfo triggers.
17. Sync status UI: header pill, pending/failed badges, failure detail + retry screen.
18. Offline integration tests: queue→push→pull, duplicate resend, two-client conflict, negative-stock rejection path.
19. Sentry + PostHog integration with the event schema from §20.
20. EAS dev/staging build profiles + Maestro E2E covering the vertical slice.

## 28. Recommended first vertical slice

**"One super, one building, one part"** — tasks 1–18 above, minimal UI polish: register/verify → create workspace → create building → create item (name, min stock) → receive 10 → use 4 → balance shows 6 → use 4 more with airplane mode on → transaction queues with "pending" badge, local balance 2, low-stock indicator lights up (min 3) → reconnect → auto-sync → server balance 2, badge clears. This exercises every architectural risk (auth, tenancy, RLS, ledger atomicity, offline outbox, idempotent sync) in the smallest possible surface. Everything else in the MVP builds on these rails.

## Agent skills to install (from addyosmani/agent-skills)

Install via `npx skills add addyosmani/agent-skills --skill <name>` into Cursor skills. **Install (7):** `planning-and-task-breakdown`, `incremental-implementation`, `test-driven-development`, `api-and-interface-design`, `frontend-ui-engineering`, `security-and-hardening`, `git-workflow-and-versioning`. **Skip to avoid noise/conflicts:** `interview-me`/`idea-refine`/`spec-driven-development` (planning is done — this document is the spec), `browser-testing-with-devtools` + `performance-optimization` (web-centric; this is a native mobile app), `code-review-and-quality` + the security persona (overlap with Cursor's built-in Bugbot and security-review subagents), `doubt-driven-development`/`context-engineering`/`source-driven-development`/`using-agent-skills` (meta/process overhead), `deprecation-and-migration` (greenfield), `ci-cd-and-automation`/`observability-and-instrumentation`/`shipping-and-launch`/`documentation-and-adrs` (defer; can add at Phases 4–6 if useful).