-- Keep public athlete URLs readable internationally by generating ASCII/Latin
-- slugs. Existing non-Latin fighter slugs are regenerated from the athlete's
-- current display name. Also allow anonymous visitors to evaluate the public
-- media/record RLS policies used by fighter profiles.

CREATE OR REPLACE FUNCTION public.url_slug(value text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
STRICT
SET search_path = public, pg_temp
AS $$
DECLARE
  normalized text := lower(value);
BEGIN
  normalized := replace(normalized, 'щ', 'shch');
  normalized := replace(normalized, 'ш', 'sh');
  normalized := replace(normalized, 'ч', 'ch');
  normalized := replace(normalized, 'ж', 'zh');
  normalized := replace(normalized, 'х', 'kh');
  normalized := replace(normalized, 'ц', 'ts');
  normalized := replace(normalized, 'ю', 'yu');
  normalized := replace(normalized, 'я', 'ya');
  normalized := replace(normalized, 'ё', 'yo');
  normalized := replace(normalized, 'ї', 'yi');
  normalized := replace(normalized, 'є', 'ye');
  normalized := replace(normalized, 'й', 'y');
  normalized := replace(normalized, 'ы', 'y');
  normalized := replace(normalized, 'э', 'e');
  normalized := replace(normalized, 'і', 'i');
  normalized := replace(normalized, 'ґ', 'g');
  normalized := replace(normalized, 'а', 'a');
  normalized := replace(normalized, 'б', 'b');
  normalized := replace(normalized, 'в', 'v');
  normalized := replace(normalized, 'г', 'g');
  normalized := replace(normalized, 'д', 'd');
  normalized := replace(normalized, 'е', 'e');
  normalized := replace(normalized, 'з', 'z');
  normalized := replace(normalized, 'и', 'i');
  normalized := replace(normalized, 'к', 'k');
  normalized := replace(normalized, 'л', 'l');
  normalized := replace(normalized, 'м', 'm');
  normalized := replace(normalized, 'н', 'n');
  normalized := replace(normalized, 'о', 'o');
  normalized := replace(normalized, 'п', 'p');
  normalized := replace(normalized, 'р', 'r');
  normalized := replace(normalized, 'с', 's');
  normalized := replace(normalized, 'т', 't');
  normalized := replace(normalized, 'у', 'u');
  normalized := replace(normalized, 'ф', 'f');
  normalized := replace(normalized, 'ъ', '');
  normalized := replace(normalized, 'ь', '');

  normalized := translate(
    normalized,
    'áàäâãåéèëêíìïîóòöôõúùüûñçýÿæœ',
    'aaaaaaeeeeiiiiooooouuuuncyyao'
  );

  RETURN trim(BOTH '-' FROM regexp_replace(normalized, '[^a-z0-9]+', '-', 'g'));
END;
$$;

CREATE OR REPLACE FUNCTION public.assign_fighter_slug()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  fighter_name text;
  base_slug text;
  candidate text;
  suffix integer := 2;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.slug IS NOT NULL AND NEW.slug IS NOT DISTINCT FROM OLD.slug THEN
    RETURN NEW;
  END IF;

  SELECT profile.full_name INTO fighter_name
  FROM public.profiles profile
  WHERE profile.id = NEW.profile_id;

  base_slug := NULLIF(public.url_slug(COALESCE(fighter_name, '')), '');
  base_slug := COALESCE(base_slug, 'fighter');
  IF base_slug = 'manual' THEN
    base_slug := 'fighter-manual';
  END IF;
  candidate := base_slug;

  WHILE EXISTS (
    SELECT 1 FROM public.fighters existing
    WHERE existing.slug = candidate AND existing.id <> NEW.id
  ) LOOP
    candidate := base_slug || '-' || suffix;
    suffix := suffix + 1;
  END LOOP;

  NEW.slug := candidate;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.assign_manual_fighter_slug()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  base_slug text;
  candidate text;
  suffix integer := 2;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.slug IS NOT NULL AND NEW.slug IS NOT DISTINCT FROM OLD.slug THEN
    RETURN NEW;
  END IF;

  base_slug := NULLIF(public.url_slug(NEW.full_name), '');
  base_slug := COALESCE(base_slug, 'fighter');
  candidate := base_slug;

  WHILE EXISTS (
    SELECT 1 FROM public.manual_fighters existing
    WHERE existing.slug = candidate AND existing.id <> NEW.id
  ) LOOP
    candidate := base_slug || '-' || suffix;
    suffix := suffix + 1;
  END LOOP;

  NEW.slug := candidate;
  RETURN NEW;
END;
$$;

-- Regenerate only non-ASCII athlete URLs. Existing readable Latin URLs stay
-- stable, including URLs athletes may already have shared publicly.
UPDATE public.fighters
SET slug = NULL
WHERE slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$';

UPDATE public.manual_fighters
SET slug = NULL
WHERE slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$';

ALTER TABLE public.fighters DROP CONSTRAINT IF EXISTS fighters_slug_format;
ALTER TABLE public.fighters ADD CONSTRAINT fighters_slug_format
  CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
ALTER TABLE public.manual_fighters DROP CONSTRAINT IF EXISTS manual_fighters_slug_format;
ALTER TABLE public.manual_fighters ADD CONSTRAINT manual_fighters_slug_format
  CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');

-- These SECURITY DEFINER helpers return false for anonymous callers, but the
-- public SELECT policies must be allowed to invoke them before checking the
-- public fighter views.
GRANT EXECUTE ON FUNCTION public.can_manage_fighter_discipline_record(uuid, uuid) TO anon;
GRANT EXECUTE ON FUNCTION public.can_manage_fighter_media_link(uuid, uuid) TO anon;

REVOKE ALL ON FUNCTION public.url_slug(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.assign_fighter_slug() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.assign_manual_fighter_slug() FROM PUBLIC;

NOTIFY pgrst, 'reload schema';
