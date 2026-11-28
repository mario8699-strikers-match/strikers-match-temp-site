import { supabase } from '@/lib/supabaseClient';

type FighterBioTarget =
  | { fighterId: string; manualFighterId?: never }
  | { fighterId?: never; manualFighterId: string };

export async function syncFighterBioTranslations(
  target: FighterBioTarget,
  bio: string | null,
): Promise<{ error: string | null }> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) return { error: 'authentication_required' };

  try {
    const response = await fetch('/api/fighters/bio-translations', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ...target, bio }),
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({})) as { error?: string };
      return { error: payload.error ?? 'bio_translation_failed' };
    }
    return { error: null };
  } catch {
    return { error: 'bio_translation_failed' };
  }
}
