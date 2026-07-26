import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";

import { AppText, Button, Screen } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";

export default function Welcome() {
  const router = useRouter();
  const theme = useTheme();

  return (
    <Screen>
      <View style={styles.hero}>
        <AppText variant="title" style={{ textAlign: "center" }}>
          InventoryQuick
        </AppText>
        <AppText
          variant="secondary"
          style={{ textAlign: "center", maxWidth: 300 }}
        >
          Parts and supplies inventory built for building maintenance. Works
          even in the basement with no signal.
        </AppText>
      </View>
      <View style={styles.actions}>
        <Button
          title="Create account"
          onPress={() => router.push("/(auth)/register")}
        />
        <Button
          title="Sign in"
          variant="secondary"
          onPress={() => router.push("/(auth)/sign-in")}
        />
        <AppText variant="small" style={{ textAlign: "center" }} color={theme.textSecondary}>
          By continuing you agree to the Terms of Service and Privacy Policy.
        </AppText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.md,
  },
  actions: { gap: Spacing.sm, paddingBottom: Spacing.lg },
});
