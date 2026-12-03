import { supabase } from '@/lib/supabaseClient';
import { isUuidIdentifier } from '@/lib/publicUrls';
import { normalizeFighterPhotos } from '@/lib/fighterPhotos';
import type { FighterBioTranslations, FighterDisciplineRecord, FighterMediaLink, ManualFighter, ManualFighterWithCreator, ServiceResponse } from '@/types';

// Fields allowed on insert/update
export type ManualFighterInput = Pick<ManualFighter, 'full_name'> & Partial<Omit<
  ManualFighter,
  'id' | 'slug' | 'manager_id' | 'created_at' | 'updated_at' | 'full_name'
>>;

function isMissingDisciplinesColumn(error: { code?: string; message?: string } | null) {
  if (!error) return false;
  return error.code === 'PGRST204'
    && (error.message ?? '').includes("'disciplines'")
    && (error.message ?? '').includes("'manual_fighters'");
}

function isMissingInstagramColumn(error: { code?: string; message?: string } | null) {
  if (!error) return false;
  return error.code === 'PGRST204'
    && (error.message ?? '').includes("'instagram'")
    && (error.message ?? '').includes("'manual_fighters'");
}

function withoutDisciplines<T extends { discipline?: string | null; disciplines?: string[] }>(payload: T) {
  const { disciplines, ...legacyPayload } = payload;
  return {
    ...legacyPayload,
    discipline: legacyPayload.discipline ?? disciplines?.[0] ?? null,
  };
}

function withoutInstagram<T extends { instagram?: string | null }>(payload: T) {
  const { instagram, ...legacyPayload } = payload;
  void instagram;
  return legacyPayload;
}

async function attachDisciplineRecords<T extends ManualFighter>(fighters: T[]) {
  if (fighters.length === 0) return fighters;
  const { data, error } = await supabase
    .from('fighter_discipline_records')
    .select('*')
    .in('manual_fighter_id', fighters.map((fighter) => fighter.id))
    .order('discipline');
  if (error) return fighters;
  const recordsByFighter = new Map<string, FighterDisciplineRecord[]>();
  for (const record of (data ?? []) as FighterDisciplineRecord[]) {
    if (!record.manual_fighter_id) continue;
    const existing = recordsByFighter.get(record.manual_fighter_id) ?? [];
    existing.push(record);
    recordsByFighter.set(record.manual_fighter_id, existing);
  }
  return fighters.map((fighter) => ({
    ...fighter,
    discipline_records: recordsByFighter.get(fighter.id) ?? [],
  }));
}

async function attachMediaLinks<T extends ManualFighter>(fighters: T[]) {
  if (fighters.length === 0) return fighters;
  const { data, error } = await supabase
    .from('fighter_media_links')
    .select('*')
    .in('manual_fighter_id', fighters.map((fighter) => fighter.id))
    .order('sort_order');
  if (error) return fighters;
  const linksByFighter = new Map<string, FighterMediaLink[]>();
  for (const link of (data ?? []) as FighterMediaLink[]) {
    if (!link.manual_fighter_id) continue;
    linksByFighter.set(link.manual_fighter_id, [...(linksByFighter.get(link.manual_fighter_id) ?? []), link]);
  }
  return fighters.map((fighter) => ({ ...fighter, media_links: linksByFighter.get(fighter.id) ?? [] }));
}

async function attachBioTranslations<T extends ManualFighter>(fighters: T[]) {
  if (fighters.length === 0) return fighters;
  const { data, error } = await supabase
    .from('manual_fighter_bio_translations')
    .select('manual_fighter_id,locale,bio')
    .in('manual_fighter_id', fighters.map((fighter) => fighter.id));
  if (error) return fighters;
  const translations = new Map<string, FighterBioTranslations>();
  for (const row of data ?? []) {
    const current = translations.get(row.manual_fighter_id) ?? {};
    current[row.locale as keyof FighterBioTranslations] = row.bio;
    translations.set(row.manual_fighter_id, current);
  }
  return fighters.map((fighter) => ({
    ...fighter,
    bio_translations: translations.get(fighter.id) ?? {},
  }));
}

async function attachProfilePhotos<T extends ManualFighter>(fighter: T) {
  const { data, error } = await supabase.rpc('get_public_fighter_profile_photos', {
    target_fighter_id: null,
    target_manual_fighter_id: fighter.id,
  });
  return {
    ...fighter,
    profile_photos: normalizeFighterPhotos(
      fighter.photo_url,
      error ? fighter.profile_photos : (data as string[] | null),
    ),
  };
}

export const manualFighterService = {
  // Public list — intentionally excludes private medical/contact fields.
  async getAllPublic(): Promise<ServiceResponse<ManualFighterWithCreator[]>> {
    try {
      const { data, error } = await supabase
        .from('public_manual_fighters')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) return { data: null, error: error.message };
      return { data: await attachDisciplineRecords((data as ManualFighterWithCreator[]) ?? []), error: null };
    } catch {
      return { data: null, error: 'An unexpected error occurred.' };
    }
  },

  async getPublicByCreator(creatorId: string): Promise<ServiceResponse<ManualFighterWithCreator[]>> {
    try {
      const { data, error } = await supabase
        .from('public_manual_fighters')
        .select('*')
        .eq('manager_id', creatorId)
        .order('created_at', { ascending: false });

      if (error) return { data: null, error: error.message };
      return { data: await attachDisciplineRecords((data as ManualFighterWithCreator[]) ?? []), error: null };
    } catch {
      return { data: null, error: 'An unexpected error occurred.' };
    }
  },

  // Single manual fighter with creator info
  async getById(identifier: string): Promise<ServiceResponse<ManualFighterWithCreator>> {
    try {
      const { data, error } = await supabase
        .from('public_manual_fighters')
        .select('*')
        .eq(isUuidIdentifier(identifier) ? 'id' : 'slug', identifier)
        .single();

      if (error) return { data: null, error: error.message };
      const [fighter] = await attachBioTranslations(await attachMediaLinks(await attachDisciplineRecords([data as ManualFighterWithCreator])));
      return { data: await attachProfilePhotos(fighter), error: null };
    } catch {
      return { data: null, error: 'An unexpected error occurred.' };
    }
  },

  // Fighters created by a given manager/promoter/gym owner/admin
  async getByCreator(creatorId: string): Promise<ServiceResponse<ManualFighter[]>> {
    try {
      const { data, error } = await supabase
        .from('manual_fighters')
        .select('*')
        .eq('manager_id', creatorId)
        .order('created_at', { ascending: false });

      if (error) return { data: null, error: error.message };
      const fighters = data ?? [];
      if (fighters.length === 0) return { data: [], error: null };

      const { data: travelPreferences, error: travelError } = await supabase
        .from('manual_fighter_travel_preferences')
        .select('manual_fighter_id, available_to_travel_internationally')
        .in('manual_fighter_id', fighters.map((fighter) => fighter.id));

      if (travelError) return { data: null, error: travelError.message };
      const travelByFighterId = new Map(
        (travelPreferences ?? []).map((preference) => [
          preference.manual_fighter_id,
          preference.available_to_travel_internationally,
        ]),
      );

      return {
        data: (await attachMediaLinks(await attachDisciplineRecords(fighters.map((fighter) => ({
          ...fighter,
          available_to_travel_internationally: travelByFighterId.get(fighter.id) ?? false,
        })) as ManualFighter[]))).map((fighter) => ({
          ...fighter,
          profile_photos: normalizeFighterPhotos(fighter.photo_url, fighter.profile_photos),
        })),
        error: null,
      };
    } catch {
      return { data: null, error: 'An unexpected error occurred.' };
    }
  },

  async add(
    creatorId: string,
    fighter: ManualFighterInput
  ): Promise<ServiceResponse<ManualFighter>> {
    try {
      const payload = { manager_id: creatorId, ...fighter };
      let { data, error } = await supabase
        .from('manual_fighters')
        .insert(payload)
        .select()
        .single();

      // Keep roster creation functional while older production schemas are
      // upgraded. The singular discipline column has always existed, so no
      // fighter data is lost; only additional disciplines wait for migration.
      if (isMissingDisciplinesColumn(error)) {
        ({ data, error } = await supabase
          .from('manual_fighters')
          .insert(withoutDisciplines(payload))
          .select()
          .single());
      }

      if (isMissingInstagramColumn(error)) {
        ({ data, error } = await supabase
          .from('manual_fighters')
          .insert(withoutInstagram(payload))
          .select()
          .single());
      }

      if (error) return { data: null, error: error.message };
      return { data, error: null };
    } catch {
      return { data: null, error: 'An unexpected error occurred.' };
    }
  },

  async update(
    id: string,
    patch: Partial<ManualFighterInput>
  ): Promise<ServiceResponse<ManualFighter>> {
    try {
      let { data, error } = await supabase
        .from('manual_fighters')
        .update(patch)
        .eq('id', id)
        .select()
        .single();

      if (isMissingDisciplinesColumn(error)) {
        ({ data, error } = await supabase
          .from('manual_fighters')
          .update(withoutDisciplines(patch))
          .eq('id', id)
          .select()
          .single());
      }

      if (error) return { data: null, error: error.message };
      return { data, error: null };
    } catch {
      return { data: null, error: 'An unexpected error occurred.' };
    }
  },

  async updateTravelPreference(
    manualFighterId: string,
    availableToTravelInternationally: boolean,
  ): Promise<ServiceResponse<null>> {
    try {
      const { error } = await supabase
        .from('manual_fighter_travel_preferences')
        .upsert({
          manual_fighter_id: manualFighterId,
          available_to_travel_internationally: availableToTravelInternationally,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'manual_fighter_id' });

      if (error) return { data: null, error: error.message };
      return { data: null, error: null };
    } catch {
      return { data: null, error: 'An unexpected error occurred.' };
    }
  },

  async replaceDisciplineRecords(
    manualFighterId: string,
    records: Array<{ discipline: string; wins: number; losses: number; draws: number }>,
  ): Promise<ServiceResponse<FighterDisciplineRecord[]>> {
    try {
      if (records.length > 0) {
        const { error: upsertError } = await supabase
          .from('fighter_discipline_records')
          .upsert(
            records.map((record) => ({ ...record, fighter_id: null, manual_fighter_id: manualFighterId })),
            { onConflict: 'manual_fighter_id,discipline' },
          );
        if (upsertError) return { data: null, error: upsertError.message };
      }

      const { data: existing, error: existingError } = await supabase
        .from('fighter_discipline_records')
        .select('id, discipline')
        .eq('manual_fighter_id', manualFighterId);
      if (existingError) return { data: null, error: existingError.message };
      const retained = new Set(records.map((record) => record.discipline.toLocaleLowerCase()));
      const staleIds = (existing ?? [])
        .filter((record) => !retained.has(String(record.discipline).toLocaleLowerCase()))
        .map((record) => record.id);
      if (staleIds.length > 0) {
        const { error: deleteError } = await supabase
          .from('fighter_discipline_records')
          .delete()
          .in('id', staleIds);
        if (deleteError) return { data: null, error: deleteError.message };
      }

      const { data, error } = await supabase
        .from('fighter_discipline_records')
        .select('*')
        .eq('manual_fighter_id', manualFighterId)
        .order('discipline');
      if (error) return { data: null, error: error.message };
      return { data: (data ?? []) as FighterDisciplineRecord[], error: null };
    } catch {
      return { data: null, error: 'An unexpected error occurred.' };
    }
  },

  async replaceMediaLinks(
    manualFighterId: string,
    links: Array<{ category: 'recent_fight' | 'highlight'; title: string | null; url: string; sort_order: number }>,
  ): Promise<ServiceResponse<FighterMediaLink[]>> {
    try {
      const { data: existing, error: existingError } = await supabase
        .from('fighter_media_links')
        .select('id')
        .eq('manual_fighter_id', manualFighterId);
      if (existingError) return { data: null, error: existingError.message };

      let inserted: FighterMediaLink[] = [];
      if (links.length > 0) {
        const { data, error } = await supabase
          .from('fighter_media_links')
          .insert(links.map((link) => ({ ...link, fighter_id: null, manual_fighter_id: manualFighterId })))
          .select('*');
        if (error) return { data: null, error: error.message };
        inserted = (data ?? []) as FighterMediaLink[];
      }

      const staleIds = (existing ?? []).map((link) => link.id);
      if (staleIds.length > 0) {
        const { error } = await supabase.from('fighter_media_links').delete().in('id', staleIds);
        if (error) return { data: null, error: error.message };
      }
      return { data: inserted, error: null };
    } catch {
      return { data: null, error: 'An unexpected error occurred.' };
    }
  },

  async remove(id: string): Promise<ServiceResponse<null>> {
    try {
      const { error } = await supabase
        .from('manual_fighters')
        .delete()
        .eq('id', id);

      if (error) return { data: null, error: error.message };
      return { data: null, error: null };
    } catch {
      return { data: null, error: 'An unexpected error occurred.' };
    }
  },
};
