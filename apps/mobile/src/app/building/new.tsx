import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { buildingSchema } from "@inventory/shared";

import { AppText, Button, Screen, TextField } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { createBuilding } from "@/features/inventory/actions";
import { useWorkspace } from "@/features/workspace/workspace";
import { useTheme } from "@/hooks/use-theme";
import { queryClient } from "@/lib/query";

export default function NewBuilding() {
  const router = useRouter();
  const theme = useTheme();
  const { orgId } = useWorkspace();
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!orgId) return null;

  async function handleCreate() {
    setError(null);
    const parsed = buildingSchema.safeParse({
      name,
      address: address || null,
      code: code || null,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the details");
      return;
    }
    setBusy(true);
    try {
      await createBuilding({
        orgId: orgId as string,
        name: parsed.data.name,
        address: parsed.data.address ?? null,
        code: parsed.data.code ?? null,
      });
      await queryClient.invalidateQueries();
      router.back();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not create the building. Are you online?",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <View style={{ gap: Spacing.md }}>
        <TextField
          label="Building name"
          value={name}
          onChangeText={setName}
          placeholder="e.g. Maple Towers"
        />
        <TextField
          label="Address (optional)"
          value={address}
          onChangeText={setAddress}
          placeholder="123 Main St"
        />
        <TextField
          label="Internal code (optional)"
          value={code}
          onChangeText={setCode}
          autoCapitalize="characters"
          placeholder="e.g. MT-01"
        />
        {error ? (
          <AppText variant="secondary" color={theme.danger}>
            {error}
          </AppText>
        ) : null}
        <Button
          title="Create building"
          onPress={() => void handleCreate()}
          loading={busy}
          disabled={name.trim().length === 0}
        />
      </View>
    </Screen>
  );
}
