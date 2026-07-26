import { useQuery } from "@tanstack/react-query";
import { Alert, FlatList, StyleSheet, View } from "react-native";

import { AppText, Badge, EmptyState, ListRow } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import {
  discardFailedTransaction,
  retryFailedTransaction,
} from "@/features/inventory/actions";
import {
  listTransactions,
  type TransactionRow,
} from "@/features/inventory/local-repo";
import { useWorkspace } from "@/features/workspace/workspace";
import { useTheme } from "@/hooks/use-theme";
import { queryClient } from "@/lib/query";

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

export default function Transactions() {
  const theme = useTheme();
  const { orgId } = useWorkspace();

  const transactions = useQuery({
    queryKey: ["transactions", orgId],
    queryFn: () => listTransactions(orgId as string),
    enabled: Boolean(orgId),
  });

  if (!orgId) return null;

  function handleFailedTap(tx: TransactionRow) {
    Alert.alert(
      "Sync failed",
      tx.sync_error ?? "The server rejected this transaction.",
      [
        {
          text: "Discard",
          style: "destructive",
          onPress: () => {
            void discardFailedTransaction(tx.id).then(() =>
              queryClient.invalidateQueries(),
            );
          },
        },
        {
          text: "Retry",
          onPress: () => void retryFailedTransaction(tx.id),
        },
        { text: "Cancel", style: "cancel" },
      ],
    );
  }

  return (
    <FlatList
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={styles.content}
      data={transactions.data ?? []}
      keyExtractor={(tx) => tx.id}
      ListEmptyComponent={
        <EmptyState
          title="No activity yet"
          hint="Stock you receive, use, or adjust appears here."
        />
      }
      renderItem={({ item: tx }) => {
        const failed = tx.sync_status === "failed";
        const pending =
          tx.pending === 1 &&
          (tx.sync_status === "pending" || tx.sync_status === "syncing");
        return (
          <ListRow
            onPress={failed ? () => handleFailedTap(tx) : undefined}
            left={
              <>
                <AppText>
                  {TYPE_LABELS[tx.type] ?? tx.type} · {tx.item_name}
                </AppText>
                <AppText variant="small">
                  {tx.quantity_delta > 0 ? "+" : ""}
                  {tx.quantity_delta}
                  {tx.resulting_balance !== null
                    ? ` → ${tx.resulting_balance}`
                    : ""}
                  {" · "}
                  {new Date(tx.occurred_at).toLocaleString()}
                </AppText>
              </>
            }
            right={
              failed ? (
                <Badge kind="failed" label="FAILED" />
              ) : pending ? (
                <Badge kind="pending" label="PENDING" />
              ) : (
                <Badge kind="ok" label="SYNCED" />
              )
            }
          />
        );
      }}
      ItemSeparatorComponent={() => <View style={{ height: Spacing.sm }} />}
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.md, paddingBottom: Spacing.xl },
});
