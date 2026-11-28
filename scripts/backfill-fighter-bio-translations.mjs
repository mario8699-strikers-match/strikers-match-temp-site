import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceRoleKey) {
  throw new Error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.');
}

const supabase = createClient(url, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const locales = ['en', 'es', 'ru'];

async function translate(text, locale) {
  const endpoint = new URL('https://translate.googleapis.com/translate_a/single');
  endpoint.searchParams.set('client', 'gtx');
  endpoint.searchParams.set('sl', 'auto');
  endpoint.searchParams.set('tl', locale);
  endpoint.searchParams.set('dt', 't');
  endpoint.searchParams.set('q', text);
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetch(endpoint, { signal: AbortSignal.timeout(20_000) });
      if (!response.ok) throw new Error(`Translation provider returned ${response.status}.`);
      const payload = await response.json();
      const translated = payload?.[0]
        ?.map((segment) => Array.isArray(segment) ? String(segment[0] ?? '') : '')
        .join('')
        .trim();
      if (!translated) throw new Error('Translation provider returned an empty translation.');
      return translated;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

async function translateRows({ sourceTable, translationTable, idColumn }) {
  const { data, error } = await supabase
    .from(sourceTable)
    .select('id,bio')
    .not('bio', 'is', null);
  if (error) throw error;

  const { data: cachedRows, error: cachedError } = await supabase
    .from(translationTable)
    .select(`${idColumn},locale,source_bio`);
  if (cachedError) throw cachedError;
  const cachedByFighter = new Map();
  for (const row of cachedRows ?? []) {
    const fighterId = row[idColumn];
    const entries = cachedByFighter.get(fighterId) ?? [];
    entries.push(row);
    cachedByFighter.set(fighterId, entries);
  }

  let translatedCount = 0;
  for (const fighter of data ?? []) {
    const sourceBio = fighter.bio?.trim();
    if (!sourceBio) continue;
    const cached = cachedByFighter.get(fighter.id) ?? [];
    if (cached.length === locales.length && cached.every((row) => row.source_bio === sourceBio)) {
      continue;
    }
    const translatedValues = await Promise.all(
      locales.map(async (locale) => ({
        [idColumn]: fighter.id,
        locale,
        source_bio: sourceBio,
        bio: await translate(sourceBio, locale),
        updated_at: new Date().toISOString(),
      })),
    );
    const { error: upsertError } = await supabase
      .from(translationTable)
      .upsert(translatedValues, { onConflict: `${idColumn},locale` });
    if (upsertError) throw upsertError;
    translatedCount += 1;
  }
  return translatedCount;
}

const registered = await translateRows({
  sourceTable: 'fighters',
  translationTable: 'fighter_bio_translations',
  idColumn: 'fighter_id',
});
const roster = await translateRows({
  sourceTable: 'manual_fighters',
  translationTable: 'manual_fighter_bio_translations',
  idColumn: 'manual_fighter_id',
});

console.log(`Translated biographies: ${registered} registered, ${roster} roster.`);
