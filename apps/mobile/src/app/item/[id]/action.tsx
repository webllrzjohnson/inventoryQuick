import { useQuery } from "@tanstack/react-query";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { ScrollView, View } from "react-native";

import type { TransactionType } from "@inventory/shared";

import {
  AppText,
  Button,
  ChoiceChips,
  Screen,
  TextField,
} from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { recordTransaction } from "@/features/inventory/actions";
import {
  getItem,
  listBuildings,
  listLocations,
} from "@/features/inventory/local-repo";
import { useWorkspace } from "@/features/workspace/workspace";
import { useTheme } from "@/hooks/use-theme";
import { queryClient } from "@/lib/query";
import { useSyncStore } from "@/lib/sync/sync-manager";

type ActionType =
  | "received"
  | "used"
  | "transfer"
  | "count_adjustment"
  | "returned"
  | "damaged"
  | "disposed"
  | "correction";

const TITLES: Record<ActionType, string> = {
  received: "Receive stock",
  used: "Use stock",
  transfer: "Transfer stock",
  count_adjustment: "Adjust count",
  returned: "Return stock",
  damaged: "Mark damaged",
  disposed: "Dispose stock",
  correction: "Correct count",
};

export default function ItemAction() {
  const router = useRouter();
  const theme = useTheme();
  const { id, type } = useLocalSearchParams<{ id: string; type: ActionType }>();
  const { orgId } = useWorkspace();
  const { online } = useSyncStore();
  const [quantity, setQuantity] = useState("");
  const [notes, setNotes] = useState("");
  const [buildingId, setBuildingId] = useState<string | null>(null);
  const [locationId, setLocationId] = useState<string | null>(null);
  const [destBuildingId, setDestBuildingId] = useState<string | null>(null);
  const [destLocationId, setDestLocationId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const item = useQuery({
    queryKey: ["item", orgId, id],
    queryFn: () => getItem(orgId as string, id),
    enabled: Boolean(orgId && id),
  });

  const buildings = useQuery({
    queryKey: ["buildings", orgId],
    queryFn: () => listBuildings(orgId as string),
    enabled: Boolean(orgId),
  });

  const preferredBuilding = useMemo(() => {
    if (!item.data?.data) return null;
    try {
      const raw = JSON.parse(item.data.data) as {
        preferred_building_id?: string | null;
      };
      return raw.preferred_building_id ?? null;
    } catch {
      return null;
    }
  }, [item.data?.data]);

  const sourceBuilding =
    buildingId ?? preferredBuilding ?? buildings.data?.[0]?.id ?? null;
  const destBuilding =
    destBuildingId ??
    buildings.data?.find((b) => b.id !== sourceBuilding)?.id ??
    buildings.data?.[0]?.id ??
    null;

  const sourceLocations = useQuery({
    queryKey: ["locations", orgId, sourceBuilding],
    queryFn: () => listLocations(orgId as string, sourceBuilding),
    enabled: Boolean(orgId && sourceBuilding),
  });

  const destLocations = useQuery({
    queryKey: ["locations", orgId, destBuilding],
    queryFn: () => listLocations(orgId as string, destBuilding),
    enabled: Boolean(orgId && destBuilding && type === "transfer"),
  });

  const buildingOptions = useMemo(
    () =>
      (buildings.data ?? []).map((b) => ({ value: b.id, label: b.name })),
    [buildings.data],
  );

  const sourceLocationOptions = useMemo(
    () =>
      (sourceLocations.data ?? []).map((l) => ({
        value: l.id,
        label: l.label,
      })),
    [sourceLocations.data],
  );

  const destLocationOptions = useMemo(
    () =>
      (destLocations.data ?? []).map((l) => ({
        value: l.id,
        label: l.label,
      })),
    [destLocations.data],
  );

  if (!orgId || !id || !type || !(type in TITLES)) return null;

  const title = TITLES[type];
  const isAdjust = type === "count_adjustment" || type === "correction";
  const isTransfer = type === "transfer";
  const qty = Number.parseInt(quantity || "0", 10);
  const available = item.data?.total_quantity ?? 0;
  const wouldGoNegative =
    (type === "used" ||
      type === "damaged" ||
      type === "disposed" ||
      isTransfer) &&
    qty > available;

  const qtyValid = isAdjust
    ? !Number.isNaN(qty) && qty !== 0
    : !Number.isNaN(qty) && qty > 0;

  async function handleConfirm() {
    setError(null);
    if (!qtyValid) {
      setError(
        isAdjust
          ? "Enter a non-zero adjustment (use + or −)"
          : "Enter a quantity greater than zero",
      );
      return;
    }
    if (isTransfer) {
      if (!sourceBuilding || !destBuilding) {
        setError("Pick source and destination buildings");
        return;
      }
      if (sourceBuilding === destBuilding && locationId === destLocationId) {
        setError("Source and destination must differ");
        return;
      }
    }
    setBusy(true);
    try {
      await recordTransaction({
        orgId: orgId as string,
        itemId: id,
        buildingId: sourceBuilding,
        locationId,
        destBuildingId: isTransfer ? destBuilding : null,
        destLocationId: isTransfer ? destLocationId : null,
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

  const qtyLabel = isAdjust
    ? "Adjustment (+/−)"
    : isTransfer
      ? "Quantity to move"
      : type === "received" || type === "returned"
        ? "Quantity"
        : type === "damaged"
          ? "Quantity damaged"
          : type === "disposed"
            ? "Quantity disposed"
            : "Quantity used";

  return (
    <Screen padded={false}>
      <Stack.Screen options={{ title }} />
      <ScrollView
        contentContainerStyle={{ padding: Spacing.md, gap: Spacing.md }}
        keyboardShouldPersistTaps="handled"
      >
        <AppText variant="heading">{item.data?.name ?? ""}</AppText>
        <AppText variant="secondary">
          On hand: {available} {item.data?.unit_of_measure ?? ""}
        </AppText>

        {buildingOptions.length > 0 ? (
          <ChoiceChips
            label={isTransfer ? "From building" : "Building"}
            options={buildingOptions}
            value={sourceBuilding}
            onChange={(v) => {
              setBuildingId(v);
              setLocationId(null);
            }}
          />
        ) : null}

        {sourceLocationOptions.length > 0 ? (
          <ChoiceChips
            label={isTransfer ? "From location" : "Location (optional)"}
            options={sourceLocationOptions}
            value={locationId}
            onChange={setLocationId}
          />
        ) : null}

        {isTransfer ? (
          <>
            <ChoiceChips
              label="To building"
              options={buildingOptions}
              value={destBuilding}
              onChange={(v) => {
                setDestBuildingId(v);
                setDestLocationId(null);
              }}
            />
            {destLocationOptions.length > 0 ? (
              <ChoiceChips
                label="To location (optional)"
                options={destLocationOptions}
                value={destLocationId}
                onChange={setDestLocationId}
              />
            ) : null}
          </>
        ) : null}

        <TextField
          label={qtyLabel}
          value={quantity}
          onChangeText={setQuantity}
          keyboardType={isAdjust ? "default" : "number-pad"}
          placeholder={isAdjust ? "e.g. -2 or 5" : "0"}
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
          disabled={!qtyValid}
        />
      </ScrollView>
    </Screen>
  );
}
