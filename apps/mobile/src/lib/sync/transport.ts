import type {
  PullPage,
  PushOutcome,
  SyncedTable,
  SyncTransport,
  TransactionInput,
} from "@inventory/shared";

import { supabase } from "../supabase";

interface ApplyResultRow {
  id: string;
  status: "applied" | "duplicate" | "rejected";
  error_code: string | null;
  message: string | null;
  resulting_balance: number | null;
}

/** SyncTransport backed by Supabase (RPC push, PostgREST pull). */
export class SupabaseSyncTransport implements SyncTransport {
  async pushTransactions(batch: TransactionInput[]): Promise<PushOutcome[]> {
    const { data, error } = await supabase.rpc("apply_inventory_transactions", {
      batch,
    });
    if (error) throw new Error(error.message);

    return (data as ApplyResultRow[]).map((row): PushOutcome => {
      if (row.status === "applied") {
        return {
          id: row.id,
          status: "applied",
          resulting_balance: row.resulting_balance ?? 0,
        };
      }
      if (row.status === "duplicate") {
        return { id: row.id, status: "duplicate" };
      }
      return {
        id: row.id,
        status: "rejected",
        error_code: row.error_code ?? "unknown",
        message: row.message ?? "Rejected by server",
      };
    });
  }

  async pullTable(
    table: SyncedTable,
    since: string | null,
    limit: number,
  ): Promise<PullPage> {
    // RLS scopes rows to the caller's organizations. Cursor pagination on
    // updated_at; timestamps have microsecond precision so collisions at a
    // page boundary are practically impossible at this scale.
    let query = supabase
      .from(table)
      .select("*")
      .order("updated_at", { ascending: true })
      .limit(limit);
    if (since) {
      query = query.gt("updated_at", since);
    }
    const { data, error } = await query;
    if (error) throw new Error(error.message);

    const rows = (data ?? []) as Record<string, unknown>[];
    const last = rows.length > 0 ? rows[rows.length - 1] : undefined;
    return {
      rows,
      nextCursor: last ? String(last.updated_at) : null,
      hasMore: rows.length === limit,
    };
  }
}
