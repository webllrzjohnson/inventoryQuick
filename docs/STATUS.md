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

### Phase 2 — Core inventory MVP (in progress)
- [x] Scan tab (camera on native + manual barcode)
- [x] More tab (account, sync, sign out, shortcuts)
- [x] Storage location hierarchy UI (building → nested locations)
- [x] Assign location on stock actions
- [x] Transfer + count adjustment flows
- [ ] Remaining txn types UI (damaged, disposed, returned, correction)
- [ ] Reorder list + local low-stock notifications
- [ ] CSV export
- [ ] Richer item fields (category UI, supplier, photos)
- [ ] Seeded demo account for review / local smoke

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

## Known caveats

- Item/building/location **create** requires connectivity; **transactions** queue offline.
- No Sign in with Apple / Google yet (needed before social login on iOS).
- Ads, subscriptions, Sentry, and PostHog are designed in the plan but not wired.
- Default git branch for this repo is `main` after first push.

## Verification snapshot

| Suite | Last known |
| --- | --- |
| Shared unit (`pnpm test`) | 20 passed |
| pgTAP (`pnpm db:test`) | 27 passed |
| Vertical-slice integration | 8 passed (needs `pnpm db:start`) |
| Mobile typecheck | clean |
