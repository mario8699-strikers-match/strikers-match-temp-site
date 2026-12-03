begin;

alter table public.fighters
  add column if not exists profile_photos text[] not null default '{}'::text[];

alter table public.manual_fighters
  add column if not exists profile_photos text[] not null default '{}'::text[];

update public.fighters
set profile_photos = array[photo_url]
where photo_url is not null
  and btrim(photo_url) <> ''
  and cardinality(profile_photos) = 0;

update public.manual_fighters
set profile_photos = array[photo_url]
where photo_url is not null
  and btrim(photo_url) <> ''
  and cardinality(profile_photos) = 0;

alter table public.fighters
  drop constraint if exists fighters_profile_photos_limit;
alter table public.fighters
  add constraint fighters_profile_photos_limit
  check (cardinality(profile_photos) <= 6);

alter table public.manual_fighters
  drop constraint if exists manual_fighters_profile_photos_limit;
alter table public.manual_fighters
  add constraint manual_fighters_profile_photos_limit
  check (cardinality(profile_photos) <= 6);

create or replace function public.get_public_fighter_profile_photos(
  target_fighter_id uuid default null,
  target_manual_fighter_id uuid default null
)
returns text[]
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  result text[];
begin
  if (target_fighter_id is null) = (target_manual_fighter_id is null) then
    return '{}'::text[];
  end if;

  if target_fighter_id is not null then
    if not exists (select 1 from public.public_fighters where id = target_fighter_id) then
      return '{}'::text[];
    end if;
    select case
      when cardinality(profile_photos) > 0 then profile_photos
      when photo_url is not null and btrim(photo_url) <> '' then array[photo_url]
      else '{}'::text[]
    end
    into result
    from public.fighters
    where id = target_fighter_id;
  else
    if not exists (select 1 from public.public_manual_fighters where id = target_manual_fighter_id) then
      return '{}'::text[];
    end if;
    select case
      when cardinality(profile_photos) > 0 then profile_photos
      when photo_url is not null and btrim(photo_url) <> '' then array[photo_url]
      else '{}'::text[]
    end
    into result
    from public.manual_fighters
    where id = target_manual_fighter_id;
  end if;

  return coalesce(result, '{}'::text[]);
end;
$$;

revoke all on function public.get_public_fighter_profile_photos(uuid, uuid) from public;
grant execute on function public.get_public_fighter_profile_photos(uuid, uuid) to anon, authenticated;

commit;
