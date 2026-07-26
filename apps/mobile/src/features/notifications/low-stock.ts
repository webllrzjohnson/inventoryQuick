import { Platform } from "react-native";

import { listReorderItems } from "@/features/inventory/local-repo";

const LAST_COUNT_KEY = "low_stock_last_notified_count";

let Notifications: typeof import("expo-notifications") | null = null;

async function loadNotifications() {
  if (Platform.OS === "web") return null;
  if (!Notifications) {
    Notifications = await import("expo-notifications");
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: false,
        shouldSetBadge: true,
      }),
    });
  }
  return Notifications;
}

export async function ensureNotificationPermission(): Promise<boolean> {
  const mod = await loadNotifications();
  if (!mod) return false;
  const current = await mod.getPermissionsAsync();
  if (current.granted) return true;
  const asked = await mod.requestPermissionsAsync();
  return asked.granted;
}

/**
 * After sync, notify when the low-stock count rises (local only).
 * No-ops on web and when permission is denied.
 */
export async function maybeNotifyLowStock(orgId: string): Promise<void> {
  const mod = await loadNotifications();
  if (!mod) return;

  const permitted = await ensureNotificationPermission();
  if (!permitted) return;

  const items = await listReorderItems(orgId);
  const count = items.length;

  const { getDb } = await import("@/lib/db");
  const db = await getDb();
  const prevRow = await db.getFirstAsync<{ value: string }>(
    `select value from kv where key = ?`,
    [LAST_COUNT_KEY],
  );
  const prev = Number.parseInt(prevRow?.value ?? "0", 10) || 0;
  await db.runAsync(
    `insert or replace into kv (key, value) values (?, ?)`,
    [LAST_COUNT_KEY, String(count)],
  );

  if (count === 0 || count <= prev) return;

  await mod.scheduleNotificationAsync({
    content: {
      title: "Low stock alert",
      body:
        count === 1
          ? `${items[0]?.name ?? "1 item"} needs reordering`
          : `${count} items are at or below minimum stock`,
      data: { type: "low_stock" },
    },
    trigger: null,
  });
}
