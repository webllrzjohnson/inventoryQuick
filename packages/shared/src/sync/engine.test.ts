import { describe, expect, it } from "vitest";
import type { TransactionInput } from "../schemas";
import { SyncEngine } from "./engine";
import type {
  OutboxRow,
  OutboxStatus,
  PullPage,
  PushOutcome,
  SyncedTable,
  SyncStorage,
  SyncTransport,
} from "./types";

function makeTx(id: string, delta: number): TransactionInput {
  return {
    id,
    org_id: "00000000-0000-4000-8000-00000000000a",
    item_id: "00000000-0000-4000-8000-00000000000b",
    building_id: "00000000-0000-4000-8000-00000000000c",
    location_id: null,
    type: delta >= 0 ? "received" : "used",
    quantity_delta: delta,
    occurred_at: "2026-07-25T12:00:00.000Z",
  };
}

class MemoryStorage implements SyncStorage {
  outbox = new Map<string, OutboxRow>();
  cursors = new Map<SyncedTable, string>();
  tables = new Map<SyncedTable, Map<string, Record<string, unknown>>>();

  enqueue(tx: TransactionInput): void {
    this.outbox.set(tx.id, {
      id: tx.id,
      payload: tx,
      status: "pending",
      attempts: 0,
      last_error: null,
      created_at: new Date().toISOString(),
    });
  }

  async getOutbox(statuses: OutboxStatus[], limit: number): Promise<OutboxRow[]> {
    return [...this.outbox.values()]
      .filter((row) => statuses.includes(row.status))
      .slice(0, limit);
  }

  async setOutboxStatus(
    ids: string[],
    status: OutboxStatus,
    error?: string | null,
  ): Promise<void> {
    for (const id of ids) {
      const row = this.outbox.get(id);
      if (!row) continue;
      row.status = status;
      if (error !== undefined) row.last_error = error;
    }
  }

  async incrementOutboxAttempts(ids: string[]): Promise<void> {
    for (const id of ids) {
      const row = this.outbox.get(id);
      if (row) row.attempts += 1;
    }
  }

  async getCursor(table: SyncedTable): Promise<string | null> {
    return this.cursors.get(table) ?? null;
  }

  async setCursor(table: SyncedTable, cursor: string): Promise<void> {
    this.cursors.set(table, cursor);
  }

  async upsertRows(
    table: SyncedTable,
    rows: Record<string, unknown>[],
  ): Promise<void> {
    const map = this.tables.get(table) ?? new Map();
    for (const row of rows) map.set(String(row.id), row);
    this.tables.set(table, map);
  }
}

class FakeTransport implements SyncTransport {
  pushCalls: TransactionInput[][] = [];
  pushHandler: (batch: TransactionInput[]) => PushOutcome[] | Error = (batch) =>
    batch.map((tx) => ({
      id: tx.id,
      status: "applied" as const,
      resulting_balance: 10,
    }));
  pullPages = new Map<SyncedTable, PullPage[]>();

  async pushTransactions(batch: TransactionInput[]): Promise<PushOutcome[]> {
    this.pushCalls.push(batch);
    const result = this.pushHandler(batch);
    if (result instanceof Error) throw result;
    return result;
  }

  async pullTable(table: SyncedTable): Promise<PullPage> {
    const pages = this.pullPages.get(table);
    if (!pages || pages.length === 0) {
      return { rows: [], nextCursor: null, hasMore: false };
    }
    return pages.shift() as PullPage;
  }
}

const TX_A = "00000000-0000-4000-8000-000000000001";
const TX_B = "00000000-0000-4000-8000-000000000002";

function makeEngine(tables: SyncedTable[] = []) {
  const storage = new MemoryStorage();
  const transport = new FakeTransport();
  const engine = new SyncEngine({ storage, transport, tables });
  return { storage, transport, engine };
}

describe("SyncEngine push", () => {
  it("pushes pending transactions and marks them synced", async () => {
    const { storage, engine } = makeEngine();
    storage.enqueue(makeTx(TX_A, 5));
    storage.enqueue(makeTx(TX_B, -2));

    const report = await engine.syncOnce();

    expect(report.pushed).toBe(2);
    expect(report.error).toBeNull();
    expect(storage.outbox.get(TX_A)?.status).toBe("synced");
    expect(storage.outbox.get(TX_B)?.status).toBe("synced");
  });

  it("treats server-side duplicates as success (idempotent resend)", async () => {
    const { storage, transport, engine } = makeEngine();
    storage.enqueue(makeTx(TX_A, 5));
    transport.pushHandler = (batch) =>
      batch.map((tx) => ({ id: tx.id, status: "duplicate" as const }));

    const report = await engine.syncOnce();

    expect(report.duplicates).toBe(1);
    expect(storage.outbox.get(TX_A)?.status).toBe("synced");
  });

  it("marks terminal rejections failed with the reason, without retry", async () => {
    const { storage, transport, engine } = makeEngine();
    storage.enqueue(makeTx(TX_A, -50));
    transport.pushHandler = (batch) =>
      batch.map((tx) => ({
        id: tx.id,
        status: "rejected" as const,
        error_code: "insufficient_stock",
        message: "Would make balance negative",
      }));

    const report = await engine.syncOnce();

    expect(report.rejected).toHaveLength(1);
    const row = storage.outbox.get(TX_A);
    expect(row?.status).toBe("failed");
    expect(row?.last_error).toContain("insufficient_stock");
    expect(transport.pushCalls).toHaveLength(1);
  });

  it("returns rows to pending with attempt count on network failure", async () => {
    const { storage, transport, engine } = makeEngine();
    storage.enqueue(makeTx(TX_A, 5));
    transport.pushHandler = () => new Error("network down");

    const report = await engine.syncOnce();

    expect(report.error).toBe("network down");
    const row = storage.outbox.get(TX_A);
    expect(row?.status).toBe("pending");
    expect(row?.attempts).toBe(1);

    // Next sync succeeds and clears the row.
    transport.pushHandler = (batch) =>
      batch.map((tx) => ({
        id: tx.id,
        status: "applied" as const,
        resulting_balance: 5,
      }));
    const second = await engine.syncOnce();
    expect(second.pushed).toBe(1);
    expect(storage.outbox.get(TX_A)?.status).toBe("synced");
  });

  it("coalesces concurrent sync calls into one run", async () => {
    const { storage, transport, engine } = makeEngine();
    storage.enqueue(makeTx(TX_A, 5));

    const [first, second] = await Promise.all([
      engine.syncOnce(),
      engine.syncOnce(),
    ]);

    expect(first).toBe(second);
    expect(transport.pushCalls).toHaveLength(1);
  });
});

describe("SyncEngine pull", () => {
  it("pulls pages, stores rows, and advances the cursor", async () => {
    const { storage, transport, engine } = makeEngine(["inventory_items"]);
    transport.pullPages.set("inventory_items", [
      {
        rows: [{ id: "i1", name: "Bulb" }],
        nextCursor: "2026-07-25T12:00:00Z",
        hasMore: true,
      },
      {
        rows: [{ id: "i2", name: "Valve" }],
        nextCursor: "2026-07-25T12:05:00Z",
        hasMore: false,
      },
    ]);

    const report = await engine.syncOnce();

    expect(report.pulled.inventory_items).toBe(2);
    expect(storage.tables.get("inventory_items")?.size).toBe(2);
    expect(storage.cursors.get("inventory_items")).toBe("2026-07-25T12:05:00Z");
  });

  it("leaves the cursor untouched when there is nothing new", async () => {
    const { storage, engine } = makeEngine(["buildings"]);
    await storage.setCursor("buildings", "2026-07-01T00:00:00Z");

    const report = await engine.syncOnce();

    expect(report.pulled.buildings).toBeUndefined();
    expect(storage.cursors.get("buildings")).toBe("2026-07-01T00:00:00Z");
  });
});
