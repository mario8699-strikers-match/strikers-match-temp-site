-- Fighters may publicly opt in to brand and sponsor collaborations.
-- Keep the flag on the owned fighter row and expose only this single value
-- through a narrow public view; private matchmaking data remains protected.

ALTER TABLE public.fighters
  ADD COLUMN IF NOT EXISTS open_to_brand_collaborations boolean NOT NULL DEFAULT false;

CREATE OR REPLACE VIEW public.public_fighter_brand_collaboration_preferences
WITH (security_barrier = true)
AS
SELECT
  fighter.id AS fighter_id,
  fighter.open_to_brand_collaborations
FROM public.fighters fighter
JOIN public.profiles profile ON profile.id = fighter.profile_id
WHERE COALESCE(fighter.is_hidden, false) = false
  AND COALESCE(profile.is_banned, false) = false;

REVOKE ALL ON public.public_fighter_brand_collaboration_preferences FROM PUBLIC;
GRANT SELECT ON public.public_fighter_brand_collaboration_preferences TO anon, authenticated;

COMMENT ON COLUMN public.fighters.open_to_brand_collaborations IS
  'Athlete-controlled public opt-in indicating readiness to collaborate with brands.';
COMMENT ON VIEW public.public_fighter_brand_collaboration_preferences IS
  'Narrow public projection of fighter brand-collaboration availability.';

NOTIFY pgrst, 'reload schema';
