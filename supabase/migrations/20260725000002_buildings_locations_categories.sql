-- Migration 002: buildings, storage_locations, categories.

-- ---------------------------------------------------------------------------
-- buildings
-- ---------------------------------------------------------------------------
create table public.buildings (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  address text,
  code text check (code is null or char_length(code) <= 30),
  unit_count int check (unit_count is null or unit_count >= 0),
  notes text,
  archived_at timestamptz,
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index buildings_org_code_key
  on public.buildings (org_id, code)
  where code is not null;
create index buildings_org_updated_idx on public.buildings (org_id, updated_at);

create trigger buildings_updated_at
  before update on public.buildings
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- storage_locations (hierarchy: room -> shelf -> bin, max depth 4)
-- ---------------------------------------------------------------------------
create type public.location_kind as enum
  ('room', 'cabinet', 'shelf', 'bin', 'vehicle', 'other');

create table public.storage_locations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  building_id uuid not null references public.buildings (id) on delete cascade,
  parent_id uuid references public.storage_locations (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  kind public.location_kind not null default 'other',
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index storage_locations_building_parent_idx
  on public.storage_locations (building_id, parent_id);
create index storage_locations_org_updated_idx
  on public.storage_locations (org_id, updated_at);

create trigger storage_locations_updated_at
  before update on public.storage_locations
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- categories (org_id null = global seed rows visible to everyone)
-- ---------------------------------------------------------------------------
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  org_id uuid references public.organizations (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  icon text,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index categories_org_name_key
  on public.categories (org_id, name)
  nulls not distinct;
create index categories_org_updated_idx on public.categories (org_id, updated_at);

create trigger categories_updated_at
  before update on public.categories
  for each row execute function public.set_updated_at();

insert into public.categories (org_id, name, sort) values
  (null, 'Plumbing', 10),
  (null, 'Electrical', 20),
  (null, 'Hardware', 30),
  (null, 'Locks & Keys', 40),
  (null, 'Painting', 50),
  (null, 'Cleaning Supplies', 60),
  (null, 'Safety Equipment', 70),
  (null, 'HVAC', 80),
  (null, 'Appliances', 90),
  (null, 'Tools', 100),
  (null, 'Pest Control', 110),
  (null, 'Waste Management', 120),
  (null, 'Other', 130);

-- ---------------------------------------------------------------------------
-- Grants: table-level access for authenticated users; RLS scopes the rows.
-- ---------------------------------------------------------------------------
grant select, insert, update on public.buildings to authenticated;
grant select, insert, update on public.storage_locations to authenticated;
grant select, insert, update on public.categories to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.buildings enable row level security;
alter table public.storage_locations enable row level security;
alter table public.categories enable row level security;

create policy "buildings: members read"
  on public.buildings for select
  to authenticated
  using (public.is_org_member(org_id));

create policy "buildings: staff write"
  on public.buildings for insert
  to authenticated
  with check (public.has_org_role(org_id, 'staff'));

create policy "buildings: staff update"
  on public.buildings for update
  to authenticated
  using (public.has_org_role(org_id, 'staff'))
  with check (public.has_org_role(org_id, 'staff'));

create policy "locations: members read"
  on public.storage_locations for select
  to authenticated
  using (public.is_org_member(org_id));

create policy "locations: staff write"
  on public.storage_locations for insert
  to authenticated
  with check (public.has_org_role(org_id, 'staff'));

create policy "locations: staff update"
  on public.storage_locations for update
  to authenticated
  using (public.has_org_role(org_id, 'staff'))
  with check (public.has_org_role(org_id, 'staff'));

create policy "categories: read global and own org"
  on public.categories for select
  to authenticated
  using (org_id is null or public.is_org_member(org_id));

create policy "categories: staff write own org"
  on public.categories for insert
  to authenticated
  with check (org_id is not null and public.has_org_role(org_id, 'staff'));

create policy "categories: staff update own org"
  on public.categories for update
  to authenticated
  using (org_id is not null and public.has_org_role(org_id, 'staff'))
  with check (org_id is not null and public.has_org_role(org_id, 'staff'));
