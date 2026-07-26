import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { AppText, Button, Screen } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { supabase } from "@/lib/supabase";

export default function VerifyEmail() {
  const router = useRouter();
  const { email } = useLocalSearchParams<{ email?: string }>();
  const [resent, setResent] = useState(false);

  async function resend() {
    if (!email) return;
    await supabase.auth.resend({ type: "signup", email });
    setResent(true);
  }

  return (
    <Screen>
      <View style={{ gap: Spacing.md, flex: 1, justifyContent: "center" }}>
        <AppText variant="heading" style={{ textAlign: "center" }}>
          Check your inbox
        </AppText>
        <AppText variant="secondary" style={{ textAlign: "center" }}>
          We sent a confirmation link{email ? ` to ${email}` : ""}. Open it,
          then sign in.
        </AppText>
        <Button
          title="Back to sign in"
          onPress={() => router.replace("/(auth)/sign-in")}
        />
        <Button
          title={resent ? "Sent again" : "Resend email"}
          variant="secondary"
          disabled={resent || !email}
          onPress={() => void resend()}
        />
      </View>
    </Screen>
  );
}
