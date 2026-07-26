-- Tenant isolation and role enforcement for profiles, organizations,
-- organization_members, and buildings.
begin;

create extension if not exists pgtap with schema extensions;
grant usage on schema extensions to authenticated;
grant execute on all functions in schema extensions to authenticated;

select plan(12);

-- ---------------------------------------------------------------------------
-- Seed (as postgres, bypassing RLS)
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-000000000001', 'owner1@test.dev', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-000000000002', 'owner2@test.dev', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-000000000003', 'viewer@test.dev', 'authenticated', 'authenticated');

insert into public.organizations (id, name, created_by) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', '00000000-0000-0000-0000-000000000001'),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', '00000000-0000-0000-0000-000000000002');

insert into public.organization_members (org_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'owner'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', 'readonly'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000002', 'owner');

insert into public.buildings (id, org_id, name, created_by) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Maple Towers', '00000000-0000-0000-0000-000000000001'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002', 'Oak Court', '00000000-0000-0000-0000-000000000002');

-- ---------------------------------------------------------------------------
-- Authenticate as user 1 (owner of Org One)
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-0000-0000-000000000001", "role": "authenticated"}';

select results_eq(
  $$ select id from public.organizations order by id $$,
  $$ values ('10000000-0000-0000-0000-000000000001'::uuid) $$,
  'user1 sees only their own organization'
);

select results_eq(
  $$ select id from public.buildings order by id $$,
  $$ values ('20000000-0000-0000-0000-000000000001'::uuid) $$,
  'user1 sees only buildings in their org'
);

select throws_ok(
  $$ insert into public.buildings (org_id, name, created_by)
     values ('10000000-0000-0000-0000-000000000002', 'Sneaky Build', '00000000-0000-0000-0000-000000000001') $$,
  '42501',
  null,
  'user1 cannot insert a building into another org'
);

-- RLS filters the row, so this update must silently affect nothing.
update public.buildings set name = 'Hacked'
where id = '20000000-0000-0000-0000-000000000002';

reset role;
select is(
  (select name from public.buildings where id = '20000000-0000-0000-0000-000000000002'),
  'Oak Court',
  'user1 update of another org''s building affects zero rows'
);
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-0000-0000-000000000001", "role": "authenticated"}';

select is(
  (select count(*) from public.profiles where id = '00000000-0000-0000-0000-000000000001'),
  1::bigint,
  'user1 can read their own profile'
);

select is(
  (select count(*) from public.profiles where id = '00000000-0000-0000-0000-000000000002'),
  0::bigint,
  'user1 cannot read a stranger''s profile'
);

select is(
  (select count(*) from public.organization_members),
  2::bigint,
  'user1 sees only their org''s memberships'
);

-- ---------------------------------------------------------------------------
-- Authenticate as user 3 (readonly member of Org One)
-- ---------------------------------------------------------------------------
set local request.jwt.claims to '{"sub": "00000000-0000-0000-0000-000000000003", "role": "authenticated"}';

select throws_ok(
  $$ insert into public.buildings (org_id, name, created_by)
     values ('10000000-0000-0000-0000-000000000001', 'Readonly Build', '00000000-0000-0000-0000-000000000003') $$,
  '42501',
  null,
  'readonly member cannot create buildings'
);

select is(
  (select count(*) from public.buildings),
  1::bigint,
  'readonly member can still read their org''s buildings'
);

-- ---------------------------------------------------------------------------
-- Workspace creation RPC as user 2
-- ---------------------------------------------------------------------------
set local request.jwt.claims to '{"sub": "00000000-0000-0000-0000-000000000002", "role": "authenticated"}';

select lives_ok(
  $$ select public.create_organization('Second Workspace') $$,
  'create_organization succeeds for an authenticated user'
);

select is(
  (select count(*) from public.organization_members
   where user_id = '00000000-0000-0000-0000-000000000002' and role = 'owner'),
  2::bigint,
  'create_organization adds the caller as owner'
);

-- ---------------------------------------------------------------------------
-- Last-owner protection as user 1
-- ---------------------------------------------------------------------------
set local request.jwt.claims to '{"sub": "00000000-0000-0000-0000-000000000001", "role": "authenticated"}';

select throws_ok(
  $$ delete from public.organization_members
     where org_id = '10000000-0000-0000-0000-000000000001'
       and user_id = '00000000-0000-0000-0000-000000000001' $$,
  'last_owner',
  'the last owner cannot remove themselves'
);

select * from finish();
rollback;
