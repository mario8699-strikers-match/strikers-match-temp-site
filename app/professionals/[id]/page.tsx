'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import Image from 'next/image';
import Link from 'next/link';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { isUuidIdentifier, professionalPublicPath } from '@/lib/publicUrls';
import { supabase } from '@/lib/supabaseClient';
import { authService } from '@/services/authService';
import { VENDOR_ROLES } from '@/types';
import type { PublicProfileCard } from '@/lib/seoData';

interface ProfessionalContact {
  email: string | null;
  phone: string | null;
  instagram: string | null;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0]?.toUpperCase() ?? '').join('') || '—';
}

export default function ProfessionalDetailPage() {
  const { t } = useTranslation('gallery');
  const { id } = useParams<{ id: string }>();
  const [vendor, setVendor] = useState<PublicProfileCard | null>(null);
  const [contact, setContact] = useState<ProfessionalContact | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [viewerRole, setViewerRole] = useState<string | null>(null);
  const [neighbors, setNeighbors] = useState<{
    prev: { id: string; slug: string; name: string } | null;
    next: { id: string; slug: string; name: string } | null;
  }>({ prev: null, next: null });

  useEffect(() => {
    if (!id) return;
    let cancelled = false;

    Promise.all([
      supabase
        .from('public_profiles')
        .select('id,full_name,role,additional_roles,city,state,country,bio,instagram,photo_url,promoter_federation_status,is_available,is_banned,created_at,updated_at,slug')
        .eq(isUuidIdentifier(id) ? 'id' : 'slug', id)
        .single(),
      authService.getSession(),
    ]).then(([{ data, error }, { data: session }]) => {
      if (cancelled) return;

      const p = data as PublicProfileCard | null;
      const viewer = session?.profile ?? null;
      setIsLoggedIn(!!viewer);
      setViewerRole(viewer?.role ?? null);

      const isVendor =
        !!p &&
        (VENDOR_ROLES.includes(p.role) ||
          (p.additional_roles ?? []).some((r) => VENDOR_ROLES.includes(r)));

      // Admins bypass the ban filter; everyone else only sees active vendors.
      const allowed = isVendor && (viewer?.role === 'admin' || !p.is_banned);

      if (error || !p || !allowed) {
        setNotFound(true);
      } else {
        setVendor(p);
        if (viewer) {
          void supabase
            .rpc('get_professional_contact', { target_profile_id: p.id })
            .maybeSingle()
            .then(({ data: contactData }) => {
              if (!cancelled && contactData) setContact(contactData as ProfessionalContact);
            });
        }
      }
      setLoading(false);
    });

    return () => { cancelled = true; };
  }, [id]);

  // Prev/Next neighbors from the same list Directorio shows.
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    Promise.all([
      supabase
        .from('public_profiles')
        .select('id, slug, full_name, created_at')
        .in('role', VENDOR_ROLES)
        .order('created_at', { ascending: false }),
      supabase
        .from('public_profiles')
        .select('id, slug, full_name, created_at')
        .overlaps('additional_roles', VENDOR_ROLES)
        .order('created_at', { ascending: false }),
    ]).then(([primary, additional]) => {
        if (cancelled) return;
        const byId = new Map<string, { id: string; slug: string; full_name: string | null; created_at: string }>();
        ([...(primary.data ?? []), ...(additional.data ?? [])] as Array<{ id: string; slug: string; full_name: string | null; created_at: string }>).forEach((item) => {
          byId.set(item.id, item);
        });
        const list = Array.from(byId.values()).sort((a, b) => b.created_at.localeCompare(a.created_at));
        const idx = list.findIndex((p) => p.id === vendor?.id);
        if (idx < 0) {
          setNeighbors({ prev: null, next: null });
          return;
        }
        const prev = idx > 0
          ? { id: list[idx - 1].id, slug: list[idx - 1].slug, name: list[idx - 1].full_name ?? t('gallery.professionalDetail.previous') }
          : null;
        const next = idx < list.length - 1
          ? { id: list[idx + 1].id, slug: list[idx + 1].slug, name: list[idx + 1].full_name ?? t('gallery.professionalDetail.next') }
          : null;
        setNeighbors({ prev, next });
      });
    return () => { cancelled = true; };
  }, [id, t, vendor?.id]);

  // Union of primary role + any additional vendor roles (deduped, primary first).
  const allRoles = vendor
    ? Array.from(new Set([vendor.role, ...(vendor.additional_roles ?? [])])).filter((r) =>
        VENDOR_ROLES.includes(r)
      )
    : [];

  return (
    <div className="min-h-screen bg-white font-sans flex flex-col">
      <Navbar activePage="gallery" />

      <main className="flex-1 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 w-full">
        {loading ? (
          <div className="py-24 text-center text-zinc-400 text-sm">{t('gallery.professionalDetail.loading')}</div>
        ) : notFound || !vendor ? (
          <div className="py-24 text-center border border-dashed border-zinc-200">
            <p className="text-zinc-500 text-sm">{t('gallery.professionalDetail.notFound')}</p>
            <Link
              href="/directorio"
              className="inline-block mt-4 text-xs font-bold uppercase tracking-widest text-[#C0001E] hover:underline"
            >
              ← {t('gallery.professionalDetail.viewDirectory')}
            </Link>
          </div>
        ) : (
          <>
            {/* Back link */}
            <Link
              href="/directorio"
              className="inline-block mb-6 text-xs font-bold uppercase tracking-widest text-zinc-500 hover:text-[#C0001E]"
            >
              ← {t('gallery.title')}
            </Link>

            {/* Header */}
            <div className="flex flex-col sm:flex-row gap-6 items-start border-b border-zinc-200 pb-8 mb-8">
              {vendor.photo_url ? (
                <div className="w-32 h-32 overflow-hidden bg-zinc-100 shrink-0">
                  <Image
                    src={vendor.photo_url}
                    alt={vendor.full_name}
                    width={128}
                    height={128}
                    className="w-full h-full object-cover"
                  />
                </div>
              ) : (
                <div className="w-32 h-32 bg-zinc-900 text-white font-bold flex items-center justify-center text-3xl shrink-0">
                  {initials(vendor.full_name)}
                </div>
              )}

              <div className="flex-1 min-w-0">
                <p className="text-xs font-bold tracking-[0.25em] uppercase mb-2" style={{ color: '#C0001E' }}>
                  Strikers Match
                </p>
                <h1
                  className="font-display font-black uppercase leading-none break-words"
                  style={{ fontSize: 'clamp(1.75rem,4vw,3rem)', letterSpacing: '-0.02em', color: '#0A0A0A' }}
                >
                  {vendor.full_name}
                </h1>
                <p className="mt-2 text-sm text-zinc-500">{vendor.city ?? t('gallery.professionalDetail.locationUnavailable')}</p>

                {/* Role badges */}
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {allRoles.map((r, i) => (
                    <span
                      key={r}
                      className={`inline-flex items-center text-xs font-bold uppercase tracking-widest px-2 py-1 ${
                        i === 0 ? 'bg-zinc-100 text-zinc-700' : 'bg-white border border-zinc-200 text-zinc-600'
                      }`}
                    >
                      {i === 0 ? '' : '+ '}
                      {t(`gallery.serviceRoles.${r}`, { defaultValue: r })}
                    </span>
                  ))}
                </div>

                {/* Availability pill */}
                <div className="mt-4">
                  {vendor.is_available ? (
                    <span className="inline-flex items-center gap-2 text-xs font-medium text-emerald-700 bg-emerald-50 px-2.5 py-1">
                      <span className="w-2 h-2 rounded-full bg-emerald-500" />
                      {t('gallery.professionalDetail.available')}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-2 text-xs font-medium text-zinc-500 bg-zinc-50 px-2.5 py-1">
                      <span className="w-2 h-2 rounded-full bg-zinc-300" />
                      {t('gallery.professionalDetail.unavailable')}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Bio */}
            {vendor.bio && (
              <section className="mb-8">
                <h2 className="text-xs font-bold tracking-widest uppercase mb-3" style={{ color: '#C0001E' }}>
                  {t('gallery.professionalDetail.about')}
                </h2>
                <p className="text-sm text-zinc-700 whitespace-pre-line leading-relaxed">{vendor.bio}</p>
              </section>
            )}

            {/* Contact — gated by login (admins always see) */}
            <section className="border-t border-zinc-200 pt-8">
              <h2 className="text-xs font-bold tracking-widest uppercase mb-4" style={{ color: '#C0001E' }}>
                {t('gallery.professionalDetail.contact')}
              </h2>

              {isLoggedIn ? (
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-y-3 gap-x-6 text-sm">
                  {contact?.email && <div>
                    <dt className="text-xs font-medium text-zinc-500 uppercase tracking-wide">{t('gallery.contact.email')}</dt>
                    <dd className="mt-1">
                      <a
                        href={`mailto:${contact.email}`}
                        className="text-zinc-900 hover:text-[#C0001E] break-all"
                      >
                        {contact.email}
                      </a>
                    </dd>
                  </div>}
                  {contact?.phone && (
                    <div>
                      <dt className="text-xs font-medium text-zinc-500 uppercase tracking-wide">{t('gallery.contact.phone')}</dt>
                      <dd className="mt-1">
                        <a
                          href={`tel:${contact.phone}`}
                          className="text-zinc-900 hover:text-[#C0001E]"
                        >
                          {contact.phone}
                        </a>
                      </dd>
                    </div>
                  )}
                  {(contact?.instagram ?? vendor.instagram) && (
                    <div>
                      <dt className="text-xs font-medium text-zinc-500 uppercase tracking-wide">Instagram</dt>
                      <dd className="mt-1">
                        <a
                          href={`https://instagram.com/${(contact?.instagram ?? vendor.instagram ?? '').replace(/^@/, '')}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-zinc-900 hover:text-[#C0001E]"
                        >
                          {(contact?.instagram ?? vendor.instagram ?? '').startsWith('@')
                            ? (contact?.instagram ?? vendor.instagram)
                            : `@${contact?.instagram ?? vendor.instagram}`}
                        </a>
                      </dd>
                    </div>
                  )}
                </dl>
              ) : (
                <Link
                  href="/login"
                  className="inline-flex items-center gap-2 text-xs font-medium text-zinc-500 bg-zinc-50 border border-dashed border-zinc-200 px-4 py-3 hover:bg-zinc-100 transition-colors"
                >
                  <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                    <path
                      fillRule="evenodd"
                      d="M5 9V7a5 5 0 0110 0v2a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5a2 2 0 012-2zm8-2v2H7V7a3 3 0 016 0z"
                      clipRule="evenodd"
                    />
                  </svg>
                  {t('gallery.professionalDetail.signInForContact')}
                </Link>
              )}

              {/* Primary CTA for logged-in non-admin viewers */}
              {isLoggedIn && viewerRole !== 'admin' && contact?.email && (
                <div className="mt-6">
                  <a
                    href={`mailto:${contact.email}`}
                    className="inline-block text-xs font-bold uppercase tracking-widest bg-[#0A0A0A] text-white px-6 py-3 hover:bg-[#C0001E] transition-colors"
                  >
                    {t('gallery.professionalDetail.contactAction')}
                  </a>
                </div>
              )}
            </section>

            {/* Prev / Next navigation */}
            {(neighbors.prev || neighbors.next) && (
              <nav className="mt-10 pt-6 border-t border-zinc-200 grid grid-cols-2 gap-3">
                {neighbors.prev ? (
                  <Link
                    href={professionalPublicPath(neighbors.prev)}
                    className="group flex flex-col items-start gap-1 p-4 border border-zinc-200 hover:border-[#C0001E] transition-colors"
                  >
                    <span className="text-xs font-bold uppercase tracking-widest text-zinc-400 group-hover:text-[#C0001E]">← {t('gallery.professionalDetail.previous')}</span>
                    <span className="text-sm font-semibold text-zinc-900 truncate w-full">{neighbors.prev.name}</span>
                  </Link>
                ) : <span />}
                {neighbors.next ? (
                  <Link
                    href={professionalPublicPath(neighbors.next)}
                    className="group flex flex-col items-end gap-1 p-4 border border-zinc-200 hover:border-[#C0001E] transition-colors text-right"
                  >
                    <span className="text-xs font-bold uppercase tracking-widest text-zinc-400 group-hover:text-[#C0001E]">{t('gallery.professionalDetail.next')} →</span>
                    <span className="text-sm font-semibold text-zinc-900 truncate w-full">{neighbors.next.name}</span>
                  </Link>
                ) : <span />}
              </nav>
            )}
          </>
        )}
      </main>

      <Footer />
    </div>
  );
}
