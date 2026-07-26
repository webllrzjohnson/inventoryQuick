import type { TransactionInput } from "../schemas";

export type OutboxStatus = "pending" | "syncing" | "synced" | "failed";

export interface OutboxRow {
  /** Same UUID as the transaction PK — the idempotency key. */
  id: string;
  payload: TransactionInput;
  status: OutboxStatus;
  attempts: number;
  last_error: string | null;
  created_at: string;
}

export type PushOutcome =
  | { id: string; status: "applied"; resulting_balance: number }
  | { id: string; status: "duplicate" }
  | { id: string; status: "rejected"; error_code: string; message: string };

/** Tables mirrored locally, pulled incrementally by updated_at cursor. */
export const SYNCED_TABLES = [
  "buildings",
  "storage_locations",
  "categories",
  "inventory_items",
  "inventory_balances",
  "inventory_transactions",
] as const;
export type SyncedTable = (typeof SYNCED_TABLES)[number];

export interface PullPage {
  rows: Record<string, unknown>[];
  /** Cursor to persist after the page is stored; null when nothing new. */
  nextCursor: string | null;
  hasMore: boolean;
}

/** Persistence the sync engine needs; implemented over expo-sqlite on device. */
export interface SyncStorage {
  getOutbox(statuses: OutboxStatus[], limit: number): Promise<OutboxRow[]>;
  setOutboxStatus(
    ids: string[],
    status: OutboxStatus,
    error?: string | null,
  ): Promise<void>;
  incrementOutboxAttempts(ids: string[]): Promise<void>;
  getCursor(table: SyncedTable): Promise<string | null>;
  setCursor(table: SyncedTable, cursor: string): Promise<void>;
  upsertRows(table: SyncedTable, rows: Record<string, unknown>[]): Promise<void>;
}

/** Network the sync engine needs; implemented over supabase-js on device. */
export interface SyncTransport {
  pushTransactions(batch: TransactionInput[]): Promise<PushOutcome[]>;
  pullTable(
    table: SyncedTable,
    since: string | null,
    limit: number,
  ): Promise<PullPage>;
}

export interface SyncReport {
  pushed: number;
  duplicates: number;
  rejected: { id: string; error_code: string; message: string }[];
  pulled: Partial<Record<SyncedTable, number>>;
  error: string | null;
}

export interface SyncStateSnapshot {
  running: boolean;
  pendingCount: number;
  failedCount: number;
  lastSyncAt: string | null;
  lastError: string | null;
}
