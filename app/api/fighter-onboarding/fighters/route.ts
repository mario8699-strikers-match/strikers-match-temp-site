import { randomBytes, randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { buildFighterCreatorInvitationEmail } from '@/lib/fighterCreatorInvitationEmail';
import { getCountryName, ISO_COUNTRY_CODES } from '@/lib/countries';
import { DISCIPLINE_OPTIONS, normalizeDiscipline } from '@/lib/disciplines';
import { MAX_FIGHTER_PROFILE_PHOTOS } from '@/lib/fighterPhotos';
import {
  authenticateServerRequest,
  createAdminSupabase,
  requestAppUrl,
} from '@/lib/serverAuth';
import { fighterPublicPath } from '@/lib/publicUrls';
import { isValidSocialMediaIdentifier, normalizeSocialMediaIdentifier } from '@/lib/socialMedia';
import { deleteFromSpaces, uploadToSpaces } from '@/lib/spacesClient';

export const runtime = 'nodejs';
export const maxDuration = 60;

const PROFILE_RETRY_DELAYS_MS = [0, 150, 350, 750, 1200];
const createWindows = new Map<string, { count: number; resetAt: number }>();

type SupportedLanguage = 'en' | 'es' | 'ru';

interface CreateFighterBody {
  fullName?: string;
  email?: string;
  preferredLanguage?: string;
  dateOfBirth?: string;
  exactWeight?: string;
  heightCm?: string;
  discipline?: string;
  recordWins?: string;
  recordLosses?: string;
  recordDraws?: string;
  gymName?: string;
  instagram?: string;
  nationalityCode?: string;
  city?: string;
  currentCountryCode?: string;
}

interface AuditReceipt {
  id: string;
  fighter_profile_id: string | null;
  fighter_id: string | null;
  fighter_full_name: string;
  fighter_email: string;
  preferred_language: SupportedLanguage;
  public_profile_path: string | null;
  status: 'sent' | 'resent' | 'failed';
  invitation_sent_at: string | null;
  error_message: string | null;
  created_at: string;
}

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeLanguage(value?: string): SupportedLanguage {
  return value === 'es' || value === 'ru' ? value : 'en';
}

function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
]);
const MAX_IMAGE_SIZE = 10 * 1024 * 1024;

function optionalNumber(value: string | undefined) {
  if (!value?.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

function validCountryCode(value: string) {
  return !value || ISO_COUNTRY_CODES.includes(value);
}

function validDateOfBirth(value: string) {
  if (!value) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  const oldest = new Date('1900-01-01T00:00:00Z');
  return !Number.isNaN(date.getTime()) && date >= oldest && date <= new Date();
}

async function parseCreateRequest(request: NextRequest) {
  const contentType = request.headers.get('content-type') ?? '';
  if (!contentType.includes('multipart/form-data')) {
    return {
      body: await request.json().catch(() => ({})) as CreateFighterBody,
      photos: [] as File[],
    };
  }

  const formData = await request.formData();
  const value = (key: string) => {
    const item = formData.get(key);
    return typeof item === 'string' ? item : undefined;
  };
  return {
    body: {
      fullName: value('fullName'),
      email: value('email'),
      preferredLanguage: value('preferredLanguage'),
      dateOfBirth: value('dateOfBirth'),
      exactWeight: value('exactWeight'),
      heightCm: value('heightCm'),
      discipline: value('discipline'),
      recordWins: value('recordWins'),
      recordLosses: value('recordLosses'),
      recordDraws: value('recordDraws'),
      gymName: value('gymName'),
      instagram: value('instagram'),
      nationalityCode: value('nationalityCode'),
      city: value('city'),
      currentCountryCode: value('currentCountryCode'),
    } satisfies CreateFighterBody,
    photos: formData.getAll('photos').filter((item): item is File => item instanceof File),
  };
}

function isRateLimited(userId: string) {
  const now = Date.now();
  const current = createWindows.get(userId);
  if (!current || current.resetAt <= now) {
    createWindows.set(userId, { count: 1, resetAt: now + 60 * 60 * 1000 });
    return false;
  }
  current.count += 1;
  return current.count > 20;
}

async function sendInvitation(input: {
  request: NextRequest;
  email: string;
  fullName: string;
  language: SupportedLanguage;
  profileId: string;
  publicProfilePath: string;
  idempotencyKey: string;
}) {
  const admin = createAdminSupabase();
  const appUrl = requestAppUrl(input.request);
  const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({
    type: 'recovery',
    email: input.email,
    options: { redirectTo: `${appUrl}/reset-password?onboarding=1` },
  });
  const setPasswordUrl = linkData.properties?.action_link;
  if (linkError || !setPasswordUrl) {
    throw new Error('password_link_failed');
  }

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new Error('email_service_unavailable');

  const email = buildFighterCreatorInvitationEmail({
    fullName: input.fullName,
    language: input.language,
    setPasswordUrl,
    publicProfileUrl: `${appUrl}${input.publicProfilePath}`,
  });
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': input.idempotencyKey,
    },
    body: JSON.stringify({
      from: process.env.RESEND_FROM_EMAIL ?? 'Strikers Match <noreply@strikersmatch.com>',
      to: [input.email],
      subject: email.subject,
      html: email.html,
      text: email.text,
      ...(process.env.RESEND_REPLY_TO ? { reply_to: process.env.RESEND_REPLY_TO } : {}),
    }),
  });
  const payload = await response.json().catch(() => ({})) as { id?: string; message?: string };
  if (!response.ok || !payload.id) {
    console.error('[fighter-onboarding] Resend rejected invitation', {
      status: response.status,
      message: payload.message,
      profileId: input.profileId,
    });
    throw new Error('invitation_send_failed');
  }
}

async function requireCreator(request: NextRequest) {
  const auth = await authenticateServerRequest(request);
  if (auth instanceof NextResponse) return auth;
  if (auth.role !== 'fighter_profile_creator' && auth.role !== 'admin') {
    return NextResponse.json({ error: 'creator_access_required' }, { status: 403 });
  }
  return auth;
}

export async function GET(request: NextRequest) {
  try {
    const auth = await requireCreator(request);
    if (auth instanceof NextResponse) return auth;

    const admin = createAdminSupabase();
    const { data, error } = await admin
      .from('fighter_profile_creation_audit')
      .select('id,fighter_profile_id,fighter_id,fighter_full_name,fighter_email,preferred_language,public_profile_path,status,invitation_sent_at,error_message,created_at')
      .eq('creator_profile_id', auth.userId)
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) throw error;

    return NextResponse.json({ receipts: (data ?? []) as AuditReceipt[] });
  } catch (error) {
    console.error('[fighter-onboarding/GET]', error);
    return NextResponse.json({ error: 'receipt_load_failed' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  let creatorId: string | null = null;
  let auditId: string | null = null;
  const uploadedPhotoKeys: string[] = [];
  try {
    const auth = await requireCreator(request);
    if (auth instanceof NextResponse) return auth;
    creatorId = auth.userId;
    if (isRateLimited(auth.userId)) {
      return NextResponse.json({ error: 'creation_rate_limited' }, { status: 429 });
    }

    const { body, photos } = await parseCreateRequest(request);
    const fullName = body.fullName?.trim().replace(/\s+/g, ' ') ?? '';
    const email = body.email?.trim().toLowerCase() ?? '';
    const preferredLanguage = normalizeLanguage(body.preferredLanguage);
    const dateOfBirth = body.dateOfBirth?.trim() ?? '';
    const exactWeight = optionalNumber(body.exactWeight);
    const heightCm = optionalNumber(body.heightCm);
    const discipline = normalizeDiscipline(body.discipline);
    const recordWins = optionalNumber(body.recordWins) ?? 0;
    const recordLosses = optionalNumber(body.recordLosses) ?? 0;
    const recordDraws = optionalNumber(body.recordDraws) ?? 0;
    const gymName = body.gymName?.trim().replace(/\s+/g, ' ') ?? '';
    const instagram = body.instagram?.trim() ?? '';
    const nationalityCode = body.nationalityCode?.trim().toUpperCase() ?? '';
    const city = body.city?.trim().replace(/\s+/g, ' ') ?? '';
    const currentCountryCode = body.currentCountryCode?.trim().toUpperCase() ?? '';
    if (fullName.length < 3 || fullName.length > 120 || fullName.split(' ').filter(Boolean).length < 2) {
      return NextResponse.json({ error: 'invalid_full_name' }, { status: 400 });
    }
    if (!isValidEmail(email) || email.length > 254) {
      return NextResponse.json({ error: 'invalid_email' }, { status: 400 });
    }
    const validRecord = [recordWins, recordLosses, recordDraws]
      .every((value) => Number.isInteger(value) && value >= 0 && value <= 999);
    const validPhysicalData = (
      (exactWeight == null || (exactWeight >= 15 && exactWeight <= 350))
      && (heightCm == null || (heightCm >= 80 && heightCm <= 260))
    );
    const validDiscipline = !discipline || DISCIPLINE_OPTIONS.includes(discipline);
    if (
      !validDateOfBirth(dateOfBirth)
      || !validPhysicalData
      || !validRecord
      || !validDiscipline
      || gymName.length > 160
      || city.length > 120
      || !validCountryCode(nationalityCode)
      || !validCountryCode(currentCountryCode)
      || (instagram && !isValidSocialMediaIdentifier('instagram', instagram))
    ) {
      return NextResponse.json({ error: 'invalid_profile_details' }, { status: 400 });
    }
    if (
      photos.length > MAX_FIGHTER_PROFILE_PHOTOS
      || photos.some((photo) => !ALLOWED_IMAGE_TYPES.has(photo.type) || photo.size <= 0 || photo.size > MAX_IMAGE_SIZE)
    ) {
      return NextResponse.json({ error: 'invalid_photos' }, { status: 400 });
    }

    const admin = createAdminSupabase();
    const { data: duplicateProfile } = await admin
      .from('profiles')
      .select('id')
      .ilike('email', email)
      .maybeSingle();
    if (duplicateProfile) {
      return NextResponse.json({ error: 'email_already_registered' }, { status: 409 });
    }

    // This password is intentionally never returned, displayed, logged, or
    // emailed. The fighter claims the account through a one-time recovery link.
    const hiddenRandomPassword = randomBytes(32).toString('base64url');
    const { data: createData, error: createError } = await admin.auth.admin.createUser({
      email,
      password: hiddenRandomPassword,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
        role: 'fighter',
      },
    });
    if (createError || !createData.user) {
      const duplicate = /already|registered|exists/i.test(createError?.message ?? '');
      return NextResponse.json(
        { error: duplicate ? 'email_already_registered' : 'fighter_creation_failed' },
        { status: duplicate ? 409 : 500 },
      );
    }

    let profile: { id: string } | null = null;
    let fighter: { id: string; slug: string | null } | null = null;
    for (const delay of PROFILE_RETRY_DELAYS_MS) {
      if (delay) await wait(delay);
      const [{ data: profileData }, { data: fighterData }] = await Promise.all([
        admin.from('profiles').select('id').eq('id', createData.user.id).maybeSingle(),
        admin.from('fighters').select('id,slug').eq('profile_id', createData.user.id).maybeSingle(),
      ]);
      profile = profileData;
      fighter = fighterData;
      if (profile && fighter) break;
    }
    if (!profile || !fighter) {
      await admin.auth.admin.deleteUser(createData.user.id);
      throw new Error('fighter_profile_not_ready');
    }

    const uploadedPhotoUrls: string[] = [];
    for (const photo of photos) {
      const extension = photo.type === 'image/jpeg' ? 'jpg' : photo.type.split('/')[1];
      const key = `users/${createData.user.id}/fighter-photos/${Date.now()}-${randomUUID()}.${extension}`;
      try {
        const url = await uploadToSpaces(key, Buffer.from(await photo.arrayBuffer()), photo.type);
        uploadedPhotoKeys.push(key);
        uploadedPhotoUrls.push(url);
      } catch {
        for (const uploadedKey of uploadedPhotoKeys) {
          await deleteFromSpaces(uploadedKey).catch(() => undefined);
        }
        await admin.auth.admin.deleteUser(createData.user.id);
        throw new Error('photo_upload_failed');
      }
    }

    const { error: profileUpdateError } = await admin
      .from('profiles')
      .update({
        preferred_language: preferredLanguage,
        date_of_birth: dateOfBirth || null,
        city: city || null,
        country_code: currentCountryCode || null,
        country: currentCountryCode ? getCountryName(currentCountryCode, 'en') : null,
        instagram: normalizeSocialMediaIdentifier(instagram),
        ...(uploadedPhotoUrls[0] ? { photo_url: uploadedPhotoUrls[0] } : {}),
      })
      .eq('id', createData.user.id);
    if (profileUpdateError) {
      for (const uploadedKey of uploadedPhotoKeys) {
        await deleteFromSpaces(uploadedKey).catch(() => undefined);
      }
      await admin.auth.admin.deleteUser(createData.user.id);
      throw new Error('fighter_profile_update_failed');
    }

    const { error: fighterUpdateError } = await admin
      .from('fighters')
      .update({
        exact_weight: exactWeight,
        height_cm: heightCm,
        gym_name: gymName || null,
        disciplines: discipline ? [discipline] : [],
        nationalities: nationalityCode ? [nationalityCode] : [],
        record_wins: recordWins,
        record_losses: recordLosses,
        record_draws: recordDraws,
        ...(uploadedPhotoUrls[0] ? {
          photo_url: uploadedPhotoUrls[0],
          profile_photos: uploadedPhotoUrls,
        } : {}),
      })
      .eq('id', fighter.id);
    if (fighterUpdateError) {
      for (const uploadedKey of uploadedPhotoKeys) {
        await deleteFromSpaces(uploadedKey).catch(() => undefined);
      }
      await admin.auth.admin.deleteUser(createData.user.id);
      throw new Error('fighter_profile_update_failed');
    }

    if (discipline) {
      const { error: recordError } = await admin
        .from('fighter_discipline_records')
        .upsert({
          fighter_id: fighter.id,
          manual_fighter_id: null,
          discipline,
          wins: recordWins,
          losses: recordLosses,
          draws: recordDraws,
        }, { onConflict: 'fighter_id,discipline' });
      if (recordError) {
        for (const uploadedKey of uploadedPhotoKeys) {
          await deleteFromSpaces(uploadedKey).catch(() => undefined);
        }
        await admin.auth.admin.deleteUser(createData.user.id);
        throw new Error('fighter_profile_update_failed');
      }
    }

    const publicProfilePath = fighterPublicPath({ id: fighter.id, slug: fighter.slug });
    const { data: audit, error: auditError } = await admin
      .from('fighter_profile_creation_audit')
      .insert({
        creator_profile_id: auth.userId,
        fighter_profile_id: createData.user.id,
        fighter_id: fighter.id,
        fighter_full_name: fullName,
        fighter_email: email,
        preferred_language: preferredLanguage,
        public_profile_path: publicProfilePath,
        status: 'failed',
      })
      .select('id')
      .single();
    if (auditError || !audit) {
      for (const uploadedKey of uploadedPhotoKeys) {
        await deleteFromSpaces(uploadedKey).catch(() => undefined);
      }
      await admin.auth.admin.deleteUser(createData.user.id);
      throw new Error('audit_creation_failed');
    }
    auditId = audit.id;

    try {
      await sendInvitation({
        request,
        email,
        fullName,
        language: preferredLanguage,
        profileId: createData.user.id,
        publicProfilePath,
        idempotencyKey: `fighter-creator-invitation-${audit.id}`,
      });
    } catch (invitationError) {
      await admin
        .from('fighter_profile_creation_audit')
        .update({
          error_message: invitationError instanceof Error ? invitationError.message : 'invitation_send_failed',
          updated_at: new Date().toISOString(),
        })
        .eq('id', audit.id);
      throw invitationError;
    }

    const sentAt = new Date().toISOString();
    await admin
      .from('fighter_profile_creation_audit')
      .update({
        status: 'sent',
        invitation_sent_at: sentAt,
        error_message: null,
        updated_at: sentAt,
      })
      .eq('id', audit.id);

    return NextResponse.json({
      created: true,
      receipt: {
        id: audit.id,
        fighter_profile_id: createData.user.id,
        fighter_id: fighter.id,
        fighter_full_name: fullName,
        fighter_email: email,
        preferred_language: preferredLanguage,
        public_profile_path: publicProfilePath,
        status: 'sent',
        invitation_sent_at: sentAt,
        error_message: null,
        created_at: sentAt,
      } satisfies AuditReceipt,
    });
  } catch (error) {
    console.error('[fighter-onboarding/POST]', { creatorId, auditId, error });
    const code = error instanceof Error ? error.message : 'fighter_creation_failed';
    const status = code === 'email_service_unavailable' ? 503 : code.includes('invitation') ? 502 : 500;
    return NextResponse.json({ error: code }, { status });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const auth = await requireCreator(request);
    if (auth instanceof NextResponse) return auth;
    const body = await request.json().catch(() => ({})) as { auditId?: string };
    const auditId = body.auditId?.trim();
    if (!auditId || !/^[0-9a-f-]{36}$/i.test(auditId)) {
      return NextResponse.json({ error: 'invalid_receipt' }, { status: 400 });
    }

    const admin = createAdminSupabase();
    const { data: audit, error } = await admin
      .from('fighter_profile_creation_audit')
      .select('id,creator_profile_id,fighter_profile_id,fighter_full_name,fighter_email,preferred_language,public_profile_path')
      .eq('id', auditId)
      .eq('creator_profile_id', auth.userId)
      .maybeSingle();
    if (error || !audit?.fighter_profile_id || !audit.public_profile_path) {
      return NextResponse.json({ error: 'receipt_not_found' }, { status: 404 });
    }

    await sendInvitation({
      request,
      email: audit.fighter_email,
      fullName: audit.fighter_full_name,
      language: normalizeLanguage(audit.preferred_language),
      profileId: audit.fighter_profile_id,
      publicProfilePath: audit.public_profile_path,
      idempotencyKey: `fighter-creator-resend-${audit.id}-${Date.now()}`,
    });
    const sentAt = new Date().toISOString();
    await admin
      .from('fighter_profile_creation_audit')
      .update({ status: 'resent', invitation_sent_at: sentAt, error_message: null, updated_at: sentAt })
      .eq('id', audit.id);

    return NextResponse.json({ sent: true, invitation_sent_at: sentAt });
  } catch (error) {
    console.error('[fighter-onboarding/PATCH]', error);
    return NextResponse.json({ error: 'invitation_send_failed' }, { status: 502 });
  }
}
