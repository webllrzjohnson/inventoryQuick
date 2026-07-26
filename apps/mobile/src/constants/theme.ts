import { Platform } from "react-native";

export interface ThemeColors {
  text: string;
  textSecondary: string;
  background: string;
  card: string;
  border: string;
  primary: string;
  onPrimary: string;
  danger: string;
  warning: string;
  warningBg: string;
  success: string;
  successBg: string;
  pendingBg: string;
  pending: string;
}

export const Colors: { light: ThemeColors; dark: ThemeColors } = {
  light: {
    text: "#111418",
    textSecondary: "#5B616B",
    background: "#F6F7F9",
    card: "#FFFFFF",
    border: "#E3E6EA",
    primary: "#0F62FE",
    onPrimary: "#FFFFFF",
    danger: "#C6202E",
    warning: "#B25E09",
    warningBg: "#FDF1E2",
    success: "#0E7A3C",
    successBg: "#E6F4EC",
    pendingBg: "#EDF0FF",
    pending: "#3B4CCA",
  },
  dark: {
    text: "#F2F4F7",
    textSecondary: "#9CA3AF",
    background: "#0C0E11",
    card: "#181B20",
    border: "#2A2F36",
    primary: "#4589FF",
    onPrimary: "#0B1220",
    danger: "#FF6B6B",
    warning: "#F2A950",
    warningBg: "#2E2415",
    success: "#4CC38A",
    successBg: "#12291C",
    pendingBg: "#1B2038",
    pending: "#93A5FF",
  },
};

export const Fonts = Platform.select({
  ios: { sans: "system-ui", mono: "ui-monospace" },
  default: { sans: "normal", mono: "monospace" },
});

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
} as const;

/** Minimum touch target for gloved, one-handed use. */
export const TouchTarget = 52;
export const Radius = { sm: 8, md: 12, lg: 16 } as const;
