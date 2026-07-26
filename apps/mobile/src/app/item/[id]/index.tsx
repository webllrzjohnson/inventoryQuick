import { useQuery } from "@tanstack/react-query";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { FlatList, StyleSheet, View } from "react-native";

import { AppText, Badge, Button, Card, EmptyState } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { getItem, listTransactions } from "@/features/inventory/local-repo";
import { useWorkspace } from "@/features/workspace/workspace";
import { useTheme } from "@/hooks/use-theme";

const TYPE_LABELS: Record<string, string> = {
  initial: "Initial stock",
  received: "Received",
  used: "Used",
  returned: "Returned",
  transfer: "Transferred",
  damaged: "Damaged",
  disposed: "Disposed",
  count_adjustment: "Count adjusted",
  correction: "Corrected",
};

export default function ItemDetail() {
  const router = useRouter();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { orgId } = useWorkspace();

  const item = useQuery({
    queryKey: ["item", orgId, id],
    queryFn: () => getItem(orgId as string, id),
    enabled: Boolean(orgId && id),
  });
  const history = useQuery({
    queryKey: ["transactions", orgId, id],
    queryFn: () => listTransactions(orgId as string, id, 30),
    enabled: Boolean(orgId && id),
  });

  if (!orgId || !id) return null;
  const data = item.data;

  return (
    <>
      <Stack.Screen options={{ title: data?.name ?? "Item" }} />
      <FlatList
        style={{ backgroundColor: theme.background }}
        contentContainerStyle={styles.content}
        data={history.data ?? []}
        keyExtractor={(tx) => tx.id}
        ListHeaderComponent={
          data ? (
            <View style={{ gap: Spacing.md, marginBottom: Spacing.md }}>
              <Card style={{ alignItems: "center", gap: Spacing.xs }}>
                <AppText variant="title">
                  {data.total_quantity} {data.unit_of_measure}
                </AppText>
                <AppText variant="small">
                  minimum {data.min_stock}
                  {data.barcode ? ` · ${data.barcode}` : ""}
                </AppText>
                <View style={{ flexDirection: "row", gap: Spacing.sm }}>
                  {data.is_low_stock === 1 ? (
                    <Badge kind="low" label="LOW STOCK" />
                  ) : null}
                  {data.has_pending === 1 ? (
                    <Badge kind="pending" label="SYNC PENDING" />
                  ) : null}
                </View>
              </Card>
              <View style={{ flexDirection: "row", gap: Spacing.sm }}>
                <Button
                  title="Receive"
                  onPress={() =>
                    router.push({
                      pathname: "/item/[id]/action",
                      params: { id, type: "received" },
                    })
                  }
                  style={{ flex: 1 }}
                />
                <Button
                  title="Use"
                  variant="secondary"
                  onPress={() =>
                    router.push({
                      pathname: "/item/[id]/action",
                      params: { id, type: "used" },
                    })
                  }
                  style={{ flex: 1 }}
                />
              </View>
              <View style={{ flexDirection: "row", gap: Spacing.sm }}>
                <Button
                  title="Transfer"
                  variant="secondary"
                  onPress={() =>
                    router.push({
                      pathname: "/item/[id]/action",
                      params: { id, type: "transfer" },
                    })
                  }
                  style={{ flex: 1 }}
                />
                <Button
                  title="Adjust"
                  variant="secondary"
                  onPress={() =>
                    router.push({
                      pathname: "/item/[id]/action",
                      params: { id, type: "count_adjustment" },
                    })
                  }
                  style={{ flex: 1 }}
                />
              </View>
              <View style={{ flexDirection: "row", gap: Spacing.sm }}>
                <Button
                  title="Return"
                  variant="secondary"
                  onPress={() =>
                    router.push({
                      pathname: "/item/[id]/action",
                      params: { id, type: "returned" },
                    })
                  }
                  style={{ flex: 1 }}
                />
                <Button
                  title="Damaged"
                  variant="secondary"
                  onPress={() =>
                    router.push({
                      pathname: "/item/[id]/action",
                      params: { id, type: "damaged" },
                    })
                  }
                  style={{ flex: 1 }}
                />
              </View>
              <View style={{ flexDirection: "row", gap: Spacing.sm }}>
                <Button
                  title="Dispose"
                  variant="secondary"
                  onPress={() =>
                    router.push({
                      pathname: "/item/[id]/action",
                      params: { id, type: "disposed" },
                    })
                  }
                  style={{ flex: 1 }}
                />
                <Button
                  title="Correct"
                  variant="secondary"
                  onPress={() =>
                    router.push({
                      pathname: "/item/[id]/action",
                      params: { id, type: "correction" },
                    })
                  }
                  style={{ flex: 1 }}
                />
              </View>
              <AppText variant="heading">History</AppText>
            </View>
          ) : null
        }
        ListEmptyComponent={
          <EmptyState title="No transactions yet" />
        }
        renderItem={({ item: tx }) => (
          <Card style={{ gap: 2 }}>
            <AppText>
              {TYPE_LABELS[tx.type] ?? tx.type}{" "}
              {tx.quantity_delta > 0 ? "+" : ""}
              {tx.quantity_delta}
              {tx.resulting_balance !== null
                ? ` → ${tx.resulting_balance}`
                : ""}
            </AppText>
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <AppText variant="small">
                {new Date(tx.occurred_at).toLocaleString()}
              </AppText>
              {tx.sync_status === "failed" ? (
                <Badge kind="failed" label="FAILED" />
              ) : tx.pending === 1 ? (
                <Badge kind="pending" label="PENDING" />
              ) : null}
            </View>
          </Card>
        )}
        ItemSeparatorComponent={() => <View style={{ height: Spacing.sm }} />}
      />
    </>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.md, paddingBottom: Spacing.xl },
});
