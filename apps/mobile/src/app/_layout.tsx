import { QueryClientProvider } from "@tanstack/react-query";
import { DarkTheme, DefaultTheme, ThemeProvider } from "expo-router";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useEffect } from "react";
import { useColorScheme } from "react-native";

import { initAuth, useSession } from "@/features/auth/session";
import { loadWorkspace } from "@/features/workspace/workspace";
import { getDb } from "@/lib/db";
import { queryClient } from "@/lib/query";
import { initSync, triggerSync } from "@/lib/sync/sync-manager";

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const { session, initialized } = useSession();

  useEffect(() => {
    void getDb();
    initAuth();
    initSync();
  }, []);

  useEffect(() => {
    if (initialized) {
      void SplashScreen.hideAsync();
    }
  }, [initialized]);

  useEffect(() => {
    if (session) {
      void loadWorkspace().then(() => triggerSync());
    }
  }, [session?.user.id]);

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider value={colorScheme === "dark" ? DarkTheme : DefaultTheme}>
        <Stack>
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen name="(auth)" options={{ headerShown: false }} />
          <Stack.Screen
            name="create-workspace"
            options={{ title: "Create workspace", headerBackVisible: false }}
          />
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="item/new" options={{ title: "New item" }} />
          <Stack.Screen name="item/[id]/index" options={{ title: "Item" }} />
          <Stack.Screen
            name="item/[id]/action"
            options={{ presentation: "modal", title: "Record" }}
          />
          <Stack.Screen name="building/new" options={{ title: "New building" }} />
          <Stack.Screen
            name="location/new"
            options={{ title: "New location" }}
          />
          <Stack.Screen name="reorder" options={{ title: "Reorder list" }} />
        </Stack>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
