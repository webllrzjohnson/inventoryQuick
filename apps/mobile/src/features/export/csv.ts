import { Platform, Share } from "react-native";

import { rowsToCsv } from "@inventory/shared";

import {
  listItems,
  listTransactions,
} from "@/features/inventory/local-repo";

export type ExportKind = "inventory" | "transactions" | "reorder";

export async function buildExportCsv(
  orgId: string,
  kind: ExportKind,
): Promise<{ filename: string; csv: string }> {
  if (kind === "inventory") {
    const items = await listItems(orgId);
    const csv = rowsToCsv(
      items.map((i) => ({
        name: i.name,
        barcode: i.barcode,
        quantity: i.total_quantity,
        min_stock: i.min_stock,
        unit: i.unit_of_measure,
        low_stock: i.is_low_stock === 1 ? "yes" : "no",
      })),
      [
        { key: "name", header: "Name" },
        { key: "barcode", header: "Barcode" },
        { key: "quantity", header: "Quantity" },
        { key: "min_stock", header: "Min stock" },
        { key: "unit", header: "Unit" },
        { key: "low_stock", header: "Low stock" },
      ],
    );
    return { filename: "inventory.csv", csv };
  }

  if (kind === "reorder") {
    const { listReorderItems } = await import(
      "@/features/inventory/local-repo"
    );
    const items = await listReorderItems(orgId);
    const csv = rowsToCsv(
      items.map((i) => ({
        name: i.name,
        on_hand: i.total_quantity,
        min_stock: i.min_stock,
        order_qty: i.suggested_order,
        unit: i.unit_of_measure,
        category: i.category_name,
        barcode: i.barcode,
      })),
      [
        { key: "name", header: "Name" },
        { key: "on_hand", header: "On hand" },
        { key: "min_stock", header: "Min stock" },
        { key: "order_qty", header: "Order qty" },
        { key: "unit", header: "Unit" },
        { key: "category", header: "Category" },
        { key: "barcode", header: "Barcode" },
      ],
    );
    return { filename: "reorder.csv", csv };
  }

  const txs = await listTransactions(orgId, undefined, 500);
  const csv = rowsToCsv(
    txs.map((t) => ({
      occurred_at: t.occurred_at,
      item: t.item_name,
      type: t.type,
      quantity_delta: t.quantity_delta,
      resulting_balance: t.resulting_balance,
    })),
    [
      { key: "occurred_at", header: "Occurred at" },
      { key: "item", header: "Item" },
      { key: "type", header: "Type" },
      { key: "quantity_delta", header: "Delta" },
      { key: "resulting_balance", header: "Balance after" },
    ],
  );
  return { filename: "transactions.csv", csv };
}

/** Share CSV via the system share sheet (native) or download (web). */
export async function shareCsv(filename: string, csv: string): Promise<void> {
  if (Platform.OS === "web") {
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    return;
  }

  await Share.share({
    title: filename,
    message: csv,
  });
}
