import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { FlatList, StyleSheet, TextInput, View } from "react-native";

import { AppText, Badge, Button, EmptyState, ListRow } from "@/components/ui";
import { Radius, Spacing, TouchTarget } from "@/constants/theme";
import { listItems } from "@/features/inventory/local-repo";
import { useWorkspace } from "@/features/workspace/workspace";
import { useTheme } from "@/hooks/use-theme";

export default function Inventory() {
  const router = useRouter();
  const theme = useTheme();
  const { orgId } = useWorkspace();
  const [search, setSearch] = useState("");

  const items = useQuery({
    queryKey: ["items", orgId, search],
    queryFn: () => listItems(orgId as string, search),
    enabled: Boolean(orgId),
  });

  if (!orgId) return null;

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <TextInput
        value={search}
        onChangeText={setSearch}
        placeholder="Search by name or barcode"
        placeholderTextColor={theme.textSecondary}
        accessibilityLabel="Search inventory"
        style={[
          styles.search,
          {
            backgroundColor: theme.card,
            borderColor: theme.border,
            color: theme.text,
          },
        ]}
      />
      <FlatList
        data={items.data ?? []}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingBottom: Spacing.xl }}
        ListEmptyComponent={
          <EmptyState
            title={search ? "No matches" : "No items yet"}
            hint={
              search
                ? "Try a different name or barcode."
                : "Add your first part or supply to get started."
            }
          />
        }
        renderItem={({ item }) => (
          <ListRow
            onPress={() =>
              router.push({ pathname: "/item/[id]", params: { id: item.id } })
            }
            left={
              <>
                <AppText>{item.name}</AppText>
                <AppText variant="small">
                  {item.total_quantity} {item.unit_of_measure}
                  {item.barcode ? ` · ${item.barcode}` : ""}
                </AppText>
              </>
            }
            right={
              <>
                {item.is_low_stock === 1 ? (
                  <Badge kind="low" label="LOW" />
                ) : null}
                {item.has_pending === 1 ? (
                  <Badge kind="pending" label="PENDING" />
                ) : null}
              </>
            }
          />
        )}
        ItemSeparatorComponent={() => <View style={{ height: Spacing.sm }} />}
      />
      <Button title="Add item" onPress={() => router.push("/item/new")} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: Spacing.md, gap: Spacing.md },
  search: {
    minHeight: TouchTarget,
    borderRadius: Radius.sm,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    fontSize: 17,
  },
});
