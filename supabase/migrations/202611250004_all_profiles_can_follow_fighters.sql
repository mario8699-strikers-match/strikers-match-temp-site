-- Allow every authenticated, active Strikers Match profile to follow fighters.
-- The legacy spectator_profile_id column is retained to avoid breaking existing
-- follows, APIs, counts, and foreign keys; it now represents any follower profile.

DROP POLICY IF EXISTS "fighter_follows_insert_own_spectator" ON public.fighter_follows;
DROP POLICY IF EXISTS "fighter_follows_insert_own_profile" ON public.fighter_follows;

CREATE POLICY "fighter_follows_insert_own_profile" ON public.fighter_follows
  FOR INSERT TO authenticated
  WITH CHECK (
    spectator_profile_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.profiles profile
      WHERE profile.id = auth.uid()
        AND COALESCE(profile.is_banned, false) = false
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.fighters fighter
      WHERE fighter.id = fighter_follows.fighter_id
        AND fighter.profile_id = auth.uid()
    )
  );

NOTIFY pgrst, 'reload schema';
