import type { PropsWithChildren, ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Radius, Spacing, TouchTarget } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";

export function Screen({
  children,
  padded = true,
}: PropsWithChildren<{ padded?: boolean }>) {
  const theme = useTheme();
  return (
    <SafeAreaView
      edges={["bottom"]}
      style={[
        styles.screen,
        { backgroundColor: theme.background },
        padded && { padding: Spacing.md },
      ]}
    >
      {children}
    </SafeAreaView>
  );
}

type TextVariant = "title" | "heading" | "body" | "secondary" | "small";

export function AppText({
  variant = "body",
  color,
  style,
  children,
  ...rest
}: PropsWithChildren<{
  variant?: TextVariant;
  color?: string;
  style?: StyleProp<TextStyle>;
}> &
  React.ComponentProps<typeof Text>) {
  const theme = useTheme();
  const base: TextStyle = {
    title: { fontSize: 28, fontWeight: "700" as const },
    heading: { fontSize: 20, fontWeight: "600" as const },
    body: { fontSize: 17 },
    secondary: { fontSize: 15, color: theme.textSecondary },
    small: { fontSize: 13, color: theme.textSecondary },
  }[variant];
  return (
    <Text
      style={[{ color: theme.text }, base, color ? { color } : null, style]}
      {...rest}
    >
      {children}
    </Text>
  );
}

type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";

export function Button({
  title,
  onPress,
  variant = "primary",
  disabled = false,
  loading = false,
  style,
}: {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const backgrounds: Record<ButtonVariant, string> = {
    primary: theme.primary,
    secondary: theme.card,
    danger: theme.danger,
    ghost: "transparent",
  };
  const textColors: Record<ButtonVariant, string> = {
    primary: theme.onPrimary,
    secondary: theme.text,
    danger: "#FFFFFF",
    ghost: theme.primary,
  };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: backgrounds[variant] },
        variant === "secondary" && {
          borderWidth: 1,
          borderColor: theme.border,
        },
        (pressed || disabled || loading) && { opacity: 0.6 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={textColors[variant]} />
      ) : (
        <Text style={[styles.buttonText, { color: textColors[variant] }]}>
          {title}
        </Text>
      )}
    </Pressable>
  );
}

export function TextField({
  label,
  error,
  style,
  ...rest
}: {
  label: string;
  error?: string | null;
  style?: StyleProp<ViewStyle>;
} & TextInputProps) {
  const theme = useTheme();
  return (
    <View style={[{ gap: Spacing.xs }, style]}>
      <AppText variant="secondary">{label}</AppText>
      <TextInput
        placeholderTextColor={theme.textSecondary}
        accessibilityLabel={label}
        style={[
          styles.input,
          {
            backgroundColor: theme.card,
            borderColor: error ? theme.danger : theme.border,
            color: theme.text,
          },
        ]}
        {...rest}
      />
      {error ? (
        <AppText variant="small" color={theme.danger}>
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

export function Card({
  children,
  style,
}: PropsWithChildren<{ style?: StyleProp<ViewStyle> }>) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.card, borderColor: theme.border },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export type BadgeKind = "low" | "pending" | "failed" | "ok";

export function Badge({ kind, label }: { kind: BadgeKind; label: string }) {
  const theme = useTheme();
  const palette: Record<BadgeKind, { bg: string; fg: string }> = {
    low: { bg: theme.warningBg, fg: theme.warning },
    pending: { bg: theme.pendingBg, fg: theme.pending },
    failed: { bg: theme.warningBg, fg: theme.danger },
    ok: { bg: theme.successBg, fg: theme.success },
  };
  const { bg, fg } = palette[kind];
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Text style={[styles.badgeText, { color: fg }]}>{label}</Text>
    </View>
  );
}

export function ListRow({
  onPress,
  left,
  right,
}: {
  onPress?: () => void;
  left: ReactNode;
  right?: ReactNode;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? "button" : undefined}
      style={({ pressed }) => [
        styles.listRow,
        { backgroundColor: theme.card, borderColor: theme.border },
        pressed && { opacity: 0.7 },
      ]}
    >
      <View style={{ flex: 1, gap: 2 }}>{left}</View>
      {right ? <View style={styles.listRowRight}>{right}</View> : null}
    </Pressable>
  );
}

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <View style={styles.empty}>
      <AppText variant="heading" style={{ textAlign: "center" }}>
        {title}
      </AppText>
      {hint ? (
        <AppText variant="secondary" style={{ textAlign: "center" }}>
          {hint}
        </AppText>
      ) : null}
    </View>
  );
}

/** Horizontal wrap of large tappable choices (locations, buildings, kinds). */
export function ChoiceChips<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T | null;
  onChange: (value: T | null) => void;
}) {
  const theme = useTheme();
  return (
    <View style={{ gap: Spacing.xs }}>
      <AppText variant="secondary">{label}</AppText>
      <View style={styles.chips}>
        {options.map((opt) => {
          const selected = value === opt.value;
          return (
            <Pressable
              key={opt.value}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => onChange(selected ? null : opt.value)}
              style={[
                styles.chip,
                {
                  backgroundColor: selected ? theme.primary : theme.card,
                  borderColor: selected ? theme.primary : theme.border,
                },
              ]}
            >
              <Text
                style={{
                  color: selected ? theme.onPrimary : theme.text,
                  fontSize: 15,
                  fontWeight: "600",
                }}
              >
                {opt.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function Stat({ label, value, accent }: { label: string; value: string; accent?: string }) {
  const theme = useTheme();
  return (
    <Card style={styles.stat}>
      <AppText variant="title" color={accent ?? theme.text}>
        {value}
      </AppText>
      <AppText variant="small">{label}</AppText>
    </Card>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  button: {
    minHeight: TouchTarget,
    borderRadius: Radius.md,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: Spacing.md,
  },
  buttonText: { fontSize: 17, fontWeight: "600" },
  input: {
    minHeight: TouchTarget,
    borderRadius: Radius.sm,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    fontSize: 17,
  },
  card: {
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.md,
  },
  badge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    alignSelf: "flex-start",
  },
  badgeText: { fontSize: 12, fontWeight: "700" },
  listRow: {
    minHeight: TouchTarget + 8,
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
  },
  listRowRight: { alignItems: "flex-end", gap: 4 },
  empty: {
    alignItems: "center",
    gap: Spacing.sm,
    paddingVertical: Spacing.xl * 2,
    paddingHorizontal: Spacing.lg,
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.sm,
  },
  chip: {
    minHeight: TouchTarget - 8,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.sm,
    borderWidth: 1,
    justifyContent: "center",
  },
  stat: { flex: 1, gap: 4 },
});
