import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView, View } from "react-native";

import {
  AppText,
  Button,
  ChoiceChips,
  Screen,
  TextField,
} from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { createItem } from "@/features/inventory/actions";
import {
  listBuildings,
  listCategories,
} from "@/features/inventory/local-repo";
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
  const [reorderQty, setReorderQty] = useState("");
  const [initialQty, setInitialQty] = useState("");
  const [unit, setUnit] = useState("each");
  const [barcode, setBarcode] = useState(params.barcode ?? "");
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const buildings = useQuery({
    queryKey: ["buildings", orgId],
    queryFn: () => listBuildings(orgId as string),
    enabled: Boolean(orgId),
  });
  const categories = useQuery({
    queryKey: ["categories", orgId],
    queryFn: () => listCategories(orgId as string),
    enabled: Boolean(orgId),
  });
  const buildingId = buildings.data?.[0]?.id ?? null;

  if (!orgId) return null;

  async function handleCreate() {
    setError(null);
    const min = Number.parseInt(minStock || "0", 10);
    const initial = Number.parseInt(initialQty || "0", 10);
    const reorder =
      reorderQty.trim() === ""
        ? null
        : Number.parseInt(reorderQty, 10);
    if (name.trim().length === 0) {
      setError("Item name is required");
      return;
    }
    if (
      Number.isNaN(min) ||
      min < 0 ||
      Number.isNaN(initial) ||
      initial < 0 ||
      (reorder !== null && (Number.isNaN(reorder) || reorder < 0))
    ) {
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
        categoryId,
        preferredBuildingId: buildingId,
        reorderQty: reorder,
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

  const categoryOptions = (categories.data ?? []).map((c) => ({
    value: c.id,
    label: c.name,
  }));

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
        {categoryOptions.length > 0 ? (
          <ChoiceChips
            label="Category (optional)"
            options={categoryOptions}
            value={categoryId}
            onChange={setCategoryId}
          />
        ) : null}
        <View style={{ flexDirection: "row", gap: Spacing.sm }}>
          <TextField
            label="Minimum stock"
            value={minStock}
            onChangeText={setMinStock}
            keyboardType="number-pad"
            style={{ flex: 1 }}
          />
          <TextField
            label="Reorder qty"
            value={reorderQty}
            onChangeText={setReorderQty}
            keyboardType="number-pad"
            placeholder="auto"
            style={{ flex: 1 }}
          />
        </View>
        <TextField
          label="Starting quantity"
          value={initialQty}
          onChangeText={setInitialQty}
          keyboardType="number-pad"
          placeholder="0"
        />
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
          works offline. Leave reorder qty blank to suggest the shortage to
          minimum.
        </AppText>
      </ScrollView>
    </Screen>
  );
}
