-- Public fighter profiles use a single internationally readable gym/team name.
-- Proper names written in Cyrillic are transliterated to Latin characters;
-- existing Latin-script names are preserved exactly as entered.

CREATE OR REPLACE FUNCTION public.latin_fighter_gym_name(value text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
STRICT
SET search_path = public, pg_temp
AS $$
DECLARE
  cleaned text := btrim(value);
  transliterated text;
BEGIN
  IF cleaned = '' THEN
    RETURN cleaned;
  END IF;

  IF cleaned !~ '[А-Яа-яЁёІіЇїЄєҐґ]' THEN
    RETURN cleaned;
  END IF;

  transliterated := replace(public.url_slug(cleaned), '-', ' ');
  RETURN initcap(transliterated);
END;
$$;

CREATE OR REPLACE FUNCTION public.normalize_fighter_gym_name()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.gym_name IS NOT NULL THEN
    NEW.gym_name := NULLIF(public.latin_fighter_gym_name(NEW.gym_name), '');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS normalize_fighter_gym_name ON public.fighters;
CREATE TRIGGER normalize_fighter_gym_name
BEFORE INSERT OR UPDATE OF gym_name ON public.fighters
FOR EACH ROW
EXECUTE FUNCTION public.normalize_fighter_gym_name();

DROP TRIGGER IF EXISTS normalize_manual_fighter_gym_name ON public.manual_fighters;
CREATE TRIGGER normalize_manual_fighter_gym_name
BEFORE INSERT OR UPDATE OF gym_name ON public.manual_fighters
FOR EACH ROW
EXECUTE FUNCTION public.normalize_fighter_gym_name();

UPDATE public.fighters
SET gym_name = public.latin_fighter_gym_name(gym_name)
WHERE gym_name ~ '[А-Яа-яЁёІіЇїЄєҐґ]';

UPDATE public.manual_fighters
SET gym_name = public.latin_fighter_gym_name(gym_name)
WHERE gym_name ~ '[А-Яа-яЁёІіЇїЄєҐґ]';
