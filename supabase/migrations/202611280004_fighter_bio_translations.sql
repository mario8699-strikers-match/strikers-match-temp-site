-- Cache public fighter biography translations so profile content follows the
-- viewer's selected language without translating on every page view.

CREATE TABLE IF NOT EXISTS public.fighter_bio_translations (
  fighter_id uuid NOT NULL REFERENCES public.fighters(id) ON DELETE CASCADE,
  locale text NOT NULL CHECK (locale IN ('en', 'es', 'ru')),
  source_bio text NOT NULL,
  bio text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (fighter_id, locale)
);

CREATE TABLE IF NOT EXISTS public.manual_fighter_bio_translations (
  manual_fighter_id uuid NOT NULL REFERENCES public.manual_fighters(id) ON DELETE CASCADE,
  locale text NOT NULL CHECK (locale IN ('en', 'es', 'ru')),
  source_bio text NOT NULL,
  bio text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (manual_fighter_id, locale)
);

ALTER TABLE public.fighter_bio_translations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.manual_fighter_bio_translations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS fighter_bio_translations_public_read ON public.fighter_bio_translations;
CREATE POLICY fighter_bio_translations_public_read
ON public.fighter_bio_translations
FOR SELECT
TO anon, authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.public_fighters fighter
    WHERE fighter.id = fighter_bio_translations.fighter_id
  )
);

DROP POLICY IF EXISTS manual_fighter_bio_translations_public_read ON public.manual_fighter_bio_translations;
CREATE POLICY manual_fighter_bio_translations_public_read
ON public.manual_fighter_bio_translations
FOR SELECT
TO anon, authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.public_manual_fighters fighter
    WHERE fighter.id = manual_fighter_bio_translations.manual_fighter_id
  )
);

GRANT SELECT ON public.fighter_bio_translations TO anon, authenticated;
GRANT SELECT ON public.manual_fighter_bio_translations TO anon, authenticated;

COMMENT ON TABLE public.fighter_bio_translations IS
  'Cached en/es/ru translations of registered fighter public biographies.';
COMMENT ON TABLE public.manual_fighter_bio_translations IS
  'Cached en/es/ru translations of roster fighter public biographies.';
