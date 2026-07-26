-- Migration 001: profiles, organizations, organization_members,
-- role model, tenancy helper functions, RLS.

create type public.org_role as enum ('owner', 'admin', 'staff', 'readonly');
create type public.org_plan as enum ('free', 'pro', 'team');

-- ---------------------------------------------------------------------------
-- updated_at maintenance
-- ---------------------------------------------------------------------------
create function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  avatar_url text,
  locale text not null default 'en',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Auto-create a profile when a user signs up.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- organizations
-- ---------------------------------------------------------------------------
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  plan public.org_plan not null default 'free',
  settings jsonb not null default '{"allow_negative_stock": false, "currency": "CAD"}'::jsonb,
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger organizations_updated_at
  before update on public.organizations
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- organization_members
-- ---------------------------------------------------------------------------
create table public.organization_members (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.org_role not null default 'staff',
  invited_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, user_id)
);

create index organization_members_user_idx on public.organization_members (user_id);

create trigger organization_members_updated_at
  before update on public.organization_members
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Tenancy helpers (security definer so policies never recurse through RLS)
-- ---------------------------------------------------------------------------
create function public.org_role_rank(r public.org_role)
returns int
language sql
immutable
as $$
  select case r
    when 'owner' then 3
    when 'admin' then 2
    when 'staff' then 1
    when 'readonly' then 0
  end;
$$;

create function public.is_org_member(org uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.organization_members m
    where m.org_id = org
      and m.user_id = auth.uid()
  );
$$;

create function public.has_org_role(org uuid, min_role public.org_role)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.organization_members m
    where m.org_id = org
      and m.user_id = auth.uid()
      and public.org_role_rank(m.role) >= public.org_role_rank(min_role)
  );
$$;

create function public.shares_org_with(other_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.organization_members mine
    join public.organization_members theirs on theirs.org_id = mine.org_id
    where mine.user_id = auth.uid()
      and theirs.user_id = other_user
  );
$$;

revoke execute on function public.is_org_member(uuid) from anon;
revoke execute on function public.has_org_role(uuid, public.org_role) from anon;
revoke execute on function public.shares_org_with(uuid) from anon;

-- ---------------------------------------------------------------------------
-- Workspace creation RPC: org + owner membership in one transaction.
-- ---------------------------------------------------------------------------
create function public.create_organization(org_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_org_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  if org_name is null or char_length(btrim(org_name)) < 2 then
    raise exception 'invalid_payload' using detail = 'Workspace name is too short';
  end if;

  insert into public.organizations (name, created_by)
  values (btrim(org_name), auth.uid())
  returning id into new_org_id;

  insert into public.organization_members (org_id, user_id, role)
  values (new_org_id, auth.uid(), 'owner');

  return new_org_id;
end;
$$;

revoke execute on function public.create_organization(text) from anon;

-- ---------------------------------------------------------------------------
-- Last-owner protection
-- ---------------------------------------------------------------------------
create function public.protect_last_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  remaining_owners int;
begin
  if old.role = 'owner' then
    select count(*) into remaining_owners
    from public.organization_members
    where org_id = old.org_id
      and role = 'owner'
      and id <> old.id;
    if remaining_owners = 0 then
      raise exception 'last_owner' using detail = 'An organization must keep at least one owner';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

create trigger organization_members_protect_last_owner
  before delete or update of role on public.organization_members
  for each row execute function public.protect_last_owner();

-- ---------------------------------------------------------------------------
-- Grants: table-level access for authenticated users; RLS scopes the rows.
-- Inserts into profiles happen via the signup trigger, organizations via
-- the create_organization RPC.
-- ---------------------------------------------------------------------------
grant usage on schema public to authenticated;
grant select, update on public.profiles to authenticated;
grant select, update on public.organizations to authenticated;
grant select, insert, update, delete on public.organization_members to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;

create policy "profiles: read own or co-member"
  on public.profiles for select
  to authenticated
  using (id = (select auth.uid()) or public.shares_org_with(id));

create policy "profiles: update own"
  on public.profiles for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy "organizations: members read"
  on public.organizations for select
  to authenticated
  using (public.is_org_member(id));

create policy "organizations: admins update"
  on public.organizations for update
  to authenticated
  using (public.has_org_role(id, 'admin'))
  with check (public.has_org_role(id, 'admin'));

create policy "org_members: members read"
  on public.organization_members for select
  to authenticated
  using (public.is_org_member(org_id));

create policy "org_members: admins insert"
  on public.organization_members for insert
  to authenticated
  with check (public.has_org_role(org_id, 'admin'));

create policy "org_members: admins update"
  on public.organization_members for update
  to authenticated
  using (public.has_org_role(org_id, 'admin'))
  with check (public.has_org_role(org_id, 'admin'));

create policy "org_members: admins remove or self leave"
  on public.organization_members for delete
  to authenticated
  using (
    public.has_org_role(org_id, 'admin')
    or user_id = (select auth.uid())
  );
