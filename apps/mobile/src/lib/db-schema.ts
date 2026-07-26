/** Shared local-store schema used by native (expo-sqlite) and web (sql.js). */
export const SCHEMA_VERSION = 1;

export const SCHEMA_SQL = `
  create table if not exists kv (
    key text primary key,
    value text not null
  );

  create table if not exists cursors (
    table_name text primary key,
    cursor text not null
  );

  create table if not exists outbox (
    id text primary key,
    payload text not null,
    status text not null default 'pending',
    attempts integer not null default 0,
    last_error text,
    created_at text not null
  );
  create index if not exists outbox_status_idx on outbox (status, created_at);

  create table if not exists buildings (
    id text primary key,
    org_id text not null,
    name text not null,
    code text,
    archived_at text,
    updated_at text not null,
    data text not null
  );
  create index if not exists buildings_org_idx on buildings (org_id);

  create table if not exists storage_locations (
    id text primary key,
    org_id text not null,
    building_id text not null,
    parent_id text,
    name text not null,
    archived_at text,
    updated_at text not null,
    data text not null
  );
  create index if not exists storage_locations_org_idx on storage_locations (org_id);

  create table if not exists categories (
    id text primary key,
    org_id text,
    name text not null,
    updated_at text not null,
    data text not null
  );

  create table if not exists inventory_items (
    id text primary key,
    org_id text not null,
    name text not null,
    barcode text,
    min_stock real not null default 0,
    unit_of_measure text not null default 'each',
    archived_at text,
    updated_at text not null,
    data text not null
  );
  create index if not exists inventory_items_org_name_idx on inventory_items (org_id, name);

  create table if not exists inventory_balances (
    id text primary key,
    org_id text not null,
    item_id text not null,
    location_id text,
    quantity real not null default 0,
    updated_at text not null,
    data text not null
  );
  create index if not exists inventory_balances_item_idx on inventory_balances (item_id);

  create table if not exists inventory_transactions (
    id text primary key,
    org_id text not null,
    item_id text not null,
    type text not null,
    quantity_delta real not null,
    resulting_balance real,
    occurred_at text not null,
    recorded_at text,
    pending integer not null default 0,
    updated_at text not null,
    data text not null
  );
  create index if not exists inventory_transactions_org_idx
    on inventory_transactions (org_id, occurred_at desc);
  create index if not exists inventory_transactions_item_idx
    on inventory_transactions (item_id, occurred_at desc);
`;

export type SqlParams = (string | number | null | boolean)[];

/**
 * Minimal async SQL surface used by the rest of the app.
 * Implemented by expo-sqlite on native and sql.js on web.
 */
export interface LocalDb {
  execAsync(source: string): Promise<void>;
  runAsync(
    source: string,
    params?: SqlParams,
  ): Promise<{ changes: number; lastInsertRowId: number }>;
  getFirstAsync<T>(source: string, params?: SqlParams): Promise<T | null>;
  getAllAsync<T>(source: string, params?: SqlParams): Promise<T[]>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}
