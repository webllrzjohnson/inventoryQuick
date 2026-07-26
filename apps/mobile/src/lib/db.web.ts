import initSqlJs, { type Database, type SqlValue } from "sql.js";

import {
  SCHEMA_SQL,
  SCHEMA_VERSION,
  type LocalDb,
  type SqlParams,
} from "./db-schema";

/**
 * Web local store: sql.js in pure memory.
 *
 * expo-sqlite's web OPFS backend throws NoModificationAllowedError under
 * Fast Refresh / multi-tab (known Expo issue). Web is only for smoke
 * testing — native keeps the real persistent SQLite file.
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
  const SQL = await initSqlJs({
    // Served from jsDelivr so Metro does not need to bundle the .wasm file.
    locateFile: (file) =>
      `https://cdn.jsdelivr.net/npm/sql.js@1.14.1/dist/${file}`,
  });
  const raw = new SQL.Database();
  raw.run(SCHEMA_SQL);
  raw.run(`PRAGMA user_version = ${SCHEMA_VERSION};`);
  return wrap(raw);
}

function toSqlValues(params?: SqlParams): SqlValue[] {
  if (!params) return [];
  return params.map((p) => {
    if (typeof p === "boolean") return p ? 1 : 0;
    return p;
  });
}

function wrap(raw: Database): LocalDb {
  return {
    async execAsync(source: string) {
      raw.exec(source);
    },

    async runAsync(source: string, params?: SqlParams) {
      raw.run(source, toSqlValues(params));
      return {
        changes: raw.getRowsModified(),
        lastInsertRowId: Number(
          raw.exec("select last_insert_rowid() as id")[0]?.values[0]?.[0] ?? 0,
        ),
      };
    },

    async getFirstAsync<T>(source: string, params?: SqlParams) {
      const stmt = raw.prepare(source);
      try {
        if (params && params.length > 0) stmt.bind(toSqlValues(params));
        if (!stmt.step()) return null;
        return stmt.getAsObject() as T;
      } finally {
        stmt.free();
      }
    },

    async getAllAsync<T>(source: string, params?: SqlParams) {
      const stmt = raw.prepare(source);
      const rows: T[] = [];
      try {
        if (params && params.length > 0) stmt.bind(toSqlValues(params));
        while (stmt.step()) {
          rows.push(stmt.getAsObject() as T);
        }
        return rows;
      } finally {
        stmt.free();
      }
    },

    async withTransactionAsync(task: () => Promise<void>) {
      raw.run("begin");
      try {
        await task();
        raw.run("commit");
      } catch (err) {
        raw.run("rollback");
        throw err;
      }
    },
  };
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
