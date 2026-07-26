import { Pressable, StyleSheet, Text, View } from "react-native";

import { useTheme } from "@/hooks/use-theme";
import { triggerSync, useSyncStore } from "@/lib/sync/sync-manager";

/**
 * Compact sync status shown in headers: offline / pending / failed / synced.
 * Tapping it forces a sync attempt.
 */
export function SyncPill() {
  const theme = useTheme();
  const { online, running, pendingCount, failedCount } = useSyncStore();

  let bg = theme.successBg;
  let fg = theme.success;
  let label = "Synced";
  if (!online) {
    bg = theme.warningBg;
    fg = theme.warning;
    label = pendingCount > 0 ? `Offline · ${pendingCount} queued` : "Offline";
  } else if (failedCount > 0) {
    bg = theme.warningBg;
    fg = theme.danger;
    label = `${failedCount} failed`;
  } else if (running) {
    bg = theme.pendingBg;
    fg = theme.pending;
    label = "Syncing…";
  } else if (pendingCount > 0) {
    bg = theme.pendingBg;
    fg = theme.pending;
    label = `${pendingCount} pending`;
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Sync status: ${label}. Tap to sync now.`}
      onPress={() => void triggerSync()}
    >
      <View style={[styles.pill, { backgroundColor: bg }]}>
        <Text style={[styles.text, { color: fg }]}>{label}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginRight: 4,
  },
  text: { fontSize: 13, fontWeight: "700" },
});
