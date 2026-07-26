-- The apply_inventory_transactions RPC: idempotency, atomic balances,
-- negative-stock enforcement, authorization, and write-path lockdown.
begin;

create extension if not exists pgtap with schema extensions;
grant usage on schema extensions to authenticated;
grant execute on all functions in schema extensions to authenticated;

select plan(15);

-- ---------------------------------------------------------------------------
-- Seed (as postgres, bypassing RLS)
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-000000000001', 'owner1@test.dev', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-000000000002', 'owner2@test.dev', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-000000000003', 'viewer@test.dev', 'authenticated', 'authenticated');

insert into public.organizations (id, name, created_by, settings) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', '00000000-0000-0000-0000-000000000001',
   '{"allow_negative_stock": false, "currency": "CAD"}'),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', '00000000-0000-0000-0000-000000000002',
   '{"allow_negative_stock": true, "currency": "CAD"}');

insert into public.organization_members (org_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'owner'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', 'readonly'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000002', 'owner');

insert into public.buildings (id, org_id, name, created_by) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Maple Towers', '00000000-0000-0000-0000-000000000001');

insert into public.storage_locations (id, org_id, building_id, name, kind) values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
   '20000000-0000-0000-0000-000000000001', 'Shop Shelf A', 'shelf');

insert into public.inventory_items (id, org_id, name, min_stock, created_by) values
  ('40000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'LED Bulb 9W', 3, '00000000-0000-0000-0000-000000000001'),
  ('40000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002', 'Furnace Filter', 0, '00000000-0000-0000-0000-000000000002');

-- ---------------------------------------------------------------------------
-- As user 1 (owner of Org One)
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-0000-0000-000000000001", "role": "authenticated"}';

select results_eq(
  $$ select status, error_code, resulting_balance from public.apply_inventory_transactions(
       '[{"id": "a0000000-0000-0000-0000-00000000000a",
          "org_id": "10000000-0000-0000-0000-000000000001",
          "item_id": "40000000-0000-0000-0000-000000000001",
          "building_id": "20000000-0000-0000-0000-000000000001",
          "type": "received", "quantity_delta": 10,
          "occurred_at": "2026-07-25T12:00:00Z"}]'::jsonb) $$,
  $$ values ('applied'::text, null::text, 10::numeric) $$,
  'receiving 10 applies and yields balance 10'
);

select results_eq(
  $$ select status, resulting_balance from public.apply_inventory_transactions(
       '[{"id": "a0000000-0000-0000-0000-00000000000a",
          "org_id": "10000000-0000-0000-0000-000000000001",
          "item_id": "40000000-0000-0000-0000-000000000001",
          "building_id": "20000000-0000-0000-0000-000000000001",
          "type": "received", "quantity_delta": 10,
          "occurred_at": "2026-07-25T12:00:00Z"}]'::jsonb) $$,
  $$ values ('duplicate'::text, 10::numeric) $$,
  'resending the same transaction id is a harmless duplicate'
);

select results_eq(
  $$ select status, resulting_balance from public.apply_inventory_transactions(
       '[{"id": "a0000000-0000-0000-0000-00000000000b",
          "org_id": "10000000-0000-0000-0000-000000000001",
          "item_id": "40000000-0000-0000-0000-000000000001",
          "building_id": "20000000-0000-0000-0000-000000000001",
          "type": "used", "quantity_delta": -4,
          "occurred_at": "2026-07-25T12:05:00Z"}]'::jsonb) $$,
  $$ values ('applied'::text, 6::numeric) $$,
  'using 4 drops the balance to 6'
);

select results_eq(
  $$ select status, error_code, resulting_balance from public.apply_inventory_transactions(
       '[{"id": "a0000000-0000-0000-0000-00000000000c",
          "org_id": "10000000-0000-0000-0000-000000000001",
          "item_id": "40000000-0000-0000-0000-000000000001",
          "building_id": "20000000-0000-0000-0000-000000000001",
          "type": "used", "quantity_delta": -100,
          "occurred_at": "2026-07-25T12:10:00Z"}]'::jsonb) $$,
  $$ values ('rejected'::text, 'insufficient_stock'::text, 6::numeric) $$,
  'a change that would go negative is rejected when the org disallows it'
);

-- ---------------------------------------------------------------------------
-- Authorization: non-member and readonly member are both forbidden
-- ---------------------------------------------------------------------------
set local request.jwt.claims to '{"sub": "00000000-0000-0000-0000-000000000002", "role": "authenticated"}';

select results_eq(
  $$ select status, error_code from public.apply_inventory_transactions(
       '[{"id": "a0000000-0000-0000-0000-00000000000d",
          "org_id": "10000000-0000-0000-0000-000000000001",
          "item_id": "40000000-0000-0000-0000-000000000001",
          "type": "used", "quantity_delta": -1,
          "occurred_at": "2026-07-25T12:15:00Z"}]'::jsonb) $$,
  $$ values ('rejected'::text, 'forbidden'::text) $$,
  'a non-member cannot write to another org''s inventory'
);

set local request.jwt.claims to '{"sub": "00000000-0000-0000-0000-000000000003", "role": "authenticated"}';

select results_eq(
  $$ select status, error_code from public.apply_inventory_transactions(
       '[{"id": "a0000000-0000-0000-0000-00000000000e",
          "org_id": "10000000-0000-0000-0000-000000000001",
          "item_id": "40000000-0000-0000-0000-000000000001",
          "type": "used", "quantity_delta": -1,
          "occurred_at": "2026-07-25T12:15:00Z"}]'::jsonb) $$,
  $$ values ('rejected'::text, 'forbidden'::text) $$,
  'a readonly member cannot record transactions'
);

-- ---------------------------------------------------------------------------
-- Back to user 1: adjustment, low stock, transfer
-- ---------------------------------------------------------------------------
set local request.jwt.claims to '{"sub": "00000000-0000-0000-0000-000000000001", "role": "authenticated"}';

select results_eq(
  $$ select status, resulting_balance from public.apply_inventory_transactions(
       '[{"id": "a0000000-0000-0000-0000-00000000000f",
          "org_id": "10000000-0000-0000-0000-000000000001",
          "item_id": "40000000-0000-0000-0000-000000000001",
          "type": "count_adjustment", "quantity_delta": -4,
          "occurred_at": "2026-07-25T12:20:00Z"}]'::jsonb) $$,
  $$ values ('applied'::text, 2::numeric) $$,
  'a negative count adjustment lands on balance 2'
);

select results_eq(
  $$ select total_quantity, is_low_stock from public.inventory_item_totals
     where item_id = '40000000-0000-0000-0000-000000000001' $$,
  $$ values (2::numeric, true) $$,
  'balance 2 with min stock 3 is flagged low stock'
);

select results_eq(
  $$ select status, resulting_balance from public.apply_inventory_transactions(
       '[{"id": "a0000000-0000-0000-0000-000000000010",
          "org_id": "10000000-0000-0000-0000-000000000001",
          "item_id": "40000000-0000-0000-0000-000000000001",
          "building_id": "20000000-0000-0000-0000-000000000001",
          "dest_building_id": "20000000-0000-0000-0000-000000000001",
          "dest_location_id": "30000000-0000-0000-0000-000000000001",
          "type": "transfer", "quantity_delta": 1,
          "occurred_at": "2026-07-25T12:25:00Z"}]'::jsonb) $$,
  $$ values ('applied'::text, 1::numeric) $$,
  'transfer moves stock and reports the source balance'
);

select results_eq(
  $$ select total_quantity from public.inventory_item_totals
     where item_id = '40000000-0000-0000-0000-000000000001' $$,
  $$ values (2::numeric) $$,
  'transfer keeps the item total unchanged'
);

-- ---------------------------------------------------------------------------
-- Write path lockdown: no direct ledger or balance writes
-- ---------------------------------------------------------------------------
select throws_ok(
  $$ insert into public.inventory_transactions
       (id, org_id, item_id, type, quantity_delta, resulting_balance, performed_by, occurred_at)
     values ('a0000000-0000-0000-0000-000000000011',
             '10000000-0000-0000-0000-000000000001',
             '40000000-0000-0000-0000-000000000001',
             'received', 999, 999,
             '00000000-0000-0000-0000-000000000001', now()) $$,
  '42501',
  null,
  'direct inserts into the ledger are denied'
);

select throws_ok(
  $$ update public.inventory_balances set quantity = 9999
     where item_id = '40000000-0000-0000-0000-000000000001' $$,
  '42501',
  null,
  'direct balance updates are denied'
);

select is(
  (select count(*) from public.inventory_transactions),
  4::bigint,
  'exactly the applied transactions are in the ledger'
);

-- ---------------------------------------------------------------------------
-- Org Two allows negative stock
-- ---------------------------------------------------------------------------
set local request.jwt.claims to '{"sub": "00000000-0000-0000-0000-000000000002", "role": "authenticated"}';

select results_eq(
  $$ select status, resulting_balance from public.apply_inventory_transactions(
       '[{"id": "a0000000-0000-0000-0000-000000000012",
          "org_id": "10000000-0000-0000-0000-000000000002",
          "item_id": "40000000-0000-0000-0000-000000000002",
          "type": "used", "quantity_delta": -5,
          "occurred_at": "2026-07-25T12:30:00Z"}]'::jsonb) $$,
  $$ values ('applied'::text, (-5)::numeric) $$,
  'orgs that allow negative stock can go below zero'
);

select is(
  (select count(*) from public.inventory_transactions),
  1::bigint,
  'user2 sees only their own org''s ledger'
);

select * from finish();
rollback;
