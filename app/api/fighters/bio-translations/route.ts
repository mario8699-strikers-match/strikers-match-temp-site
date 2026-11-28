import { NextRequest, NextResponse } from 'next/server';
import { authenticateServerRequest, createAdminSupabase } from '@/lib/serverAuth';
import { FIGHTER_BIO_MAX_LENGTH } from '@/lib/fighterProfile';

export const runtime = 'nodejs';

const LOCALES = ['en', 'es', 'ru'] as const;

async function translatePublicBio(text: string, locale: typeof LOCALES[number]) {
  const endpoint = new URL('https://translate.googleapis.com/translate_a/single');
  endpoint.searchParams.set('client', 'gtx');
  endpoint.searchParams.set('sl', 'auto');
  endpoint.searchParams.set('tl', locale);
  endpoint.searchParams.set('dt', 't');
  endpoint.searchParams.set('q', text);

  let lastError: unknown;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetch(endpoint, {
        cache: 'no-store',
        signal: AbortSignal.timeout(20_000),
      });
      if (!response.ok) throw new Error(`translation_provider_${response.status}`);
      const payload = await response.json() as unknown;
      if (!Array.isArray(payload) || !Array.isArray(payload[0])) {
        throw new Error('translation_provider_invalid_response');
      }
      const translated = payload[0]
        .map((segment) => Array.isArray(segment) ? String(segment[0] ?? '') : '')
        .join('')
        .trim();
      if (!translated) throw new Error('translation_provider_empty_response');
      return translated;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

export async function POST(request: NextRequest) {
  try {
    const auth = await authenticateServerRequest(request);
    if (auth instanceof NextResponse) return auth;

    const body = await request.json().catch(() => ({})) as {
      fighterId?: string;
      manualFighterId?: string;
      bio?: string | null;
    };
    const fighterId = body.fighterId?.trim();
    const manualFighterId = body.manualFighterId?.trim();
    if ((!fighterId && !manualFighterId) || (fighterId && manualFighterId)) {
      return NextResponse.json({ error: 'invalid_fighter_target' }, { status: 400 });
    }

    const admin = createAdminSupabase();
    const isAdmin = auth.role === 'admin';
    if (fighterId) {
      const { data } = await admin.from('fighters').select('profile_id').eq('id', fighterId).maybeSingle();
      if (!data) return NextResponse.json({ error: 'fighter_not_found' }, { status: 404 });
      if (!isAdmin && data.profile_id !== auth.userId) {
        return NextResponse.json({ error: 'forbidden' }, { status: 403 });
      }
    } else {
      const { data } = await admin.from('manual_fighters').select('manager_id').eq('id', manualFighterId!).maybeSingle();
      if (!data) return NextResponse.json({ error: 'fighter_not_found' }, { status: 404 });
      if (!isAdmin && data.manager_id !== auth.userId) {
        return NextResponse.json({ error: 'forbidden' }, { status: 403 });
      }
    }

    const table = fighterId ? 'fighter_bio_translations' : 'manual_fighter_bio_translations';
    const idColumn = fighterId ? 'fighter_id' : 'manual_fighter_id';
    const targetId = fighterId ?? manualFighterId!;
    const sourceBio = body.bio?.trim().slice(0, FIGHTER_BIO_MAX_LENGTH) ?? '';
    if (!sourceBio) {
      const { error } = await admin.from(table).delete().eq(idColumn, targetId);
      if (error) throw error;
      return NextResponse.json({ translated: true, translations: {} });
    }

    const { data: cached } = await admin
      .from(table)
      .select('locale,bio,source_bio')
      .eq(idColumn, targetId);
    if (
      cached?.length === LOCALES.length
      && cached.every((row) => row.source_bio === sourceBio)
    ) {
      return NextResponse.json({
        translated: true,
        cached: true,
        translations: Object.fromEntries(cached.map((row) => [row.locale, row.bio])),
      });
    }

    const translatedValues = await Promise.all(
      LOCALES.map(async (locale) => [locale, await translatePublicBio(sourceBio, locale)] as const),
    );
    const now = new Date().toISOString();
    const rows = translatedValues.map(([locale, bio]) => ({
      [idColumn]: targetId,
      locale,
      source_bio: sourceBio,
      bio,
      updated_at: now,
    }));
    const { error } = await admin.from(table).upsert(rows, { onConflict: `${idColumn},locale` });
    if (error) throw error;

    return NextResponse.json({
      translated: true,
      translations: Object.fromEntries(translatedValues),
    });
  } catch (error) {
    console.error('[fighter-bio-translations]', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'bio_translation_failed' }, { status: 502 });
  }
}
