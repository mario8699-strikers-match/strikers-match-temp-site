'use client';

import Image from 'next/image';
import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { getCountryName, getCountryOptions, type CountryOption } from '@/lib/countries';
import { DISCIPLINE_OPTIONS, disciplineI18nKey } from '@/lib/disciplines';
import { MAX_FIGHTER_PROFILE_PHOTOS } from '@/lib/fighterPhotos';
import { authService } from '@/services/authService';
import { supabase } from '@/lib/supabaseClient';

type SupportedLanguage = 'en' | 'es' | 'ru';

interface CreationReceipt {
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

function normalizeSupportedLanguage(language?: string | null): SupportedLanguage {
  const locale = language?.split('-')[0];
  return locale === 'es' || locale === 'ru' ? locale : 'en';
}

async function authHeaders() {
  const { data: { session } } = await supabase.auth.getSession();
  return session?.access_token
    ? { Authorization: `Bearer ${session.access_token}` }
    : null;
}

function CountrySearchField({
  id,
  label,
  value,
  options,
  placeholder,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  options: CountryOption[];
  placeholder: string;
  onChange: (code: string) => void;
}) {
  const selectedLabel = options.find((option) => option.code === value)?.label ?? '';
  const [query, setQuery] = useState(selectedLabel);

  const resolveCountry = (input: string) => {
    const normalized = input.trim().toLocaleLowerCase();
    const match = options.find((option) => (
      option.label.toLocaleLowerCase() === normalized
      || getCountryName(option.code, 'en').toLocaleLowerCase() === normalized
      || option.code.toLocaleLowerCase() === normalized
    ));
    onChange(match?.code ?? '');
  };

  return (
    <label className="block">
      <span className="mb-2 block text-xs font-bold uppercase tracking-[0.15em] text-zinc-300">
        {label}
      </span>
      <input
        id={id}
        list={`${id}-options`}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          resolveCountry(event.target.value);
        }}
        onBlur={() => {
          resolveCountry(query);
          const normalized = query.trim().toLocaleLowerCase();
          if (!options.some((option) => (
            option.label.toLocaleLowerCase() === normalized
            || getCountryName(option.code, 'en').toLocaleLowerCase() === normalized
            || option.code.toLocaleLowerCase() === normalized
          ))) {
            setQuery(selectedLabel);
          }
        }}
        placeholder={placeholder}
        autoComplete="off"
        className="w-full border border-zinc-700 bg-black px-4 py-3 text-white outline-none placeholder:text-zinc-600 focus:border-[#E00024]"
      />
      <datalist id={`${id}-options`}>
        {options.flatMap((option) => {
          const englishLabel = getCountryName(option.code, 'en');
          return [
            <option key={`${option.code}-localized`} value={option.label}>{option.code}</option>,
            ...(englishLabel && englishLabel !== option.label
              ? [<option key={`${option.code}-english`} value={englishLabel}>{option.code}</option>]
              : []),
          ];
        })}
      </datalist>
    </label>
  );
}

function calculateAge(dateOfBirth: string) {
  if (!dateOfBirth) return null;
  const birthDate = new Date(`${dateOfBirth}T00:00:00`);
  if (Number.isNaN(birthDate.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  const beforeBirthday = today.getMonth() < birthDate.getMonth()
    || (today.getMonth() === birthDate.getMonth() && today.getDate() < birthDate.getDate());
  if (beforeBirthday) age -= 1;
  return age >= 0 ? age : null;
}

export default function FighterOnboardingPage() {
  const { t, i18n } = useTranslation('fighters');
  const [checking, setChecking] = useState(true);
  const [authorized, setAuthorized] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [exactWeight, setExactWeight] = useState('');
  const [heightCm, setHeightCm] = useState('');
  const [discipline, setDiscipline] = useState('');
  const [recordWins, setRecordWins] = useState('0');
  const [recordLosses, setRecordLosses] = useState('0');
  const [recordDraws, setRecordDraws] = useState('0');
  const [gymName, setGymName] = useState('');
  const [instagram, setInstagram] = useState('');
  const [nationalityCode, setNationalityCode] = useState('');
  const [city, setCity] = useState('');
  const [currentCountryCode, setCurrentCountryCode] = useState('');
  const [photos, setPhotos] = useState<File[]>([]);
  const [photoInputKey, setPhotoInputKey] = useState(0);
  const [preferredLanguageOverride, setPreferredLanguageOverride] = useState<SupportedLanguage | null>(null);
  const [receipts, setReceipts] = useState<CreationReceipt[]>([]);
  const [loadingReceipts, setLoadingReceipts] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const preferredLanguage = preferredLanguageOverride
    ?? normalizeSupportedLanguage(i18n.resolvedLanguage || i18n.language);
  const countryOptions = useMemo(
    () => getCountryOptions(i18n.resolvedLanguage || i18n.language),
    [i18n.resolvedLanguage, i18n.language],
  );
  const age = calculateAge(dateOfBirth);
  const photoPreviews = useMemo(
    () => photos.map((photo) => URL.createObjectURL(photo)),
    [photos],
  );

  useEffect(() => {
    return () => photoPreviews.forEach((preview) => URL.revokeObjectURL(preview));
  }, [photoPreviews]);

  const errorLabel = useCallback((code?: string | null) => {
    if (!code) return t('fighters.creatorPortal.errors.generic');
    const known = new Set([
      'invalid_full_name', 'invalid_email', 'email_already_registered',
      'creation_rate_limited', 'email_service_unavailable',
      'invitation_send_failed', 'fighter_creation_failed',
      'fighter_profile_not_ready', 'receipt_load_failed',
      'fighter_profile_update_failed', 'audit_creation_failed',
      'password_link_failed', 'invalid_receipt', 'receipt_not_found',
      'creator_access_required', 'invalid_profile_details', 'invalid_photos',
      'photo_upload_failed',
    ]);
    return known.has(code)
      ? t(`fighters.creatorPortal.errors.${code}`)
      : t('fighters.creatorPortal.errors.generic');
  }, [t]);

  const loadReceipts = useCallback(async () => {
    setLoadingReceipts(true);
    const headers = await authHeaders();
    if (!headers) {
      setLoadingReceipts(false);
      return;
    }
    const response = await fetch('/api/fighter-onboarding/fighters', { headers });
    const payload = await response.json().catch(() => ({})) as {
      receipts?: CreationReceipt[];
      error?: string;
    };
    if (response.ok) setReceipts(payload.receipts ?? []);
    else setError(errorLabel(payload.error));
    setLoadingReceipts(false);
  }, [errorLabel]);

  useEffect(() => {
    authService.getSession().then(({ data }) => {
      const profile = data?.profile;
      if (!profile) {
        window.location.href = '/login?next=/fighter-onboarding';
        return;
      }
      if (profile.role !== 'fighter_profile_creator' && profile.role !== 'admin') {
        window.location.href = '/';
        return;
      }
      setIsAdmin(profile.role === 'admin');
      setAuthorized(true);
      setChecking(false);
      void loadReceipts();
    });
  }, [loadReceipts]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    const headers = await authHeaders();
    if (!headers) {
      window.location.assign('/login?next=/fighter-onboarding');
      return;
    }
    const formData = new FormData();
    Object.entries({
      fullName,
      email,
      preferredLanguage,
      dateOfBirth,
      exactWeight,
      heightCm,
      discipline,
      recordWins,
      recordLosses,
      recordDraws,
      gymName,
      instagram,
      nationalityCode,
      city,
      currentCountryCode,
    }).forEach(([key, value]) => formData.append(key, value));
    photos.forEach((photo) => formData.append('photos', photo));
    const response = await fetch('/api/fighter-onboarding/fighters', {
      method: 'POST',
      headers,
      body: formData,
    });
    const payload = await response.json().catch(() => ({})) as {
      receipt?: CreationReceipt;
      error?: string;
    };
    if (!response.ok || !payload.receipt) {
      setError(errorLabel(payload.error));
      setSubmitting(false);
      await loadReceipts();
      return;
    }
    setReceipts((current) => [payload.receipt!, ...current]);
    setSuccess(t('fighters.creatorPortal.created', { name: payload.receipt.fighter_full_name }));
    setFullName('');
    setEmail('');
    setDateOfBirth('');
    setExactWeight('');
    setHeightCm('');
    setDiscipline('');
    setRecordWins('0');
    setRecordLosses('0');
    setRecordDraws('0');
    setGymName('');
    setInstagram('');
    setNationalityCode('');
    setCity('');
    setCurrentCountryCode('');
    setPhotos([]);
    setPhotoInputKey((current) => current + 1);
    setPreferredLanguageOverride(null);
    setSubmitting(false);
  };

  const resendInvitation = async (receipt: CreationReceipt) => {
    setError(null);
    setSuccess(null);
    setResendingId(receipt.id);
    const headers = await authHeaders();
    if (!headers) {
      window.location.assign('/login?next=/fighter-onboarding');
      return;
    }
    const response = await fetch('/api/fighter-onboarding/fighters', {
      method: 'PATCH',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ auditId: receipt.id }),
    });
    const payload = await response.json().catch(() => ({})) as {
      sent?: boolean;
      invitation_sent_at?: string;
      error?: string;
    };
    if (!response.ok || !payload.sent) {
      setError(errorLabel(payload.error));
    } else {
      setReceipts((current) => current.map((item) => item.id === receipt.id
        ? { ...item, status: 'resent', invitation_sent_at: payload.invitation_sent_at ?? item.invitation_sent_at, error_message: null }
        : item));
      setSuccess(t('fighters.creatorPortal.resent', { email: receipt.fighter_email }));
    }
    setResendingId(null);
  };

  const copyProfileLink = async (path: string) => {
    await navigator.clipboard.writeText(`${window.location.origin}${path}`);
    setSuccess(t('fighters.creatorPortal.linkCopied'));
  };

  const logout = async () => {
    await authService.logout();
    window.location.href = '/login';
  };

  if (checking || !authorized) {
    return (
      <main className="min-h-screen bg-[#09090B] flex items-center justify-center px-6">
        <p className="text-sm tracking-[0.18em] uppercase text-zinc-400">
          {t('fighters.creatorPortal.checking')}
        </p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#09090B] text-white">
      <header className="border-b border-zinc-800 bg-black">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-5">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.26em] text-[#E00024]">StrikersMatch</p>
            <p className="mt-1 text-sm text-zinc-400">{t('fighters.creatorPortal.workspace')}</p>
          </div>
          <div className="flex items-center gap-3">
            {isAdmin && (
              <a
                href="/admin"
                className="border border-zinc-700 px-4 py-2 text-xs font-bold uppercase tracking-wider text-zinc-200 hover:border-zinc-500"
              >
                {t('fighters.creatorPortal.backToAdmin')}
              </a>
            )}
            <LanguageSwitcher variant="dark" />
            <button
              type="button"
              onClick={logout}
              className="border border-zinc-700 px-4 py-2 text-xs font-bold uppercase tracking-wider text-zinc-200 hover:border-zinc-500"
            >
              {t('fighters.creatorPortal.signOut')}
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-7xl gap-8 px-5 py-10 xl:grid-cols-[minmax(0,1.35fr)_minmax(360px,0.65fr)]">
        <section className="border border-zinc-800 bg-[#111114] p-6 sm:p-8">
          <p className="text-xs font-bold uppercase tracking-[0.25em] text-[#E00024]">
            {t('fighters.creatorPortal.restrictedAccess')}
          </p>
          <h1 className="mt-3 text-3xl font-black uppercase tracking-tight sm:text-4xl">
            {t('fighters.creatorPortal.title')}
          </h1>
          <p className="mt-4 max-w-xl text-sm leading-6 text-zinc-400">
            {t('fighters.creatorPortal.description')}
          </p>

          <div className="mt-6 border-l-4 border-emerald-500 bg-emerald-500/10 p-4 text-sm leading-6 text-emerald-100">
            {t('fighters.creatorPortal.passwordSafety')}
          </div>

          {error && <div className="mt-6 border border-red-800 bg-red-950/50 px-4 py-3 text-sm text-red-200">{error}</div>}
          {success && <div className="mt-6 border border-emerald-800 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-200">{success}</div>}

          <form className="mt-8 space-y-7" onSubmit={handleSubmit}>
            <div className="grid gap-5 sm:grid-cols-2">
            <label className="block">
              <span className="mb-2 block text-xs font-bold uppercase tracking-[0.15em] text-zinc-300">
                {t('fighters.creatorPortal.fullName')}
              </span>
              <input
                required
                minLength={3}
                maxLength={120}
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                placeholder={t('fighters.creatorPortal.fullNamePlaceholder')}
                className="w-full border border-zinc-700 bg-black px-4 py-3 text-white outline-none placeholder:text-zinc-600 focus:border-[#E00024]"
              />
            </label>
            <label className="block">
              <span className="mb-2 block text-xs font-bold uppercase tracking-[0.15em] text-zinc-300">
                {t('fighters.creatorPortal.email')}
              </span>
              <input
                required
                type="email"
                maxLength={254}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder={t('fighters.creatorPortal.emailPlaceholder')}
                className="w-full border border-zinc-700 bg-black px-4 py-3 text-white outline-none placeholder:text-zinc-600 focus:border-[#E00024]"
              />
            </label>
            </div>

            <div className="border-t border-zinc-800 pt-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-sm font-black uppercase tracking-[0.16em]">
                    {t('fighters.creatorPortal.photos')}
                  </h2>
                  <p className="mt-2 text-xs leading-5 text-zinc-500">
                    {t('fighters.creatorPortal.photosHelp', { count: MAX_FIGHTER_PROFILE_PHOTOS })}
                  </p>
                </div>
                <span className="text-xs text-zinc-500">{photos.length}/{MAX_FIGHTER_PROFILE_PHOTOS}</span>
              </div>
              <input
                key={photoInputKey}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                multiple
                className="mt-4 block w-full text-sm text-zinc-400 file:mr-4 file:border-0 file:bg-[#C0001E] file:px-4 file:py-3 file:text-xs file:font-bold file:uppercase file:tracking-wider file:text-white hover:file:bg-[#E00024]"
                onChange={(event) => {
                  const selected = Array.from(event.target.files ?? []);
                  const valid = selected.filter((photo) => photo.size <= 10 * 1024 * 1024);
                  setPhotos((current) => [...current, ...valid].slice(0, MAX_FIGHTER_PROFILE_PHOTOS));
                  event.target.value = '';
                }}
              />
              {photoPreviews.length > 0 && (
                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {photoPreviews.map((preview, index) => (
                    <div key={preview} className="relative border border-zinc-700 bg-black p-2">
                      <div className="relative aspect-[4/5] overflow-hidden bg-zinc-950">
                        <Image
                          src={preview}
                          alt={t('fighters.creatorPortal.photoPreview', { number: index + 1 })}
                          fill
                          unoptimized
                          className="object-cover"
                        />
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          disabled={index === 0}
                          onClick={() => setPhotos((current) => [current[index], ...current.filter((_, itemIndex) => itemIndex !== index)])}
                          className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 disabled:text-zinc-600"
                        >
                          {index === 0 ? t('fighters.creatorPortal.primaryPhoto') : t('fighters.creatorPortal.makePrimary')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPhotos((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                          className="text-[10px] font-bold uppercase tracking-wider text-red-300"
                        >
                          {t('fighters.creatorPortal.removePhoto')}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="border-t border-zinc-800 pt-6">
              <h2 className="text-sm font-black uppercase tracking-[0.16em]">
                {t('fighters.creatorPortal.athleteDetails')}
              </h2>
              <p className="mt-2 text-xs leading-5 text-zinc-500">
                {t('fighters.creatorPortal.athleteDetailsHelp')}
              </p>
              <div className="mt-5 grid gap-5 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-2 block text-xs font-bold uppercase tracking-[0.15em] text-zinc-300">
                    {t('fighters.creatorPortal.dateOfBirth')}
                  </span>
                  <input
                    type="date"
                    value={dateOfBirth}
                    onChange={(event) => setDateOfBirth(event.target.value)}
                    className="w-full border border-zinc-700 bg-black px-4 py-3 text-white outline-none focus:border-[#E00024]"
                  />
                  {age != null && (
                    <span className="mt-2 block text-xs text-zinc-500">
                      {t('fighters.creatorPortal.calculatedAge', { age })}
                    </span>
                  )}
                </label>
                <label className="block">
                  <span className="mb-2 block text-xs font-bold uppercase tracking-[0.15em] text-zinc-300">
                    {t('fighters.creatorPortal.instagram')}
                  </span>
                  <input
                    value={instagram}
                    onChange={(event) => setInstagram(event.target.value)}
                    placeholder="@fighter"
                    className="w-full border border-zinc-700 bg-black px-4 py-3 text-white outline-none placeholder:text-zinc-600 focus:border-[#E00024]"
                  />
                </label>
                <label className="block">
                  <span className="mb-2 block text-xs font-bold uppercase tracking-[0.15em] text-zinc-300">
                    {t('fighters.creatorPortal.weight')}
                  </span>
                  <input
                    type="number"
                    min="15"
                    max="350"
                    step="0.1"
                    inputMode="decimal"
                    value={exactWeight}
                    onChange={(event) => setExactWeight(event.target.value)}
                    placeholder="85"
                    className="w-full border border-zinc-700 bg-black px-4 py-3 text-white outline-none placeholder:text-zinc-600 focus:border-[#E00024]"
                  />
                </label>
                <label className="block">
                  <span className="mb-2 block text-xs font-bold uppercase tracking-[0.15em] text-zinc-300">
                    {t('fighters.creatorPortal.height')}
                  </span>
                  <input
                    type="number"
                    min="80"
                    max="260"
                    step="0.1"
                    inputMode="decimal"
                    value={heightCm}
                    onChange={(event) => setHeightCm(event.target.value)}
                    placeholder="190"
                    className="w-full border border-zinc-700 bg-black px-4 py-3 text-white outline-none placeholder:text-zinc-600 focus:border-[#E00024]"
                  />
                </label>
                <label className="block sm:col-span-2">
                  <span className="mb-2 block text-xs font-bold uppercase tracking-[0.15em] text-zinc-300">
                    {t('fighters.creatorPortal.gym')}
                  </span>
                  <input
                    maxLength={160}
                    value={gymName}
                    onChange={(event) => setGymName(event.target.value)}
                    placeholder={t('fighters.creatorPortal.gymPlaceholder')}
                    className="w-full border border-zinc-700 bg-black px-4 py-3 text-white outline-none placeholder:text-zinc-600 focus:border-[#E00024]"
                  />
                </label>
                <CountrySearchField
                  key={`nationality-${photoInputKey}-${i18n.resolvedLanguage || i18n.language}`}
                  id="creator-nationality"
                  label={t('fighters.creatorPortal.nationality')}
                  value={nationalityCode}
                  options={countryOptions}
                  placeholder={t('fighters.creatorPortal.countrySearch')}
                  onChange={setNationalityCode}
                />
                <CountrySearchField
                  key={`country-${photoInputKey}-${i18n.resolvedLanguage || i18n.language}`}
                  id="creator-current-country"
                  label={t('fighters.creatorPortal.currentCountry')}
                  value={currentCountryCode}
                  options={countryOptions}
                  placeholder={t('fighters.creatorPortal.countrySearch')}
                  onChange={setCurrentCountryCode}
                />
                <label className="block sm:col-span-2">
                  <span className="mb-2 block text-xs font-bold uppercase tracking-[0.15em] text-zinc-300">
                    {t('fighters.creatorPortal.city')}
                  </span>
                  <input
                    maxLength={120}
                    value={city}
                    onChange={(event) => setCity(event.target.value)}
                    placeholder={t('fighters.creatorPortal.cityPlaceholder')}
                    className="w-full border border-zinc-700 bg-black px-4 py-3 text-white outline-none placeholder:text-zinc-600 focus:border-[#E00024]"
                  />
                </label>
              </div>
            </div>

            <div className="border-t border-zinc-800 pt-6">
              <h2 className="text-sm font-black uppercase tracking-[0.16em]">
                {t('fighters.creatorPortal.fightRecord')}
              </h2>
              <div className="mt-5 grid gap-5 sm:grid-cols-3">
                <label className="block sm:col-span-3">
                  <span className="mb-2 block text-xs font-bold uppercase tracking-[0.15em] text-zinc-300">
                    {t('fighters.creatorPortal.primaryDiscipline')}
                  </span>
                  <select
                    value={discipline}
                    onChange={(event) => setDiscipline(event.target.value)}
                    className="w-full border border-zinc-700 bg-black px-4 py-3 text-white outline-none focus:border-[#E00024]"
                  >
                    <option value="">{t('fighters.creatorPortal.selectDiscipline')}</option>
                    {DISCIPLINE_OPTIONS.map((option) => {
                      const key = disciplineI18nKey(option);
                      return <option key={option} value={option}>{key ? t(`fighters.disciplines.${key}`) : option}</option>;
                    })}
                  </select>
                </label>
                {[
                  { key: 'wins', value: recordWins, setter: setRecordWins },
                  { key: 'losses', value: recordLosses, setter: setRecordLosses },
                  { key: 'draws', value: recordDraws, setter: setRecordDraws },
                ].map((field) => (
                  <label key={field.key} className="block">
                    <span className="mb-2 block text-xs font-bold uppercase tracking-[0.15em] text-zinc-300">
                      {t(`fighters.creatorPortal.${field.key}`)}
                    </span>
                    <input
                      type="number"
                      min="0"
                      max="999"
                      step="1"
                      inputMode="numeric"
                      value={field.value}
                      onChange={(event) => field.setter(event.target.value)}
                      className="w-full border border-zinc-700 bg-black px-4 py-3 text-white outline-none focus:border-[#E00024]"
                    />
                  </label>
                ))}
              </div>
            </div>

            <label className="block">
              <span className="mb-2 block text-xs font-bold uppercase tracking-[0.15em] text-zinc-300">
                {t('fighters.creatorPortal.emailLanguage')}
              </span>
              <select
                value={preferredLanguage}
                onChange={(event) => setPreferredLanguageOverride(event.target.value as SupportedLanguage)}
                className="w-full border border-zinc-700 bg-black px-4 py-3 text-white outline-none focus:border-[#E00024]"
              >
                <option value="en">English</option>
                <option value="es">Español</option>
                <option value="ru">Русский</option>
              </select>
            </label>
            <button
              type="submit"
              disabled={submitting}
              className="w-full bg-[#C0001E] px-5 py-4 text-sm font-black uppercase tracking-[0.16em] text-white hover:bg-[#E00024] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? t('fighters.creatorPortal.creating') : t('fighters.creatorPortal.createAndSend')}
            </button>
          </form>
        </section>

        <section>
          <div className="mb-4 flex items-end justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.24em] text-zinc-500">
                {t('fighters.creatorPortal.auditLabel')}
              </p>
              <h2 className="mt-2 text-2xl font-black uppercase">
                {t('fighters.creatorPortal.recentProfiles')}
              </h2>
            </div>
            <span className="text-sm text-zinc-500">{receipts.length}/50</span>
          </div>

          {loadingReceipts ? (
            <div className="border border-zinc-800 p-12 text-center text-sm text-zinc-500">
              {t('fighters.creatorPortal.loading')}
            </div>
          ) : receipts.length === 0 ? (
            <div className="border border-dashed border-zinc-700 p-12 text-center text-sm leading-6 text-zinc-500">
              {t('fighters.creatorPortal.empty')}
            </div>
          ) : (
            <div className="space-y-3">
              {receipts.map((receipt) => (
                <article key={receipt.id} className="border border-zinc-800 bg-[#111114] p-5">
                  <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                    <div className="min-w-0">
                      <h3 className="truncate text-lg font-black uppercase">{receipt.fighter_full_name}</h3>
                      <p className="mt-1 truncate text-sm text-zinc-400">{receipt.fighter_email}</p>
                      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs uppercase tracking-wider">
                        <span className={`border px-2 py-1 ${receipt.status === 'failed' ? 'border-red-800 text-red-300' : 'border-emerald-800 text-emerald-300'}`}>
                          {t(`fighters.creatorPortal.status.${receipt.status}`)}
                        </span>
                        <span className="text-zinc-500">{receipt.preferred_language.toUpperCase()}</span>
                        <span className="text-zinc-600">{new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium' }).format(new Date(receipt.created_at))}</span>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {receipt.public_profile_path && (
                        <button
                          type="button"
                          onClick={() => copyProfileLink(receipt.public_profile_path!)}
                          className="border border-zinc-700 px-3 py-2 text-xs font-bold uppercase tracking-wider hover:border-zinc-400"
                        >
                          {t('fighters.creatorPortal.copyLink')}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={resendingId === receipt.id || !receipt.fighter_profile_id}
                        onClick={() => resendInvitation(receipt)}
                        className="border border-[#C0001E] px-3 py-2 text-xs font-bold uppercase tracking-wider text-red-300 hover:bg-red-950 disabled:opacity-40"
                      >
                        {resendingId === receipt.id
                          ? t('fighters.creatorPortal.sending')
                          : t('fighters.creatorPortal.resend')}
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
