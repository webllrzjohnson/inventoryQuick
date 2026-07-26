import type {
  OutboxRow,
  OutboxStatus,
  SyncedTable,
  SyncStorage,
  TransactionInput,
} from "@inventory/shared";

import { getDb } from "../db";

type RowObject = Record<string, unknown>;

function str(row: RowObject, key: string): string {
  return String(row[key] ?? "");
}
function strOrNull(row: RowObject, key: string): string | null {
  const v = row[key];
  return v === null || v === undefined ? null : String(v);
}
function num(row: RowObject, key: string, fallback = 0): number {
  const v = row[key];
  return typeof v === "number" ? v : v == null ? fallback : Number(v);
}

/** SyncStorage backed by the on-device SQLite database. */
export class SqliteSyncStorage implements SyncStorage {
  async getOutbox(statuses: OutboxStatus[], limit: number): Promise<OutboxRow[]> {
    const db = await getDb();
    const placeholders = statuses.map(() => "?").join(", ");
    const rows = await db.getAllAsync<{
      id: string;
      payload: string;
      status: OutboxStatus;
      attempts: number;
      last_error: string | null;
      created_at: string;
    }>(
      `select * from outbox where status in (${placeholders}) order by created_at asc limit ?`,
      [...statuses, limit],
    );
    return rows.map((row) => ({
      id: row.id,
      payload: JSON.parse(row.payload) as TransactionInput,
      status: row.status,
      attempts: row.attempts,
      last_error: row.last_error,
      created_at: row.created_at,
    }));
  }

  async setOutboxStatus(
    ids: string[],
    status: OutboxStatus,
    error?: string | null,
  ): Promise<void> {
    if (ids.length === 0) return;
    const db = await getDb();
    const placeholders = ids.map(() => "?").join(", ");
    if (error === undefined) {
      await db.runAsync(
        `update outbox set status = ? where id in (${placeholders})`,
        [status, ...ids],
      );
    } else {
      await db.runAsync(
        `update outbox set status = ?, last_error = ? where id in (${placeholders})`,
        [status, error, ...ids],
      );
    }
  }

  async incrementOutboxAttempts(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    const db = await getDb();
    const placeholders = ids.map(() => "?").join(", ");
    await db.runAsync(
      `update outbox set attempts = attempts + 1 where id in (${placeholders})`,
      ids,
    );
  }

  async getCursor(table: SyncedTable): Promise<string | null> {
    const db = await getDb();
    const row = await db.getFirstAsync<{ cursor: string }>(
      "select cursor from cursors where table_name = ?",
      [table],
    );
    return row?.cursor ?? null;
  }

  async setCursor(table: SyncedTable, cursor: string): Promise<void> {
    const db = await getDb();
    await db.runAsync(
      "insert into cursors (table_name, cursor) values (?, ?) on conflict (table_name) do update set cursor = excluded.cursor",
      [table, cursor],
    );
  }

  async upsertRows(table: SyncedTable, rows: RowObject[]): Promise<void> {
    if (rows.length === 0) return;
    const db = await getDb();
    await db.withTransactionAsync(async () => {
      for (const row of rows) {
        await upsertRow(db, table, row);
      }
    });
  }
}

async function upsertRow(
  db: Awaited<ReturnType<typeof getDb>>,
  table: SyncedTable,
  row: RowObject,
): Promise<void> {
  const data = JSON.stringify(row);
  switch (table) {
    case "buildings":
      await db.runAsync(
        `insert or replace into buildings (id, org_id, name, code, archived_at, updated_at, data)
         values (?, ?, ?, ?, ?, ?, ?)`,
        [
          str(row, "id"), str(row, "org_id"), str(row, "name"),
          strOrNull(row, "code"), strOrNull(row, "archived_at"),
          str(row, "updated_at"), data,
        ],
      );
      break;
    case "storage_locations":
      await db.runAsync(
        `insert or replace into storage_locations (id, org_id, building_id, parent_id, name, archived_at, updated_at, data)
         values (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          str(row, "id"), str(row, "org_id"), str(row, "building_id"),
          strOrNull(row, "parent_id"), str(row, "name"),
          strOrNull(row, "archived_at"), str(row, "updated_at"), data,
        ],
      );
      break;
    case "categories":
      await db.runAsync(
        `insert or replace into categories (id, org_id, name, updated_at, data)
         values (?, ?, ?, ?, ?)`,
        [
          str(row, "id"), strOrNull(row, "org_id"), str(row, "name"),
          str(row, "updated_at"), data,
        ],
      );
      break;
    case "inventory_items":
      await db.runAsync(
        `insert or replace into inventory_items (id, org_id, name, barcode, min_stock, unit_of_measure, archived_at, updated_at, data)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          str(row, "id"), str(row, "org_id"), str(row, "name"),
          strOrNull(row, "barcode"), num(row, "min_stock"),
          str(row, "unit_of_measure") || "each",
          strOrNull(row, "archived_at"), str(row, "updated_at"), data,
        ],
      );
      break;
    case "inventory_balances":
      await db.runAsync(
        `insert or replace into inventory_balances (id, org_id, item_id, location_id, quantity, updated_at, data)
         values (?, ?, ?, ?, ?, ?, ?)`,
        [
          str(row, "id"), str(row, "org_id"), str(row, "item_id"),
          strOrNull(row, "location_id"), num(row, "quantity"),
          str(row, "updated_at"), data,
        ],
      );
      break;
    case "inventory_transactions":
      // Server rows are authoritative: they replace the optimistic
      // pending copy written when the transaction was recorded offline.
      await db.runAsync(
        `insert or replace into inventory_transactions
           (id, org_id, item_id, type, quantity_delta, resulting_balance,
            occurred_at, recorded_at, pending, updated_at, data)
         values (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
        [
          str(row, "id"), str(row, "org_id"), str(row, "item_id"),
          str(row, "type"), num(row, "quantity_delta"),
          num(row, "resulting_balance"), str(row, "occurred_at"),
          strOrNull(row, "recorded_at"), str(row, "updated_at"), data,
        ],
      );
      break;
  }
}
