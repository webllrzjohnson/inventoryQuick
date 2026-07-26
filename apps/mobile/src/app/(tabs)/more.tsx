import { useRouter } from "expo-router";
import { Alert, Platform, ScrollView, StyleSheet, View } from "react-native";

import { AppText, Button, Card, Screen } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { signOut, useSession } from "@/features/auth/session";
import { useWorkspace } from "@/features/workspace/workspace";
import { useTheme } from "@/hooks/use-theme";
import { triggerSync, useSyncStore } from "@/lib/sync/sync-manager";

export default function MoreScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { session } = useSession();
  const { orgName, role } = useWorkspace();
  const { online, pendingCount, failedCount, lastSyncAt, lastError } =
    useSyncStore();

  function handleSignOut() {
    const go = () => {
      void signOut().then(() => router.replace("/(auth)/welcome"));
    };
    if (Platform.OS === "web") {
      if (globalThis.confirm?.("Sign out? You will need to sign in again to sync.")) {
        go();
      }
      return;
    }
    Alert.alert("Sign out", "You will need to sign in again to sync.", [
      { text: "Cancel", style: "cancel" },
      { text: "Sign out", style: "destructive", onPress: go },
    ]);
  }

  return (
    <Screen padded={false}>
      <ScrollView contentContainerStyle={styles.content}>
        <AppText variant="heading">Account</AppText>
        <Card style={{ gap: Spacing.xs }}>
          <AppText>{session?.user.email ?? "Signed in"}</AppText>
          <AppText variant="small">
            Workspace: {orgName ?? "—"}
            {role ? ` · ${role}` : ""}
          </AppText>
        </Card>

        <AppText variant="heading">Sync</AppText>
        <Card style={{ gap: Spacing.sm }}>
          <AppText variant="secondary">
            {online ? "Online" : "Offline"} · {pendingCount} pending ·{" "}
            {failedCount} failed
          </AppText>
          {lastSyncAt ? (
            <AppText variant="small">
              Last sync {new Date(lastSyncAt).toLocaleString()}
            </AppText>
          ) : null}
          {lastError ? (
            <AppText variant="small" color={theme.danger}>
              {lastError}
            </AppText>
          ) : null}
          <Button
            title="Sync now"
            variant="secondary"
            onPress={() => void triggerSync()}
          />
        </Card>

        <AppText variant="heading">Workspace</AppText>
        <Card style={{ gap: Spacing.sm }}>
          <Button
            title="Add building"
            variant="secondary"
            onPress={() => router.push("/building/new")}
          />
          <Button
            title="Add location"
            variant="secondary"
            onPress={() => router.push("/location/new")}
          />
          <Button
            title="Add item"
            variant="secondary"
            onPress={() => router.push("/item/new")}
          />
        </Card>

        <View style={{ gap: Spacing.sm, marginTop: Spacing.md }}>
          <Button title="Sign out" variant="danger" onPress={handleSignOut} />
          <AppText variant="small" style={{ textAlign: "center" }}>
            InventoryQuick · Free plan · v0.1.0
          </AppText>
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: Spacing.md,
    gap: Spacing.md,
    paddingBottom: Spacing.xl * 2,
  },
});
