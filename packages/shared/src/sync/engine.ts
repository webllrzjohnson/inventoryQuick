import type {
  OutboxRow,
  PullPage,
  SyncedTable,
  SyncReport,
  SyncStorage,
  SyncTransport,
} from "./types";
import { SYNCED_TABLES } from "./types";
import { TERMINAL_ERROR_CODES } from "./backoff";

const PUSH_BATCH_SIZE = 50;
const PULL_PAGE_SIZE = 500;

export interface SyncEngineOptions {
  storage: SyncStorage;
  transport: SyncTransport;
  /** Tables to pull, in dependency order. Defaults to all synced tables. */
  tables?: readonly SyncedTable[];
  now?: () => Date;
}

/**
 * Offline sync: push the append-only transaction outbox (idempotent via
 * client-generated PKs), then pull server changes per-table using
 * updated_at cursors. Safe to call repeatedly; concurrent calls coalesce.
 */
export class SyncEngine {
  private readonly storage: SyncStorage;
  private readonly transport: SyncTransport;
  private readonly tables: readonly SyncedTable[];
  private inFlight: Promise<SyncReport> | null = null;

  constructor(options: SyncEngineOptions) {
    this.storage = options.storage;
    this.transport = options.transport;
    this.tables = options.tables ?? SYNCED_TABLES;
  }

  syncOnce(): Promise<SyncReport> {
    if (this.inFlight) return this.inFlight;
    this.inFlight = this.run().finally(() => {
      this.inFlight = null;
    });
    return this.inFlight;
  }

  private async run(): Promise<SyncReport> {
    const report: SyncReport = {
      pushed: 0,
      duplicates: 0,
      rejected: [],
      pulled: {},
      error: null,
    };

    try {
      await this.pushAll(report);
      await this.pullAll(report);
    } catch (err) {
      report.error = err instanceof Error ? err.message : String(err);
    }
    return report;
  }

  private async pushAll(report: SyncReport): Promise<void> {
    // Loop until the pending outbox is drained.
    for (;;) {
      const batch = await this.storage.getOutbox(["pending"], PUSH_BATCH_SIZE);
      if (batch.length === 0) return;

      const ids = batch.map((row) => row.id);
      await this.storage.setOutboxStatus(ids, "syncing");

      let outcomes;
      try {
        outcomes = await this.transport.pushTransactions(
          batch.map((row) => row.payload),
        );
      } catch (err) {
        // Network/server failure: everything goes back to pending for retry.
        await this.storage.incrementOutboxAttempts(ids);
        await this.storage.setOutboxStatus(
          ids,
          "pending",
          err instanceof Error ? err.message : String(err),
        );
        throw err;
      }

      const byId = new Map(outcomes.map((o) => [o.id, o]));
      const applied: string[] = [];
      const failed: { row: OutboxRow; code: string; message: string }[] = [];
      const retry: string[] = [];

      for (const row of batch) {
        const outcome = byId.get(row.id);
        if (!outcome) {
          // Server did not acknowledge this row; retry later.
          retry.push(row.id);
          continue;
        }
        if (outcome.status === "applied") {
          applied.push(row.id);
          report.pushed += 1;
        } else if (outcome.status === "duplicate") {
          applied.push(row.id);
          report.duplicates += 1;
        } else if (TERMINAL_ERROR_CODES.has(outcome.error_code)) {
          failed.push({
            row,
            code: outcome.error_code,
            message: outcome.message,
          });
          report.rejected.push({
            id: row.id,
            error_code: outcome.error_code,
            message: outcome.message,
          });
        } else {
          retry.push(row.id);
        }
      }

      if (applied.length > 0) {
        await this.storage.setOutboxStatus(applied, "synced", null);
      }
      for (const f of failed) {
        await this.storage.setOutboxStatus(
          [f.row.id],
          "failed",
          `${f.code}: ${f.message}`,
        );
      }
      if (retry.length > 0) {
        await this.storage.incrementOutboxAttempts(retry);
        await this.storage.setOutboxStatus(retry, "pending", null);
        // Avoid a hot loop when the server keeps deferring the same rows.
        return;
      }
    }
  }

  private async pullAll(report: SyncReport): Promise<void> {
    for (const table of this.tables) {
      let pulled = 0;
      let cursor = await this.storage.getCursor(table);
      let page: PullPage;
      do {
        page = await this.transport.pullTable(table, cursor, PULL_PAGE_SIZE);
        if (page.rows.length > 0) {
          await this.storage.upsertRows(table, page.rows);
          pulled += page.rows.length;
        }
        if (page.nextCursor !== null) {
          await this.storage.setCursor(table, page.nextCursor);
          cursor = page.nextCursor;
        }
      } while (page.hasMore);
      if (pulled > 0) report.pulled[table] = pulled;
    }
  }
}
