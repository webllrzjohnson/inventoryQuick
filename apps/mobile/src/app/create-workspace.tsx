import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { workspaceCreateSchema } from "@inventory/shared";

import { AppText, Button, Screen, TextField } from "@/components/ui";
import { signOut } from "@/features/auth/session";
import { createWorkspace } from "@/features/workspace/workspace";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";

export default function CreateWorkspace() {
  const router = useRouter();
  const theme = useTheme();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleCreate() {
    setError(null);
    const parsed = workspaceCreateSchema.safeParse({ name });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid name");
      return;
    }
    setBusy(true);
    try {
      await createWorkspace(parsed.data.name);
      router.replace("/(tabs)");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create workspace");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <View style={{ gap: Spacing.md }}>
        <AppText variant="secondary">
          A workspace holds your buildings and inventory. Name it after your
          company, property, or yourself.
        </AppText>
        <TextField
          label="Workspace name"
          value={name}
          onChangeText={setName}
          placeholder="e.g. Maple Property Services"
        />
        {error ? (
          <AppText variant="secondary" color={theme.danger}>
            {error}
          </AppText>
        ) : null}
        <Button
          title="Create workspace"
          onPress={() => void handleCreate()}
          loading={busy}
          disabled={name.trim().length < 2}
        />
        <Button
          title="Sign out"
          variant="ghost"
          onPress={() => {
            void signOut().then(() => router.replace("/(auth)/welcome"));
          }}
        />
      </View>
    </Screen>
  );
}
