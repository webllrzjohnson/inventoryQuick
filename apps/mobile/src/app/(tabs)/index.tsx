import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { FlatList, RefreshControl, StyleSheet, View } from "react-native";

import {
  AppText,
  Badge,
  Button,
  EmptyState,
  ListRow,
  Stat,
} from "@/components/ui";
import { Spacing } from "@/constants/theme";
import {
  getDashboardStats,
  listItems,
} from "@/features/inventory/local-repo";
import { useWorkspace } from "@/features/workspace/workspace";
import { useTheme } from "@/hooks/use-theme";
import { triggerSync, useSyncStore } from "@/lib/sync/sync-manager";

export default function Dashboard() {
  const router = useRouter();
  const theme = useTheme();
  const { orgId, orgName } = useWorkspace();
  const { running } = useSyncStore();

  const stats = useQuery({
    queryKey: ["dashboard", orgId],
    queryFn: () => getDashboardStats(orgId as string),
    enabled: Boolean(orgId),
  });
  const lowStock = useQuery({
    queryKey: ["items", orgId, "low"],
    queryFn: async () =>
      (await listItems(orgId as string)).filter((i) => i.is_low_stock === 1),
    enabled: Boolean(orgId),
  });

  if (!orgId) return null;

  return (
    <FlatList
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl refreshing={running} onRefresh={() => void triggerSync()} />
      }
      data={lowStock.data ?? []}
      keyExtractor={(item) => item.id}
      ListHeaderComponent={
        <View style={{ gap: Spacing.md, marginBottom: Spacing.md }}>
          <AppText variant="title">{orgName ?? "Workspace"}</AppText>
          <View style={styles.statsRow}>
            <Stat
              label="Active items"
              value={String(stats.data?.total_items ?? 0)}
            />
            <Stat
              label="Low stock"
              value={String(stats.data?.low_stock_items ?? 0)}
              accent={
                (stats.data?.low_stock_items ?? 0) > 0
                  ? theme.warning
                  : undefined
              }
            />
            <Stat
              label="Pending sync"
              value={String(stats.data?.pending_transactions ?? 0)}
              accent={
                (stats.data?.pending_transactions ?? 0) > 0
                  ? theme.pending
                  : undefined
              }
            />
          </View>
          <View style={styles.actionsRow}>
            <Button
              title="Add item"
              onPress={() => router.push("/item/new")}
              style={{ flex: 1 }}
            />
            <Button
              title="Add building"
              variant="secondary"
              onPress={() => router.push("/building/new")}
              style={{ flex: 1 }}
            />
          </View>
          <AppText variant="heading">Low stock</AppText>
        </View>
      }
      ListEmptyComponent={
        <EmptyState
          title="Nothing is low"
          hint="Items at or below their minimum stock level show up here."
        />
      }
      renderItem={({ item }) => (
        <ListRow
          onPress={() => router.push({ pathname: "/item/[id]", params: { id: item.id } })}
          left={
            <>
              <AppText>{item.name}</AppText>
              <AppText variant="small">
                {item.total_quantity} {item.unit_of_measure} · min{" "}
                {item.min_stock}
              </AppText>
            </>
          }
          right={<Badge kind="low" label="LOW" />}
        />
      )}
      ItemSeparatorComponent={() => <View style={{ height: Spacing.sm }} />}
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.md, paddingBottom: Spacing.xl },
  statsRow: { flexDirection: "row", gap: Spacing.sm },
  actionsRow: { flexDirection: "row", gap: Spacing.sm },
});
