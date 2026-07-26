import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { FlatList, RefreshControl, StyleSheet, View } from "react-native";

import {
  AppText,
  Badge,
  EmptyState,
  ListRow,
  Screen,
} from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { listReorderItems } from "@/features/inventory/local-repo";
import { useWorkspace } from "@/features/workspace/workspace";
import { useTheme } from "@/hooks/use-theme";
import { triggerSync, useSyncStore } from "@/lib/sync/sync-manager";

export default function ReorderScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { orgId } = useWorkspace();
  const { running } = useSyncStore();

  const reorder = useQuery({
    queryKey: ["reorder", orgId],
    queryFn: () => listReorderItems(orgId as string),
    enabled: Boolean(orgId),
  });

  if (!orgId) return null;

  const rows = reorder.data ?? [];
  const totalSuggested = rows.reduce((sum, r) => sum + r.suggested_order, 0);

  return (
    <Screen padded={false}>
      <FlatList
        style={{ backgroundColor: theme.background }}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={running}
            onRefresh={() => void triggerSync()}
          />
        }
        data={rows}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={
          <View style={{ gap: Spacing.sm, marginBottom: Spacing.md }}>
            <AppText variant="secondary">
              Items at or below minimum stock. Order quantities use each
              item&apos;s reorder qty when set, otherwise the shortage to min.
            </AppText>
            {rows.length > 0 ? (
              <AppText variant="heading">
                {rows.length} item{rows.length === 1 ? "" : "s"} · ~{" "}
                {totalSuggested} units to order
              </AppText>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          <EmptyState
            title="Nothing to reorder"
            hint="When stock hits the minimum, items appear here with a suggested order qty."
          />
        }
        renderItem={({ item }) => (
          <ListRow
            onPress={() =>
              router.push({ pathname: "/item/[id]", params: { id: item.id } })
            }
            left={
              <>
                <AppText>{item.name}</AppText>
                <AppText variant="small">
                  {item.total_quantity} {item.unit_of_measure} on hand · min{" "}
                  {item.min_stock}
                  {item.category_name ? ` · ${item.category_name}` : ""}
                </AppText>
              </>
            }
            right={
              <View style={{ alignItems: "flex-end", gap: 4 }}>
                <Badge kind="low" label={`ORDER ${item.suggested_order}`} />
                <AppText variant="small">
                  {item.reorder_qty != null && item.reorder_qty > 0
                    ? "set qty"
                    : "to min"}
                </AppText>
              </View>
            }
          />
        )}
        ItemSeparatorComponent={() => <View style={{ height: Spacing.sm }} />}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.md, paddingBottom: Spacing.xl },
});
