# InventoryQuick

Offline-first parts and supplies inventory for building superintendents,
maintenance teams, landlords, and property managers. iOS and Android from a
single Expo codebase, backed by Supabase (Postgres + RLS).

## Repository layout

- `apps/mobile` — Expo (React Native, TypeScript, Expo Router) app
- `packages/shared` — shared domain logic: Zod schemas, roles/permissions,
  transaction math, and the offline sync engine (pure TS, unit-tested)
- `supabase/migrations` — database schema, RLS policies, and the atomic
  `apply_inventory_transactions` RPC
- `supabase/tests` — pgTAP tests for tenant isolation and the ledger RPC
- `.agents/skills` — engineering workflow skills used by coding agents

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

- Node 20+, pnpm 9+
- Docker Desktop (for local Supabase)

## Getting started

```bash
pnpm install

# Start the local Supabase stack (Postgres, Auth, API)
pnpm db:start

# Copy the env template and paste the anon key printed by db:start
cp apps/mobile/.env.example apps/mobile/.env

# Run the app (Expo Dev Client / simulator)
pnpm --filter mobile start
```

Android emulators reach the host via `10.0.2.2`, so set
`EXPO_PUBLIC_SUPABASE_URL=http://10.0.2.2:54321` when running on Android.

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

The database tests and unit tests block CI. See `.github/workflows/ci.yml`.

## Documentation

The full product and implementation plan (schema, offline sync design,
monetization, roadmap) lives in the project plan document; architecture
decisions worth keeping should graduate into `docs/`.
