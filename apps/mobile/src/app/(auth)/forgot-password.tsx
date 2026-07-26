import { useState } from "react";
import { View } from "react-native";

import { AppText, Button, Screen, TextField } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { supabase } from "@/lib/supabase";

export default function ForgotPassword() {
  const theme = useTheme();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleReset() {
    setError(null);
    setBusy(true);
    try {
      const { error: err } = await supabase.auth.resetPasswordForEmail(
        email.trim().toLowerCase(),
      );
      if (err) {
        setError(err.message);
        return;
      }
      setSent(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <View style={{ gap: Spacing.md }}>
        {sent ? (
          <AppText variant="secondary">
            If an account exists for {email.trim()}, a reset link is on its
            way.
          </AppText>
        ) : (
          <>
            <TextField
              label="Email"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              placeholder="you@example.com"
            />
            {error ? (
              <AppText variant="secondary" color={theme.danger}>
                {error}
              </AppText>
            ) : null}
            <Button
              title="Send reset link"
              onPress={() => void handleReset()}
              loading={busy}
              disabled={email.trim().length === 0}
            />
          </>
        )}
      </View>
    </Screen>
  );
}
