import { randomUUID } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { authenticateServerRequest, createAdminSupabase } from '@/lib/serverAuth';
import { uploadToSpaces } from '@/lib/spacesClient';
import { getCountryName, ISO_COUNTRY_CODES } from '@/lib/countries';
import { MAX_FIGHTER_PROFILE_PHOTOS, normalizeFighterPhotos } from '@/lib/fighterPhotos';

type RouteContext = { params: Promise<{ id: string }> };

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

async function requireAdmin(request: NextRequest) {
  const auth = await authenticateServerRequest(request);
  if (auth instanceof NextResponse) return auth;
  if (auth.role !== 'admin') {
    return NextResponse.json({ error: 'admin_access_required' }, { status: 403 });
  }
  return auth;
}

function nullableText(value: unknown, maxLength = 255) {
  if (typeof value !== 'string') return null;
  return value.trim().slice(0, maxLength) || null;
}

function nullableNumber(value: unknown) {
  if (value === '' || value == null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function nonNegativeInteger(value: unknown) {
  const parsed = Number.parseInt(String(value ?? 0), 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

function stringArray(value: unknown, maxItems = 30) {
  if (!Array.isArray(value)) return [];
  return Array.from(new Set(value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean)))
    .slice(0, maxItems);
}

async function loadFighter(id: string) {
  const admin = createAdminSupabase();
  const { data: fighter, error } = await admin.from('fighters').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  if (!fighter) return null;

  const [profileResult, recordsResult, mediaResult, travelResult] = await Promise.all([
    admin.from('profiles').select('*').eq('id', fighter.profile_id).maybeSingle(),
    admin.from('fighter_discipline_records').select('*').eq('fighter_id', id).order('created_at'),
    admin.from('fighter_media_links').select('*').eq('fighter_id', id).order('sort_order'),
    admin.from('fighter_travel_preferences').select('*').eq('fighter_id', id).maybeSingle(),
  ]);
  if (profileResult.error) throw profileResult.error;
  if (recordsResult.error) throw recordsResult.error;
  if (mediaResult.error) throw mediaResult.error;
  if (travelResult.error) throw travelResult.error;

  return {
    fighter: {
      ...fighter,
      discipline_records: recordsResult.data ?? [],
      media_links: mediaResult.data ?? [],
      available_to_travel_internationally: travelResult.data?.available_to_travel_internationally ?? false,
      travel_regions: travelResult.data?.travel_regions ?? [],
      passport_status: travelResult.data?.passport_status ?? 'unknown',
    },
    profile: profileResult.data,
  };
}

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const auth = await requireAdmin(request);
    if (auth instanceof NextResponse) return auth;
    const { id } = await context.params;
    if (!UUID_PATTERN.test(id)) return NextResponse.json({ error: 'invalid_fighter_id' }, { status: 400 });
    const data = await loadFighter(id);
    if (!data?.profile) return NextResponse.json({ error: 'fighter_not_found' }, { status: 404 });
    return NextResponse.json(data);
  } catch (error) {
    console.error('[admin/fighters/:id GET]', error);
    return NextResponse.json({ error: 'fighter_load_failed' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const auth = await requireAdmin(request);
    if (auth instanceof NextResponse) return auth;
    const { id } = await context.params;
    if (!UUID_PATTERN.test(id)) return NextResponse.json({ error: 'invalid_fighter_id' }, { status: 400 });
    const current = await loadFighter(id);
    if (!current?.profile) return NextResponse.json({ error: 'fighter_not_found' }, { status: 404 });

    const body = await request.json() as Record<string, unknown>;
    const profile = (body.profile ?? {}) as Record<string, unknown>;
    const fighter = (body.fighter ?? {}) as Record<string, unknown>;
    const records = Array.isArray(body.disciplineRecords) ? body.disciplineRecords as Record<string, unknown>[] : [];
    const media = Array.isArray(body.mediaLinks) ? body.mediaLinks as Record<string, unknown>[] : [];
    const travel = (body.travel ?? {}) as Record<string, unknown>;
    const countryCode = typeof profile.country_code === 'string' ? profile.country_code.trim().toUpperCase() : '';
    if (countryCode && !ISO_COUNTRY_CODES.includes(countryCode)) {
      return NextResponse.json({ error: 'invalid_country' }, { status: 400 });
    }
    const language = ['es', 'en', 'ru'].includes(String(profile.preferred_language))
      ? String(profile.preferred_language)
      : 'es';
    const disciplines = stringArray(fighter.disciplines, 20);
    const primaryRecord = records.find((record) => record.discipline === disciplines[0]) ?? records[0];

    const admin = createAdminSupabase();
    const { error: profileError } = await admin.from('profiles').update({
      full_name: nullableText(profile.full_name, 120) ?? current.profile.full_name,
      phone: nullableText(profile.phone, 40),
      date_of_birth: nullableText(profile.date_of_birth, 10),
      city: nullableText(profile.city, 120),
      state: nullableText(profile.state, 120),
      country_code: countryCode || null,
      country: countryCode ? getCountryName(countryCode, 'en') : null,
      preferred_language: language,
      instagram: nullableText(profile.instagram, 255),
      tiktok: nullableText(profile.tiktok, 255),
      facebook: nullableText(profile.facebook, 255),
      youtube: nullableText(profile.youtube, 255),
      x_handle: nullableText(profile.x_handle, 255),
    }).eq('id', current.fighter.profile_id);
    if (profileError) throw profileError;

    const experienceLevel = fighter.experience_level === 'pro' ? 'pro' : 'amateur';
    const genderDivision = ['male', 'female'].includes(String(fighter.gender_division))
      ? String(fighter.gender_division)
      : null;
    const { error: fighterError } = await admin.from('fighters').update({
      nickname: nullableText(fighter.nickname, 120),
      bio: nullableText(fighter.bio, 280),
      nationalities: stringArray(fighter.nationalities, 4),
      disciplines,
      gym_name: nullableText(fighter.gym_name, 160),
      exact_weight: nullableNumber(fighter.exact_weight),
      height_cm: nullableNumber(fighter.height_cm),
      record_wins: nonNegativeInteger(primaryRecord?.wins ?? fighter.record_wins),
      record_losses: nonNegativeInteger(primaryRecord?.losses ?? fighter.record_losses),
      record_draws: nonNegativeInteger(primaryRecord?.draws ?? fighter.record_draws),
      is_available: Boolean(fighter.is_available),
      open_to_brand_collaborations: Boolean(fighter.open_to_brand_collaborations),
      short_notice_ready: Boolean(fighter.short_notice_ready),
      experience_level: experienceLevel,
      available_from: nullableText(fighter.available_from, 10),
      available_to: nullableText(fighter.available_to, 10),
      has_manager: Boolean(fighter.has_manager),
      manager_name: Boolean(fighter.has_manager) ? nullableText(fighter.manager_name, 120) : null,
      manager_email: Boolean(fighter.has_manager) ? nullableText(fighter.manager_email, 255) : null,
      manager_phone: Boolean(fighter.has_manager) ? nullableText(fighter.manager_phone, 40) : null,
      has_promoter: Boolean(fighter.has_promoter),
      promoter_name: Boolean(fighter.has_promoter) ? nullableText(fighter.promoter_name, 120) : null,
      promoter_email: Boolean(fighter.has_promoter) ? nullableText(fighter.promoter_email, 255) : null,
      promoter_phone: Boolean(fighter.has_promoter) ? nullableText(fighter.promoter_phone, 40) : null,
      has_sponsor: Boolean(fighter.has_sponsor),
      sponsor_name: Boolean(fighter.has_sponsor) ? nullableText(fighter.sponsor_name, 120) : null,
      sponsor_email: Boolean(fighter.has_sponsor) ? nullableText(fighter.sponsor_email, 255) : null,
      sponsor_phone: Boolean(fighter.has_sponsor) ? nullableText(fighter.sponsor_phone, 40) : null,
      verified: Boolean(fighter.verified),
      is_hidden: Boolean(fighter.is_hidden),
      weight_class: nullableText(fighter.weight_class, 80),
      reach_cm: nullableNumber(fighter.reach_cm),
      gender_division: genderDivision,
      skill_rating: nullableNumber(fighter.skill_rating),
      ko_wins: nonNegativeInteger(fighter.ko_wins),
      tko_wins: nonNegativeInteger(fighter.tko_wins),
      ko_losses: nonNegativeInteger(fighter.ko_losses),
      tko_losses: nonNegativeInteger(fighter.tko_losses),
      preferred_rulesets: stringArray(fighter.preferred_rulesets),
      requested_weight_kg: nullableNumber(fighter.requested_weight_kg),
      acceptable_weight_min_kg: nullableNumber(fighter.acceptable_weight_min_kg),
      acceptable_weight_max_kg: nullableNumber(fighter.acceptable_weight_max_kg),
      special_restrictions: stringArray(fighter.special_restrictions),
      last_fight_at: nullableText(fighter.last_fight_at, 10),
      last_ko_loss_at: nullableText(fighter.last_ko_loss_at, 10),
      medical_clearance_date: nullableText(fighter.medical_clearance_date, 10),
    }).eq('id', id);
    if (fighterError) throw fighterError;

    const { error: deleteRecordsError } = await admin.from('fighter_discipline_records').delete().eq('fighter_id', id);
    if (deleteRecordsError) throw deleteRecordsError;
    if (records.length) {
      const rows = records
        .filter((record) => typeof record.discipline === 'string' && String(record.discipline).trim())
        .map((record) => ({
          fighter_id: id,
          manual_fighter_id: null,
          discipline: String(record.discipline).trim(),
          wins: nonNegativeInteger(record.wins),
          losses: nonNegativeInteger(record.losses),
          draws: nonNegativeInteger(record.draws),
        }));
      if (rows.length) {
        const { error } = await admin.from('fighter_discipline_records').insert(rows);
        if (error) throw error;
      }
    }

    const { error: deleteMediaError } = await admin.from('fighter_media_links').delete().eq('fighter_id', id);
    if (deleteMediaError) throw deleteMediaError;
    if (media.length) {
      const rows = media
        .filter((item) => typeof item.url === 'string' && /^https?:\/\//i.test(String(item.url)))
        .slice(0, 8)
        .map((item, index) => ({
          fighter_id: id,
          manual_fighter_id: null,
          category: item.category === 'highlight' ? 'highlight' : 'recent_fight',
          title: nullableText(item.title, 120),
          url: String(item.url).trim(),
          sort_order: index,
        }));
      if (rows.length) {
        const { error } = await admin.from('fighter_media_links').insert(rows);
        if (error) throw error;
      }
    }

    const { error: travelError } = await admin.from('fighter_travel_preferences').upsert({
      fighter_id: id,
      available_to_travel_internationally: Boolean(travel.available_to_travel_internationally),
      travel_regions: stringArray(travel.travel_regions, 10),
      passport_status: ['available', 'unavailable', 'expired'].includes(String(travel.passport_status))
        ? String(travel.passport_status)
        : 'unknown',
    }, { onConflict: 'fighter_id' });
    if (travelError) throw travelError;

    const updated = await loadFighter(id);
    return NextResponse.json(updated);
  } catch (error) {
    console.error('[admin/fighters/:id PATCH]', error);
    return NextResponse.json({ error: 'fighter_update_failed' }, { status: 500 });
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const auth = await requireAdmin(request);
    if (auth instanceof NextResponse) return auth;
    const { id } = await context.params;
    if (!UUID_PATTERN.test(id)) return NextResponse.json({ error: 'invalid_fighter_id' }, { status: 400 });
    const current = await loadFighter(id);
    if (!current?.profile) return NextResponse.json({ error: 'fighter_not_found' }, { status: 404 });
    const photos = normalizeFighterPhotos(current.fighter.photo_url, current.fighter.profile_photos);
    if (photos.length >= MAX_FIGHTER_PROFILE_PHOTOS) {
      return NextResponse.json({ error: 'photo_limit_reached' }, { status: 400 });
    }
    const formData = await request.formData();
    const file = formData.get('file');
    if (!(file instanceof File) || !IMAGE_TYPES.has(file.type) || file.size <= 0 || file.size > MAX_IMAGE_BYTES) {
      return NextResponse.json({ error: 'invalid_photo' }, { status: 400 });
    }
    const extension = file.type === 'image/jpeg' ? 'jpg' : file.type.split('/')[1];
    const key = `users/${current.fighter.profile_id}/fighter-photos/${Date.now()}-${randomUUID()}.${extension}`;
    const url = await uploadToSpaces(key, Buffer.from(await file.arrayBuffer()), file.type);
    const nextPhotos = normalizeFighterPhotos(current.fighter.photo_url, [...photos, url]);
    const admin = createAdminSupabase();
    const primaryPhoto = current.fighter.photo_url || nextPhotos[0];
    const { error } = await admin.from('fighters').update({
      photo_url: primaryPhoto,
      profile_photos: nextPhotos,
    }).eq('id', id);
    if (error) throw error;
    if (!current.profile.photo_url && primaryPhoto) {
      const { error: profileError } = await admin.from('profiles').update({ photo_url: primaryPhoto }).eq('id', current.fighter.profile_id);
      if (profileError) throw profileError;
    }
    return NextResponse.json({ photos: nextPhotos, primaryPhoto });
  } catch (error) {
    console.error('[admin/fighters/:id POST]', error);
    return NextResponse.json({ error: 'photo_upload_failed' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest, context: RouteContext) {
  try {
    const auth = await requireAdmin(request);
    if (auth instanceof NextResponse) return auth;
    const { id } = await context.params;
    const current = UUID_PATTERN.test(id) ? await loadFighter(id) : null;
    if (!current?.profile) return NextResponse.json({ error: 'fighter_not_found' }, { status: 404 });
    const body = await request.json() as { photos?: unknown };
    const requestedPhotos = stringArray(body.photos, MAX_FIGHTER_PROFILE_PHOTOS);
    const existing = new Set(normalizeFighterPhotos(current.fighter.photo_url, current.fighter.profile_photos));
    if (!requestedPhotos.length || requestedPhotos.some((photo) => !existing.has(photo))) {
      return NextResponse.json({ error: 'invalid_photos' }, { status: 400 });
    }
    const admin = createAdminSupabase();
    const { error: fighterError } = await admin.from('fighters').update({
      photo_url: requestedPhotos[0],
      profile_photos: requestedPhotos,
    }).eq('id', id);
    if (fighterError) throw fighterError;
    const { error: profileError } = await admin.from('profiles').update({ photo_url: requestedPhotos[0] }).eq('id', current.fighter.profile_id);
    if (profileError) throw profileError;
    return NextResponse.json({ photos: requestedPhotos, primaryPhoto: requestedPhotos[0] });
  } catch (error) {
    console.error('[admin/fighters/:id PUT]', error);
    return NextResponse.json({ error: 'photo_update_failed' }, { status: 500 });
  }
}
