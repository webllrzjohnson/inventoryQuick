import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView, View } from "react-native";

import { AppText, Button, Screen, TextField } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { createItem } from "@/features/inventory/actions";
import { listBuildings } from "@/features/inventory/local-repo";
import { useWorkspace } from "@/features/workspace/workspace";
import { useTheme } from "@/hooks/use-theme";
import { queryClient } from "@/lib/query";

export default function NewItem() {
  const router = useRouter();
  const theme = useTheme();
  const { orgId } = useWorkspace();
  const params = useLocalSearchParams<{ barcode?: string }>();
  const [name, setName] = useState("");
  const [minStock, setMinStock] = useState("0");
  const [initialQty, setInitialQty] = useState("");
  const [unit, setUnit] = useState("each");
  const [barcode, setBarcode] = useState(params.barcode ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const buildings = useQuery({
    queryKey: ["buildings", orgId],
    queryFn: () => listBuildings(orgId as string),
    enabled: Boolean(orgId),
  });
  const buildingId = buildings.data?.[0]?.id ?? null;

  if (!orgId) return null;

  async function handleCreate() {
    setError(null);
    const min = Number.parseInt(minStock || "0", 10);
    const initial = Number.parseInt(initialQty || "0", 10);
    if (name.trim().length === 0) {
      setError("Item name is required");
      return;
    }
    if (Number.isNaN(min) || min < 0 || Number.isNaN(initial) || initial < 0) {
      setError("Quantities must be whole numbers");
      return;
    }
    setBusy(true);
    try {
      await createItem({
        orgId: orgId as string,
        name,
        minStock: min,
        unitOfMeasure: unit.trim() || "each",
        barcode: barcode || null,
        preferredBuildingId: buildingId,
        initialQuantity: initial,
      });
      await queryClient.invalidateQueries();
      router.back();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not create the item. Are you online?",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen padded={false}>
      <ScrollView
        contentContainerStyle={{ padding: Spacing.md, gap: Spacing.md }}
        keyboardShouldPersistTaps="handled"
      >
        <TextField
          label="Item name"
          value={name}
          onChangeText={setName}
          placeholder="e.g. LED Bulb 9W"
        />
        <View style={{ flexDirection: "row", gap: Spacing.sm }}>
          <TextField
            label="Minimum stock"
            value={minStock}
            onChangeText={setMinStock}
            keyboardType="number-pad"
            style={{ flex: 1 }}
          />
          <TextField
            label="Starting quantity"
            value={initialQty}
            onChangeText={setInitialQty}
            keyboardType="number-pad"
            placeholder="0"
            style={{ flex: 1 }}
          />
        </View>
        <TextField
          label="Unit of measure"
          value={unit}
          onChangeText={setUnit}
          placeholder="each"
        />
        <TextField
          label="Barcode (optional)"
          value={barcode}
          onChangeText={setBarcode}
          autoCapitalize="none"
          placeholder="Scan or type"
        />
        {error ? (
          <AppText variant="secondary" color={theme.danger}>
            {error}
          </AppText>
        ) : null}
        <Button
          title="Create item"
          onPress={() => void handleCreate()}
          loading={busy}
          disabled={name.trim().length === 0}
        />
        <AppText variant="small">
          Creating items requires a connection. Recording stock in and out
          works offline.
        </AppText>
      </ScrollView>
    </Screen>
  );
}
