begin;

-- A fighter profile creator is restricted staff, not an administrator. Public
-- registration never assigns this role; only an existing administrator can.
alter table public.profiles
  drop constraint if exists profiles_role_check;

alter table public.profiles
  add constraint profiles_role_check
  check (role = any (array[
    'fighter',
    'spectator',
    'promoter',
    'manager',
    'sponsor',
    'admin',
    'gyms_academies',
    'recovery_wellness',
    'gear_apparel',
    'nutrition_supplements',
    'local_business',
    'other_service',
    'ring_card_girl',
    'photographer',
    'videographer',
    'broadcast_personality',
    'catering_vendor',
    'venue_rental',
    'judge',
    'ring_rental',
    'ring_announcer',
    'cutman',
    'merchandise_vendor',
    'ringside_doctor',
    'ringside_emt',
    'fighter_profile_creator'
  ]::text[]));

-- The first release deliberately supports one restricted creator account.
create unique index if not exists profiles_single_fighter_profile_creator
  on public.profiles ((role))
  where role = 'fighter_profile_creator';

create table if not exists public.fighter_profile_creation_audit (
  id uuid primary key default gen_random_uuid(),
  creator_profile_id uuid not null references public.profiles(id) on delete restrict,
  fighter_profile_id uuid references public.profiles(id) on delete set null,
  fighter_id uuid references public.fighters(id) on delete set null,
  fighter_full_name text not null,
  fighter_email text not null,
  preferred_language text not null default 'en'
    check (preferred_language in ('en', 'es', 'ru')),
  public_profile_path text,
  status text not null default 'sent'
    check (status in ('sent', 'resent', 'failed')),
  invitation_sent_at timestamptz,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists fighter_profile_creation_audit_creator_created_idx
  on public.fighter_profile_creation_audit (creator_profile_id, created_at desc);

alter table public.fighter_profile_creation_audit enable row level security;

drop policy if exists fighter_profile_creation_audit_select_own on public.fighter_profile_creation_audit;
create policy fighter_profile_creation_audit_select_own
  on public.fighter_profile_creation_audit
  for select
  to authenticated
  using (creator_profile_id = auth.uid() or public.is_admin());

-- Writes are performed only by server routes using the service role.
revoke insert, update, delete on public.fighter_profile_creation_audit from anon, authenticated;
grant select on public.fighter_profile_creation_audit to authenticated;

create or replace function public.is_fighter_profile_creator()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.profiles profile
    where profile.id = auth.uid()
      and profile.role = 'fighter_profile_creator'
      and coalesce(profile.is_banned, false) = false
  );
$$;

revoke all on function public.is_fighter_profile_creator() from public;
grant execute on function public.is_fighter_profile_creator() to authenticated;

-- The restricted account needs to read its own profile so login can resolve
-- its role. It cannot enumerate or modify other profile rows.
drop policy if exists fighter_profile_creator_profiles_select_boundary on public.profiles;
create policy fighter_profile_creator_profiles_select_boundary
  on public.profiles
  as restrictive
  for select
  to authenticated
  using (
    not public.is_fighter_profile_creator()
    or id = auth.uid()
  );

drop policy if exists fighter_profile_creator_profiles_update_boundary on public.profiles;
create policy fighter_profile_creator_profiles_update_boundary
  on public.profiles
  as restrictive
  for update
  to authenticated
  using (not public.is_fighter_profile_creator())
  with check (not public.is_fighter_profile_creator());

-- Deny this role direct access to every existing RLS-protected application
-- table. The dedicated server endpoint uses the service role and returns only
-- the creator's own receipts. Public SECURITY DEFINER projections remain public.
do $$
declare
  protected_table record;
begin
  for protected_table in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'r'
      and c.relrowsecurity = true
      and c.relname not in ('profiles', 'fighter_profile_creation_audit')
  loop
    execute format(
      'drop policy if exists fighter_profile_creator_access_boundary on public.%I',
      protected_table.relname
    );
    execute format(
      'create policy fighter_profile_creator_access_boundary on public.%I as restrictive for all to authenticated using (not public.is_fighter_profile_creator()) with check (not public.is_fighter_profile_creator())',
      protected_table.relname
    );
  end loop;
end;
$$;

-- Only an administrator can assign or revoke the restricted role. The target
-- must be a spectator account so existing fighter, manager, or promoter data is
-- never repurposed accidentally.
create or replace function public.set_fighter_profile_creator(
  target_profile_id uuid,
  enabled boolean
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target_role text;
begin
  if not public.is_admin() then
    raise exception 'admin_required';
  end if;

  select role into target_role
  from public.profiles
  where id = target_profile_id
  for update;

  if target_role is null then
    raise exception 'profile_not_found';
  end if;

  if enabled then
    if target_role not in ('spectator', 'fighter_profile_creator') then
      raise exception 'creator_must_be_spectator';
    end if;
    if exists (
      select 1 from public.profiles
      where role = 'fighter_profile_creator'
        and id <> target_profile_id
    ) then
      raise exception 'fighter_profile_creator_already_exists';
    end if;
    update public.profiles
    set role = 'fighter_profile_creator', updated_at = now()
    where id = target_profile_id;
  else
    if target_role <> 'fighter_profile_creator' then
      raise exception 'profile_is_not_fighter_profile_creator';
    end if;
    update public.profiles
    set role = 'spectator', updated_at = now()
    where id = target_profile_id;
  end if;
end;
$$;

revoke all on function public.set_fighter_profile_creator(uuid, boolean) from public;
grant execute on function public.set_fighter_profile_creator(uuid, boolean) to authenticated;

notify pgrst, 'reload schema';

commit;
