/**
 * End-to-end integration test of the vertical slice against a running
 * local Supabase stack (`pnpm db:start`). Exercises:
 *
 *   registration → workspace → building → item → receive → use →
 *   balance → low stock → offline outbox → sync → idempotent resend →
 *   two-device concurrent offline edits → negative-stock rejection
 *
 * Run with: pnpm --filter @inventory/shared test:integration
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";

import { transactionInputSchema, type TransactionInput } from "../src/schemas";
import { SyncEngine } from "../src/sync/engine";
import type {
  OutboxRow,
  OutboxStatus,
  PullPage,
  PushOutcome,
  SyncedTable,
  SyncStorage,
  SyncTransport,
} from "../src/sync/types";

const SUPABASE_URL =
  process.env.SUPABASE_URL ?? "http://127.0.0.1:54321";
const SUPABASE_ANON_KEY =
  process.env.SUPABASE_ANON_KEY ??
  // Well-known local development anon key printed by `supabase start`.
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0";

/** In-memory stand-in for the on-device SQLite store (one per "device"). */
class DeviceStorage implements SyncStorage {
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
      .filter((r) => statuses.includes(r.status))
      .slice(0, limit);
  }
  async setOutboxStatus(ids: string[], status: OutboxStatus, error?: string | null) {
    for (const id of ids) {
      const row = this.outbox.get(id);
      if (!row) continue;
      row.status = status;
      if (error !== undefined) row.last_error = error;
    }
  }
  async incrementOutboxAttempts(ids: string[]) {
    for (const id of ids) {
      const row = this.outbox.get(id);
      if (row) row.attempts += 1;
    }
  }
  async getCursor(table: SyncedTable) {
    return this.cursors.get(table) ?? null;
  }
  async setCursor(table: SyncedTable, cursor: string) {
    this.cursors.set(table, cursor);
  }
  async upsertRows(table: SyncedTable, rows: Record<string, unknown>[]) {
    const map = this.tables.get(table) ?? new Map();
    for (const row of rows) map.set(String(row.id), row);
    this.tables.set(table, map);
  }
}

/** Same shape as the mobile SupabaseSyncTransport, using supabase-js. */
class Transport implements SyncTransport {
  constructor(private client: SupabaseClient) {}

  async pushTransactions(batch: TransactionInput[]): Promise<PushOutcome[]> {
    const { data, error } = await this.client.rpc(
      "apply_inventory_transactions",
      { batch },
    );
    if (error) throw new Error(error.message);
    return (
      data as {
        id: string;
        status: string;
        error_code: string | null;
        message: string | null;
        resulting_balance: number | null;
      }[]
    ).map((row): PushOutcome => {
      if (row.status === "applied") {
        return {
          id: row.id,
          status: "applied",
          resulting_balance: row.resulting_balance ?? 0,
        };
      }
      if (row.status === "duplicate") return { id: row.id, status: "duplicate" };
      return {
        id: row.id,
        status: "rejected",
        error_code: row.error_code ?? "unknown",
        message: row.message ?? "rejected",
      };
    });
  }

  async pullTable(
    table: SyncedTable,
    since: string | null,
    limit: number,
  ): Promise<PullPage> {
    let query = this.client
      .from(table)
      .select("*")
      .order("updated_at", { ascending: true })
      .limit(limit);
    if (since) query = query.gt("updated_at", since);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as Record<string, unknown>[];
    const last = rows.at(-1);
    return {
      rows,
      nextCursor: last ? String(last.updated_at) : null,
      hasMore: rows.length === limit,
    };
  }
}

function makeTx(
  partial: Omit<TransactionInput, "id" | "occurred_at"> & { id?: string },
): TransactionInput {
  return transactionInputSchema.parse({
    id: partial.id ?? crypto.randomUUID(),
    occurred_at: new Date().toISOString(),
    ...partial,
  });
}

describe("vertical slice: register → inventory → offline sync", () => {
  const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false },
  });
  let orgId: string;
  let buildingId: string;
  let itemId: string;

  beforeAll(async () => {
    const email = `slice-${Date.now()}@test.dev`;
    const { data, error } = await client.auth.signUp({
      email,
      password: "super-secret-password-1",
    });
    expect(error).toBeNull();
    expect(data.session).not.toBeNull();
  });

  it("creates a workspace and the user becomes its owner", async () => {
    const { data, error } = await client.rpc("create_organization", {
      org_name: "Slice Test Workspace",
    });
    expect(error).toBeNull();
    orgId = data as string;
    expect(orgId).toMatch(/^[0-9a-f-]{36}$/);

    const { data: membership } = await client
      .from("organization_members")
      .select("role")
      .eq("org_id", orgId)
      .single();
    expect(membership?.role).toBe("owner");
  });

  it("creates a building", async () => {
    const { data, error } = await client
      .from("buildings")
      .insert({ org_id: orgId, name: "Slice Towers", code: "ST-01" })
      .select("id")
      .single();
    expect(error).toBeNull();
    buildingId = data?.id as string;
  });

  it("creates an inventory item with a minimum stock level", async () => {
    const { data, error } = await client
      .from("inventory_items")
      .insert({
        org_id: orgId,
        name: "LED Bulb 9W",
        min_stock: 3,
        unit_of_measure: "each",
        preferred_building_id: buildingId,
      })
      .select("id")
      .single();
    expect(error).toBeNull();
    itemId = data?.id as string;
  });

  it("queues receive and use offline, then syncs both", async () => {
    const storage = new DeviceStorage();
    const engine = new SyncEngine({
      storage,
      transport: new Transport(client),
      tables: ["inventory_items", "inventory_balances", "inventory_transactions"],
    });

    storage.enqueue(
      makeTx({
        org_id: orgId,
        item_id: itemId,
        building_id: buildingId,
        location_id: null,
        type: "received",
        quantity_delta: 10,
      }),
    );
    storage.enqueue(
      makeTx({
        org_id: orgId,
        item_id: itemId,
        building_id: buildingId,
        location_id: null,
        type: "used",
        quantity_delta: -4,
      }),
    );

    const report = await engine.syncOnce();
    expect(report.error).toBeNull();
    expect(report.pushed).toBe(2);
    expect(report.rejected).toHaveLength(0);

    // Server-side balance is authoritative.
    const { data: totals } = await client
      .from("inventory_item_totals")
      .select("total_quantity, is_low_stock")
      .eq("item_id", itemId)
      .single();
    expect(Number(totals?.total_quantity)).toBe(6);
    expect(totals?.is_low_stock).toBe(false);

    // Pull mirrored the ledger and balance locally.
    expect(storage.tables.get("inventory_transactions")?.size).toBe(2);
    expect(storage.tables.get("inventory_balances")?.size).toBe(1);
  });

  it("is idempotent: resending the whole outbox changes nothing", async () => {
    const storage = new DeviceStorage();
    const engine = new SyncEngine({
      storage,
      transport: new Transport(client),
      tables: [],
    });
    const txId = crypto.randomUUID();
    const tx = makeTx({
      id: txId,
      org_id: orgId,
      item_id: itemId,
      building_id: buildingId,
      location_id: null,
      type: "used",
      quantity_delta: -1,
    });

    storage.enqueue(tx);
    const first = await engine.syncOnce();
    expect(first.pushed).toBe(1);

    // Simulate a lost acknowledgment: same row queued again on a retry.
    storage.outbox.get(txId)!.status = "pending";
    const second = await engine.syncOnce();
    expect(second.pushed).toBe(0);
    expect(second.duplicates).toBe(1);

    const { data: totals } = await client
      .from("inventory_item_totals")
      .select("total_quantity")
      .eq("item_id", itemId)
      .single();
    expect(Number(totals?.total_quantity)).toBe(5);
  });

  it("merges two devices working offline on the same item", async () => {
    const transport = new Transport(client);
    const deviceA = new DeviceStorage();
    const deviceB = new DeviceStorage();
    const engineA = new SyncEngine({ storage: deviceA, transport, tables: [] });
    const engineB = new SyncEngine({ storage: deviceB, transport, tables: [] });

    deviceA.enqueue(
      makeTx({
        org_id: orgId,
        item_id: itemId,
        building_id: buildingId,
        location_id: null,
        type: "used",
        quantity_delta: -1,
      }),
    );
    deviceB.enqueue(
      makeTx({
        org_id: orgId,
        item_id: itemId,
        building_id: buildingId,
        location_id: null,
        type: "used",
        quantity_delta: -2,
      }),
    );

    const [reportA, reportB] = await Promise.all([
      engineA.syncOnce(),
      engineB.syncOnce(),
    ]);
    expect(reportA.pushed).toBe(1);
    expect(reportB.pushed).toBe(1);

    // 5 - 1 - 2 = 2, and both deltas are in the ledger: no lost updates.
    const { data: totals } = await client
      .from("inventory_item_totals")
      .select("total_quantity, is_low_stock")
      .eq("item_id", itemId)
      .single();
    expect(Number(totals?.total_quantity)).toBe(2);
    expect(totals?.is_low_stock).toBe(true);
  });

  it("rejects a change that would go negative and marks it failed", async () => {
    const storage = new DeviceStorage();
    const engine = new SyncEngine({ storage, transport: new Transport(client), tables: [] });
    const txId = crypto.randomUUID();
    storage.enqueue(
      makeTx({
        id: txId,
        org_id: orgId,
        item_id: itemId,
        building_id: buildingId,
        location_id: null,
        type: "used",
        quantity_delta: -100,
      }),
    );

    const report = await engine.syncOnce();
    expect(report.rejected).toHaveLength(1);
    expect(report.rejected[0]?.error_code).toBe("insufficient_stock");
    expect(storage.outbox.get(txId)?.status).toBe("failed");

    const { data: totals } = await client
      .from("inventory_item_totals")
      .select("total_quantity")
      .eq("item_id", itemId)
      .single();
    expect(Number(totals?.total_quantity)).toBe(2);
  });

  it("keeps the ledger consistent with the balance (reconciliation)", async () => {
    const { data: ledger } = await client
      .from("inventory_transactions")
      .select("quantity_delta, type")
      .eq("item_id", itemId);
    const ledgerSum = (ledger ?? [])
      .filter((t) => t.type !== "transfer")
      .reduce((sum, t) => sum + Number(t.quantity_delta), 0);

    const { data: totals } = await client
      .from("inventory_item_totals")
      .select("total_quantity")
      .eq("item_id", itemId)
      .single();

    expect(Number(totals?.total_quantity)).toBe(ledgerSum);
  });
});
