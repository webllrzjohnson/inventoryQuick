import { getDb } from "@/lib/db";

/**
 * All inventory reads come from local SQLite so the app works identically
 * online and offline. Displayed balances are the server-authoritative
 * balance plus any deltas still waiting in the outbox (optimistic view).
 * Transfers are excluded from the pending sum because they do not change
 * an item's total quantity.
 */
const PENDING_DELTAS_CTE = `
  pending_deltas as (
    select
      json_extract(payload, '$.item_id') as item_id,
      sum(json_extract(payload, '$.quantity_delta')) as delta
    from outbox
    where status in ('pending', 'syncing')
      and json_extract(payload, '$.type') != 'transfer'
    group by 1
  )
`;

export interface ItemListRow {
  id: string;
  name: string;
  barcode: string | null;
  min_stock: number;
  unit_of_measure: string;
  total_quantity: number;
  is_low_stock: 0 | 1;
  has_pending: 0 | 1;
}

/** Exact barcode match within the active workspace. */
export async function findItemByBarcode(
  orgId: string,
  barcode: string,
): Promise<ItemListRow | null> {
  const code = barcode.trim();
  if (!code) return null;

  const db = await getDb();
  const row = await db.getFirstAsync<{
    id: string;
    name: string;
    barcode: string | null;
    min_stock: number;
    unit_of_measure: string;
  }>(
    `select id, name, barcode, min_stock, unit_of_measure
     from inventory_items
     where org_id = ? and archived_at is null
       and lower(barcode) = lower(?)
     limit 1`,
    [orgId, code],
  );
  if (!row) return null;

  const full = await getItem(orgId, row.id);
  return full
    ? {
        id: full.id,
        name: full.name,
        barcode: full.barcode,
        min_stock: full.min_stock,
        unit_of_measure: full.unit_of_measure,
        total_quantity: full.total_quantity,
        is_low_stock: full.is_low_stock,
        has_pending: full.has_pending,
      }
    : null;
}

export async function listItems(
  orgId: string,
  search?: string,
): Promise<ItemListRow[]> {
  const db = await getDb();
  const params: (string | number)[] = [orgId];
  let where = "i.org_id = ? and i.archived_at is null";
  if (search && search.trim().length > 0) {
    where += " and (i.name like ? or i.barcode = ?)";
    params.push(`%${search.trim()}%`, search.trim());
  }
  return db.getAllAsync<ItemListRow>(
    `with balances as (
       select item_id, sum(quantity) as total
       from inventory_balances
       group by item_id
     ),
     ${PENDING_DELTAS_CTE}
     select
       i.id, i.name, i.barcode, i.min_stock, i.unit_of_measure,
       coalesce(b.total, 0) + coalesce(p.delta, 0) as total_quantity,
       case when i.min_stock > 0
              and coalesce(b.total, 0) + coalesce(p.delta, 0) <= i.min_stock
            then 1 else 0 end as is_low_stock,
       case when p.item_id is not null then 1 else 0 end as has_pending
     from inventory_items i
     left join balances b on b.item_id = i.id
     left join pending_deltas p on p.item_id = i.id
     where ${where}
     order by i.name collate nocase asc`,
    params,
  );
}

export async function getItem(
  orgId: string,
  itemId: string,
): Promise<(ItemListRow & { data: string }) | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<ItemListRow & { data: string }>(
    `with balances as (
       select item_id, sum(quantity) as total
       from inventory_balances
       group by item_id
     ),
     ${PENDING_DELTAS_CTE}
     select
       i.id, i.name, i.barcode, i.min_stock, i.unit_of_measure, i.data,
       coalesce(b.total, 0) + coalesce(p.delta, 0) as total_quantity,
       case when i.min_stock > 0
              and coalesce(b.total, 0) + coalesce(p.delta, 0) <= i.min_stock
            then 1 else 0 end as is_low_stock,
       case when p.item_id is not null then 1 else 0 end as has_pending
     from inventory_items i
     left join balances b on b.item_id = i.id
     left join pending_deltas p on p.item_id = i.id
     where i.org_id = ? and i.id = ?`,
    [orgId, itemId],
  );
  return row ?? null;
}

export interface TransactionRow {
  id: string;
  item_id: string;
  item_name: string;
  type: string;
  quantity_delta: number;
  resulting_balance: number | null;
  occurred_at: string;
  pending: 0 | 1;
  sync_status: string | null;
  sync_error: string | null;
}

export async function listTransactions(
  orgId: string,
  itemId?: string,
  limit = 50,
): Promise<TransactionRow[]> {
  const db = await getDb();
  const params: (string | number)[] = [orgId];
  let where = "t.org_id = ?";
  if (itemId) {
    where += " and t.item_id = ?";
    params.push(itemId);
  }
  params.push(limit);
  return db.getAllAsync<TransactionRow>(
    `select
       t.id, t.item_id, coalesce(i.name, 'Unknown item') as item_name,
       t.type, t.quantity_delta, t.resulting_balance, t.occurred_at,
       t.pending, o.status as sync_status, o.last_error as sync_error
     from inventory_transactions t
     left join inventory_items i on i.id = t.item_id
     left join outbox o on o.id = t.id
     where ${where}
     order by t.occurred_at desc
     limit ?`,
    params,
  );
}

export interface DashboardStats {
  total_items: number;
  low_stock_items: number;
  pending_transactions: number;
  failed_transactions: number;
}

export async function getDashboardStats(orgId: string): Promise<DashboardStats> {
  const db = await getDb();
  const items = await listItems(orgId);
  const outbox = await db.getFirstAsync<{ pending: number; failed: number }>(
    `select
       sum(case when status in ('pending', 'syncing') then 1 else 0 end) as pending,
       sum(case when status = 'failed' then 1 else 0 end) as failed
     from outbox`,
  );
  return {
    total_items: items.length,
    low_stock_items: items.filter((i) => i.is_low_stock === 1).length,
    pending_transactions: outbox?.pending ?? 0,
    failed_transactions: outbox?.failed ?? 0,
  };
}

export interface BuildingRow {
  id: string;
  name: string;
  code: string | null;
}

export async function listBuildings(orgId: string): Promise<BuildingRow[]> {
  const db = await getDb();
  return db.getAllAsync<BuildingRow>(
    `select id, name, code from buildings
     where org_id = ? and archived_at is null
     order by name collate nocase asc`,
    [orgId],
  );
}

export interface LocationRow {
  id: string;
  building_id: string;
  parent_id: string | null;
  name: string;
  /** Display path like "Shop / Shelf A" when a parent exists. */
  label: string;
}

export async function listLocations(
  orgId: string,
  buildingId?: string | null,
): Promise<LocationRow[]> {
  const db = await getDb();
  const params: string[] = [orgId];
  let where = "l.org_id = ? and l.archived_at is null";
  if (buildingId) {
    where += " and l.building_id = ?";
    params.push(buildingId);
  }
  const rows = await db.getAllAsync<{
    id: string;
    building_id: string;
    parent_id: string | null;
    name: string;
    parent_name: string | null;
  }>(
    `select l.id, l.building_id, l.parent_id, l.name, p.name as parent_name
     from storage_locations l
     left join storage_locations p on p.id = l.parent_id
     where ${where}
     order by coalesce(p.name, l.name) collate nocase, l.name collate nocase`,
    params,
  );
  return rows.map((row) => ({
    id: row.id,
    building_id: row.building_id,
    parent_id: row.parent_id,
    name: row.name,
    label: row.parent_name ? `${row.parent_name} / ${row.name}` : row.name,
  }));
}

export interface CategoryRow {
  id: string;
  name: string;
}

export async function listCategories(orgId: string): Promise<CategoryRow[]> {
  const db = await getDb();
  return db.getAllAsync<CategoryRow>(
    `select id, name from categories
     where org_id is null or org_id = ?
     order by name collate nocase asc`,
    [orgId],
  );
}

export interface ReorderRow extends ItemListRow {
  reorder_qty: number | null;
  suggested_order: number;
  category_name: string | null;
}

function parseItemMeta(data: string): {
  reorder_qty: number | null;
  category_id: string | null;
} {
  try {
    const raw = JSON.parse(data) as {
      reorder_qty?: number | null;
      category_id?: string | null;
    };
    return {
      reorder_qty:
        typeof raw.reorder_qty === "number" ? raw.reorder_qty : null,
      category_id: raw.category_id ?? null,
    };
  } catch {
    return { reorder_qty: null, category_id: null };
  }
}

/** Low-stock items with a suggested purchase quantity for the reorder list. */
export async function listReorderItems(orgId: string): Promise<ReorderRow[]> {
  const { suggestedReorderQty } = await import("@inventory/shared");
  const db = await getDb();
  const items = await db.getAllAsync<ItemListRow & { data: string }>(
    `with balances as (
       select item_id, sum(quantity) as total
       from inventory_balances
       group by item_id
     ),
     ${PENDING_DELTAS_CTE}
     select
       i.id, i.name, i.barcode, i.min_stock, i.unit_of_measure, i.data,
       coalesce(b.total, 0) + coalesce(p.delta, 0) as total_quantity,
       case when i.min_stock > 0
              and coalesce(b.total, 0) + coalesce(p.delta, 0) <= i.min_stock
            then 1 else 0 end as is_low_stock,
       case when p.item_id is not null then 1 else 0 end as has_pending
     from inventory_items i
     left join balances b on b.item_id = i.id
     left join pending_deltas p on p.item_id = i.id
     where i.org_id = ? and i.archived_at is null
     order by i.name collate nocase asc`,
    [orgId],
  );

  const categories = await listCategories(orgId);
  const catById = new Map(categories.map((c) => [c.id, c.name]));

  return items
    .filter((i) => i.is_low_stock === 1)
    .map((i) => {
      const meta = parseItemMeta(i.data);
      const suggested = suggestedReorderQty(
        i.total_quantity,
        i.min_stock,
        meta.reorder_qty,
      );
      return {
        id: i.id,
        name: i.name,
        barcode: i.barcode,
        min_stock: i.min_stock,
        unit_of_measure: i.unit_of_measure,
        total_quantity: i.total_quantity,
        is_low_stock: i.is_low_stock,
        has_pending: i.has_pending,
        reorder_qty: meta.reorder_qty,
        suggested_order: suggested,
        category_name: meta.category_id
          ? (catById.get(meta.category_id) ?? null)
          : null,
      };
    });
}

