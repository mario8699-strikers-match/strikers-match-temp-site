'use client';

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { PasswordInput } from '@/components/PasswordInput';
import { AUTH_PROFILE_MISSING_ERROR, AUTH_PROFILE_UNAVAILABLE_ERROR, authService } from '@/services/authService';
import { getSafeAuthNextPath, redirectAfterAuth } from '@/services/authRedirect';
import type { RegisterFormData, UserRole } from '@/types';
import { VENDOR_ROLES } from '@/types';

type AccountType = 'organizer' | 'athlete' | 'spectator' | 'professional';
type Step = 1 | 2 | 3;

const ORGANIZER_ROLES: UserRole[] = ['promoter', 'manager', 'sponsor'];

function resolveRegisterError(error: string, t: (key: string) => string): string {
  if (error === AUTH_PROFILE_MISSING_ERROR) return t('auth.errors.profileMissing');
  if (error === AUTH_PROFILE_UNAVAILABLE_ERROR) return t('auth.errors.profileUnavailable');

  const normalized = error.toLowerCase();
  if (normalized.includes('already registered') || normalized.includes('already exists')) {
    return t('auth.errors.emailAlreadyRegistered');
  }
  return error;
}

export default function RegisterPage() {
  const { t, i18n } = useTranslation('auth');
  const { t: tNav } = useTranslation('navigation');
  const { t: tLegal } = useTranslation('legal');
  const nextPath = typeof window === 'undefined'
    ? null
    : getSafeAuthNextPath(new URLSearchParams(window.location.search).get('next'));
  const requestedAccountType = typeof window === 'undefined'
    ? null
    : new URLSearchParams(window.location.search).get('account');
  const initialAccountType: AccountType | null =
    requestedAccountType === 'professional' || requestedAccountType === 'spectator'
      ? requestedAccountType
      : null;
  const initialStep: Step = initialAccountType === 'professional' ? 2 : initialAccountType === 'spectator' ? 3 : 1;
  const loginHref = nextPath ? `/login?next=${encodeURIComponent(nextPath)}` : '/login';

  const [step, setStep] = useState<Step>(initialStep);
  const [accountType, setAccountType] = useState<AccountType | null>(initialAccountType);

  const [formData, setFormData] = useState<RegisterFormData>({
    full_name: '',
    email: '',
    password: '',
    role: initialAccountType === 'spectator' ? 'spectator' : '' as UserRole,
    promoter_federation_status: '',
    city: '',
    phone: '',
    date_of_birth: '',
    gym_name: '',
    bio: '',
    instagram: '',
  });
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<keyof RegisterFormData | 'confirmPassword' | 'terms', string>>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  const isVendorRole = !!formData.role && VENDOR_ROLES.includes(formData.role);
  const isGymOwner = formData.role === 'gyms_academies';

  const pickAccountType = (type: AccountType) => {
    setAccountType(type);
    if (type === 'athlete') {
      setFormData((prev) => ({ ...prev, role: 'fighter' }));
      setStep(3);
    } else if (type === 'spectator') {
      setFormData((prev) => ({ ...prev, role: 'spectator', gym_name: '' }));
      setStep(3);
    } else {
      setFormData((prev) => ({ ...prev, role: '' as UserRole }));
      setStep(2);
    }
  };

  const pickRole = (role: UserRole) => {
    setFormData((prev) => ({
      ...prev,
      role,
      promoter_federation_status: role === 'promoter' ? prev.promoter_federation_status : '',
    }));
    setStep(3);
  };

  const goBack = () => {
    if (step === 3 && (accountType === 'athlete' || accountType === 'spectator')) {
      setStep(1);
    } else if (step === 3) {
      setStep(2);
    } else if (step === 2) {
      setStep(1);
      setAccountType(null);
    }
  };

  const validate = (): boolean => {
    const newErrors: typeof errors = {};
    if (!formData.full_name.trim()) {
      newErrors.full_name = t(isGymOwner ? 'auth.errors.gymNameRequired' : 'auth.errors.fullNameRequired');
    }
    if (!formData.email) newErrors.email = t('auth.errors.emailRequired');
    else if (!/\S+@\S+\.\S+/.test(formData.email)) newErrors.email = t('auth.errors.emailInvalid');
    if (!formData.password) newErrors.password = t('auth.errors.passwordRequired');
    else if (formData.password.length < 8) newErrors.password = t('auth.errors.passwordMinLength');
    if (formData.role !== 'fighter' && formData.password !== confirmPassword) {
      newErrors.confirmPassword = t('auth.errors.passwordMismatch');
    }
    if (!formData.role) newErrors.role = t('auth.errors.roleRequired');
    if (formData.role === 'promoter' && !formData.promoter_federation_status) {
      newErrors.promoter_federation_status = t('auth.errors.promoterFederationRequired');
    }
    if (!acceptedTerms) newErrors.terms = tLegal('legal.register.termsRequired');
    if (formData.role !== 'fighter' && !formData.date_of_birth) {
      newErrors.date_of_birth = t('auth.errors.dobRequired');
    } else if (formData.date_of_birth) {
      const dob = new Date(formData.date_of_birth);
      if (isNaN(dob.getTime()) || dob > new Date()) {
        newErrors.date_of_birth = t('auth.errors.dobInvalid');
      }
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    setServerError(null);
    setLoading(true);
    const { data: registration, error } = await authService.register(formData);
    if (error) {
      setLoading(false);
      setServerError(resolveRegisterError(error, t));
      return;
    }

    if (formData.role === 'fighter' && registration?.user?.id) {
      // A welcome email is helpful, but it must never turn a successful account
      // creation into a failed registration if the mail provider is unavailable.
      await fetch('/api/auth/fighter-welcome', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: registration.user.id,
          language: (i18n.resolvedLanguage || i18n.language || 'en').split('-')[0],
        }),
      }).catch(() => null);
    }

    // Supabase may auto-create a session on signUp when email confirmation is
    // disabled. In that case the user is already authenticated, so route them
    // straight to their role landing page instead of showing a 'Sign in'
    // success card (which would contradict the navbar showing them as logged in).
    const { data: sessionData } = await authService.getSession();
    if (sessionData?.profile) {
      await redirectAfterAuth(sessionData.profile, nextPath);
      return;
    }

    // No session yet (email confirmation flow): show the check-your-inbox card.
    setLoading(false);
    setSuccess(true);
  };

  if (success) {
    return (
      <div className="min-h-screen bg-white font-sans flex items-center justify-center px-4">
        <div className="max-w-md w-full text-center">
          <div className="w-12 h-12 bg-zinc-900 flex items-center justify-center mx-auto mb-4">
            <svg className="w-6 h-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <h2 className="text-2xl font-bold text-zinc-900 mb-2">{t('auth.register.successTitle')}</h2>
          <p className="text-zinc-500 text-sm mb-6">{t('auth.register.successMessage')}</p>
          <a
            href={loginHref}
            className="inline-block bg-brand-red text-white px-6 py-2.5 text-sm font-semibold hover:bg-brand-red-dark transition-colors"
          >
            {tNav('nav.login')}
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white font-sans flex flex-col">
      <Navbar activePage="register" />

      <main className="flex-1 max-w-lg mx-auto px-4 py-16 w-full">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-zinc-900">{t('auth.register.title')}</h1>
          <p className="mt-2 text-zinc-500 text-sm">{t('auth.register.subtitle')}</p>
          <div className="mt-4 flex items-center gap-2 text-xs font-medium text-zinc-500 tracking-wide uppercase">
            <span className={step === 1 ? 'text-zinc-900' : ''}>{t('auth.register.step')} 1</span>
            <span>·</span>
            <span className={step === 2 ? 'text-zinc-900' : ''}>{t('auth.register.step')} 2</span>
            <span>·</span>
            <span className={step === 3 ? 'text-zinc-900' : ''}>{t('auth.register.step')} 3</span>
          </div>
        </div>

        {step > 1 && (
          <button
            type="button"
            onClick={goBack}
            className="mb-4 text-sm text-zinc-500 hover:text-zinc-900"
          >
            {t('auth.register.goBack')}
          </button>
        )}

        {/* STEP 1: Account type picker */}
        {step === 1 && (
          <div className="space-y-3">
            <p className="text-sm text-zinc-700 mb-2">{t('auth.register.accountTypePrompt')}</p>

            <button
              type="button"
              onClick={() => pickAccountType('organizer')}
              className="w-full text-left border border-zinc-300 hover:border-zinc-900 px-4 py-4 transition-colors"
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-zinc-900">{t('auth.register.organizeEvents')}</div>
                  <div className="text-xs text-zinc-500 mt-0.5">{t('auth.register.organizerDesc')}</div>
                </div>
                <span className="shrink-0 inline-flex items-center px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide bg-zinc-900 text-white">
                  {t('auth.register.organizerPlan')}
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => pickAccountType('athlete')}
              className="w-full text-left border border-zinc-300 hover:border-zinc-900 px-4 py-4 transition-colors"
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-zinc-900">{t('auth.register.imAthlete')}</div>
                  <div className="text-xs text-zinc-500 mt-0.5">{t('auth.register.athleteDesc')}</div>
                </div>
                <span className="shrink-0 inline-flex items-center px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide bg-emerald-50 text-emerald-700 border border-emerald-200">
                  {t('auth.register.free')}
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => pickAccountType('spectator')}
              className="w-full text-left border border-zinc-300 hover:border-zinc-900 px-4 py-4 transition-colors"
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-zinc-900">{t('auth.register.followFighters')}</div>
                  <div className="text-xs text-zinc-500 mt-0.5">{t('auth.register.spectatorDesc')}</div>
                </div>
                <span className="shrink-0 inline-flex items-center px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide bg-zinc-100 text-zinc-700">
                  {t('auth.register.spectator')}
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => pickAccountType('professional')}
              className="w-full text-left border border-zinc-300 hover:border-zinc-900 px-4 py-4 transition-colors"
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-zinc-900">{t('auth.register.offerServices')}</div>
                  <div className="text-xs text-zinc-500 mt-0.5">{t('auth.register.professionalDesc')}</div>
                </div>
                <span className="shrink-0 inline-flex items-center px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide bg-emerald-50 text-emerald-700 border border-emerald-200">
                  {t('auth.register.free')}
                </span>
              </div>
            </button>
          </div>
        )}

        {/* STEP 2: Sub-role picker */}
        {step === 2 && accountType === 'organizer' && (
          <div className="space-y-3">
            <p className="text-sm text-zinc-700 mb-2">{t('auth.register.selectOrganizerRole')}</p>
            {ORGANIZER_ROLES.map((role) => (
              <button
                key={role}
                type="button"
                onClick={() => pickRole(role)}
                className="w-full text-left border border-zinc-300 hover:border-zinc-900 px-4 py-3 text-sm font-medium text-zinc-900 transition-colors"
              >
                {t(`auth.register.${role}`)}
              </button>
            ))}
          </div>
        )}

        {step === 2 && accountType === 'professional' && (
          <div className="space-y-2">
            <p className="text-sm text-zinc-700 mb-2">{t('auth.register.selectServiceRole')}</p>
            {VENDOR_ROLES.map((role) => (
              <button
                key={role}
                type="button"
                onClick={() => pickRole(role)}
                className="w-full text-left border border-zinc-300 hover:border-zinc-900 px-4 py-3 text-sm font-medium text-zinc-900 transition-colors"
              >
                {t(`auth.register.${role}`)}
              </button>
            ))}
          </div>
        )}

        {/* STEP 3: Profile form */}
        {step === 3 && (
        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          {serverError && (
            <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 text-sm">
              {serverError}
            </div>
          )}

          <div className="text-xs text-zinc-500">
            {t('auth.register.selectedRole')}{' '}
            <span className="font-semibold text-zinc-900">{t(`auth.register.${formData.role}`)}</span>
          </div>
          <p className="text-xs text-zinc-500">{t('auth.register.requiredFieldsHelp')}</p>

          {formData.role === 'promoter' && (
            <fieldset>
              <legend className="block text-sm font-medium text-zinc-700 mb-2">
                {t('auth.register.promoterFederationPrompt')} <span className="text-[#C0001E]" aria-hidden="true">*</span>
              </legend>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {(['federated', 'independent'] as const).map((status) => (
                  <label
                    key={status}
                    className={`cursor-pointer border p-4 transition-colors ${
                      formData.promoter_federation_status === status
                        ? 'border-zinc-950 bg-zinc-950 text-white'
                        : errors.promoter_federation_status
                          ? 'border-red-400 bg-white text-zinc-900'
                          : 'border-zinc-300 bg-white text-zinc-900 hover:border-zinc-900'
                    }`}
                  >
                    <input
                      type="radio"
                      name="promoter_federation_status"
                      value={status}
                      checked={formData.promoter_federation_status === status}
                      onChange={() => {
                        setFormData((prev) => ({ ...prev, promoter_federation_status: status }));
                        setErrors((prev) => ({ ...prev, promoter_federation_status: undefined }));
                      }}
                      className="sr-only"
                    />
                    <span className="block text-sm font-bold">{t(`auth.register.promoterFederation.${status}`)}</span>
                    <span className={`mt-1 block text-xs leading-relaxed ${formData.promoter_federation_status === status ? 'text-zinc-300' : 'text-zinc-500'}`}>
                      {t(`auth.register.promoterFederation.${status}Description`)}
                    </span>
                  </label>
                ))}
              </div>
              {errors.promoter_federation_status && <p className="mt-1 text-xs text-red-500">{errors.promoter_federation_status}</p>}
            </fieldset>
          )}

          {/* Full Name */}
          <div>
            <label htmlFor="full_name" className="block text-sm font-medium text-zinc-700 mb-1">
              {t(isGymOwner ? 'auth.register.gymOwnerName' : 'auth.register.fullName')} <span className="text-[#C0001E]" aria-hidden="true">*</span>
            </label>
            <input
              id="full_name"
              type="text"
              autoComplete="name"
              required
              value={formData.full_name}
              onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
              placeholder={t(isGymOwner ? 'auth.register.gymOwnerNamePlaceholder' : 'auth.register.fullNamePlaceholder')}
              className={`w-full border px-3 py-2 text-zinc-900 placeholder-zinc-400 focus:outline-none focus:ring-1 focus:ring-zinc-900 text-sm ${
                errors.full_name ? 'border-red-400' : 'border-zinc-300'
              }`}
            />
            {isGymOwner && !errors.full_name && (
              <p className="mt-1 text-xs text-zinc-500">{t('auth.register.gymOwnerNameHelp')}</p>
            )}
            {errors.full_name && <p className="mt-1 text-xs text-red-500">{errors.full_name}</p>}
          </div>

          {/* Email */}
          <div>
            <label htmlFor="email" className="block text-sm font-medium text-zinc-700 mb-1">
              {t('auth.register.email')} <span className="text-[#C0001E]" aria-hidden="true">*</span>
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={formData.email}
              onChange={(e) => setFormData({ ...formData, email: e.target.value })}
              placeholder={t('auth.register.emailPlaceholder')}
              className={`w-full border px-3 py-2 text-zinc-900 placeholder-zinc-400 focus:outline-none focus:ring-1 focus:ring-zinc-900 text-sm ${
                errors.email ? 'border-red-400' : 'border-zinc-300'
              }`}
            />
            {errors.email && <p className="mt-1 text-xs text-red-500">{errors.email}</p>}
          </div>

          {/* Password */}
          <div>
            <label htmlFor="password" className="block text-sm font-medium text-zinc-700 mb-1">
              {t('auth.register.password')} <span className="text-[#C0001E]" aria-hidden="true">*</span>
            </label>
            <PasswordInput
              id="password"
              autoComplete="new-password"
              required
              value={formData.password}
              onChange={(e) => setFormData({ ...formData, password: e.target.value })}
              placeholder={t('auth.register.passwordPlaceholder')}
              className={`w-full border px-3 py-2 text-zinc-900 placeholder-zinc-400 focus:outline-none focus:ring-1 focus:ring-zinc-900 text-sm ${
                errors.password ? 'border-red-400' : 'border-zinc-300'
              }`}
            />
            {errors.password && <p className="mt-1 text-xs text-red-500">{errors.password}</p>}
          </div>

          {/* Fighter signup intentionally uses one password field. */}
          {formData.role !== 'fighter' && <div>
            <label htmlFor="confirmPassword" className="block text-sm font-medium text-zinc-700 mb-1">
              {t('auth.register.confirmPassword')} <span className="text-[#C0001E]" aria-hidden="true">*</span>
            </label>
            <PasswordInput
              id="confirmPassword"
              autoComplete="new-password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder={t('auth.register.confirmPasswordPlaceholder')}
              className={`w-full border px-3 py-2 text-zinc-900 placeholder-zinc-400 focus:outline-none focus:ring-1 focus:ring-zinc-900 text-sm ${
                errors.confirmPassword ? 'border-red-400' : 'border-zinc-300'
              }`}
            />
            {errors.confirmPassword && <p className="mt-1 text-xs text-red-500">{errors.confirmPassword}</p>}
          </div>}

          {/* City + Phone row */}
          {formData.role !== 'fighter' && <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="city" className="block text-sm font-medium text-zinc-700 mb-1">
                {t('auth.register.city')}
              </label>
              <input
                id="city"
                type="text"
                value={formData.city}
                onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                placeholder={t('auth.register.cityPlaceholder')}
                className="w-full border border-zinc-300 px-3 py-2 text-zinc-900 placeholder-zinc-400 focus:outline-none focus:ring-1 focus:ring-zinc-900 text-sm"
              />
            </div>
            <div>
              <label htmlFor="phone" className="block text-sm font-medium text-zinc-700 mb-1">
                {t('auth.register.phone')}
              </label>
              <input
                id="phone"
                type="tel"
                autoComplete="tel"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                placeholder={t('auth.register.phonePlaceholder')}
                className="w-full border border-zinc-300 px-3 py-2 text-zinc-900 placeholder-zinc-400 focus:outline-none focus:ring-1 focus:ring-zinc-900 text-sm"
              />
            </div>
          </div>}

          {/* Date of Birth */}
          {formData.role !== 'fighter' && <div>
            <label htmlFor="date_of_birth" className="block text-sm font-medium text-zinc-700 mb-1">
              {t('auth.register.dateOfBirth')} <span className="text-[#C0001E]" aria-hidden="true">*</span>
            </label>
            <input
              id="date_of_birth"
              type="date"
              required
              value={formData.date_of_birth}
              onChange={(e) => setFormData({ ...formData, date_of_birth: e.target.value })}
              max={new Date().toISOString().split('T')[0]}
              className={`w-full border px-3 py-2 text-zinc-900 focus:outline-none focus:ring-1 focus:ring-zinc-900 text-sm ${
                errors.date_of_birth ? 'border-red-400' : 'border-zinc-300'
              }`}
            />
            {errors.date_of_birth && <p className="mt-1 text-xs text-red-500">{errors.date_of_birth}</p>}
          </div>}

          {/* Bio + Instagram — professionals only */}
          {isVendorRole && (
            <>
              <div>
                <label htmlFor="bio" className="block text-sm font-medium text-zinc-700 mb-1">
                  {t('auth.register.description')} <span className="text-zinc-400 font-normal">{t('auth.register.optional')}</span>
                </label>
                <textarea
                  id="bio"
                  rows={3}
                  value={formData.bio ?? ''}
                  onChange={(e) => setFormData({ ...formData, bio: e.target.value })}
                  placeholder={t('auth.register.bioPlaceholder')}
                  className="w-full border border-zinc-300 px-3 py-2 text-zinc-900 placeholder-zinc-400 focus:outline-none focus:ring-1 focus:ring-zinc-900 text-sm"
                />
              </div>
              <div>
                <label htmlFor="instagram" className="block text-sm font-medium text-zinc-700 mb-1">
                  Instagram <span className="text-zinc-400 font-normal">{t('auth.register.optional')}</span>
                </label>
                <input
                  id="instagram"
                  type="text"
                  value={formData.instagram ?? ''}
                  onChange={(e) => setFormData({ ...formData, instagram: e.target.value })}
                  placeholder={t('auth.register.instagramPlaceholder')}
                  className="w-full border border-zinc-300 px-3 py-2 text-zinc-900 placeholder-zinc-400 focus:outline-none focus:ring-1 focus:ring-zinc-900 text-sm"
                />
              </div>
            </>
          )}

          {/* Terms & Privacy acceptance */}
          <div>
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => { setAcceptedTerms(e.target.checked); setErrors((prev) => ({ ...prev, terms: undefined })); }}
                className="mt-0.5 w-4 h-4 border-zinc-300 text-zinc-900 focus:ring-zinc-900"
              />
              <span className="text-sm text-zinc-700">
                <span className="text-[#C0001E]" aria-hidden="true">*</span>{' '}
                {tLegal('legal.register.acceptTerms')}{' '}
                <a href="/terms" target="_blank" className="font-medium text-zinc-900 underline hover:text-[#C0001E]">
                  {tLegal('legal.register.termsLink')}
                </a>{' '}
                {tLegal('legal.register.and')}{' '}
                <a href="/privacy-policy" target="_blank" className="font-medium text-zinc-900 underline hover:text-[#C0001E]">
                  {tLegal('legal.register.privacyLink')}
                </a>
                {tLegal('legal.register.andCookies')}{' '}
                <a href="/privacy-policy#cookies" target="_blank" className="font-medium text-zinc-900 underline hover:text-[#C0001E]">
                  {tLegal('legal.register.cookiesLink')}
                </a>
              </span>
            </label>
            {errors.terms && <p className="text-red-600 text-xs mt-1">{errors.terms}</p>}
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-brand-red text-white py-2.5 text-sm font-semibold hover:bg-brand-red-dark disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {loading ? t('auth.register.submitting') : t('auth.register.submit')}
          </button>
        </form>
        )}

        <p className="mt-6 text-center text-sm text-zinc-500">
          {t('auth.register.hasAccount')}{' '}
          <a href="/login" className="font-medium text-zinc-900 hover:underline">
            {t('auth.register.loginLink')}
          </a>
        </p>
      </main>

      <Footer />
    </div>
  );
}
