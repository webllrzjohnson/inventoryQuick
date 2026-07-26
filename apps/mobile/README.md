# Mobile app (`apps/mobile`)

Expo SDK 57 + React Native + TypeScript + Expo Router client for InventoryQuick.

## Run

From the repo root (after `pnpm install` and `pnpm db:start`):

```bash
cp apps/mobile/.env.example apps/mobile/.env   # once; paste anon key from db:start
pnpm --filter mobile start
```

Useful scripts (from this package):

```bash
pnpm start          # Expo dev server
pnpm android        # open Android
pnpm ios            # open iOS simulator (macOS)
pnpm web            # web smoke build
pnpm typecheck      # tsc --noEmit
```

## Platform notes

- **Native (iOS/Android):** on-disk `expo-sqlite` (`src/lib/db.ts`)
- **Web:** `sql.js` (`src/lib/db.web.ts`) — Expo SQLite OPFS is unreliable in the browser
- **Scan tab:** camera barcode on native; manual entry always available (including web)

## App structure (high level)

```
src/app/                 # Expo Router screens (auth, tabs, item/building/location)
src/features/            # auth, workspace, inventory actions/repos
src/lib/                 # supabase, sqlite, sync, query client
src/components/          # shared UI kit
.maestro/                # device E2E sketches
```

## Env

See `.env.example`. Never commit `.env`.

For Android emulator networking to the host Supabase stack, use
`http://10.0.2.2:54321` or `adb reverse tcp:54321 tcp:54321`.

## Related docs

- [Root README](../../README.md)
- [Implementation status](../../docs/STATUS.md)
- [Product plan](../../docs/plan.md)
