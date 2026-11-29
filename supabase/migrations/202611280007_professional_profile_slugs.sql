-- Stable, Latin-readable public URLs for professional directory profiles.
-- Existing UUID URLs remain resolvable by the application and permanently
-- redirect to the canonical slug URL.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS slug text;

ALTER TABLE public.business_listings
  ADD COLUMN IF NOT EXISTS source_profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS business_listings_source_profile_key
  ON public.business_listings(source_profile_id)
  WHERE source_profile_id IS NOT NULL;

-- A regular owner may only associate a listing with their own legacy profile.
-- Admins retain the existing moderation override.
DROP POLICY IF EXISTS "business_listings_insert_owner" ON public.business_listings;
CREATE POLICY "business_listings_insert_owner"
  ON public.business_listings
  FOR INSERT
  WITH CHECK (
    owner_profile_id = auth.uid()
    AND (source_profile_id IS NULL OR source_profile_id = auth.uid())
    AND status IN ('draft', 'pending_review')
  );

DROP POLICY IF EXISTS "business_listings_update_owner_or_admin" ON public.business_listings;
CREATE POLICY "business_listings_update_owner_or_admin"
  ON public.business_listings
  FOR UPDATE
  USING (
    owner_profile_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'admin'
    )
  )
  WITH CHECK (
    (
      owner_profile_id = auth.uid()
      AND (source_profile_id IS NULL OR source_profile_id = auth.uid())
      AND status IN ('draft', 'pending_review')
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'admin'
    )
  );

CREATE OR REPLACE FUNCTION public.assign_professional_profile_slug()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  base_slug text;
  candidate text;
  suffix integer := 2;
BEGIN
  -- Public links stay stable when a user later edits their display name.
  IF TG_OP = 'UPDATE' AND OLD.slug IS NOT NULL THEN
    NEW.slug := OLD.slug;
    RETURN NEW;
  END IF;

  base_slug := NULLIF(public.url_slug(COALESCE(NEW.full_name, '')), '');
  base_slug := COALESCE(base_slug, 'professional');
  IF base_slug IN ('admin', 'create', 'login', 'register') THEN
    base_slug := 'professional-' || base_slug;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('professional_profile_slug:' || base_slug));
  candidate := base_slug;

  WHILE EXISTS (
    SELECT 1 FROM public.profiles existing
    WHERE existing.slug = candidate AND existing.id <> NEW.id
  ) LOOP
    candidate := base_slug || '-' || suffix;
    suffix := suffix + 1;
  END LOOP;

  NEW.slug := candidate;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS assign_professional_profile_slug ON public.profiles;
CREATE TRIGGER assign_professional_profile_slug
  BEFORE INSERT OR UPDATE OF slug, full_name ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.assign_professional_profile_slug();

DO $$
DECLARE profile_id uuid;
BEGIN
  FOR profile_id IN
    SELECT id FROM public.profiles WHERE slug IS NULL ORDER BY created_at, id
  LOOP
    UPDATE public.profiles SET slug = NULL WHERE id = profile_id;
  END LOOP;
END;
$$;

ALTER TABLE public.profiles ALTER COLUMN slug SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS profiles_slug_key ON public.profiles(slug);
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_slug_format,
  ADD CONSTRAINT profiles_slug_format
    CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');

-- Keep the existing privacy-safe projection and append the slug at the end so
-- CREATE OR REPLACE VIEW remains compatible with dependent clients.
CREATE OR REPLACE VIEW public.public_profiles
WITH (security_barrier = true)
AS
SELECT
  profile.id,
  profile.full_name,
  NULL::text AS email,
  profile.role,
  profile.city,
  profile.state,
  profile.country,
  NULL::text AS phone,
  profile.bio,
  profile.instagram,
  profile.photo_url,
  profile.promoter_federation_status,
  profile.is_available,
  profile.additional_roles,
  false AS is_banned,
  profile.reliability_score,
  profile.total_matches,
  profile.cancellations,
  profile.no_shows,
  profile.created_at,
  profile.updated_at,
  profile.slug
FROM public.profiles profile
WHERE profile.role <> 'admin'
  AND COALESCE(profile.is_banned, false) = false;

REVOKE ALL ON public.public_profiles FROM PUBLIC;
GRANT SELECT ON public.public_profiles TO anon, authenticated;

-- Upgrade existing public professional profiles into the richer business-page
-- model. Reuse one existing owner listing when possible to avoid duplicates.
WITH vendor_profiles AS (
  SELECT profile.id
  FROM public.profiles profile
  WHERE COALESCE(profile.is_banned, false) = false
    AND (
      profile.role IN (
        'gyms_academies','recovery_wellness','gear_apparel','nutrition_supplements',
        'local_business','other_service','ring_card_girl','photographer','videographer',
        'broadcast_personality','catering_vendor','venue_rental','judge','ring_rental',
        'ring_announcer','cutman','merchandise_vendor','ringside_doctor','ringside_emt'
      )
      OR COALESCE(profile.additional_roles, ARRAY[]::text[]) && ARRAY[
        'gyms_academies','recovery_wellness','gear_apparel','nutrition_supplements',
        'local_business','other_service','ring_card_girl','photographer','videographer',
        'broadcast_personality','catering_vendor','venue_rental','judge','ring_rental',
        'ring_announcer','cutman','merchandise_vendor','ringside_doctor','ringside_emt'
      ]::text[]
    )
), candidate_listings AS (
  SELECT DISTINCT ON (listing.owner_profile_id)
    listing.id,
    listing.owner_profile_id
  FROM public.business_listings listing
  JOIN vendor_profiles vendor ON vendor.id = listing.owner_profile_id
  WHERE listing.source_profile_id IS NULL
  ORDER BY
    listing.owner_profile_id,
    CASE WHEN listing.status = 'published' THEN 0 ELSE 1 END,
    listing.created_at,
    listing.id
)
UPDATE public.business_listings listing
SET source_profile_id = candidate.owner_profile_id
FROM candidate_listings candidate
WHERE listing.id = candidate.id
  AND NOT EXISTS (
    SELECT 1 FROM public.business_listings existing
    WHERE existing.source_profile_id = candidate.owner_profile_id
  );

INSERT INTO public.business_listings (
  owner_profile_id,
  source_profile_id,
  title,
  category,
  description,
  city,
  state,
  country_code,
  instagram,
  image_url,
  image_storage_path,
  status
)
SELECT
  profile.id,
  profile.id,
  profile.full_name,
  CASE
    WHEN profile.role = 'gyms_academies' OR 'gyms_academies' = ANY(COALESCE(profile.additional_roles, ARRAY[]::text[])) THEN 'gyms_academies'
    WHEN profile.role = 'recovery_wellness' OR 'recovery_wellness' = ANY(COALESCE(profile.additional_roles, ARRAY[]::text[])) THEN 'recovery_wellness'
    WHEN profile.role = 'gear_apparel' OR 'gear_apparel' = ANY(COALESCE(profile.additional_roles, ARRAY[]::text[])) THEN 'gear_apparel'
    WHEN profile.role = 'nutrition_supplements' OR 'nutrition_supplements' = ANY(COALESCE(profile.additional_roles, ARRAY[]::text[])) THEN 'nutrition_supplements'
    WHEN profile.role = 'local_business' OR 'local_business' = ANY(COALESCE(profile.additional_roles, ARRAY[]::text[])) THEN 'local_business'
    WHEN profile.role IN (
      'ring_card_girl','photographer','videographer','broadcast_personality','catering_vendor',
      'venue_rental','judge','ring_rental','ring_announcer','cutman','merchandise_vendor',
      'ringside_doctor','ringside_emt'
    ) OR COALESCE(profile.additional_roles, ARRAY[]::text[]) && ARRAY[
      'ring_card_girl','photographer','videographer','broadcast_personality','catering_vendor',
      'venue_rental','judge','ring_rental','ring_announcer','cutman','merchandise_vendor',
      'ringside_doctor','ringside_emt'
    ]::text[] THEN 'event_services'
    ELSE 'other'
  END,
  profile.bio,
  profile.city,
  profile.state,
  profile.country_code,
  profile.instagram,
  profile.photo_url,
  NULL,
  'published'
FROM public.profiles profile
WHERE COALESCE(profile.is_banned, false) = false
  AND (
    profile.role IN (
      'gyms_academies','recovery_wellness','gear_apparel','nutrition_supplements',
      'local_business','other_service','ring_card_girl','photographer','videographer',
      'broadcast_personality','catering_vendor','venue_rental','judge','ring_rental',
      'ring_announcer','cutman','merchandise_vendor','ringside_doctor','ringside_emt'
    )
    OR COALESCE(profile.additional_roles, ARRAY[]::text[]) && ARRAY[
      'gyms_academies','recovery_wellness','gear_apparel','nutrition_supplements',
      'local_business','other_service','ring_card_girl','photographer','videographer',
      'broadcast_personality','catering_vendor','venue_rental','judge','ring_rental',
      'ring_announcer','cutman','merchandise_vendor','ringside_doctor','ringside_emt'
    ]::text[]
  )
  AND NOT EXISTS (
    SELECT 1 FROM public.business_listings listing
    WHERE listing.source_profile_id = profile.id
  );

REVOKE ALL ON FUNCTION public.assign_professional_profile_slug() FROM PUBLIC;

COMMENT ON COLUMN public.profiles.slug IS
  'Stable Latin-readable identifier for public professional profile URLs.';
COMMENT ON COLUMN public.business_listings.source_profile_id IS
  'Legacy professional profile upgraded into this canonical directory listing.';

NOTIFY pgrst, 'reload schema';
