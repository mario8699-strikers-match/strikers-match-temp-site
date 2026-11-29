-- International, SEO-ready public business pages for Directorio.
-- Existing owner/admin moderation remains authoritative.

ALTER TABLE public.business_listings
  ADD COLUMN IF NOT EXISTS slug text,
  ADD COLUMN IF NOT EXISTS country_code text,
  ADD COLUMN IF NOT EXISTS address_line1 text,
  ADD COLUMN IF NOT EXISTS postal_code text,
  ADD COLUMN IF NOT EXISTS latitude double precision,
  ADD COLUMN IF NOT EXISTS longitude double precision,
  ADD COLUMN IF NOT EXISTS google_place_id text,
  ADD COLUMN IF NOT EXISTS google_maps_url text,
  ADD COLUMN IF NOT EXISTS service_area text,
  ADD COLUMN IF NOT EXISTS timezone text,
  ADD COLUMN IF NOT EXISTS booking_url text,
  ADD COLUMN IF NOT EXISTS services text[] NOT NULL DEFAULT ARRAY[]::text[],
  ADD COLUMN IF NOT EXISTS opening_hours jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS business_details jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.business_listings
  DROP CONSTRAINT IF EXISTS business_listings_country_code_format,
  ADD CONSTRAINT business_listings_country_code_format
    CHECK (country_code IS NULL OR country_code ~ '^[A-Z]{2}$'),
  DROP CONSTRAINT IF EXISTS business_listings_latitude_range,
  ADD CONSTRAINT business_listings_latitude_range
    CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
  DROP CONSTRAINT IF EXISTS business_listings_longitude_range,
  ADD CONSTRAINT business_listings_longitude_range
    CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180);

CREATE OR REPLACE FUNCTION public.assign_business_listing_slug()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  base_slug text;
  city_slug text;
  candidate text;
  suffix integer := 2;
BEGIN
  -- Public links remain stable after creation, including after title changes.
  IF TG_OP = 'UPDATE' AND OLD.slug IS NOT NULL THEN
    NEW.slug := OLD.slug;
    RETURN NEW;
  END IF;

  base_slug := NULLIF(public.url_slug(COALESCE(NEW.title, '')), '');
  base_slug := COALESCE(base_slug, 'business');
  IF base_slug IN ('create', 'admin', 'profiles') THEN
    base_slug := 'business-' || base_slug;
  END IF;
  -- Serialize identical bases so concurrent inserts cannot choose the same slug.
  PERFORM pg_advisory_xact_lock(hashtext('business_listing_slug:' || base_slug));
  candidate := base_slug;

  IF EXISTS (
    SELECT 1 FROM public.business_listings existing
    WHERE existing.slug = candidate AND existing.id <> NEW.id
  ) THEN
    city_slug := NULLIF(public.url_slug(COALESCE(NEW.city, '')), '');
    IF city_slug IS NOT NULL THEN candidate := base_slug || '-' || city_slug; END IF;
  END IF;

  WHILE EXISTS (
    SELECT 1 FROM public.business_listings existing
    WHERE existing.slug = candidate AND existing.id <> NEW.id
  ) LOOP
    candidate := base_slug || '-' || suffix;
    suffix := suffix + 1;
  END LOOP;

  NEW.slug := candidate;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS assign_business_listing_slug ON public.business_listings;
CREATE TRIGGER assign_business_listing_slug
  BEFORE INSERT OR UPDATE OF slug, title, city ON public.business_listings
  FOR EACH ROW EXECUTE FUNCTION public.assign_business_listing_slug();

DO $$
DECLARE listing_id uuid;
BEGIN
  FOR listing_id IN
    SELECT id FROM public.business_listings WHERE slug IS NULL ORDER BY created_at, id
  LOOP
    UPDATE public.business_listings SET slug = NULL WHERE id = listing_id;
  END LOOP;
END;
$$;

ALTER TABLE public.business_listings ALTER COLUMN slug SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS business_listings_slug_key
  ON public.business_listings(slug);
ALTER TABLE public.business_listings
  DROP CONSTRAINT IF EXISTS business_listings_slug_format,
  ADD CONSTRAINT business_listings_slug_format
    CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');

CREATE TABLE IF NOT EXISTS public.business_listing_media (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  listing_id uuid NOT NULL REFERENCES public.business_listings(id) ON DELETE CASCADE,
  image_url text NOT NULL,
  storage_path text NOT NULL,
  alt_text text,
  is_cover boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS business_listing_media_listing_order_idx
  ON public.business_listing_media(listing_id, sort_order, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS business_listing_media_one_cover_idx
  ON public.business_listing_media(listing_id) WHERE is_cover;
CREATE UNIQUE INDEX IF NOT EXISTS business_listing_media_storage_path_idx
  ON public.business_listing_media(storage_path);

DROP TRIGGER IF EXISTS set_business_listing_media_updated_at ON public.business_listing_media;
CREATE TRIGGER set_business_listing_media_updated_at
  BEFORE UPDATE ON public.business_listing_media
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.business_listing_media ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.business_listing_media TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.business_listing_media TO authenticated;

DROP POLICY IF EXISTS "business_listing_media_select" ON public.business_listing_media;
CREATE POLICY "business_listing_media_select"
  ON public.business_listing_media FOR SELECT
  USING (EXISTS (
    SELECT 1
    FROM public.business_listings listing
    WHERE listing.id = business_listing_media.listing_id
      AND (
        listing.status = 'published'
        OR listing.owner_profile_id = auth.uid()
        OR EXISTS (
          SELECT 1 FROM public.profiles profile
          WHERE profile.id = auth.uid() AND profile.role = 'admin'
        )
      )
  ));

DROP POLICY IF EXISTS "business_listing_media_insert" ON public.business_listing_media;
CREATE POLICY "business_listing_media_insert"
  ON public.business_listing_media FOR INSERT
  WITH CHECK (EXISTS (
    SELECT 1
    FROM public.business_listings listing
    WHERE listing.id = business_listing_media.listing_id
      AND (
        (listing.owner_profile_id = auth.uid() AND listing.status IN ('draft', 'pending_review'))
        OR EXISTS (
          SELECT 1 FROM public.profiles profile
          WHERE profile.id = auth.uid() AND profile.role = 'admin'
        )
      )
  ));

DROP POLICY IF EXISTS "business_listing_media_update" ON public.business_listing_media;
CREATE POLICY "business_listing_media_update"
  ON public.business_listing_media FOR UPDATE
  USING (EXISTS (
    SELECT 1 FROM public.business_listings listing
    WHERE listing.id = business_listing_media.listing_id
      AND (listing.owner_profile_id = auth.uid() OR EXISTS (
        SELECT 1 FROM public.profiles profile
        WHERE profile.id = auth.uid() AND profile.role = 'admin'
      ))
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.business_listings listing
    WHERE listing.id = business_listing_media.listing_id
      AND (
        (listing.owner_profile_id = auth.uid() AND listing.status IN ('draft', 'pending_review'))
        OR EXISTS (
          SELECT 1 FROM public.profiles profile
          WHERE profile.id = auth.uid() AND profile.role = 'admin'
        )
      )
  ));

DROP POLICY IF EXISTS "business_listing_media_delete" ON public.business_listing_media;
CREATE POLICY "business_listing_media_delete"
  ON public.business_listing_media FOR DELETE
  USING (EXISTS (
    SELECT 1 FROM public.business_listings listing
    WHERE listing.id = business_listing_media.listing_id
      AND (listing.owner_profile_id = auth.uid() OR EXISTS (
        SELECT 1 FROM public.profiles profile
        WHERE profile.id = auth.uid() AND profile.role = 'admin'
      ))
  ));

-- Preserve existing cover images in the new gallery model.
INSERT INTO public.business_listing_media (
  listing_id, image_url, storage_path, alt_text, is_cover, sort_order
)
SELECT
  listing.id,
  listing.image_url,
  listing.image_storage_path,
  listing.title,
  true,
  0
FROM public.business_listings listing
WHERE NULLIF(btrim(listing.image_url), '') IS NOT NULL
  AND NULLIF(btrim(listing.image_storage_path), '') IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.business_listing_media media
    WHERE media.listing_id = listing.id
  );

CREATE TABLE IF NOT EXISTS public.directory_engagement_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  listing_id uuid NOT NULL REFERENCES public.business_listings(id) ON DELETE CASCADE,
  viewer_profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (event_type IN (
    'profile_view', 'maps_click', 'website_click', 'instagram_click',
    'phone_click', 'email_click', 'booking_click', 'share_click'
  )),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS directory_engagement_listing_created_idx
  ON public.directory_engagement_events(listing_id, created_at DESC);

ALTER TABLE public.directory_engagement_events ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.directory_engagement_events TO authenticated;

DROP POLICY IF EXISTS "directory_engagement_owner_admin_select" ON public.directory_engagement_events;
CREATE POLICY "directory_engagement_owner_admin_select"
  ON public.directory_engagement_events FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM public.business_listings listing
    WHERE listing.id = directory_engagement_events.listing_id
      AND (listing.owner_profile_id = auth.uid() OR EXISTS (
        SELECT 1 FROM public.profiles profile
        WHERE profile.id = auth.uid() AND profile.role = 'admin'
      ))
  ));

CREATE OR REPLACE FUNCTION public.track_directory_engagement(
  target_listing_id uuid,
  target_event_type text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF target_event_type NOT IN (
    'profile_view', 'maps_click', 'website_click', 'instagram_click',
    'phone_click', 'email_click', 'booking_click', 'share_click'
  ) THEN
    RAISE EXCEPTION 'Invalid directory engagement event';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.business_listings
    WHERE id = target_listing_id AND status = 'published'
  ) THEN
    RETURN;
  END IF;

  INSERT INTO public.directory_engagement_events (
    listing_id, viewer_profile_id, event_type
  ) VALUES (
    target_listing_id, auth.uid(), target_event_type
  );
END;
$$;

REVOKE ALL ON FUNCTION public.assign_business_listing_slug() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.track_directory_engagement(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.track_directory_engagement(uuid, text) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
