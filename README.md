# InventoryQuick

Offline-first parts and supplies inventory for building superintendents,
maintenance teams, landlords, and property managers. iOS and Android from a
single Expo codebase, backed by Supabase (Postgres + RLS).

**Status (2026-07-26):** Phase 0–2 essentially complete (photos/suppliers
deferred). See [docs/STATUS.md](docs/STATUS.md). Full product plan:
[docs/plan.md](docs/plan.md).

## Repository layout

- `apps/mobile` — Expo (React Native, TypeScript, Expo Router) app
- `packages/shared` — shared domain logic: Zod schemas, roles/permissions,
  transaction math, CSV/reorder helpers, and the offline sync engine
- `supabase/migrations` — database schema, RLS policies, and the atomic
  `apply_inventory_transactions` RPC
- `supabase/seed.sql` — local demo user + sample inventory (`pnpm db:reset`)
- `supabase/tests` — pgTAP tests for tenant isolation and the ledger RPC
- `docs/` — product plan and implementation status
- `.agents/skills` — engineering workflow skills used by coding agents

## What works today

- Email/password auth (register, verify, reset) and workspace creation
- Buildings, nested storage locations, inventory items (category + reorder qty)
- Stock actions: receive, use, return, transfer, adjust, damaged, disposed, correct
- Reorder list + optional local low-stock notifications (native)
- CSV export for inventory, reorder, and transactions
- Local SQLite cache + sync engine with pending/failed status UI
- Tabs: Dashboard, Inventory, Scan, Activity, More
- Web smoke path uses sql.js (native uses on-disk expo-sqlite)

### Local demo account

After `pnpm db:reset`, sign in with `demo@inventoryquick.local` /
`demo-password-1`.

## Architecture in one paragraph

Every stock change is an append-only ledger row with a client-generated UUID
(the idempotency key). The mobile app writes transactions to a local SQLite
outbox first, so recording stock works with zero connectivity; a sync engine
pushes the outbox to a single Postgres RPC that applies each transaction
atomically (row-locked balance update + ledger insert) and pulls server
changes back using per-table `updated_at` cursors. Balances are a cached
projection of the ledger; the server recomputes them authoritatively, and
tenant isolation is enforced with Row Level Security on every table.

## Prerequisites

- Node 20+, pnpm 9+ (repo pins `pnpm@11`)
- Docker Desktop (for local Supabase)

## Getting started

```bash
pnpm install

# Start the local Supabase stack (Postgres, Auth, API, Mailpit)
pnpm db:start

# Copy the env template and paste the anon key printed by db:start
cp apps/mobile/.env.example apps/mobile/.env

# Run the app
pnpm --filter mobile start
```

Then press `w` (web), `a` (Android), or `i` (iOS simulator on macOS).

### Connecting devices to local Supabase

| Target | `EXPO_PUBLIC_SUPABASE_URL` |
| --- | --- |
| Web / iOS simulator | `http://127.0.0.1:54321` |
| Android emulator | `http://10.0.2.2:54321`, **or** keep `127.0.0.1` and run `adb reverse tcp:54321 tcp:54321` |

Auth emails in local/dev land in Mailpit at `http://127.0.0.1:54324`.

## Tests

```bash
pnpm test                      # shared package unit tests (vitest)
pnpm typecheck                 # strict TS across the workspace
pnpm db:test                   # pgTAP: RLS isolation + ledger RPC

# Full vertical slice against the running local stack:
# register → workspace → building → item → receive/use → balance →
# low stock → offline outbox → sync → duplicates → two-device merge
pnpm --filter @inventory/shared test:integration
```

Device E2E lives in `apps/mobile/.maestro/vertical-slice.yaml` (requires a
dev build on an emulator plus the local stack).

CI runs typecheck, unit tests, and database tests. See `.github/workflows/ci.yml`.

## Documentation

| Doc | Purpose |
| --- | --- |
| [docs/STATUS.md](docs/STATUS.md) | What is shipped vs next |
| [docs/plan.md](docs/plan.md) | Full product & implementation plan |
| [apps/mobile/README.md](apps/mobile/README.md) | Mobile app runbook |

## License

Private / unpublished — rights reserved by the repository owner unless otherwise stated.
