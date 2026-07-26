import "react-native-url-polyfill/auto";

import { createClient } from "@supabase/supabase-js";
import * as SecureStore from "expo-secure-store";
import { AppState, Platform } from "react-native";

import { ENV } from "./env";

/**
 * Session persistence in the device keychain / EncryptedSharedPreferences.
 * Never AsyncStorage: tokens grant access to the whole workspace.
 * On web (dev/testing only) SecureStore does not exist; use localStorage
 * when available, otherwise an in-memory map (SSR / first paint).
 */
const memoryStore = new Map<string, string>();

function webStorage() {
  const hasLocal =
    typeof globalThis !== "undefined" &&
    typeof globalThis.localStorage !== "undefined";
  return {
    getItem: async (key: string) =>
      hasLocal ? globalThis.localStorage.getItem(key) : (memoryStore.get(key) ?? null),
    setItem: async (key: string, value: string) => {
      if (hasLocal) globalThis.localStorage.setItem(key, value);
      else memoryStore.set(key, value);
    },
    removeItem: async (key: string) => {
      if (hasLocal) globalThis.localStorage.removeItem(key);
      else memoryStore.delete(key);
    },
  };
}

const secureStorage =
  Platform.OS === "web"
    ? webStorage()
    : {
        getItem: (key: string) => SecureStore.getItemAsync(key),
        setItem: async (key: string, value: string) => {
          await SecureStore.setItemAsync(key, value);
        },
        removeItem: async (key: string) => {
          await SecureStore.deleteItemAsync(key);
        },
      };

export const supabase = createClient(ENV.supabaseUrl, ENV.supabaseAnonKey, {
  auth: {
    storage: secureStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

// Refresh tokens only while the app is foregrounded.
AppState.addEventListener("change", (state) => {
  if (state === "active") {
    void supabase.auth.startAutoRefresh();
  } else {
    void supabase.auth.stopAutoRefresh();
  }
});
