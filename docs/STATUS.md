# Implementation status

Last updated: **2026-07-26**

Living checklist against [plan.md](./plan.md). Prefer updating this file when a
slice ships; keep the plan as the durable product/architecture source of truth.

## Shipped

### Phase 0 — Scaffold
- [x] pnpm workspace (`apps/mobile`, `packages/shared`, `supabase/`)
- [x] Expo SDK 57 app, strict TypeScript, Expo Router
- [x] Local Supabase CLI wiring + env templates
- [x] GitHub Actions CI (typecheck, unit, pgTAP)

### Phase 1 — Vertical slice
- [x] Auth: register, sign-in, verify, password reset
- [x] Workspace create + membership / roles helpers
- [x] Buildings CRUD (create + local list)
- [x] Inventory items + balances + transaction ledger
- [x] `apply_inventory_transactions` RPC (idempotent, row-locked)
- [x] Receive / use stock flows
- [x] Low-stock derivation on dashboard
- [x] SQLite cache + outbox sync engine + SyncPill UI
- [x] Unit tests, RLS/pgTAP tests, vertical-slice integration test
- [x] Maestro sketch for device E2E

### Phase 2 — Core inventory MVP
- [x] Scan tab (camera on native + manual barcode)
- [x] More tab (account, sync, sign out, shortcuts)
- [x] Storage location hierarchy UI (building → nested locations)
- [x] Assign location on stock actions
- [x] Transfer + count adjustment flows
- [x] Remaining txn types UI (returned, damaged, disposed, correction)
- [x] Reorder list + suggested order qty (`reorder_qty` or shortage to min)
- [x] Local low-stock notifications (`expo-notifications`, native only)
- [x] CSV export (inventory, reorder, transactions) from More
- [x] Category picker + reorder qty on new item
- [x] Seeded demo account (`supabase/seed.sql`, after `pnpm db:reset`)
- [ ] Item photos (needs Supabase Storage + upload UI — deferred)
- [ ] Supplier entity (not in schema yet — deferred)

## Not started (planned)

| Phase | Focus |
| --- | --- |
| **3** | Offline hardening — conflict UX, retry screens, multi-device stress, reconciliation |
| **4** | Monetization — RevenueCat, plan-limit enforcement UX, ads (optional later) |
| **5** | Teams — invites, roles UI, building assignments |
| **6** | Launch — accessibility pass, store assets, privacy labels, TestFlight / Play |

## Explicitly out of MVP (still true)

Work orders, purchasing, AI assistant, lot/serial tracking, enterprise SSO,
full web product (web remains a smoke/dev surface only).

## Local demo login

After `pnpm db:reset`:

| Field | Value |
| --- | --- |
| Email | `demo@inventoryquick.local` |
| Password | `demo-password-1` |

Seed includes workspace **Demo Properties**, building **Maple Towers**, and two
sample items (LED bulb is intentionally low stock).

## Known caveats

- Item/building/location **create** requires connectivity; **transactions** queue offline.
- No Sign in with Apple / Google yet (needed before social login on iOS).
- Ads, subscriptions, Sentry, and PostHog are designed in the plan but not wired.
- Low-stock notifications need OS permission and a native build / Expo Go (no-op on web).
- Default git branch for this repo is `main`.

## Verification snapshot

| Suite | Last known |
| --- | --- |
| Shared unit (`pnpm test`) | 26 passed |
| pgTAP (`pnpm db:test`) | 27 passed |
| Vertical-slice integration | 8 passed (needs `pnpm db:start`) |
| Mobile typecheck | clean |
| `pnpm db:reset` + seed | succeeds |
