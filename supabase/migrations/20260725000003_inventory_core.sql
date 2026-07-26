-- Migration 003: inventory items, cached balances, append-only transaction
-- ledger, and the atomic apply RPC (single write path for stock changes).

create type public.transaction_type as enum (
  'initial', 'received', 'used', 'returned', 'transfer',
  'damaged', 'disposed', 'count_adjustment', 'correction'
);

-- ---------------------------------------------------------------------------
-- inventory_items
-- ---------------------------------------------------------------------------
create table public.inventory_items (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  description text,
  category_id uuid references public.categories (id) on delete set null,
  barcode text check (barcode is null or char_length(barcode) <= 128),
  internal_qr text,
  manufacturer text,
  model_number text,
  supplier_item_number text,
  unit_of_measure text not null default 'each',
  unit_cost numeric(12, 2) check (unit_cost is null or unit_cost >= 0),
  min_stock numeric(12, 2) not null default 0 check (min_stock >= 0),
  reorder_qty numeric(12, 2) check (reorder_qty is null or reorder_qty >= 0),
  notes text,
  photo_path text,
  default_location_id uuid references public.storage_locations (id) on delete set null,
  preferred_building_id uuid references public.buildings (id) on delete set null,
  archived_at timestamptz,
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index inventory_items_org_name_idx on public.inventory_items (org_id, name);
create index inventory_items_org_barcode_idx
  on public.inventory_items (org_id, barcode)
  where barcode is not null;
create index inventory_items_org_category_idx
  on public.inventory_items (org_id, category_id);
create index inventory_items_org_updated_idx
  on public.inventory_items (org_id, updated_at);
create unique index inventory_items_org_internal_qr_key
  on public.inventory_items (org_id, internal_qr)
  where internal_qr is not null;

create trigger inventory_items_updated_at
  before update on public.inventory_items
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- inventory_balances: cached per item per location, written ONLY by the
-- apply RPC. The ledger remains the source of truth.
-- ---------------------------------------------------------------------------
create table public.inventory_balances (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  item_id uuid not null references public.inventory_items (id) on delete cascade,
  building_id uuid references public.buildings (id) on delete set null,
  location_id uuid references public.storage_locations (id) on delete set null,
  quantity numeric(12, 2) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index inventory_balances_item_location_key
  on public.inventory_balances (item_id, location_id)
  nulls not distinct;
create index inventory_balances_org_updated_idx
  on public.inventory_balances (org_id, updated_at);

create trigger inventory_balances_updated_at
  before update on public.inventory_balances
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- inventory_transactions: append-only ledger. PK is client-generated and
-- doubles as the offline idempotency key.
-- ---------------------------------------------------------------------------
create table public.inventory_transactions (
  id uuid primary key,
  org_id uuid not null references public.organizations (id) on delete cascade,
  item_id uuid not null references public.inventory_items (id) on delete cascade,
  building_id uuid references public.buildings (id) on delete set null,
  location_id uuid references public.storage_locations (id) on delete set null,
  dest_building_id uuid references public.buildings (id) on delete set null,
  dest_location_id uuid references public.storage_locations (id) on delete set null,
  type public.transaction_type not null,
  quantity_delta numeric(12, 2) not null check (quantity_delta <> 0),
  resulting_balance numeric(12, 2) not null,
  unit_number text check (unit_number is null or char_length(unit_number) <= 30),
  work_order_ref text check (work_order_ref is null or char_length(work_order_ref) <= 60),
  notes text check (notes is null or char_length(notes) <= 1000),
  performed_by uuid not null references auth.users (id),
  occurred_at timestamptz not null,
  recorded_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index inventory_transactions_org_item_idx
  on public.inventory_transactions (org_id, item_id, recorded_at desc);
create index inventory_transactions_org_recorded_idx
  on public.inventory_transactions (org_id, recorded_at desc);
create index inventory_transactions_org_updated_idx
  on public.inventory_transactions (org_id, updated_at);

-- ---------------------------------------------------------------------------
-- Item totals view (RLS of the underlying tables applies).
-- ---------------------------------------------------------------------------
create view public.inventory_item_totals
with (security_invoker = true)
as
select
  i.id as item_id,
  i.org_id,
  coalesce(sum(b.quantity), 0) as total_quantity,
  i.min_stock,
  (i.min_stock > 0 and coalesce(sum(b.quantity), 0) <= i.min_stock) as is_low_stock
from public.inventory_items i
left join public.inventory_balances b on b.item_id = i.id
where i.archived_at is null
group by i.id, i.org_id, i.min_stock;

-- ---------------------------------------------------------------------------
-- Atomic apply RPC: the ONLY write path for stock changes.
-- Idempotent per transaction id; enforces membership, role, and
-- non-negative balances (unless the org allows negative stock).
-- ---------------------------------------------------------------------------
create function public.apply_inventory_transactions(batch jsonb)
returns table (
  id uuid,
  status text,
  error_code text,
  message text,
  resulting_balance numeric
)
language plpgsql
security definer
set search_path = public
as $$
declare
  elem jsonb;
  tx_id uuid;
  v_org uuid;
  v_item uuid;
  v_building uuid;
  v_location uuid;
  v_dest_building uuid;
  v_dest_location uuid;
  v_type public.transaction_type;
  v_delta numeric(12, 2);
  v_occurred timestamptz;
  v_allow_negative boolean;
  v_cur numeric(12, 2);
  v_new numeric(12, 2);
  v_dest_cur numeric(12, 2);
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  if batch is null or jsonb_typeof(batch) <> 'array' then
    raise exception 'invalid_payload' using detail = 'batch must be a JSON array';
  end if;

  for elem in select * from jsonb_array_elements(batch)
  loop
    begin
      tx_id := (elem ->> 'id')::uuid;
      v_org := (elem ->> 'org_id')::uuid;
      v_item := (elem ->> 'item_id')::uuid;
      v_building := nullif(elem ->> 'building_id', '')::uuid;
      v_location := nullif(elem ->> 'location_id', '')::uuid;
      v_dest_building := nullif(elem ->> 'dest_building_id', '')::uuid;
      v_dest_location := nullif(elem ->> 'dest_location_id', '')::uuid;
      v_type := (elem ->> 'type')::public.transaction_type;
      v_delta := (elem ->> 'quantity_delta')::numeric(12, 2);
      v_occurred := coalesce((elem ->> 'occurred_at')::timestamptz, now());
    exception when others then
      id := nullif(elem ->> 'id', '')::uuid;
      status := 'rejected';
      error_code := 'invalid_payload';
      message := 'Malformed transaction payload';
      resulting_balance := null;
      return next;
      continue;
    end;

    begin
      -- Authorization: member with at least staff role in the target org.
      if not public.has_org_role(v_org, 'staff') then
        id := tx_id; status := 'rejected'; error_code := 'forbidden';
        message := 'Not a writable member of this organization';
        resulting_balance := null;
        return next; continue;
      end if;

      if v_delta is null or v_delta = 0
         or (v_type = 'transfer' and v_delta <= 0) then
        id := tx_id; status := 'rejected'; error_code := 'invalid_payload';
        message := 'Quantity must be non-zero (positive for transfers)';
        resulting_balance := null;
        return next; continue;
      end if;

      -- Item must exist in the same org and not be archived.
      perform 1 from public.inventory_items i
        where i.id = v_item and i.org_id = v_org and i.archived_at is null;
      if not found then
        id := tx_id; status := 'rejected'; error_code := 'item_not_found';
        message := 'Item does not exist in this organization';
        resulting_balance := null;
        return next; continue;
      end if;

      -- Idempotency: a ledger row with this id means it was already applied.
      perform 1 from public.inventory_transactions t where t.id = tx_id;
      if found then
        id := tx_id; status := 'duplicate'; error_code := null; message := null;
        select b.quantity into resulting_balance
          from public.inventory_balances b
          where b.item_id = v_item
            and b.location_id is not distinct from v_location;
        return next; continue;
      end if;

      select coalesce((o.settings ->> 'allow_negative_stock')::boolean, false)
        into v_allow_negative
        from public.organizations o where o.id = v_org;

      -- Ensure the source balance row exists, then lock it.
      insert into public.inventory_balances (org_id, item_id, building_id, location_id, quantity)
      values (v_org, v_item, v_building, v_location, 0)
      on conflict (item_id, location_id) do nothing;

      select b.quantity into v_cur
        from public.inventory_balances b
        where b.item_id = v_item
          and b.location_id is not distinct from v_location
        for update;

      if v_type = 'transfer' then
        v_new := v_cur - v_delta;
        if v_new < 0 and not v_allow_negative then
          id := tx_id; status := 'rejected'; error_code := 'insufficient_stock';
          message := format('Transfer of %s exceeds available %s', v_delta, v_cur);
          resulting_balance := v_cur;
          return next; continue;
        end if;

        insert into public.inventory_balances (org_id, item_id, building_id, location_id, quantity)
        values (v_org, v_item, v_dest_building, v_dest_location, 0)
        on conflict (item_id, location_id) do nothing;

        select b.quantity into v_dest_cur
          from public.inventory_balances b
          where b.item_id = v_item
            and b.location_id is not distinct from v_dest_location
          for update;

        update public.inventory_balances b set quantity = v_new
          where b.item_id = v_item
            and b.location_id is not distinct from v_location;
        update public.inventory_balances b set quantity = v_dest_cur + v_delta
          where b.item_id = v_item
            and b.location_id is not distinct from v_dest_location;
      else
        v_new := v_cur + v_delta;
        if v_new < 0 and not v_allow_negative then
          id := tx_id; status := 'rejected'; error_code := 'insufficient_stock';
          message := format('Change of %s would drop balance below zero (current %s)', v_delta, v_cur);
          resulting_balance := v_cur;
          return next; continue;
        end if;

        update public.inventory_balances b set quantity = v_new
          where b.item_id = v_item
            and b.location_id is not distinct from v_location;
      end if;

      insert into public.inventory_transactions (
        id, org_id, item_id, building_id, location_id,
        dest_building_id, dest_location_id, type, quantity_delta,
        resulting_balance, unit_number, work_order_ref, notes,
        performed_by, occurred_at
      ) values (
        tx_id, v_org, v_item, v_building, v_location,
        v_dest_building, v_dest_location, v_type, v_delta,
        v_new,
        nullif(elem ->> 'unit_number', ''),
        nullif(elem ->> 'work_order_ref', ''),
        nullif(elem ->> 'notes', ''),
        auth.uid(), v_occurred
      );

      id := tx_id; status := 'applied'; error_code := null; message := null;
      resulting_balance := v_new;
      return next;
    exception
      when unique_violation then
        id := tx_id; status := 'duplicate'; error_code := null; message := null;
        resulting_balance := null;
        return next;
      when others then
        id := tx_id; status := 'rejected'; error_code := 'invalid_payload';
        message := sqlerrm;
        resulting_balance := null;
        return next;
    end;
  end loop;
end;
$$;

revoke execute on function public.apply_inventory_transactions(jsonb) from anon;

-- ---------------------------------------------------------------------------
-- Grants: items are client-writable (RLS scoped); balances and the ledger
-- are read-only for clients — the apply RPC is the only write path.
-- ---------------------------------------------------------------------------
grant select, insert, update on public.inventory_items to authenticated;
grant select on public.inventory_balances to authenticated;
grant select on public.inventory_transactions to authenticated;
grant select on public.inventory_item_totals to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security: reads for members; NO direct write policies on
-- balances or transactions — the RPC is the only write path.
-- ---------------------------------------------------------------------------
alter table public.inventory_items enable row level security;
alter table public.inventory_balances enable row level security;
alter table public.inventory_transactions enable row level security;

create policy "items: members read"
  on public.inventory_items for select
  to authenticated
  using (public.is_org_member(org_id));

create policy "items: staff insert"
  on public.inventory_items for insert
  to authenticated
  with check (public.has_org_role(org_id, 'staff'));

create policy "items: staff update"
  on public.inventory_items for update
  to authenticated
  using (public.has_org_role(org_id, 'staff'))
  with check (public.has_org_role(org_id, 'staff'));

create policy "balances: members read"
  on public.inventory_balances for select
  to authenticated
  using (public.is_org_member(org_id));

create policy "transactions: members read"
  on public.inventory_transactions for select
  to authenticated
  using (public.is_org_member(org_id));
