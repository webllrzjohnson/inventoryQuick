import NetInfo from "@react-native-community/netinfo";
import { AppState } from "react-native";
import { create } from "zustand";

import { SyncEngine, type SyncReport } from "@inventory/shared";

import { getDb } from "../db";
import { queryClient } from "../query";
import { supabase } from "../supabase";
import { SqliteSyncStorage } from "./storage";
import { SupabaseSyncTransport } from "./transport";

export interface SyncState {
  online: boolean;
  running: boolean;
  pendingCount: number;
  failedCount: number;
  lastSyncAt: string | null;
  lastError: string | null;
}

export const useSyncStore = create<SyncState>(() => ({
  online: true,
  running: false,
  pendingCount: 0,
  failedCount: 0,
  lastSyncAt: null,
  lastError: null,
}));

const engine = new SyncEngine({
  storage: new SqliteSyncStorage(),
  transport: new SupabaseSyncTransport(),
});

let initialized = false;

export function initSync(): void {
  if (initialized) return;
  initialized = true;

  NetInfo.addEventListener((state) => {
    const online = Boolean(state.isConnected);
    const wasOnline = useSyncStore.getState().online;
    useSyncStore.setState({ online });
    if (online && !wasOnline) {
      void triggerSync();
    }
  });

  AppState.addEventListener("change", (state) => {
    if (state === "active") {
      void triggerSync();
    }
  });

  void refreshCounts();
}

export async function refreshCounts(): Promise<void> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ pending: number; failed: number }>(
    `select
       sum(case when status in ('pending', 'syncing') then 1 else 0 end) as pending,
       sum(case when status = 'failed' then 1 else 0 end) as failed
     from outbox`,
  );
  useSyncStore.setState({
    pendingCount: row?.pending ?? 0,
    failedCount: row?.failed ?? 0,
  });
}

/** Push the outbox and pull server changes. Safe to call at any time. */
export async function triggerSync(): Promise<SyncReport | null> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) return null;
  if (!useSyncStore.getState().online) {
    await refreshCounts();
    return null;
  }

  useSyncStore.setState({ running: true });
  try {
    const report = await engine.syncOnce();
    useSyncStore.setState({
      lastSyncAt: new Date().toISOString(),
      lastError: report.error,
    });
    await cleanupSyncedOutbox();
    const { useWorkspace } = await import("@/features/workspace/workspace");
    const orgId = useWorkspace.getState().orgId;
    if (orgId) {
      const { maybeNotifyLowStock } = await import(
        "@/features/notifications/low-stock"
      );
      void maybeNotifyLowStock(orgId);
    }
    return report;
  } finally {
    useSyncStore.setState({ running: false });
    await refreshCounts();
    // Local reads are served from SQLite; anything may have changed.
    await queryClient.invalidateQueries();
  }
}

async function cleanupSyncedOutbox(): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    "delete from outbox where status = 'synced' and created_at < datetime('now', '-1 day')",
  );
}
