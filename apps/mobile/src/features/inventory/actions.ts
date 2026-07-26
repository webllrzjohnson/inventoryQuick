import * as Crypto from "expo-crypto";

import {
  deltaFor,
  transactionInputSchema,
  type TransactionInput,
  type TransactionType,
} from "@inventory/shared";

import { getDb } from "@/lib/db";
import { supabase } from "@/lib/supabase";
import { refreshCounts, triggerSync } from "@/lib/sync/sync-manager";

export interface RecordTransactionParams {
  orgId: string;
  itemId: string;
  buildingId?: string | null;
  locationId?: string | null;
  destBuildingId?: string | null;
  destLocationId?: string | null;
  type: TransactionType;
  /** Positive quantity as entered by the user (signed for adjustments). */
  quantity: number;
  notes?: string | null;
  unitNumber?: string | null;
}

/**
 * Record a stock change locally first: write the outbox row and an
 * optimistic pending ledger row, then kick a sync. Works fully offline.
 */
export async function recordTransaction(
  params: RecordTransactionParams,
): Promise<string> {
  const delta =
    params.type === "transfer"
      ? Math.abs(params.quantity)
      : deltaFor(params.type, params.quantity);

  const now = new Date().toISOString();
  const input: TransactionInput = transactionInputSchema.parse({
    id: Crypto.randomUUID(),
    org_id: params.orgId,
    item_id: params.itemId,
    building_id: params.buildingId ?? null,
    location_id: params.locationId ?? null,
    dest_building_id: params.destBuildingId ?? null,
    dest_location_id: params.destLocationId ?? null,
    type: params.type,
    quantity_delta: delta,
    notes: params.notes ?? null,
    unit_number: params.unitNumber ?? null,
    occurred_at: now,
  });

  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `insert into outbox (id, payload, status, attempts, created_at)
       values (?, ?, 'pending', 0, ?)`,
      [input.id, JSON.stringify(input), now],
    );
    await db.runAsync(
      `insert into inventory_transactions
         (id, org_id, item_id, type, quantity_delta, resulting_balance,
          occurred_at, recorded_at, pending, updated_at, data)
       values (?, ?, ?, ?, ?, null, ?, null, 1, ?, ?)`,
      [
        input.id, input.org_id, input.item_id, input.type,
        input.quantity_delta, now, now, JSON.stringify(input),
      ],
    );
  });

  await refreshCounts();
  // Fire-and-forget: offline this is a no-op and the outbox holds the row.
  void triggerSync();
  return input.id;
}

export interface CreateItemParams {
  orgId: string;
  name: string;
  minStock: number;
  unitOfMeasure: string;
  barcode?: string | null;
  categoryId?: string | null;
  preferredBuildingId?: string | null;
  reorderQty?: number | null;
  initialQuantity?: number;
}

/** Item creation requires connectivity (only transactions queue offline). */
export async function createItem(params: CreateItemParams): Promise<string> {
  const { data, error } = await supabase
    .from("inventory_items")
    .insert({
      org_id: params.orgId,
      name: params.name.trim(),
      min_stock: params.minStock,
      unit_of_measure: params.unitOfMeasure,
      barcode: params.barcode?.trim() || null,
      category_id: params.categoryId ?? null,
      preferred_building_id: params.preferredBuildingId ?? null,
      reorder_qty: params.reorderQty ?? null,
    })
    .select("*")
    .single();
  if (error) throw new Error(error.message);

  // Make it visible immediately without waiting for the next pull.
  const { SqliteSyncStorage } = await import("@/lib/sync/storage");
  await new SqliteSyncStorage().upsertRows("inventory_items", [data]);

  if (params.initialQuantity && params.initialQuantity > 0) {
    await recordTransaction({
      orgId: params.orgId,
      itemId: data.id as string,
      buildingId: params.preferredBuildingId ?? null,
      type: "initial",
      quantity: params.initialQuantity,
    });
  } else {
    void triggerSync();
  }
  return data.id as string;
}

export interface CreateBuildingParams {
  orgId: string;
  name: string;
  address?: string | null;
  code?: string | null;
}

export async function createBuilding(
  params: CreateBuildingParams,
): Promise<string> {
  const { data, error } = await supabase
    .from("buildings")
    .insert({
      org_id: params.orgId,
      name: params.name.trim(),
      address: params.address?.trim() || null,
      code: params.code?.trim() || null,
    })
    .select("*")
    .single();
  if (error) throw new Error(error.message);

  const { SqliteSyncStorage } = await import("@/lib/sync/storage");
  await new SqliteSyncStorage().upsertRows("buildings", [data]);
  void triggerSync();
  return data.id as string;
}

export interface CreateLocationParams {
  orgId: string;
  buildingId: string;
  name: string;
  kind?: "room" | "cabinet" | "shelf" | "bin" | "vehicle" | "other";
  parentId?: string | null;
}

export async function createStorageLocation(
  params: CreateLocationParams,
): Promise<string> {
  const { data, error } = await supabase
    .from("storage_locations")
    .insert({
      org_id: params.orgId,
      building_id: params.buildingId,
      name: params.name.trim(),
      kind: params.kind ?? "other",
      parent_id: params.parentId ?? null,
    })
    .select("*")
    .single();
  if (error) throw new Error(error.message);

  const { SqliteSyncStorage } = await import("@/lib/sync/storage");
  await new SqliteSyncStorage().upsertRows("storage_locations", [data]);
  void triggerSync();
  return data.id as string;
}

/** Retry a failed outbox row after the user fixed the cause. */
export async function retryFailedTransaction(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    "update outbox set status = 'pending', last_error = null where id = ? and status = 'failed'",
    [id],
  );
  await refreshCounts();
  void triggerSync();
}

/** Discard a failed transaction the user no longer wants to apply. */
export async function discardFailedTransaction(id: string): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync("delete from outbox where id = ? and status = 'failed'", [id]);
    await db.runAsync(
      "delete from inventory_transactions where id = ? and pending = 1",
      [id],
    );
  });
  await refreshCounts();
}
