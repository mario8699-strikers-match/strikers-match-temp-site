-- Low Kick does not use the platform's standard weight-category taxonomy.
-- Keep an exact weight available for matchmaking, but do not hide or block a
-- complete Low Kick profile solely because weight_class is empty.

CREATE OR REPLACE FUNCTION public.is_primary_low_kick(
  disciplines text[],
  fallback_discipline text DEFAULT NULL
)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = public, pg_temp
AS $$
  SELECT regexp_replace(
    lower(btrim(COALESCE(disciplines[1], fallback_discipline, ''))),
    '[^a-z0-9]+',
    '',
    'g'
  ) = 'lowkick';
$$;

REVOKE ALL ON FUNCTION public.is_primary_low_kick(text[], text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_primary_low_kick(text[], text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.fighter_registration_profile_missing_fields(
  target_fighter_id uuid
)
RETURNS text[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT array_remove(ARRAY[
    CASE WHEN NULLIF(trim(fighter.photo_url), '') IS NULL THEN 'photo' END,
    CASE WHEN NULLIF(trim(profile.full_name), '') IS NULL
      OR trim(profile.full_name) !~ '[[:space:]]' THEN 'fullName' END,
    CASE WHEN NULLIF(trim(profile.country_code), '') IS NULL
      AND NULLIF(trim(profile.country), '') IS NULL THEN 'country' END,
    CASE WHEN COALESCE(cardinality(fighter.nationalities), 0) = 0 THEN 'nationality' END,
    CASE WHEN NULLIF(trim(profile.instagram), '') IS NULL
      OR trim(profile.instagram) !~* '^(@?[A-Za-z0-9._-]{1,100}|https?://(www\.)?instagram\.com/[^[:space:]]+|www\.instagram\.com/[^[:space:]]+)$'
      THEN 'instagram' END,
    CASE WHEN COALESCE(cardinality(fighter.disciplines), 0) = 0 THEN 'discipline' END,
    CASE WHEN NULLIF(trim(fighter.weight_class), '') IS NULL
      AND NOT public.is_primary_low_kick(fighter.disciplines)
      THEN 'weight' END,
    CASE WHEN NULLIF(trim(fighter.gym_name), '') IS NULL THEN 'team' END
  ], NULL)
  FROM public.fighters fighter
  JOIN public.profiles profile ON profile.id = fighter.profile_id
  WHERE fighter.id = target_fighter_id;
$$;

REVOKE ALL ON FUNCTION public.fighter_registration_profile_missing_fields(uuid)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE VIEW public.public_fighters
WITH (security_barrier = true)
AS
SELECT
  fighter.id,
  fighter.profile_id,
  fighter.nickname,
  fighter.bio,
  fighter.weight_class,
  fighter.disciplines,
  fighter.exact_weight,
  fighter.height_cm,
  fighter.reach_cm,
  fighter.gym_name,
  fighter.state,
  profile.city AS profile_city,
  fighter.record_wins,
  fighter.record_losses,
  fighter.record_draws,
  fighter.is_available,
  fighter.short_notice_ready,
  fighter.experience_level,
  fighter.photo_url,
  NULL::text AS gender_division,
  fighter.ko_wins,
  fighter.tko_wins,
  fighter.ko_losses,
  fighter.tko_losses,
  fighter.skill_rating,
  fighter.preferred_rulesets,
  NULL::numeric AS requested_weight_kg,
  NULL::numeric AS acceptable_weight_min_kg,
  NULL::numeric AS acceptable_weight_max_kg,
  fighter.last_fight_at,
  fighter.verified,
  fighter.is_hidden,
  fighter.created_at,
  CASE WHEN profile.date_of_birth IS NULL THEN NULL
    ELSE EXTRACT(YEAR FROM age(current_date, profile.date_of_birth))::integer END AS age,
  jsonb_build_object(
    'full_name', profile.full_name,
    'city', profile.city,
    'state', profile.state,
    'country', profile.country,
    'country_code', profile.country_code,
    'instagram', profile.instagram,
    'tiktok', profile.tiktok,
    'facebook', profile.facebook,
    'youtube', profile.youtube,
    'x_handle', profile.x_handle,
    'is_banned', profile.is_banned,
    'reliability_score', profile.reliability_score,
    'total_matches', profile.total_matches,
    'cancellations', profile.cancellations,
    'no_shows', profile.no_shows
  ) AS profiles,
  fighter.nationalities,
  COALESCE(travel.available_to_travel_internationally, false)
    AS available_to_travel_internationally,
  fighter.slug
FROM public.fighters fighter
JOIN public.profiles profile ON profile.id = fighter.profile_id
LEFT JOIN public.fighter_travel_preferences travel ON travel.fighter_id = fighter.id
WHERE COALESCE(fighter.is_hidden, false) = false
  AND COALESCE(profile.is_banned, false) = false
  AND (
    fighter.created_at < TIMESTAMPTZ '2026-11-17T23:22:40Z'
    OR (
      NULLIF(btrim(fighter.photo_url), '') IS NOT NULL
      AND btrim(profile.full_name) ~ '^[^[:space:]]+[[:space:]]+.+$'
      AND (NULLIF(btrim(profile.country_code), '') IS NOT NULL OR NULLIF(btrim(profile.country), '') IS NOT NULL)
      AND EXISTS (SELECT 1 FROM unnest(COALESCE(fighter.nationalities, ARRAY[]::text[])) AS nationality(value) WHERE NULLIF(btrim(nationality.value), '') IS NOT NULL)
      AND NULLIF(btrim(profile.instagram), '') IS NOT NULL
      AND EXISTS (SELECT 1 FROM unnest(COALESCE(fighter.disciplines, ARRAY[]::text[])) AS discipline(value) WHERE NULLIF(btrim(discipline.value), '') IS NOT NULL)
      AND (
        NULLIF(btrim(fighter.weight_class), '') IS NOT NULL
        OR public.is_primary_low_kick(fighter.disciplines)
      )
      AND NULLIF(btrim(fighter.gym_name), '') IS NOT NULL
    )
  );

CREATE OR REPLACE VIEW public.public_manual_fighters
WITH (security_barrier = true)
AS
SELECT
  fighter.id,
  fighter.manager_id,
  fighter.full_name,
  fighter.nickname,
  fighter.weight_class,
  fighter.discipline,
  fighter.record_wins,
  fighter.record_losses,
  fighter.record_draws,
  fighter.city,
  fighter.state,
  fighter.country,
  fighter.gym_name,
  fighter.experience_level,
  fighter.photo_url,
  fighter.bio,
  fighter.height_cm,
  fighter.reach_cm,
  fighter.is_available,
  fighter.is_public,
  NULL::text AS gender_division,
  fighter.exact_weight,
  fighter.ko_wins,
  fighter.tko_wins,
  fighter.ko_losses,
  fighter.tko_losses,
  fighter.skill_rating,
  fighter.preferred_rulesets,
  NULL::numeric AS requested_weight_kg,
  NULL::numeric AS acceptable_weight_min_kg,
  NULL::numeric AS acceptable_weight_max_kg,
  fighter.last_fight_at,
  fighter.created_at,
  fighter.updated_at,
  CASE WHEN fighter.date_of_birth IS NULL THEN NULL
    ELSE EXTRACT(YEAR FROM age(current_date, fighter.date_of_birth))::integer END AS age,
  jsonb_build_object('full_name', creator.full_name, 'role', creator.role) AS profiles,
  fighter.disciplines,
  fighter.nationalities,
  fighter.country_code,
  fighter.instagram,
  COALESCE(travel.available_to_travel_internationally, false)
    AS available_to_travel_internationally,
  fighter.slug
FROM public.manual_fighters fighter
JOIN public.profiles creator ON creator.id = fighter.manager_id
LEFT JOIN public.manual_fighter_travel_preferences travel
  ON travel.manual_fighter_id = fighter.id
WHERE fighter.is_public = true
  AND COALESCE(creator.is_banned, false) = false
  AND (
    fighter.created_at < TIMESTAMPTZ '2026-11-17T23:22:40Z'
    OR (
      NULLIF(btrim(fighter.photo_url), '') IS NOT NULL
      AND btrim(fighter.full_name) ~ '^[^[:space:]]+[[:space:]]+.+$'
      AND (NULLIF(btrim(fighter.country_code), '') IS NOT NULL OR NULLIF(btrim(fighter.country), '') IS NOT NULL)
      AND EXISTS (SELECT 1 FROM unnest(COALESCE(fighter.nationalities, ARRAY[]::text[])) AS nationality(value) WHERE NULLIF(btrim(nationality.value), '') IS NOT NULL)
      AND NULLIF(btrim(fighter.instagram), '') IS NOT NULL
      AND (
        NULLIF(btrim(fighter.discipline), '') IS NOT NULL
        OR EXISTS (SELECT 1 FROM unnest(COALESCE(fighter.disciplines, ARRAY[]::text[])) AS discipline(value) WHERE NULLIF(btrim(discipline.value), '') IS NOT NULL)
      )
      AND (
        NULLIF(btrim(fighter.weight_class), '') IS NOT NULL
        OR public.is_primary_low_kick(fighter.disciplines, fighter.discipline)
      )
      AND NULLIF(btrim(fighter.gym_name), '') IS NOT NULL
    )
  );

REVOKE ALL ON public.public_fighters FROM PUBLIC;
REVOKE ALL ON public.public_manual_fighters FROM PUBLIC;
GRANT SELECT ON public.public_fighters TO anon, authenticated;
GRANT SELECT ON public.public_manual_fighters TO anon, authenticated;

COMMENT ON FUNCTION public.is_primary_low_kick(text[], text) IS
  'True when Low Kick is the athlete primary discipline; its public profile does not require weight_class.';
COMMENT ON VIEW public.public_fighters IS
  'Public account-owned fighter profiles; new primary Low Kick profiles may omit weight_class.';
COMMENT ON VIEW public.public_manual_fighters IS
  'Public roster fighter profiles; new primary Low Kick profiles may omit weight_class.';

NOTIFY pgrst, 'reload schema';
