import { Link, useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { AppText, Button, Screen, TextField } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { supabase } from "@/lib/supabase";

export default function SignIn() {
  const router = useRouter();
  const theme = useTheme();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSignIn() {
    setError(null);
    setBusy(true);
    try {
      const { error: err } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (err) {
        if (err.message.toLowerCase().includes("email not confirmed")) {
          router.push({
            pathname: "/(auth)/verify-email",
            params: { email: email.trim().toLowerCase() },
          });
          return;
        }
        setError(err.message);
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
          autoComplete="current-password"
          placeholder="Your password"
        />
        {error ? (
          <AppText variant="secondary" color={theme.danger}>
            {error}
          </AppText>
        ) : null}
        <Button
          title="Sign in"
          onPress={() => void handleSignIn()}
          loading={busy}
          disabled={email.trim().length === 0 || password.length === 0}
        />
        <Link href="/(auth)/forgot-password" asChild>
          <AppText
            variant="secondary"
            color={theme.primary}
            style={{ textAlign: "center", paddingVertical: Spacing.sm }}
          >
            Forgot password?
          </AppText>
        </Link>
      </View>
    </Screen>
  );
}
