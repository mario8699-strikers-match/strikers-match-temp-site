'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { CountrySearchSelect } from '@/components/CountrySearchSelect';
import { DisciplineRecordEditor } from '@/components/DisciplineRecordEditor';
import { FighterMediaEditor } from '@/components/FighterMediaEditor';
import { FighterPhotoGalleryEditor } from '@/components/FighterPhotoGalleryEditor';
import { supabase } from '@/lib/supabaseClient';
import { DISCIPLINE_OPTIONS, disciplineI18nKey } from '@/lib/disciplines';
import { getCountryOptions } from '@/lib/countries';
import { normalizeFighterPhotos } from '@/lib/fighterPhotos';
import { buildDisciplineRecordDraft, disciplineRecordRows, type DisciplineRecordDraft } from '@/lib/disciplineRecords';
import { isValidFighterMediaUrl, mediaDraftFromLinks, mediaRowsFromDraft, type FighterMediaDraftItem } from '@/lib/fighterMedia';
import { syncFighterBioTranslations } from '@/lib/fighterBioTranslationClient';
import { fighterPublicPath } from '@/lib/publicUrls';
import type { Fighter, Profile } from '@/types';

type EditorData = { fighter: Fighter; profile: Profile };
type TextFieldProps = {
  label: string;
  value: string | number | null | undefined;
  onChange: (value: string) => void;
  type?: string;
  disabled?: boolean;
  placeholder?: string;
};

const inputClass = 'w-full border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:outline-none focus:ring-1 focus:ring-zinc-900 disabled:bg-zinc-100 disabled:text-zinc-500';

function TextField({ label, value, onChange, type = 'text', disabled, placeholder }: TextFieldProps) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-zinc-600">{label}</span>
      <input type={type} value={value ?? ''} onChange={(event) => onChange(event.target.value)} disabled={disabled} placeholder={placeholder} className={inputClass} />
    </label>
  );
}

function CheckField({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex min-h-11 items-center gap-3 border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-800">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="h-4 w-4 accent-[#C0001E]" />
      {label}
    </label>
  );
}

function Section({ title, help, children }: { title: string; help?: string; children: React.ReactNode }) {
  return (
    <section className="border border-zinc-200 bg-white p-5 sm:p-6">
      <h2 className="text-sm font-black uppercase tracking-widest text-zinc-900">{title}</h2>
      {help && <p className="mt-1 text-xs leading-5 text-zinc-500">{help}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

export default function AdminFighterEditorPage() {
  const params = useParams<{ id: string }>();
  const { t: ta } = useTranslation('admin');
  const { t: tf, i18n } = useTranslation('fighters');
  const [data, setData] = useState<EditorData | null>(null);
  const [records, setRecords] = useState<DisciplineRecordDraft>({});
  const [media, setMedia] = useState<FighterMediaDraftItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const countries = useMemo(() => getCountryOptions(i18n.resolvedLanguage || i18n.language), [i18n.resolvedLanguage, i18n.language]);

  async function token() {
    const { data: { session } } = await supabase.auth.getSession();
    return session?.access_token ?? '';
  }

  useEffect(() => {
    let active = true;
    (async () => {
      const accessToken = await token();
      const response = await fetch(`/api/admin/fighters/${encodeURIComponent(params.id)}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const payload = await response.json().catch(() => ({})) as EditorData & { error?: string };
      if (!active) return;
      if (!response.ok || !payload.fighter || !payload.profile) {
        setError(ta('admin.fighters.editor.loadError'));
      } else {
        setData(payload);
        setRecords(buildDisciplineRecordDraft(payload.fighter.disciplines ?? [], payload.fighter.discipline_records, {
          wins: payload.fighter.record_wins,
          losses: payload.fighter.record_losses,
          draws: payload.fighter.record_draws,
        }));
        setMedia(mediaDraftFromLinks(payload.fighter.media_links));
      }
      setLoading(false);
    })();
    return () => { active = false; };
  }, [params.id, ta]);

  const setProfile = (field: keyof Profile, value: unknown) => setData((current) => current ? {
    ...current,
    profile: { ...current.profile, [field]: value },
  } : current);
  const setFighter = (field: keyof Fighter, value: unknown) => setData((current) => current ? {
    ...current,
    fighter: { ...current.fighter, [field]: value },
  } : current);

  const photos = data ? normalizeFighterPhotos(data.fighter.photo_url, data.fighter.profile_photos) : [];

  async function updatePhotos(nextPhotos: string[]) {
    setPhotoBusy(true);
    setError(null);
    const accessToken = await token();
    const response = await fetch(`/api/admin/fighters/${encodeURIComponent(params.id)}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ photos: nextPhotos }),
    });
    const payload = await response.json().catch(() => ({})) as { photos?: string[]; primaryPhoto?: string; error?: string };
    if (!response.ok || !payload.photos) setError(ta('admin.fighters.editor.photoError'));
    else setData((current) => current ? {
      ...current,
      profile: { ...current.profile, photo_url: payload.primaryPhoto ?? null },
      fighter: { ...current.fighter, photo_url: payload.primaryPhoto ?? null, profile_photos: payload.photos },
    } : current);
    setPhotoBusy(false);
  }

  async function addPhoto(file: File) {
    setPhotoBusy(true);
    setError(null);
    const accessToken = await token();
    const form = new FormData();
    form.append('file', file);
    const response = await fetch(`/api/admin/fighters/${encodeURIComponent(params.id)}`, {
      method: 'POST', headers: { Authorization: `Bearer ${accessToken}` }, body: form,
    });
    const payload = await response.json().catch(() => ({})) as { photos?: string[]; primaryPhoto?: string };
    if (!response.ok || !payload.photos) setError(ta('admin.fighters.editor.photoError'));
    else setData((current) => current ? {
      ...current,
      fighter: { ...current.fighter, profile_photos: payload.photos },
    } : current);
    setPhotoBusy(false);
  }

  async function save() {
    if (!data) return;
    setError(null);
    setSuccess(false);
    if (!data.profile.full_name.trim()) {
      setError(tf('fighters.accountProfile.errors.nameRequired'));
      return;
    }
    const badMedia = media.find((item) => item.url.trim() && !isValidFighterMediaUrl(item.url));
    if (badMedia) {
      setError(tf('fighters.media.invalidUrl'));
      return;
    }
    setSaving(true);
    const accessToken = await token();
    const recordRows = disciplineRecordRows(data.fighter.disciplines ?? [], records, {
      wins: data.fighter.record_wins,
      losses: data.fighter.record_losses,
      draws: data.fighter.record_draws,
    });
    const response = await fetch(`/api/admin/fighters/${encodeURIComponent(params.id)}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        profile: data.profile,
        fighter: data.fighter,
        disciplineRecords: recordRows,
        mediaLinks: mediaRowsFromDraft(media),
        travel: {
          available_to_travel_internationally: data.fighter.available_to_travel_internationally,
          travel_regions: data.fighter.travel_regions,
          passport_status: data.fighter.passport_status,
        },
      }),
    });
    const payload = await response.json().catch(() => ({})) as EditorData & { error?: string };
    if (!response.ok || !payload.fighter) {
      setError(ta('admin.fighters.editor.saveError'));
      setSaving(false);
      return;
    }
    setData(payload);
    const translationResult = await syncFighterBioTranslations(
      { fighterId: payload.fighter.id },
      payload.fighter.bio ?? '',
    );
    if (translationResult.error) setError(tf('fighters.accountProfile.errors.bioTranslationSave'));
    else setSuccess(true);
    setSaving(false);
  }

  if (loading) return <p className="py-16 text-center text-sm text-zinc-500">{ta('admin.fighters.editor.loading')}</p>;
  if (!data) return <div className="border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error ?? ta('admin.fighters.editor.loadError')}</div>;

  const { fighter, profile } = data;
  return (
    <div className="mx-auto max-w-6xl pb-16">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/admin/fighters" className="text-xs font-bold uppercase tracking-widest text-zinc-500 hover:text-[#C0001E]">← {ta('admin.fighters.editor.back')}</Link>
          <h1 className="mt-3 text-2xl font-black text-zinc-950">{ta('admin.fighters.editor.title', { name: profile.full_name })}</h1>
          <p className="mt-1 text-sm text-zinc-500">{ta('admin.fighters.editor.subtitle')}</p>
        </div>
        <Link href={fighterPublicPath(fighter)} target="_blank" className="border border-zinc-300 px-4 py-3 text-xs font-bold uppercase tracking-widest text-zinc-700 hover:border-zinc-900">
          {ta('admin.fighters.viewProfile')} ↗
        </Link>
      </div>

      {error && <div className="mb-4 border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      {success && <div className="mb-4 border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{ta('admin.fighters.editor.saved')}</div>}

      <div className="space-y-5">
        <Section title={ta('admin.fighters.editor.photos')} help={ta('admin.fighters.editor.photosHelp')}>
          <FighterPhotoGalleryEditor
            photos={photos}
            busy={photoBusy}
            onAdd={addPhoto}
            onSetPrimary={(photo) => updatePhotos([photo, ...photos.filter((item) => item !== photo)])}
            onRemove={(photo) => updatePhotos(photos.filter((item) => item !== photo))}
          />
        </Section>

        <Section title={ta('admin.fighters.editor.account')} help={ta('admin.fighters.editor.emailLocked')}>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <TextField label={tf('fighters.accountProfile.fullName')} value={profile.full_name} onChange={(value) => setProfile('full_name', value)} />
            <TextField label={tf('fighters.accountProfile.accountEmail')} value={profile.email} onChange={() => undefined} disabled />
            <label><span className="mb-1 block text-xs font-bold uppercase tracking-wide text-zinc-600">{ta('admin.fighters.editor.language')}</span><select value={profile.preferred_language ?? 'es'} onChange={(event) => setProfile('preferred_language', event.target.value)} className={inputClass}><option value="es">Español</option><option value="en">English</option><option value="ru">Русский</option></select></label>
            <TextField label={tf('fighters.accountProfile.fields.phone')} value={profile.phone} onChange={(value) => setProfile('phone', value)} type="tel" />
            <TextField label={tf('fighters.accountProfile.dateOfBirth')} value={profile.date_of_birth} onChange={(value) => setProfile('date_of_birth', value)} type="date" />
            <TextField label={tf('fighters.accountProfile.city')} value={profile.city} onChange={(value) => setProfile('city', value)} />
            <TextField label={tf('fighters.accountProfile.state')} value={profile.state} onChange={(value) => setProfile('state', value)} />
            <label className="sm:col-span-2"><span className="mb-1 block text-xs font-bold uppercase tracking-wide text-zinc-600">{tf('fighters.accountProfile.fields.country')}</span><CountrySearchSelect value={profile.country_code ?? ''} onChange={(value) => setProfile('country_code', value)} options={countries} placeholder={tf('fighters.accountProfile.selectCountry')} searchPlaceholder={tf('fighters.accountProfile.searchCountry')} noResultsLabel={tf('fighters.accountProfile.noCountryResults')} /></label>
          </div>
        </Section>

        <Section title={ta('admin.fighters.editor.publicProfile')}>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <TextField label={tf('fighters.accountProfile.nickname')} value={fighter.nickname} onChange={(value) => setFighter('nickname', value)} />
            <label><span className="mb-1 block text-xs font-bold uppercase tracking-wide text-zinc-600">{tf('fighters.accountProfile.nationalityFlag')}</span><CountrySearchSelect value={fighter.nationalities?.[0] ?? ''} onChange={(value) => setFighter('nationalities', value ? [value] : [])} options={countries} placeholder={tf('fighters.accountProfile.selectCountry')} searchPlaceholder={tf('fighters.accountProfile.searchCountry')} noResultsLabel={tf('fighters.accountProfile.noCountryResults')} /></label>
            <TextField label={tf('fighters.accountProfile.gym')} value={fighter.gym_name} onChange={(value) => setFighter('gym_name', value)} placeholder={tf('fighters.accountProfile.gymPlaceholder')} />
            <TextField label={`${tf('fighters.accountProfile.exactWeight')} (kg)`} value={fighter.exact_weight} onChange={(value) => setFighter('exact_weight', value)} type="number" />
            <TextField label={tf('fighters.accountProfile.heightCm')} value={fighter.height_cm} onChange={(value) => setFighter('height_cm', value)} type="number" />
            <label><span className="mb-1 block text-xs font-bold uppercase tracking-wide text-zinc-600">{ta('admin.fighters.editor.competitionLevel')}</span><select value={fighter.experience_level} onChange={(event) => setFighter('experience_level', event.target.value)} className={inputClass}><option value="amateur">{tf('fighters.profile.amateur')}</option><option value="pro">{tf('fighters.profile.pro')}</option></select></label>
          </div>
          <label className="mt-4 block"><span className="mb-1 block text-xs font-bold uppercase tracking-wide text-zinc-600">{tf('fighters.accountProfile.bioLabel')}</span><textarea value={fighter.bio ?? ''} maxLength={280} onChange={(event) => setFighter('bio', event.target.value)} rows={3} className={inputClass} /><span className="mt-1 block text-right text-xs text-zinc-400">{fighter.bio?.length ?? 0}/280</span></label>
          <div className="mt-5">
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-zinc-600">{tf('fighters.accountProfile.disciplines')}</p>
            <div className="flex flex-wrap gap-2">{DISCIPLINE_OPTIONS.map((discipline) => { const key = disciplineI18nKey(discipline); return <button key={discipline} type="button" onClick={() => { const next = fighter.disciplines.includes(discipline) ? fighter.disciplines.filter((item) => item !== discipline) : [...fighter.disciplines, discipline]; setFighter('disciplines', next); setRecords(buildDisciplineRecordDraft(next, fighter.discipline_records, { wins: fighter.record_wins, losses: fighter.record_losses, draws: fighter.record_draws })); }} className={`border px-3 py-2 text-xs font-bold uppercase ${fighter.disciplines.includes(discipline) ? 'border-[#C0001E] bg-[#C0001E] text-white' : 'border-zinc-300 text-zinc-700'}`}>{key ? tf(`fighters.disciplines.${key}`, { defaultValue: discipline }) : discipline}</button>; })}</div>
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <CheckField label={tf('fighters.accountProfile.available')} checked={fighter.is_available} onChange={(value) => setFighter('is_available', value)} />
            <CheckField label={tf('fighters.accountProfile.willingToTravel')} checked={fighter.available_to_travel_internationally ?? false} onChange={(value) => setFighter('available_to_travel_internationally', value)} />
            <CheckField label={tf('fighters.accountProfile.openToBrandCollaborations')} checked={fighter.open_to_brand_collaborations ?? false} onChange={(value) => setFighter('open_to_brand_collaborations', value)} />
            <CheckField label={tf('fighters.accountProfile.shortNotice')} checked={fighter.short_notice_ready} onChange={(value) => setFighter('short_notice_ready', value)} />
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2"><TextField label={tf('fighters.accountProfile.availableFrom')} value={fighter.available_from} onChange={(value) => setFighter('available_from', value)} type="date" /><TextField label={tf('fighters.accountProfile.availableTo')} value={fighter.available_to} onChange={(value) => setFighter('available_to', value)} type="date" /></div>
        </Section>

        <Section title={tf('fighters.accountProfile.recordLabel')}>
          <DisciplineRecordEditor disciplines={fighter.disciplines} value={records} onChange={setRecords} />
        </Section>

        <Section title={tf('fighters.accountProfile.socialMedia')}>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{(['instagram', 'tiktok', 'facebook', 'youtube', 'x_handle'] as const).map((platform) => <TextField key={platform} label={platform === 'x_handle' ? 'X' : platform[0].toUpperCase() + platform.slice(1)} value={profile[platform]} onChange={(value) => setProfile(platform, value)} />)}</div>
        </Section>

        <Section title={tf('fighters.media.title')}><FighterMediaEditor value={media} onChange={setMedia} /></Section>

        <Section title={tf('fighters.accountProfile.currentRepresentation')}>
          <div className="space-y-4">{(['manager', 'promoter', 'sponsor'] as const).map((role) => {
            const hasKey = `has_${role}` as keyof Fighter; const nameKey = `${role}_name` as keyof Fighter; const emailKey = `${role}_email` as keyof Fighter; const phoneKey = `${role}_phone` as keyof Fighter;
            return <div key={role} className="border border-zinc-200 p-4"><CheckField label={tf(`fighters.accountProfile.has${role[0].toUpperCase()}${role.slice(1)}`)} checked={Boolean(fighter[hasKey])} onChange={(value) => setFighter(hasKey, value)} />{Boolean(fighter[hasKey]) && <div className="mt-3 grid gap-3 sm:grid-cols-3"><TextField label={ta('admin.fighters.name')} value={fighter[nameKey] as string | null} onChange={(value) => setFighter(nameKey, value)} /><TextField label={ta('admin.fighters.email')} value={fighter[emailKey] as string | null} onChange={(value) => setFighter(emailKey, value)} type="email" /><TextField label={ta('admin.fighters.phone')} value={fighter[phoneKey] as string | null} onChange={(value) => setFighter(phoneKey, value)} type="tel" /></div>}</div>;
          })}</div>
        </Section>

        <details className="border border-amber-300 bg-amber-50 p-5 sm:p-6">
          <summary className="cursor-pointer text-sm font-black uppercase tracking-widest text-amber-900">{ta('admin.fighters.editor.matchmaking')}</summary>
          <p className="mt-2 text-xs leading-5 text-amber-800">{ta('admin.fighters.editor.matchmakingHelp')}</p>
          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <TextField label={ta('admin.fighters.weightClass')} value={fighter.weight_class} onChange={(value) => setFighter('weight_class', value)} />
            <TextField label={tf('fighters.accountProfile.reachCm')} value={fighter.reach_cm} onChange={(value) => setFighter('reach_cm', value)} type="number" />
            <label><span className="mb-1 block text-xs font-bold uppercase tracking-wide text-zinc-600">{tf('fighters.accountProfile.fields.genderDivision')}</span><select value={fighter.gender_division ?? ''} onChange={(event) => setFighter('gender_division', event.target.value || null)} className={inputClass}><option value="">—</option><option value="male">{ta('admin.fighters.editor.male')}</option><option value="female">{ta('admin.fighters.editor.female')}</option></select></label>
            <TextField label={tf('fighters.accountProfile.fields.skillLevel')} value={fighter.skill_rating} onChange={(value) => setFighter('skill_rating', value)} type="number" />
            <TextField label={tf('fighters.accountProfile.koFor')} value={fighter.ko_wins} onChange={(value) => setFighter('ko_wins', value)} type="number" />
            <TextField label={tf('fighters.accountProfile.tkoFor')} value={fighter.tko_wins} onChange={(value) => setFighter('tko_wins', value)} type="number" />
            <TextField label={tf('fighters.accountProfile.koAgainst')} value={fighter.ko_losses} onChange={(value) => setFighter('ko_losses', value)} type="number" />
            <TextField label={tf('fighters.accountProfile.tkoAgainst')} value={fighter.tko_losses} onChange={(value) => setFighter('tko_losses', value)} type="number" />
            <TextField label={tf('fighters.accountProfile.rulesets')} value={(fighter.preferred_rulesets ?? []).join(', ')} onChange={(value) => setFighter('preferred_rulesets', value.split(',').map((item) => item.trim()).filter(Boolean))} />
            <TextField label={tf('fighters.accountProfile.requestedWeight')} value={fighter.requested_weight_kg} onChange={(value) => setFighter('requested_weight_kg', value)} type="number" />
            <TextField label={tf('fighters.accountProfile.minimumKg')} value={fighter.acceptable_weight_min_kg} onChange={(value) => setFighter('acceptable_weight_min_kg', value)} type="number" />
            <TextField label={tf('fighters.accountProfile.maximumKg')} value={fighter.acceptable_weight_max_kg} onChange={(value) => setFighter('acceptable_weight_max_kg', value)} type="number" />
            <TextField label={tf('fighters.accountProfile.fields.lastFight')} value={fighter.last_fight_at} onChange={(value) => setFighter('last_fight_at', value)} type="date" />
            <TextField label={tf('fighters.accountProfile.fields.lastKoLoss')} value={fighter.last_ko_loss_at} onChange={(value) => setFighter('last_ko_loss_at', value)} type="date" />
            <TextField label={ta('admin.fighters.editor.medicalClearance')} value={fighter.medical_clearance_date} onChange={(value) => setFighter('medical_clearance_date', value)} type="date" />
            <TextField label={tf('fighters.accountProfile.privateRestrictions')} value={(fighter.special_restrictions ?? []).join(', ')} onChange={(value) => setFighter('special_restrictions', value.split(',').map((item) => item.trim()).filter(Boolean))} />
            <TextField label={ta('admin.fighters.editor.travelRegions')} value={(fighter.travel_regions ?? []).join(', ')} onChange={(value) => setFighter('travel_regions', value.split(',').map((item) => item.trim()).filter(Boolean))} />
            <label><span className="mb-1 block text-xs font-bold uppercase tracking-wide text-zinc-600">{ta('admin.fighters.editor.passport')}</span><select value={fighter.passport_status ?? 'unknown'} onChange={(event) => setFighter('passport_status', event.target.value)} className={inputClass}><option value="unknown">—</option><option value="available">{ta('admin.fighters.editor.passportAvailable')}</option><option value="unavailable">{ta('admin.fighters.editor.passportUnavailable')}</option><option value="expired">{ta('admin.fighters.editor.passportExpired')}</option></select></label>
          </div>
        </details>

        <Section title={ta('admin.fighters.editor.moderation')}>
          <div className="grid gap-3 sm:grid-cols-2"><CheckField label={ta('admin.fighters.verified')} checked={fighter.verified ?? false} onChange={(value) => setFighter('verified', value)} /><CheckField label={ta('admin.fighters.hidden')} checked={fighter.is_hidden ?? false} onChange={(value) => setFighter('is_hidden', value)} /></div>
        </Section>
      </div>

      <div className="sticky bottom-0 mt-6 flex justify-end border border-zinc-200 bg-white/95 p-4 shadow-lg backdrop-blur">
        <button type="button" onClick={save} disabled={saving || photoBusy} className="bg-[#C0001E] px-6 py-3 text-xs font-black uppercase tracking-widest text-white hover:bg-[#9d0018] disabled:opacity-50">{saving ? ta('admin.fighters.editor.saving') : ta('admin.fighters.editor.save')}</button>
      </div>
    </div>
  );
}
