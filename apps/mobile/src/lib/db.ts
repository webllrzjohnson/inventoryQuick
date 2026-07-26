import * as SQLite from "expo-sqlite";

import { SCHEMA_SQL, SCHEMA_VERSION, type LocalDb } from "./db-schema";

/**
 * Local offline store (native): expo-sqlite on-disk file.
 * Web uses db.web.ts (sql.js in memory) — Metro resolves that automatically.
 */
let dbPromise: Promise<LocalDb> | null = null;

export function getDb(): Promise<LocalDb> {
  if (!dbPromise) {
    dbPromise = open().catch((err) => {
      dbPromise = null;
      throw err;
    });
  }
  return dbPromise;
}

async function open(): Promise<LocalDb> {
  const db = await SQLite.openDatabaseAsync("inventory.db");
  await db.execAsync("PRAGMA journal_mode = WAL;");
  const row = await db.getFirstAsync<{ user_version: number }>(
    "PRAGMA user_version;",
  );
  const current = row?.user_version ?? 0;
  if (current < SCHEMA_VERSION) {
    await db.execAsync(SCHEMA_SQL);
    await db.execAsync(`PRAGMA user_version = ${SCHEMA_VERSION};`);
  }
  return db as unknown as LocalDb;
}

export async function kvGet(key: string): Promise<string | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ value: string }>(
    "select value from kv where key = ?",
    [key],
  );
  return row?.value ?? null;
}

export async function kvSet(key: string, value: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    "insert into kv (key, value) values (?, ?) on conflict (key) do update set value = excluded.value",
    [key, value],
  );
}

export async function kvDelete(key: string): Promise<void> {
  const db = await getDb();
  await db.runAsync("delete from kv where key = ?", [key]);
}

/** Wipe all local data (sign-out or workspace switch). */
export async function clearLocalData(): Promise<void> {
  const db = await getDb();
  await db.execAsync(`
    delete from outbox;
    delete from cursors;
    delete from kv;
    delete from buildings;
    delete from storage_locations;
    delete from categories;
    delete from inventory_items;
    delete from inventory_balances;
    delete from inventory_transactions;
  `);
}
