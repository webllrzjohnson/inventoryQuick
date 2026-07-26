import { CameraView, useCameraPermissions, type BarcodeScanningResult } from "expo-camera";
import { useRouter } from "expo-router";
import { useCallback, useRef, useState } from "react";
import {
  Platform,
  StyleSheet,
  View,
} from "react-native";

import {
  AppText,
  Badge,
  Button,
  Card,
  Screen,
  TextField,
} from "@/components/ui";
import { Radius, Spacing } from "@/constants/theme";
import {
  findItemByBarcode,
  type ItemListRow,
} from "@/features/inventory/local-repo";
import { useWorkspace } from "@/features/workspace/workspace";
import { useTheme } from "@/hooks/use-theme";

/**
 * Scan tab: camera barcode/QR when available, plus always-on manual entry
 * (needed in basements with dim light, and on web where camera support varies).
 */
export default function ScanScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { orgId } = useWorkspace();
  const [permission, requestPermission] = useCameraPermissions();
  const [manualCode, setManualCode] = useState("");
  const [torch, setTorch] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [matched, setMatched] = useState<ItemListRow | null>(null);
  const [lastCode, setLastCode] = useState<string | null>(null);
  const lockRef = useRef(false);

  const resolveCode = useCallback(
    async (raw: string) => {
      if (!orgId || lockRef.current) return;
      const code = raw.trim();
      if (!code) return;

      lockRef.current = true;
      setBusy(true);
      setError(null);
      setLastCode(code);
      try {
        const item = await findItemByBarcode(orgId, code);
        if (!item) {
          setMatched(null);
          setError(`No item with barcode “${code}”.`);
          return;
        }
        setMatched(item);
      } finally {
        setBusy(false);
        // Short cooldown so continuous camera scans don't spam lookups.
        setTimeout(() => {
          lockRef.current = false;
        }, 1500);
      }
    },
    [orgId],
  );

  function onBarcodeScanned(result: BarcodeScanningResult) {
    void resolveCode(result.data);
  }

  function openItem() {
    if (!matched) return;
    router.push({ pathname: "/item/[id]", params: { id: matched.id } });
  }

  function useItem() {
    if (!matched) return;
    router.push({
      pathname: "/item/[id]/action",
      params: { id: matched.id, type: "used" },
    });
  }

  function receiveItem() {
    if (!matched) return;
    router.push({
      pathname: "/item/[id]/action",
      params: { id: matched.id, type: "received" },
    });
  }

  function createWithBarcode() {
    router.push({
      pathname: "/item/new",
      params: lastCode ? { barcode: lastCode } : undefined,
    });
  }

  if (!orgId) return null;

  const showCamera =
    Platform.OS !== "web" && permission?.granted === true;

  return (
    <Screen padded={false}>
      <View style={[styles.root, { backgroundColor: theme.background }]}>
        {showCamera ? (
          <View style={styles.cameraWrap}>
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              enableTorch={torch}
              barcodeScannerSettings={{
                barcodeTypes: [
                  "qr",
                  "ean13",
                  "ean8",
                  "upc_a",
                  "upc_e",
                  "code128",
                  "code39",
                ],
              }}
              onBarcodeScanned={onBarcodeScanned}
            />
            <View style={styles.viewfinder} pointerEvents="none" />
            <View style={styles.cameraActions}>
              <Button
                title={torch ? "Torch off" : "Torch on"}
                variant="secondary"
                onPress={() => setTorch((t) => !t)}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        ) : (
          <Card style={{ gap: Spacing.sm, margin: Spacing.md }}>
            <AppText variant="heading">Scan barcode</AppText>
            {Platform.OS === "web" ? (
              <AppText variant="secondary">
                Camera scanning runs on iOS and Android. Enter a barcode below
                to look up an item.
              </AppText>
            ) : !permission?.granted ? (
              <>
                <AppText variant="secondary">
                  Camera access is needed to scan barcodes in the field.
                </AppText>
                <Button
                  title="Allow camera"
                  onPress={() => void requestPermission()}
                />
              </>
            ) : null}
          </Card>
        )}

        <View style={styles.panel}>
          <TextField
            label="Or type barcode / QR"
            value={manualCode}
            onChangeText={setManualCode}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="Scan or type code"
            returnKeyType="search"
            onSubmitEditing={() => void resolveCode(manualCode)}
          />
          <Button
            title="Look up"
            onPress={() => void resolveCode(manualCode)}
            loading={busy}
            disabled={manualCode.trim().length === 0}
          />

          {matched ? (
            <Card style={{ gap: Spacing.sm }}>
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <AppText variant="heading">{matched.name}</AppText>
                {matched.is_low_stock === 1 ? (
                  <Badge kind="low" label="LOW" />
                ) : null}
              </View>
              <AppText variant="secondary">
                {matched.total_quantity} {matched.unit_of_measure}
                {matched.barcode ? ` · ${matched.barcode}` : ""}
              </AppText>
              <View style={styles.row}>
                <Button title="Use" onPress={useItem} style={{ flex: 1 }} />
                <Button
                  title="Receive"
                  variant="secondary"
                  onPress={receiveItem}
                  style={{ flex: 1 }}
                />
              </View>
              <Button title="View item" variant="ghost" onPress={openItem} />
            </Card>
          ) : null}

          {error && !matched ? (
            <Card style={{ gap: Spacing.sm }}>
              <AppText color={theme.warning}>{error}</AppText>
              {lastCode ? (
                <AppText variant="small">Code: {lastCode}</AppText>
              ) : null}
              <Button
                title="Create item"
                variant="secondary"
                onPress={createWithBarcode}
              />
            </Card>
          ) : null}
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  cameraWrap: {
    height: 280,
    margin: Spacing.md,
    borderRadius: Radius.md,
    overflow: "hidden",
    backgroundColor: "#000",
  },
  viewfinder: {
    position: "absolute",
    top: "30%",
    left: "15%",
    right: "15%",
    height: 100,
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.85)",
    borderRadius: Radius.sm,
  },
  cameraActions: {
    position: "absolute",
    left: Spacing.sm,
    right: Spacing.sm,
    bottom: Spacing.sm,
    flexDirection: "row",
  },
  panel: {
    paddingHorizontal: Spacing.md,
    gap: Spacing.md,
    paddingBottom: Spacing.xl,
  },
  row: { flexDirection: "row", gap: Spacing.sm },
});
