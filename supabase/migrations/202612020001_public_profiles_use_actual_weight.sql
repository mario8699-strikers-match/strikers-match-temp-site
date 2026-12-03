-- Public fighter profiles collect the athlete's current weight. Weight classes
-- are event-specific matchmaking data and are not part of fighter onboarding.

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
    CASE WHEN fighter.exact_weight IS NULL OR fighter.exact_weight <= 0 THEN 'weight' END,
    CASE WHEN NULLIF(trim(fighter.gym_name), '') IS NULL THEN 'team' END
  ], NULL)
  FROM public.fighters fighter
  JOIN public.profiles profile ON profile.id = fighter.profile_id
  WHERE fighter.id = target_fighter_id;
$$;

REVOKE ALL ON FUNCTION public.fighter_registration_profile_missing_fields(uuid)
  FROM PUBLIC, anon, authenticated;

-- Fighter applications never collect or assign a weight class. The organizer's
-- matchmaking registration snapshot starts from the athlete's current weight;
-- event-specific category calculation remains inside the matchmaking system.
DROP TRIGGER IF EXISTS trg_assign_boxing_application_weight_category
  ON public.event_applications;

CREATE OR REPLACE FUNCTION public.populate_event_registration_snapshot()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  fighter_row public.fighters%ROWTYPE;
  profile_row public.profiles%ROWTYPE;
  manual_row public.manual_fighters%ROWTYPE;
  application_row public.event_applications%ROWTYPE;
  event_day date;
BEGIN
  IF (NEW.fighter_id IS NULL) = (NEW.manual_fighter_id IS NULL) THEN
    RAISE EXCEPTION 'An event registration must reference exactly one fighter source.';
  END IF;

  SELECT event_date INTO event_day FROM public.events WHERE id = NEW.event_id;

  IF NEW.fighter_id IS NOT NULL THEN
    SELECT * INTO fighter_row FROM public.fighters WHERE id = NEW.fighter_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Fighter not found.'; END IF;
    SELECT * INTO profile_row FROM public.profiles WHERE id = fighter_row.profile_id;
    SELECT * INTO application_row
      FROM public.event_applications
      WHERE event_id = NEW.event_id AND fighter_id = NEW.fighter_id
      LIMIT 1;

    NEW.application_id := COALESCE(NEW.application_id, application_row.id);
    NEW.approval_status := COALESCE(application_row.status, NEW.approval_status, 'pending');
    NEW.display_name := COALESCE(NEW.display_name, profile_row.full_name);
    NEW.nickname := COALESCE(NEW.nickname, fighter_row.nickname);
    NEW.photo_url := COALESCE(NEW.photo_url, fighter_row.photo_url, profile_row.photo_url);
    NEW.city := COALESCE(NEW.city, profile_row.city);
    NEW.state := COALESCE(NEW.state, fighter_row.state, profile_row.state);
    NEW.country := COALESCE(NEW.country, profile_row.country);
    NEW.registered_discipline := COALESCE(
      NEW.registered_discipline,
      application_row.fighter_discipline,
      (fighter_row.disciplines)[1]
    );
    NEW.weigh_in_weight := COALESCE(NEW.weigh_in_weight, fighter_row.exact_weight);
    NEW.belt_level := COALESCE(NEW.belt_level, application_row.jiu_jitsu_belt);
    NEW.experience_level := COALESCE(NEW.experience_level, fighter_row.experience_level);
    NEW.record_wins := COALESCE(fighter_row.record_wins, NEW.record_wins, 0);
    NEW.record_losses := COALESCE(fighter_row.record_losses, NEW.record_losses, 0);
    NEW.record_draws := COALESCE(fighter_row.record_draws, NEW.record_draws, 0);
    NEW.ko_wins := COALESCE(fighter_row.ko_wins, NEW.ko_wins, 0);
    NEW.tko_wins := COALESCE(fighter_row.tko_wins, NEW.tko_wins, 0);
    NEW.ko_losses := COALESCE(fighter_row.ko_losses, NEW.ko_losses, 0);
    NEW.tko_losses := COALESCE(fighter_row.tko_losses, NEW.tko_losses, 0);
    NEW.skill_rating := COALESCE(NEW.skill_rating, fighter_row.skill_rating);
    NEW.date_of_birth := COALESCE(NEW.date_of_birth, profile_row.date_of_birth);
    NEW.gender_division := COALESCE(NEW.gender_division, fighter_row.gender_division);
    NEW.team_name := COALESCE(NEW.team_name, fighter_row.gym_name);
    NEW.ruleset := COALESCE(NEW.ruleset, (fighter_row.preferred_rulesets)[1]);
    NEW.requested_weight_kg := COALESCE(NEW.requested_weight_kg, fighter_row.requested_weight_kg);
    NEW.acceptable_weight_min_kg := COALESCE(NEW.acceptable_weight_min_kg, fighter_row.acceptable_weight_min_kg);
    NEW.acceptable_weight_max_kg := COALESCE(NEW.acceptable_weight_max_kg, fighter_row.acceptable_weight_max_kg);
    IF cardinality(NEW.special_restrictions) = 0 THEN
      NEW.special_restrictions := COALESCE(fighter_row.special_restrictions, '{}'::text[]);
    END IF;
    NEW.available_from := COALESCE(NEW.available_from, fighter_row.available_from);
    NEW.available_to := COALESCE(NEW.available_to, fighter_row.available_to);
    NEW.last_fight_at := COALESCE(NEW.last_fight_at, fighter_row.last_fight_at);
    NEW.last_ko_loss_at := COALESCE(NEW.last_ko_loss_at, fighter_row.last_ko_loss_at);
    NEW.availability_confirmed := COALESCE(application_row.confirm_availability, NEW.availability_confirmed, false);
    NEW.weight_confirmed := COALESCE(application_row.confirm_weight, NEW.weight_confirmed, false);
    NEW.medical_clearance_date := COALESCE(NEW.medical_clearance_date, fighter_row.medical_clearance_date);
  ELSE
    SELECT * INTO manual_row FROM public.manual_fighters WHERE id = NEW.manual_fighter_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Manual fighter not found.'; END IF;

    NEW.display_name := COALESCE(NEW.display_name, manual_row.full_name);
    NEW.nickname := COALESCE(NEW.nickname, manual_row.nickname);
    NEW.photo_url := COALESCE(NEW.photo_url, manual_row.photo_url);
    NEW.city := COALESCE(NEW.city, manual_row.city);
    NEW.state := COALESCE(NEW.state, manual_row.state);
    NEW.country := COALESCE(NEW.country, manual_row.country);
    NEW.registered_discipline := COALESCE(NEW.registered_discipline, manual_row.discipline);
    NEW.weigh_in_weight := COALESCE(NEW.weigh_in_weight, manual_row.exact_weight);
    NEW.experience_level := COALESCE(NEW.experience_level, manual_row.experience_level);
    NEW.record_wins := COALESCE(manual_row.record_wins, NEW.record_wins, 0);
    NEW.record_losses := COALESCE(manual_row.record_losses, NEW.record_losses, 0);
    NEW.record_draws := COALESCE(manual_row.record_draws, NEW.record_draws, 0);
    NEW.ko_wins := COALESCE(manual_row.ko_wins, NEW.ko_wins, 0);
    NEW.tko_wins := COALESCE(manual_row.tko_wins, NEW.tko_wins, 0);
    NEW.ko_losses := COALESCE(manual_row.ko_losses, NEW.ko_losses, 0);
    NEW.tko_losses := COALESCE(manual_row.tko_losses, NEW.tko_losses, 0);
    NEW.skill_rating := COALESCE(NEW.skill_rating, manual_row.skill_rating);
    NEW.date_of_birth := COALESCE(NEW.date_of_birth, manual_row.date_of_birth);
    NEW.gender_division := COALESCE(NEW.gender_division, manual_row.gender_division);
    NEW.team_name := COALESCE(NEW.team_name, manual_row.gym_name);
    NEW.ruleset := COALESCE(NEW.ruleset, (manual_row.preferred_rulesets)[1]);
    NEW.requested_weight_kg := COALESCE(NEW.requested_weight_kg, manual_row.requested_weight_kg);
    NEW.acceptable_weight_min_kg := COALESCE(NEW.acceptable_weight_min_kg, manual_row.acceptable_weight_min_kg);
    NEW.acceptable_weight_max_kg := COALESCE(NEW.acceptable_weight_max_kg, manual_row.acceptable_weight_max_kg);
    IF cardinality(NEW.special_restrictions) = 0 THEN
      NEW.special_restrictions := COALESCE(manual_row.special_restrictions, '{}'::text[]);
    END IF;
    NEW.available_from := COALESCE(NEW.available_from, manual_row.available_from);
    NEW.available_to := COALESCE(NEW.available_to, manual_row.available_to);
    NEW.last_fight_at := COALESCE(NEW.last_fight_at, manual_row.last_fight_at);
    NEW.last_ko_loss_at := COALESCE(NEW.last_ko_loss_at, manual_row.last_ko_loss_at);
    NEW.medical_clearance_date := COALESCE(NEW.medical_clearance_date, manual_row.medical_clearance_date);
  END IF;

  IF NEW.date_of_birth IS NOT NULL AND event_day IS NOT NULL THEN
    NEW.age_at_event := EXTRACT(YEAR FROM age(event_day, NEW.date_of_birth))::integer;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_application_to_event_registration()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  registration_id uuid;
BEGIN
  UPDATE public.event_registrations
  SET application_id = NEW.id,
      approval_status = NEW.status,
      registered_discipline = COALESCE(NEW.fighter_discipline, registered_discipline),
      belt_level = COALESCE(NEW.jiu_jitsu_belt, belt_level),
      availability_confirmed = NEW.confirm_availability,
      weight_confirmed = NEW.confirm_weight,
      updated_at = now()
  WHERE event_id = NEW.event_id AND fighter_id = NEW.fighter_id
  RETURNING id INTO registration_id;

  IF registration_id IS NOT NULL THEN
    PERFORM public.refresh_event_registration_eligibility(registration_id);
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE VIEW public.public_fighters
WITH (security_barrier = true)
AS
SELECT
  fighter.id,
  fighter.profile_id,
  fighter.nickname,
  fighter.bio,
  NULL::text AS weight_class,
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
      AND fighter.exact_weight IS NOT NULL
      AND fighter.exact_weight > 0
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
  NULL::text AS weight_class,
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
      AND fighter.exact_weight IS NOT NULL
      AND fighter.exact_weight > 0
      AND NULLIF(btrim(fighter.gym_name), '') IS NOT NULL
    )
  );

REVOKE ALL ON public.public_fighters FROM PUBLIC;
REVOKE ALL ON public.public_manual_fighters FROM PUBLIC;
GRANT SELECT ON public.public_fighters TO anon, authenticated;
GRANT SELECT ON public.public_manual_fighters TO anon, authenticated;

COMMENT ON FUNCTION public.fighter_registration_profile_missing_fields(uuid) IS
  'Returns missing public-profile essentials; current weight is required while event weight categories remain matchmaking data.';
COMMENT ON VIEW public.public_fighters IS
  'Public account-owned fighter profiles; current weight, not a matchmaking weight class, is required for new profiles.';
COMMENT ON VIEW public.public_manual_fighters IS
  'Public roster fighter profiles; current weight, not a matchmaking weight class, is required for new profiles.';

NOTIFY pgrst, 'reload schema';
