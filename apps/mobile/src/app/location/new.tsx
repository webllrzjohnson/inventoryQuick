import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { ScrollView } from "react-native";

import {
  AppText,
  Button,
  ChoiceChips,
  Screen,
  TextField,
} from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { createStorageLocation } from "@/features/inventory/actions";
import {
  listBuildings,
  listLocations,
} from "@/features/inventory/local-repo";
import { useWorkspace } from "@/features/workspace/workspace";
import { useTheme } from "@/hooks/use-theme";
import { queryClient } from "@/lib/query";

const KINDS = [
  { value: "room", label: "Room" },
  { value: "cabinet", label: "Cabinet" },
  { value: "shelf", label: "Shelf" },
  { value: "bin", label: "Bin" },
  { value: "vehicle", label: "Vehicle" },
  { value: "other", label: "Other" },
] as const;

type Kind = (typeof KINDS)[number]["value"];

export default function NewLocation() {
  const router = useRouter();
  const theme = useTheme();
  const { orgId } = useWorkspace();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<Kind | null>("shelf");
  const [buildingId, setBuildingId] = useState<string | null>(null);
  const [parentId, setParentId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const buildings = useQuery({
    queryKey: ["buildings", orgId],
    queryFn: () => listBuildings(orgId as string),
    enabled: Boolean(orgId),
  });

  const selectedBuilding = buildingId ?? buildings.data?.[0]?.id ?? null;

  const locations = useQuery({
    queryKey: ["locations", orgId, selectedBuilding],
    queryFn: () => listLocations(orgId as string, selectedBuilding),
    enabled: Boolean(orgId && selectedBuilding),
  });

  const buildingOptions = useMemo(
    () =>
      (buildings.data ?? []).map((b) => ({ value: b.id, label: b.name })),
    [buildings.data],
  );

  const parentOptions = useMemo(
    () =>
      (locations.data ?? []).map((l) => ({ value: l.id, label: l.label })),
    [locations.data],
  );

  if (!orgId) return null;

  async function handleCreate() {
    setError(null);
    if (name.trim().length === 0) {
      setError("Location name is required");
      return;
    }
    if (!selectedBuilding) {
      setError("Create a building first");
      return;
    }
    setBusy(true);
    try {
      await createStorageLocation({
        orgId: orgId as string,
        buildingId: selectedBuilding,
        name,
        kind: kind ?? "other",
        parentId,
      });
      await queryClient.invalidateQueries();
      router.back();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not create the location. Are you online?",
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
        <AppText variant="secondary">
          Storage areas live under a building. Nest shelves or bins under a
          parent room when you need hierarchy.
        </AppText>
        {buildingOptions.length === 0 ? (
          <AppText color={theme.warning}>
            Add a building before creating storage locations.
          </AppText>
        ) : (
          <ChoiceChips
            label="Building"
            options={buildingOptions}
            value={selectedBuilding}
            onChange={(id) => {
              setBuildingId(id);
              setParentId(null);
            }}
          />
        )}
        <TextField
          label="Location name"
          value={name}
          onChangeText={setName}
          placeholder="e.g. Shop Shelf A"
        />
        <ChoiceChips
          label="Kind"
          options={[...KINDS]}
          value={kind}
          onChange={setKind}
        />
        {parentOptions.length > 0 ? (
          <ChoiceChips
            label="Parent location (optional)"
            options={parentOptions}
            value={parentId}
            onChange={setParentId}
          />
        ) : null}
        {error ? (
          <AppText variant="secondary" color={theme.danger}>
            {error}
          </AppText>
        ) : null}
        <Button
          title="Create location"
          onPress={() => void handleCreate()}
          loading={busy}
          disabled={name.trim().length === 0 || !selectedBuilding}
        />
      </ScrollView>
    </Screen>
  );
}
