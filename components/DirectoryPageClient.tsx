'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { Pagination } from '@/components/Pagination';
import { supabase } from '@/lib/supabaseClient';
import { getCountryOptions } from '@/lib/countries';
import { directoryListingPublicPath, professionalPublicPath } from '@/lib/publicUrls';
import { getSocialMediaHref } from '@/lib/socialMedia';
import { authService } from '@/services/authService';
import { BUSINESS_LISTING_CATEGORIES, directoryService } from '@/services/directoryService';
import { VENDOR_ROLES } from '@/types';
import type { BusinessListing, BusinessListingCategory, BusinessListingMedia, Profile, UserRole } from '@/types';
import type { PublicProfileCard } from '@/lib/seoData';

const PAGE_SIZE = 12;

type CategoryFilter = BusinessListingCategory | 'all' | 'profiles';
type DirectoryEntry =
  | { kind: 'profile'; profile: PublicProfileCard }
  | { kind: 'listing'; listing: BusinessListing };

const CATEGORY_PROFILE_ROLES: Record<BusinessListingCategory, UserRole[]> = {
  gyms_academies: ['gyms_academies'],
  recovery_wellness: ['recovery_wellness'],
  event_services: [
    'ring_card_girl',
    'photographer',
    'videographer',
    'broadcast_personality',
    'catering_vendor',
    'venue_rental',
    'judge',
    'ring_rental',
    'ring_announcer',
    'cutman',
    'merchandise_vendor',
    'ringside_doctor',
    'ringside_emt',
  ],
  gear_apparel: ['gear_apparel'],
  nutrition_supplements: ['nutrition_supplements'],
  local_business: ['local_business'],
  other: ['other_service'],
};

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((part) => part[0]?.toUpperCase() ?? '').join('') || '—';
}

function hasServiceRole(profile: Profile | null): boolean {
  if (!profile) return false;
  return (
    VENDOR_ROLES.includes(profile.role) ||
    (profile.additional_roles ?? []).some((role) => VENDOR_ROLES.includes(role))
  );
}

function mergeProfiles(primary: PublicProfileCard[], secondary: PublicProfileCard[]): PublicProfileCard[] {
  const byId = new Map<string, PublicProfileCard>();
  [...primary, ...secondary].forEach((profile) => byId.set(profile.id, profile));
  return Array.from(byId.values()).sort((a, b) => b.created_at.localeCompare(a.created_at));
}

function toPublicProfileCard(profile: Profile): PublicProfileCard {
  return {
    id: profile.id,
    slug: profile.slug ?? profile.id,
    full_name: profile.full_name,
    role: profile.role,
    additional_roles: profile.additional_roles,
    city: profile.city,
    state: profile.state,
    country: profile.country,
    bio: profile.bio,
    instagram: profile.instagram,
    photo_url: profile.photo_url,
    promoter_federation_status: profile.promoter_federation_status,
    is_available: profile.is_available,
    is_banned: profile.is_banned ?? false,
    created_at: profile.created_at,
    updated_at: profile.updated_at,
  };
}

interface DirectoryPageClientProps {
  initialListings: BusinessListing[];
  initialProfiles: PublicProfileCard[];
}

export function DirectoryPageClient({ initialListings, initialProfiles }: DirectoryPageClientProps) {
  const { t, i18n } = useTranslation('gallery');
  const [profile, setProfile] = useState<Profile | null>(null);
  const [listings, setListings] = useState<BusinessListing[]>(initialListings);
  const [myListings, setMyListings] = useState<BusinessListing[]>([]);
  const [serviceProfiles, setServiceProfiles] = useState<PublicProfileCard[]>(initialProfiles);
  const [loading, setLoading] = useState(false);
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [serviceRoleSaving, setServiceRoleSaving] = useState(false);
  const [serviceRoleError, setServiceRoleError] = useState<string | null>(null);
  const [serviceRoleSuccess, setServiceRoleSuccess] = useState(false);
  const [selectedServiceRoles, setSelectedServiceRoles] = useState<UserRole[]>([]);
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const [editingListing, setEditingListing] = useState<BusinessListing | null>(null);
  const [existingMedia, setExistingMedia] = useState<BusinessListingMedia[]>([]);
  const [removedMediaIds, setRemovedMediaIds] = useState<string[]>([]);
  const [coverMediaId, setCoverMediaId] = useState<string | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const deepLinkHandledRef = useRef(false);

  useEffect(() => {
    document.title = `${t('gallery.title')} | Strikers Match`;
  }, [i18n.resolvedLanguage, t]);

  const [form, setForm] = useState({
    title: '',
    category: 'gyms_academies' as BusinessListingCategory,
    description: '',
    city: '',
    state: '',
    country_code: '',
    address_line1: '',
    postal_code: '',
    google_maps_url: '',
    service_area: '',
    phone: '',
    email: '',
    website_url: '',
    booking_url: '',
    instagram: '',
    services: '',
  });
  const countryOptions = useMemo(
    () => getCountryOptions(i18n.resolvedLanguage),
    [i18n.resolvedLanguage],
  );

  useEffect(() => {
    let active = true;

    async function load() {
      const [
        { data: session },
        { data },
        primaryProfiles,
        additionalProfiles,
      ] = await Promise.all([
        authService.getSession(),
        directoryService.getPublished(),
        supabase
          .from('public_profiles')
          .select('id,full_name,role,additional_roles,city,state,country,bio,instagram,photo_url,promoter_federation_status,is_available,is_banned,created_at,updated_at,slug')
          .in('role', VENDOR_ROLES)
          .order('created_at', { ascending: false }),
        supabase
          .from('public_profiles')
          .select('id,full_name,role,additional_roles,city,state,country,bio,instagram,photo_url,promoter_federation_status,is_available,is_banned,created_at,updated_at,slug')
          .overlaps('additional_roles', VENDOR_ROLES)
          .order('created_at', { ascending: false }),
      ]);
      if (!active) return;
      const currentProfile = session?.profile ?? null;
      setProfile(currentProfile);
      setListings(data ?? []);
      const upgradedProfileIds = new Set(
        (data ?? []).map((listing) => listing.source_profile_id).filter(Boolean),
      );
      setServiceProfiles(
        mergeProfiles(
          (primaryProfiles.data as PublicProfileCard[] | null) ?? [],
          (additionalProfiles.data as PublicProfileCard[] | null) ?? [],
        ).filter((serviceProfile) => !upgradedProfileIds.has(serviceProfile.id)),
      );
      setSelectedServiceRoles(
        ((currentProfile?.additional_roles ?? []).filter((role) => VENDOR_ROLES.includes(role)) as UserRole[])
      );
      if (currentProfile) {
        const { data: ownedListings } = await directoryService.getMine(currentProfile.id);
        if (active) setMyListings(ownedListings ?? []);
      }
      setLoading(false);
    }

    void load();
    return () => { active = false; };
  }, []);

  const directoryEntries = useMemo<DirectoryEntry[]>(() => {
    const profileEntries = serviceProfiles.map((serviceProfile) => ({
      kind: 'profile' as const,
      profile: serviceProfile,
    }));
    const listingEntries = listings.map((listing) => ({
      kind: 'listing' as const,
      listing,
    }));

    if (category === 'profiles') return profileEntries;
    if (category === 'all') return [...profileEntries, ...listingEntries];

    const matchingRoles = CATEGORY_PROFILE_ROLES[category];
    const matchingProfiles = profileEntries.filter(({ profile: serviceProfile }) => {
      const roles = [serviceProfile.role, ...(serviceProfile.additional_roles ?? [])];
      return roles.some((role) => matchingRoles.includes(role));
    });
    const matchingListings = listingEntries.filter((entry) => entry.listing.category === category);

    return [...matchingProfiles, ...matchingListings];
  }, [category, listings, serviceProfiles]);

  const totalPages = Math.ceil(directoryEntries.length / PAGE_SIZE);
  const pageEntries = useMemo(
    () => directoryEntries.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [directoryEntries, page]
  );

  const updateForm = (key: keyof typeof form, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const toggleServiceRole = (role: UserRole) => {
    if (profile?.role === role) return;
    setSelectedServiceRoles((prev) =>
      prev.includes(role) ? prev.filter((item) => item !== role) : [...prev, role]
    );
    setServiceRoleSuccess(false);
    setServiceRoleError(null);
  };

  const saveServiceProfileSelection = async () => {
    if (!profile) return;
    if (!hasServiceRole({ ...profile, additional_roles: selectedServiceRoles })) {
      setServiceRoleError(t('gallery.profileSelector.errors.roleRequired'));
      return;
    }

    setServiceRoleSaving(true);
    setServiceRoleError(null);
    setServiceRoleSuccess(false);

    const retainedRoles = (profile.additional_roles ?? []).filter((role) => !VENDOR_ROLES.includes(role));
    const nextAdditionalRoles = Array.from(new Set([
      ...retainedRoles,
      ...selectedServiceRoles.filter((role) => role !== profile.role),
    ]));

    const { error } = await authService.updateProfile(profile.id, {
      additional_roles: nextAdditionalRoles,
      is_available: true,
    });

    setServiceRoleSaving(false);

    if (error) {
      setServiceRoleError(error);
      return;
    }

    const updatedProfile: Profile = {
      ...profile,
      additional_roles: nextAdditionalRoles,
      is_available: true,
    };
    setProfile(updatedProfile);
    setServiceRoleSuccess(true);
    setServiceProfiles((current) => mergeProfiles([toPublicProfileCard(updatedProfile)], current));
  };

  const resetForm = () => {
    setForm({
      title: '',
      category: 'gyms_academies',
      description: '',
      city: '',
      state: '',
      country_code: '',
      address_line1: '',
      postal_code: '',
      google_maps_url: '',
      service_area: '',
      phone: '',
      email: '',
      website_url: '',
      booking_url: '',
      instagram: '',
      services: '',
    });
    setImageFiles([]);
    setEditingListing(null);
    setExistingMedia([]);
    setRemovedMediaIds([]);
    setCoverMediaId(null);
    if (imageInputRef.current) imageInputRef.current.value = '';
  };

  const startEditing = async (listing: BusinessListing) => {
    setSubmitError(null);
    setSubmitSuccess(false);
    setEditingListing(listing);
    setForm({
      title: listing.title,
      category: listing.category,
      description: listing.description ?? '',
      city: listing.city ?? '',
      state: listing.state ?? '',
      country_code: listing.country_code ?? '',
      address_line1: listing.address_line1 ?? '',
      postal_code: listing.postal_code ?? '',
      google_maps_url: listing.google_maps_url ?? '',
      service_area: listing.service_area ?? '',
      phone: listing.phone ?? '',
      email: listing.email ?? '',
      website_url: listing.website_url ?? '',
      booking_url: listing.booking_url ?? '',
      instagram: listing.instagram ?? '',
      services: (listing.services ?? []).join('\n'),
    });
    setImageFiles([]);
    setRemovedMediaIds([]);
    const { data: media, error } = await directoryService.getMedia(listing.id);
    if (error) setSubmitError(error);
    const rows = media ?? [];
    setExistingMedia(rows);
    setCoverMediaId(rows.find((item) => item.is_cover)?.id ?? rows[0]?.id ?? null);
    setFormOpen(true);
    window.requestAnimationFrame(() => document.getElementById('directory-business-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  const cancelForm = () => {
    resetForm();
    setFormOpen(false);
    setSubmitError(null);
  };

  useEffect(() => {
    if (deepLinkHandledRef.current || myListings.length === 0) return;
    const listingId = new URLSearchParams(window.location.search).get('edit');
    if (!listingId) return;
    const listing = myListings.find((item) => item.id === listingId);
    if (!listing) return;

    deepLinkHandledRef.current = true;
    const frame = window.requestAnimationFrame(() => {
      setSubmitError(null);
      setSubmitSuccess(false);
      setEditingListing(listing);
      setForm({
        title: listing.title,
        category: listing.category,
        description: listing.description ?? '',
        city: listing.city ?? '',
        state: listing.state ?? '',
        country_code: listing.country_code ?? '',
        address_line1: listing.address_line1 ?? '',
        postal_code: listing.postal_code ?? '',
        google_maps_url: listing.google_maps_url ?? '',
        service_area: listing.service_area ?? '',
        phone: listing.phone ?? '',
        email: listing.email ?? '',
        website_url: listing.website_url ?? '',
        booking_url: listing.booking_url ?? '',
        instagram: listing.instagram ?? '',
        services: (listing.services ?? []).join('\n'),
      });
      setImageFiles([]);
      setRemovedMediaIds([]);
      setFormOpen(true);

      void directoryService.getMedia(listing.id).then(({ data, error }) => {
        if (error) setSubmitError(error);
        const rows = data ?? [];
        setExistingMedia(rows);
        setCoverMediaId(rows.find((item) => item.is_cover)?.id ?? rows[0]?.id ?? null);
        window.requestAnimationFrame(() => document.getElementById('directory-business-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [myListings]);

  const moveExistingImage = (index: number, direction: -1 | 1) => {
    setExistingMedia((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!profile) return;
    if (!form.title.trim()) {
      setSubmitError(t('gallery.form.errors.titleRequired'));
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    setSubmitSuccess(false);

    const input = {
        owner_profile_id: profile.id,
        title: form.title,
        category: form.category,
        description: form.description,
        city: form.city,
        state: form.state,
        country_code: form.country_code,
        address_line1: form.address_line1,
        postal_code: form.postal_code,
        google_maps_url: form.google_maps_url,
        service_area: form.service_area,
        phone: form.phone,
        email: form.email,
        website_url: form.website_url,
        booking_url: form.booking_url,
        instagram: form.instagram,
        services: form.services.split('\n'),
      };
    const result = editingListing
      ? await directoryService.update(editingListing.id, input, {
          newImageFiles: imageFiles,
          removedMediaIds,
          coverMediaId,
          mediaOrderIds: existingMedia.map((media) => media.id),
        })
      : await directoryService.submit(input, imageFiles);

    setSubmitting(false);

    if (result.error || !result.data) {
      setSubmitError(result.error ?? t('gallery.form.errors.updateFailed'));
      return;
    }

    const savedListing = result.data;
    if (editingListing) {
      setMyListings((current) => current.map((item) => item.id === savedListing.id ? savedListing : item));
      if (savedListing.status === 'published') {
        setListings((current) => current.map((item) => item.id === savedListing.id ? savedListing : item));
      } else {
        setListings((current) => current.filter((item) => item.id !== savedListing.id));
      }
    } else {
      setMyListings((current) => [savedListing, ...current]);
    }
    resetForm();
    setSubmitSuccess(true);
    setFormOpen(false);
  };

  return (
    <div className="min-h-screen bg-white font-sans flex flex-col">
      <Navbar activePage="gallery" />

      <main className="flex-1 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="mb-10 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-bold tracking-[0.25em] uppercase mb-2" style={{ color: '#C0001E' }}>Strikers Match</p>
            <h1 className="font-display font-black uppercase leading-none" style={{ fontSize: 'clamp(2.5rem,6vw,4.5rem)', letterSpacing: '-0.02em', color: '#0A0A0A' }}>
              {t('gallery.title')}
            </h1>
            <p className="mt-2 max-w-2xl text-sm" style={{ color: '#5A5A5A' }}>{t('gallery.subtitle')}</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            {profile ? (
              <button
                type="button"
                onClick={() => formOpen ? cancelForm() : setFormOpen(true)}
                className="min-h-11 bg-[#C0001E] px-5 py-3 text-xs font-bold uppercase tracking-widest text-white transition-colors hover:bg-[#9A0018]"
              >
                {formOpen ? t('gallery.form.close') : t('gallery.form.open')}
              </button>
            ) : (
              <>
                <Link
                  href={`/login?next=${encodeURIComponent('/directorio')}`}
                  className="min-h-11 border border-zinc-300 px-5 py-3 text-center text-xs font-bold uppercase tracking-widest text-zinc-800 transition-colors hover:bg-zinc-50"
                >
                  {t('gallery.form.signIn')}
                </Link>
                <Link
                  href={`/register?account=professional&next=${encodeURIComponent('/directorio')}`}
                  className="min-h-11 bg-[#C0001E] px-5 py-3 text-center text-xs font-bold uppercase tracking-widest text-white transition-colors hover:bg-[#9A0018]"
                >
                  {t('gallery.form.createAccount')}
                </Link>
              </>
            )}
          </div>
        </div>

        {submitSuccess && (
          <div className="mb-6 border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
            {t('gallery.form.success')}
          </div>
        )}

        {profile && (
          <section className="mb-8 border border-zinc-200 bg-zinc-50 p-5 sm:p-6">
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="mb-1 text-xs font-bold uppercase tracking-[0.25em] text-[#C0001E]">
                  {t('gallery.profileSelector.eyebrow')}
                </p>
                <h2 className="font-display text-2xl font-black uppercase leading-none text-zinc-950">
                  {t('gallery.profileSelector.title')}
                </h2>
                <p className="mt-2 max-w-3xl text-sm text-zinc-600">
                  {t('gallery.profileSelector.body')}
                </p>
              </div>
              {hasServiceRole(profile) && (
                <Link
                  href="/vendor/profile"
                  className="min-h-10 shrink-0 border border-zinc-300 bg-white px-4 py-2 text-center text-xs font-bold uppercase tracking-widest text-zinc-800 transition-colors hover:border-zinc-900"
                >
                  {t('gallery.profileSelector.editProfile')}
                </Link>
              )}
            </div>

            {serviceRoleError && (
              <div className="mb-4 border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {serviceRoleError}
              </div>
            )}
            {serviceRoleSuccess && (
              <div className="mb-4 border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
                {t('gallery.profileSelector.success')}
              </div>
            )}

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {VENDOR_ROLES.map((role) => {
                const checked = profile.role === role || selectedServiceRoles.includes(role);
                const disabled = profile.role === role;
                return (
                  <label
                    key={role}
                    className={`flex min-h-11 items-center gap-3 border px-3 py-2 text-sm ${
                      checked ? 'border-zinc-900 bg-white text-zinc-950' : 'border-zinc-200 bg-white text-zinc-600'
                    } ${disabled ? 'opacity-80' : 'cursor-pointer hover:border-zinc-500'}`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={disabled}
                      onChange={() => toggleServiceRole(role)}
                      className="h-4 w-4"
                    />
                    <span className="font-semibold">
                      {t(`gallery.serviceRoles.${role}`)}
                    </span>
                  </label>
                );
              })}
            </div>

            <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-zinc-500">
                {hasServiceRole(profile)
                  ? t('gallery.profileSelector.activeHint')
                  : t('gallery.profileSelector.inactiveHint')}
              </p>
              <button
                type="button"
                onClick={saveServiceProfileSelection}
                disabled={serviceRoleSaving}
                className="min-h-11 bg-zinc-900 px-5 py-3 text-xs font-bold uppercase tracking-widest text-white transition-colors hover:bg-[#C0001E] disabled:opacity-50"
              >
                {serviceRoleSaving ? t('gallery.profileSelector.saving') : t('gallery.profileSelector.save')}
              </button>
            </div>
          </section>
        )}

        {profile && myListings.length > 0 && (
          <section className="mb-8 border border-zinc-200 bg-white p-5 sm:p-6">
            <div className="mb-4">
              <p className="mb-1 text-xs font-bold uppercase tracking-[0.25em] text-[#C0001E]">
                {t('gallery.myListings.eyebrow')}
              </p>
              <h2 className="font-display text-2xl font-black uppercase leading-none text-zinc-950">
                {t('gallery.myListings.title')}
              </h2>
              <p className="mt-2 text-sm text-zinc-600">{t('gallery.myListings.body')}</p>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {myListings.map((listing) => (
                <article key={listing.id} className="flex items-center gap-4 border border-zinc-200 p-3">
                  {listing.image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={listing.image_url} alt="" className="h-20 w-20 shrink-0 object-cover" />
                  ) : (
                    <div className="h-20 w-20 shrink-0 bg-zinc-100" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold text-zinc-950">{listing.title}</p>
                    <p className="mt-1 text-xs font-bold uppercase tracking-widest text-zinc-500">
                      {t(`gallery.admin.status.${listing.status}`)}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button type="button" onClick={() => void startEditing(listing)} className="text-xs font-bold uppercase tracking-widest text-[#C0001E] hover:underline">
                        {t('gallery.myListings.edit')}
                      </button>
                      {listing.status === 'published' && (
                        <Link href={directoryListingPublicPath(listing)} className="text-xs font-bold uppercase tracking-widest text-zinc-700 hover:underline">
                          {t('gallery.myListings.view')}
                        </Link>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {formOpen && profile && (
          <form id="directory-business-form" onSubmit={handleSubmit} className="mb-10 scroll-mt-24 border border-zinc-200 bg-white p-5 sm:p-6">
            <div className="mb-5">
              <h2 className="text-lg font-black uppercase text-zinc-950">
                {editingListing ? t('gallery.form.editTitle') : t('gallery.form.title')}
              </h2>
              <p className="mt-1 text-sm text-zinc-500">
                {editingListing ? t('gallery.form.editSubtitle') : t('gallery.form.subtitle')}
              </p>
            </div>

            {submitError && (
              <div className="mb-4 border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {submitError}
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <DirectoryInput
                label={t('gallery.form.fields.title')}
                value={form.title}
                onChange={(value) => updateForm('title', value)}
                required
              />
              <label>
                <span className="mb-1 block text-xs font-bold uppercase tracking-widest text-zinc-600">{t('gallery.form.fields.category')}</span>
                <select
                  value={form.category}
                  onChange={(event) => updateForm('category', event.target.value)}
                  className="min-h-11 w-full border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-900"
                >
                  {BUSINESS_LISTING_CATEGORIES.map((option) => (
                    <option key={option} value={option}>
                      {t(`gallery.categories.${option}`)}
                    </option>
                  ))}
                </select>
              </label>
              <DirectoryInput label={t('gallery.form.fields.city')} value={form.city} onChange={(value) => updateForm('city', value)} />
              <DirectoryInput label={t('gallery.form.fields.state')} value={form.state} onChange={(value) => updateForm('state', value)} />
              <label>
                <span className="mb-1 block text-xs font-bold uppercase tracking-widest text-zinc-600">{t('gallery.form.fields.country')}</span>
                <select
                  value={form.country_code}
                  onChange={(event) => updateForm('country_code', event.target.value)}
                  className="min-h-11 w-full border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-900"
                >
                  <option value="">{t('gallery.form.fields.countryPlaceholder')}</option>
                  {countryOptions.map((country) => (
                    <option key={country.code} value={country.code}>{country.label}</option>
                  ))}
                </select>
              </label>
              <DirectoryInput label={t('gallery.form.fields.postalCode')} value={form.postal_code} onChange={(value) => updateForm('postal_code', value)} />
              <DirectoryInput label={t('gallery.form.fields.address')} value={form.address_line1} onChange={(value) => updateForm('address_line1', value)} />
              <DirectoryInput label={t('gallery.form.fields.serviceArea')} value={form.service_area} onChange={(value) => updateForm('service_area', value)} />
              <DirectoryInput label={t('gallery.form.fields.googleMaps')} value={form.google_maps_url} onChange={(value) => updateForm('google_maps_url', value)} type="url" />
              <DirectoryInput label={t('gallery.form.fields.phone')} value={form.phone} onChange={(value) => updateForm('phone', value)} />
              <DirectoryInput label={t('gallery.form.fields.email')} value={form.email} onChange={(value) => updateForm('email', value)} type="email" />
              <DirectoryInput label={t('gallery.form.fields.website')} value={form.website_url} onChange={(value) => updateForm('website_url', value)} />
              <DirectoryInput label={t('gallery.form.fields.booking')} value={form.booking_url} onChange={(value) => updateForm('booking_url', value)} type="url" />
              <DirectoryInput label={t('gallery.form.fields.instagram')} value={form.instagram} onChange={(value) => updateForm('instagram', value)} />
              <label className="md:col-span-2">
                <span className="mb-1 block text-xs font-bold uppercase tracking-widest text-zinc-600">{t('gallery.form.fields.images')}</span>
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  multiple
                  onChange={(event) => setImageFiles(Array.from(event.target.files ?? []).slice(0, 10))}
                  className="block w-full text-sm text-zinc-500 file:mr-3 file:border-0 file:bg-zinc-900 file:px-4 file:py-2 file:text-xs file:font-bold file:uppercase file:tracking-widest file:text-white"
                />
                <span className="mt-1 block text-xs text-zinc-500">{t('gallery.form.fields.imagesHelp', { count: imageFiles.length })}</span>
              </label>
              {editingListing && existingMedia.length > 0 && (
                <fieldset className="md:col-span-2">
                  <legend className="mb-2 text-xs font-bold uppercase tracking-widest text-zinc-600">
                    {t('gallery.form.fields.existingImages')}
                  </legend>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                    {existingMedia.map((media, index) => {
                      const removed = removedMediaIds.includes(media.id);
                      return (
                        <div key={media.id} className={`border p-2 ${removed ? 'border-red-200 bg-red-50 opacity-60' : coverMediaId === media.id ? 'border-[#C0001E]' : 'border-zinc-200'}`}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={media.image_url} alt={media.alt_text ?? editingListing.title} className="h-24 w-full object-cover" />
                          <div className="mt-2 flex flex-col gap-1">
                            {!removed && (
                              <label className="flex items-center gap-2 text-xs text-zinc-700">
                                <input type="radio" name="listing-cover" checked={coverMediaId === media.id} onChange={() => setCoverMediaId(media.id)} />
                                {t('gallery.form.fields.cover')}
                              </label>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setRemovedMediaIds((current) => removed ? current.filter((id) => id !== media.id) : [...current, media.id]);
                                if (!removed && coverMediaId === media.id) setCoverMediaId(null);
                              }}
                              className="text-left text-xs font-bold text-red-600"
                            >
                              {removed ? t('gallery.form.fields.restoreImage') : t('gallery.form.fields.removeImage')}
                            </button>
                            {!removed && (
                              <div className="flex gap-2">
                                <button type="button" disabled={index === 0} onClick={() => moveExistingImage(index, -1)} className="text-xs text-zinc-600 disabled:opacity-30">
                                  {t('gallery.form.fields.moveEarlier')}
                                </button>
                                <button type="button" disabled={index === existingMedia.length - 1} onClick={() => moveExistingImage(index, 1)} className="text-xs text-zinc-600 disabled:opacity-30">
                                  {t('gallery.form.fields.moveLater')}
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </fieldset>
              )}
              <label className="md:col-span-2">
                <span className="mb-1 block text-xs font-bold uppercase tracking-widest text-zinc-600">{t('gallery.form.fields.services')}</span>
                <textarea
                  value={form.services}
                  onChange={(event) => updateForm('services', event.target.value)}
                  rows={4}
                  placeholder={t('gallery.form.fields.servicesPlaceholder')}
                  className="w-full border border-zinc-300 px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-900"
                />
              </label>
              <label className="md:col-span-2">
                <span className="mb-1 block text-xs font-bold uppercase tracking-widest text-zinc-600">{t('gallery.form.fields.description')}</span>
                <textarea
                  value={form.description}
                  onChange={(event) => updateForm('description', event.target.value)}
                  rows={4}
                  className="w-full border border-zinc-300 px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-900"
                />
              </label>
            </div>

            <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={cancelForm}
                className="min-h-11 border border-zinc-300 px-5 py-3 text-xs font-bold uppercase tracking-widest text-zinc-700"
              >
                {t('gallery.form.cancel')}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-11 bg-zinc-900 px-5 py-3 text-xs font-bold uppercase tracking-widest text-white disabled:opacity-50"
              >
                {submitting ? t('gallery.form.submitting') : editingListing ? t('gallery.form.update') : t('gallery.form.submit')}
              </button>
            </div>
          </form>
        )}

        <div className="mb-8 flex flex-wrap gap-2">
          {(['all', 'profiles', ...BUSINESS_LISTING_CATEGORIES] as CategoryFilter[]).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => {
                setCategory(option);
                setPage(1);
              }}
              className={`min-h-10 border px-3 py-2 text-xs font-bold uppercase tracking-widest transition-colors ${
                category === option
                  ? 'border-zinc-900 bg-zinc-900 text-white'
                  : 'border-zinc-300 bg-white text-zinc-600 hover:border-zinc-500'
              }`}
            >
              {option === 'all' ? t('gallery.categories.all') : t(`gallery.categories.${option}`)}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="py-24 text-center text-zinc-400 text-sm">{t('gallery.loading')}</div>
        ) : directoryEntries.length === 0 ? (
          <div className="py-24 text-center border border-dashed border-zinc-200">
            <p className="text-zinc-900 font-medium">{t('gallery.empty')}</p>
            <p className="mt-1 text-sm text-zinc-500">{t('gallery.emptySubtitle')}</p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {pageEntries.map((entry) => (
                entry.kind === 'profile' ? (
                  <article key={`profile-${entry.profile.id}`} className="flex h-full flex-col border border-zinc-200 bg-white p-5">
                    <Link href={professionalPublicPath(entry.profile)} className="group flex items-start gap-4">
                      {entry.profile.photo_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={entry.profile.photo_url} alt={entry.profile.full_name} className="h-16 w-16 shrink-0 object-cover" />
                      ) : (
                        <div className="flex h-16 w-16 shrink-0 items-center justify-center bg-zinc-900 text-sm font-bold text-white">
                          {initials(entry.profile.full_name)}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="mb-2 text-xs font-bold uppercase tracking-widest text-[#C0001E]">
                          {t('gallery.categories.profiles')}
                        </p>
                        <h2 className="font-display text-2xl font-black uppercase leading-none text-zinc-950 transition-colors group-hover:text-[#C0001E]">
                          {entry.profile.full_name}
                        </h2>
                        {(entry.profile.city || entry.profile.state) && (
                          <p className="mt-2 text-sm text-zinc-500">
                            {[entry.profile.city, entry.profile.state].filter(Boolean).join(', ')}
                          </p>
                        )}
                      </div>
                    </Link>
                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {[entry.profile.role, ...(entry.profile.additional_roles ?? [])]
                        .filter((role, index, roles) => VENDOR_ROLES.includes(role) && roles.indexOf(role) === index)
                        .map((role) => (
                          <span key={role} className="border border-zinc-200 px-2 py-1 text-xs font-bold uppercase tracking-widest text-zinc-600">
                            {t(`gallery.serviceRoles.${role}`)}
                          </span>
                        ))}
                    </div>
                    {entry.profile.bio && (
                      <p className="mt-4 line-clamp-4 text-sm leading-relaxed text-zinc-700">{entry.profile.bio}</p>
                    )}
                    <div className="mt-auto flex flex-wrap gap-2 pt-5">
                      {entry.profile.instagram && getSocialMediaHref('instagram', entry.profile.instagram) && (
                        <a href={getSocialMediaHref('instagram', entry.profile.instagram)!} target="_blank" rel="noopener noreferrer" className="border border-zinc-300 px-3 py-2 text-xs font-bold uppercase tracking-widest text-zinc-700">
                          {t('gallery.contact.instagram')}
                        </a>
                      )}
                      <Link href={professionalPublicPath(entry.profile)} className="bg-zinc-900 px-3 py-2 text-xs font-bold uppercase tracking-widest text-white">
                        {t('gallery.contact.viewProfile')}
                      </Link>
                    </div>
                  </article>
                ) : (
                  <article key={`listing-${entry.listing.id}`} className="flex h-full flex-col overflow-hidden border border-zinc-200 bg-white">
                    <Link href={directoryListingPublicPath(entry.listing)}>
                      {entry.listing.image_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={entry.listing.image_url} alt={entry.listing.title} className="h-48 w-full object-cover" />
                      ) : (
                        <div className="flex h-48 w-full items-center justify-center bg-zinc-100 px-6 text-center">
                          <span className="text-xs font-bold uppercase tracking-[0.25em] text-zinc-400">{t(`gallery.categories.${entry.listing.category}`)}</span>
                        </div>
                      )}
                    </Link>
                    <div className="flex flex-1 flex-col p-5">
                      <div className="mb-3 flex items-start justify-between gap-3">
                        <div>
                          <p className="mb-2 text-xs font-bold uppercase tracking-widest text-[#C0001E]">{t(`gallery.categories.${entry.listing.category}`)}</p>
                          <Link href={directoryListingPublicPath(entry.listing)} className="font-display text-2xl font-black uppercase leading-none text-zinc-950 hover:text-[#C0001E]">{entry.listing.title}</Link>
                        </div>
                        {entry.listing.is_featured && (
                          <span className="shrink-0 bg-zinc-900 px-2 py-1 text-xs font-bold uppercase tracking-widest text-white">
                            {t('gallery.featured')}
                          </span>
                        )}
                      </div>
                      {(entry.listing.city || entry.listing.state) && (
                        <p className="mb-3 text-sm text-zinc-500">
                          {[entry.listing.city, entry.listing.state].filter(Boolean).join(', ')}
                        </p>
                      )}
                      {entry.listing.description && (
                        <p className="mb-5 line-clamp-4 text-sm leading-relaxed text-zinc-700">{entry.listing.description}</p>
                      )}
                      <div className="mt-auto flex flex-wrap gap-2 pt-4">
                        <Link href={directoryListingPublicPath(entry.listing)} className="bg-zinc-900 px-3 py-2 text-xs font-bold uppercase tracking-widest text-white">{t('gallery.contact.viewProfile')}</Link>
                        {entry.listing.phone && <a href={`tel:${entry.listing.phone}`} className="border border-zinc-300 px-3 py-2 text-xs font-bold uppercase tracking-widest text-zinc-700">{t('gallery.contact.phone')}</a>}
                        {entry.listing.email && <a href={`mailto:${entry.listing.email}`} className="border border-zinc-300 px-3 py-2 text-xs font-bold uppercase tracking-widest text-zinc-700">{t('gallery.contact.email')}</a>}
                        {entry.listing.website_url && <a href={entry.listing.website_url} target="_blank" rel="noopener noreferrer" className="border border-zinc-300 px-3 py-2 text-xs font-bold uppercase tracking-widest text-zinc-700">{t('gallery.contact.website')}</a>}
                        {entry.listing.instagram && getSocialMediaHref('instagram', entry.listing.instagram) && <a href={getSocialMediaHref('instagram', entry.listing.instagram)!} target="_blank" rel="noopener noreferrer" className="border border-zinc-300 px-3 py-2 text-xs font-bold uppercase tracking-widest text-zinc-700">{t('gallery.contact.instagram')}</a>}
                      </div>
                    </div>
                  </article>
                )
              ))}
            </div>
            <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
          </>
        )}
      </main>

      <Footer />
    </div>
  );
}

function DirectoryInput({
  label,
  value,
  onChange,
  required = false,
  type = 'text',
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  type?: string;
}) {
  return (
    <label>
      <span className="mb-1 block text-xs font-bold uppercase tracking-widest text-zinc-600">
        {label}{required ? ' *' : ''}
      </span>
      <input
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        required={required}
        className="min-h-11 w-full border border-zinc-300 px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-900"
      />
    </label>
  );
}
