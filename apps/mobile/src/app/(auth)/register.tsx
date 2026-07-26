import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { registerSchema } from "@inventory/shared";

import { AppText, Button, Screen, TextField } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { supabase } from "@/lib/supabase";

export default function Register() {
  const router = useRouter();
  const theme = useTheme();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleRegister() {
    setError(null);
    const parsed = registerSchema.safeParse({ email, password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check your details");
      return;
    }
    setBusy(true);
    try {
      const { data, error: err } = await supabase.auth.signUp({
        email: parsed.data.email,
        password: parsed.data.password,
      });
      if (err) {
        setError(err.message);
        return;
      }
      if (!data.session) {
        // Email confirmation is required before the first sign-in.
        router.replace({
          pathname: "/(auth)/verify-email",
          params: { email: parsed.data.email },
        });
        return;
      }
      router.replace("/");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <View style={{ gap: Spacing.md }}>
        <TextField
          label="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          placeholder="you@example.com"
        />
        <TextField
          label="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="new-password"
          placeholder="At least 8 characters"
        />
        {error ? (
          <AppText variant="secondary" color={theme.danger}>
            {error}
          </AppText>
        ) : null}
        <Button
          title="Create account"
          onPress={() => void handleRegister()}
          loading={busy}
          disabled={email.trim().length === 0 || password.length === 0}
        />
      </View>
    </Screen>
  );
}
