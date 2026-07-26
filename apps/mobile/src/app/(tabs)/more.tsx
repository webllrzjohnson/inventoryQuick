import { can } from "@inventory/shared";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Alert, Platform, ScrollView, StyleSheet, View } from "react-native";

import { AppText, Button, Card, Screen } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { signOut, useSession } from "@/features/auth/session";
import {
  buildExportCsv,
  shareCsv,
  type ExportKind,
} from "@/features/export/csv";
import { ensureNotificationPermission } from "@/features/notifications/low-stock";
import { useWorkspace } from "@/features/workspace/workspace";
import { useTheme } from "@/hooks/use-theme";
import { triggerSync, useSyncStore } from "@/lib/sync/sync-manager";

export default function MoreScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { session } = useSession();
  const { orgId, orgName, role } = useWorkspace();
  const { online, pendingCount, failedCount, lastSyncAt, lastError } =
    useSyncStore();
  const [exportBusy, setExportBusy] = useState<ExportKind | null>(null);

  function handleSignOut() {
    const go = () => {
      void signOut().then(() => router.replace("/(auth)/welcome"));
    };
    if (Platform.OS === "web") {
      if (
        globalThis.confirm?.(
          "Sign out? You will need to sign in again to sync.",
        )
      ) {
        go();
      }
      return;
    }
    Alert.alert("Sign out", "You will need to sign in again to sync.", [
      { text: "Cancel", style: "cancel" },
      { text: "Sign out", style: "destructive", onPress: go },
    ]);
  }

  async function handleExport(kind: ExportKind) {
    if (!orgId) return;
    if (role && !can(role, "export_data")) {
      Alert.alert("Not allowed", "Your role cannot export data.");
      return;
    }
    setExportBusy(kind);
    try {
      const { filename, csv } = await buildExportCsv(orgId, kind);
      await shareCsv(filename, csv);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Could not export";
      if (Platform.OS === "web") {
        globalThis.alert?.(message);
      } else {
        Alert.alert("Export failed", message);
      }
    } finally {
      setExportBusy(null);
    }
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
          {Platform.OS !== "web" ? (
            <Button
              title="Enable low-stock alerts"
              variant="secondary"
              onPress={() =>
                void ensureNotificationPermission().then((ok) => {
                  if (!ok) {
                    Alert.alert(
                      "Permission needed",
                      "Allow notifications in system settings to get low-stock alerts.",
                    );
                  } else {
                    Alert.alert(
                      "Alerts on",
                      "You will be notified when more items drop to low stock after sync.",
                    );
                  }
                })
              }
            />
          ) : null}
        </Card>

        <AppText variant="heading">Workspace</AppText>
        <Card style={{ gap: Spacing.sm }}>
          <Button
            title="Reorder list"
            variant="secondary"
            onPress={() => router.push("/reorder")}
          />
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

        <AppText variant="heading">Export</AppText>
        <Card style={{ gap: Spacing.sm }}>
          <Button
            title="Export inventory CSV"
            variant="secondary"
            loading={exportBusy === "inventory"}
            onPress={() => void handleExport("inventory")}
          />
          <Button
            title="Export reorder CSV"
            variant="secondary"
            loading={exportBusy === "reorder"}
            onPress={() => void handleExport("reorder")}
          />
          <Button
            title="Export transactions CSV"
            variant="secondary"
            loading={exportBusy === "transactions"}
            onPress={() => void handleExport("transactions")}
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
