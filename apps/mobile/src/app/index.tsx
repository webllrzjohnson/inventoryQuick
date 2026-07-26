import { Redirect } from "expo-router";
import { ActivityIndicator, View } from "react-native";

import { useSession } from "@/features/auth/session";
import { useWorkspace } from "@/features/workspace/workspace";

export default function Gate() {
  const { session, initialized } = useSession();
  const { loaded, orgId } = useWorkspace();

  if (!initialized || (session && !loaded)) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  if (!session) {
    return <Redirect href="/(auth)/welcome" />;
  }
  if (!orgId) {
    return <Redirect href="/create-workspace" />;
  }
  return <Redirect href="/(tabs)" />;
}
