-- Local demo seed (loaded by `supabase db reset`).
-- Sign in with:
--   email:    demo@inventoryquick.local
--   password: demo-password-1

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Auth user + identity (profile row comes from handle_new_user trigger)
-- ---------------------------------------------------------------------------
insert into auth.users (
  instance_id,
  id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at,
  confirmation_token,
  email_change,
  email_change_token_new,
  recovery_token
) values (
  '00000000-0000-0000-0000-000000000000',
  '11111111-1111-1111-1111-111111111111',
  'authenticated',
  'authenticated',
  'demo@inventoryquick.local',
  extensions.crypt('demo-password-1', extensions.gen_salt('bf')),
  now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{"display_name":"Demo Super"}'::jsonb,
  now(),
  now(),
  '',
  '',
  '',
  ''
)
on conflict (id) do nothing;

insert into auth.identities (
  id,
  user_id,
  identity_data,
  provider,
  provider_id,
  last_sign_in_at,
  created_at,
  updated_at
) values (
  '11111111-1111-1111-1111-111111111111',
  '11111111-1111-1111-1111-111111111111',
  jsonb_build_object(
    'sub', '11111111-1111-1111-1111-111111111111',
    'email', 'demo@inventoryquick.local',
    'email_verified', true
  ),
  'email',
  '11111111-1111-1111-1111-111111111111',
  now(),
  now(),
  now()
)
on conflict (id) do nothing;

update public.profiles
set display_name = 'Demo Super'
where id = '11111111-1111-1111-1111-111111111111';

-- ---------------------------------------------------------------------------
-- Workspace, building, location, sample items
-- ---------------------------------------------------------------------------
insert into public.organizations (id, name, created_by)
values (
  '22222222-2222-2222-2222-222222222222',
  'Demo Properties',
  '11111111-1111-1111-1111-111111111111'
)
on conflict (id) do nothing;

insert into public.organization_members (org_id, user_id, role)
values (
  '22222222-2222-2222-2222-222222222222',
  '11111111-1111-1111-1111-111111111111',
  'owner'
)
on conflict (org_id, user_id) do nothing;

insert into public.buildings (id, org_id, name, code, created_by)
values (
  '33333333-3333-3333-3333-333333333333',
  '22222222-2222-2222-2222-222222222222',
  'Maple Towers',
  'MT',
  '11111111-1111-1111-1111-111111111111'
)
on conflict (id) do nothing;

insert into public.storage_locations (id, org_id, building_id, name, kind)
values (
  '44444444-4444-4444-4444-444444444444',
  '22222222-2222-2222-2222-222222222222',
  '33333333-3333-3333-3333-333333333333',
  'Shop Shelf A',
  'shelf'
)
on conflict (id) do nothing;

-- Global category ids are not fixed; look them up by name.
with cats as (
  select id, name from public.categories where org_id is null
)
insert into public.inventory_items (
  id, org_id, name, barcode, unit_of_measure, min_stock, reorder_qty,
  category_id, preferred_building_id, default_location_id, created_by
)
select
  '55555555-5555-5555-5555-555555555501',
  '22222222-2222-2222-2222-222222222222',
  'LED Bulb 9W',
  'LED9WDEMO',
  'each',
  3,
  12,
  (select id from cats where name = 'Electrical' limit 1),
  '33333333-3333-3333-3333-333333333333',
  '44444444-4444-4444-4444-444444444444',
  '11111111-1111-1111-1111-111111111111'
where not exists (
  select 1 from public.inventory_items
  where id = '55555555-5555-5555-5555-555555555501'
);

with cats as (
  select id, name from public.categories where org_id is null
)
insert into public.inventory_items (
  id, org_id, name, barcode, unit_of_measure, min_stock, reorder_qty,
  category_id, preferred_building_id, default_location_id, created_by
)
select
  '55555555-5555-5555-5555-555555555502',
  '22222222-2222-2222-2222-222222222222',
  '1/2" P-Trap',
  'PTRAPDEMO',
  'each',
  2,
  6,
  (select id from cats where name = 'Plumbing' limit 1),
  '33333333-3333-3333-3333-333333333333',
  '44444444-4444-4444-4444-444444444444',
  '11111111-1111-1111-1111-111111111111'
where not exists (
  select 1 from public.inventory_items
  where id = '55555555-5555-5555-5555-555555555502'
);

insert into public.inventory_balances (
  org_id, item_id, building_id, location_id, quantity
)
values
  (
    '22222222-2222-2222-2222-222222222222',
    '55555555-5555-5555-5555-555555555501',
    '33333333-3333-3333-3333-333333333333',
    '44444444-4444-4444-4444-444444444444',
    2
  ),
  (
    '22222222-2222-2222-2222-222222222222',
    '55555555-5555-5555-5555-555555555502',
    '33333333-3333-3333-3333-333333333333',
    '44444444-4444-4444-4444-444444444444',
    8
  )
on conflict (item_id, location_id) do update
  set quantity = excluded.quantity;

insert into public.inventory_transactions (
  id, org_id, item_id, building_id, location_id, type, quantity_delta,
  resulting_balance, performed_by, occurred_at
)
values
  (
    '66666666-6666-6666-6666-666666666601',
    '22222222-2222-2222-2222-222222222222',
    '55555555-5555-5555-5555-555555555501',
    '33333333-3333-3333-3333-333333333333',
    '44444444-4444-4444-4444-444444444444',
    'initial',
    2,
    2,
    '11111111-1111-1111-1111-111111111111',
    now() - interval '2 days'
  ),
  (
    '66666666-6666-6666-6666-666666666602',
    '22222222-2222-2222-2222-222222222222',
    '55555555-5555-5555-5555-555555555502',
    '33333333-3333-3333-3333-333333333333',
    '44444444-4444-4444-4444-444444444444',
    'initial',
    8,
    8,
    '11111111-1111-1111-1111-111111111111',
    now() - interval '2 days'
  )
on conflict (id) do nothing;
