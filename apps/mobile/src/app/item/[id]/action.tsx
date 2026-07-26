import { useQuery } from "@tanstack/react-query";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import type { TransactionType } from "@inventory/shared";

import { AppText, Button, Screen, TextField } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { recordTransaction } from "@/features/inventory/actions";
import { getItem } from "@/features/inventory/local-repo";
import { useWorkspace } from "@/features/workspace/workspace";
import { useTheme } from "@/hooks/use-theme";
import { queryClient } from "@/lib/query";
import { useSyncStore } from "@/lib/sync/sync-manager";

export default function ItemAction() {
  const router = useRouter();
  const theme = useTheme();
  const { id, type } = useLocalSearchParams<{
    id: string;
    type: "received" | "used";
  }>();
  const { orgId } = useWorkspace();
  const { online } = useSyncStore();
  const [quantity, setQuantity] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const item = useQuery({
    queryKey: ["item", orgId, id],
    queryFn: () => getItem(orgId as string, id),
    enabled: Boolean(orgId && id),
  });

  if (!orgId || !id || !type) return null;
  const isReceive = type === "received";
  const title = isReceive ? "Receive stock" : "Use stock";
  const qty = Number.parseInt(quantity || "0", 10);
  const available = item.data?.total_quantity ?? 0;
  const wouldGoNegative = !isReceive && qty > available;

  async function handleConfirm() {
    setError(null);
    if (Number.isNaN(qty) || qty <= 0) {
      setError("Enter a quantity greater than zero");
      return;
    }
    setBusy(true);
    try {
      const buildingRaw = item.data?.data
        ? (JSON.parse(item.data.data) as { preferred_building_id?: string | null })
        : null;
      await recordTransaction({
        orgId: orgId as string,
        itemId: id,
        buildingId: buildingRaw?.preferred_building_id ?? null,
        type: type as TransactionType,
        quantity: qty,
        notes: notes.trim() || null,
      });
      await queryClient.invalidateQueries();
      router.back();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not record");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Stack.Screen options={{ title }} />
      <View style={{ gap: Spacing.md }}>
        <AppText variant="heading">{item.data?.name ?? ""}</AppText>
        <AppText variant="secondary">
          On hand: {available} {item.data?.unit_of_measure ?? ""}
        </AppText>
        <TextField
          label={isReceive ? "Quantity received" : "Quantity used"}
          value={quantity}
          onChangeText={setQuantity}
          keyboardType="number-pad"
          placeholder="0"
          autoFocus
        />
        <TextField
          label="Notes (optional)"
          value={notes}
          onChangeText={setNotes}
          placeholder="e.g. Unit 402 faucet repair — avoid tenant details"
        />
        {wouldGoNegative ? (
          <AppText variant="secondary" color={theme.warning}>
            This is more than the recorded quantity. The transaction will be
            rejected at sync unless your workspace allows negative stock.
          </AppText>
        ) : null}
        {!online ? (
          <AppText variant="secondary" color={theme.pending}>
            You are offline. This will be queued and synced automatically.
          </AppText>
        ) : null}
        {error ? (
          <AppText variant="secondary" color={theme.danger}>
            {error}
          </AppText>
        ) : null}
        <Button
          title={title}
          onPress={() => void handleConfirm()}
          loading={busy}
          disabled={Number.isNaN(qty) || qty <= 0}
        />
      </View>
    </Screen>
  );
}
