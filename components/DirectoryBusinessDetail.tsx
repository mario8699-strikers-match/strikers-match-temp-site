'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { getCountryName } from '@/lib/countries';
import { getSocialMediaHref } from '@/lib/socialMedia';
import { authService } from '@/services/authService';
import { directoryService } from '@/services/directoryService';
import type { PublicBusinessListingSeo } from '@/lib/seoData';
import type { DirectoryEngagementEventType } from '@/types';

interface DirectoryBusinessDetailProps {
  listing: PublicBusinessListingSeo;
}

export function DirectoryBusinessDetail({ listing }: DirectoryBusinessDetailProps) {
  const { t, i18n } = useTranslation('gallery');
  const hasUploadedGallery = listing.media.length > 0;
  const instagramHref = listing.instagram ? getSocialMediaHref('instagram', listing.instagram) : null;
  const images = useMemo(() => {
    if (listing.media.length > 0) return listing.media;
    if (!listing.image_url) return [];
    return [{
      id: 'legacy-cover',
      listing_id: listing.id,
      image_url: listing.image_url,
      storage_path: listing.image_storage_path ?? '',
      alt_text: listing.title,
      is_cover: true,
      sort_order: 0,
      created_at: listing.created_at,
      updated_at: listing.updated_at,
    }];
  }, [listing]);
  const [selectedImage, setSelectedImage] = useState(
    images.find((image) => image.is_cover)?.image_url ?? images[0]?.image_url ?? null,
  );
  const [copied, setCopied] = useState(false);
  const [canEdit, setCanEdit] = useState(false);

  useEffect(() => {
    void directoryService.trackEngagement(listing.id, 'profile_view');
    void authService.getSession().then(({ data }) => {
      const viewer = data?.profile;
      setCanEdit(viewer?.id === listing.owner_profile_id || viewer?.role === 'admin');
    });
  }, [listing.id, listing.owner_profile_id]);

  const track = (eventType: DirectoryEngagementEventType) => {
    void directoryService.trackEngagement(listing.id, eventType);
  };

  const share = async () => {
    const url = window.location.href;
    track('share_click');
    if (navigator.share) {
      try {
        await navigator.share({ title: listing.title, text: listing.description ?? undefined, url });
        return;
      } catch {
        // A cancelled native share can safely fall back to copying the link.
      }
    }
    await navigator.clipboard.writeText(url);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const country = getCountryName(listing.country_code, i18n.resolvedLanguage);
  const location = [listing.address_line1, listing.city, listing.state, listing.postal_code, country]
    .filter(Boolean)
    .join(', ');
  const hours = Object.entries(listing.opening_hours ?? {}).filter(([, value]) => value);

  return (
    <div className="min-h-screen bg-white font-sans text-zinc-950">
      <Navbar activePage="gallery" />
      <main className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <Link href="/directorio" className="text-xs font-bold uppercase tracking-widest text-zinc-500 hover:text-[#C0001E]">
            ← {t('gallery.businessDetail.back')}
          </Link>
          <div className="flex flex-wrap gap-2">
            {canEdit && (
              <Link
                href={`/directorio?edit=${encodeURIComponent(listing.id)}`}
                className="bg-zinc-950 px-4 py-2 text-xs font-bold uppercase tracking-widest text-white hover:bg-[#C0001E]"
              >
                {t('gallery.myListings.edit')}
              </Link>
            )}
            <button type="button" onClick={share} className="border border-zinc-300 px-4 py-2 text-xs font-bold uppercase tracking-widest hover:border-zinc-900">
              {copied ? t('gallery.businessDetail.copied') : t('gallery.businessDetail.share')}
            </button>
          </div>
        </div>

        <article className="overflow-hidden border border-zinc-200 bg-white">
          <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr]">
            <section className={hasUploadedGallery ? 'bg-zinc-950' : 'bg-zinc-100'}>
              {selectedImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={selectedImage}
                  alt={listing.title}
                  className={`h-[340px] w-full sm:h-[500px] ${hasUploadedGallery ? 'object-cover' : 'object-contain p-8 sm:p-12'}`}
                />
              ) : (
                <div className="flex h-[340px] items-center justify-center px-8 text-center sm:h-[500px]">
                  <span className="text-xs font-bold uppercase tracking-[0.3em] text-zinc-500">{t(`gallery.categories.${listing.category}`)}</span>
                </div>
              )}
              {images.length > 1 && (
                <div className="grid grid-cols-5 gap-2 p-3">
                  {images.map((image) => (
                    <button key={image.id} type="button" onClick={() => setSelectedImage(image.image_url)} className={`overflow-hidden border ${selectedImage === image.image_url ? 'border-[#C0001E]' : 'border-zinc-700'}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={image.image_url} alt={image.alt_text ?? listing.title} className="h-16 w-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className="flex flex-col p-6 sm:p-9">
              <p className="text-xs font-bold uppercase tracking-[0.24em] text-[#C0001E]">{t(`gallery.categories.${listing.category}`)}</p>
              <h1 className="mt-3 font-display text-4xl font-black uppercase leading-none sm:text-5xl">{listing.title}</h1>
              {location && <p className="mt-4 text-sm leading-relaxed text-zinc-500">{location}</p>}
              {listing.description && <p className="mt-6 whitespace-pre-line text-sm leading-relaxed text-zinc-700">{listing.description}</p>}

              {(listing.services ?? []).length > 0 && (
                <div className="mt-7 border-t border-zinc-200 pt-6">
                  <h2 className="text-xs font-bold uppercase tracking-widest text-zinc-500">{t('gallery.businessDetail.services')}</h2>
                  <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                    {(listing.services ?? []).map((service) => (
                      <li key={service} className="border border-zinc-200 px-3 py-2 text-sm font-medium">{service}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="mt-auto flex flex-wrap gap-2 pt-8">
                {listing.google_maps_url && <TrackedLink href={listing.google_maps_url} label={t('gallery.businessDetail.directions')} onClick={() => track('maps_click')} primary />}
                {listing.booking_url && <TrackedLink href={listing.booking_url} label={t('gallery.businessDetail.booking')} onClick={() => track('booking_click')} primary />}
                {listing.website_url && <TrackedLink href={listing.website_url} label={t('gallery.contact.website')} onClick={() => track('website_click')} />}
                {instagramHref && <TrackedLink href={instagramHref} label={t('gallery.contact.instagram')} onClick={() => track('instagram_click')} />}
              </div>
            </section>
          </div>

          <div className="grid gap-8 border-t border-zinc-200 p-6 sm:p-9 lg:grid-cols-3">
            {(location || listing.service_area) && (
              <section>
                <h2 className="text-xs font-bold uppercase tracking-widest text-[#C0001E]">{t('gallery.businessDetail.location')}</h2>
                {location && <p className="mt-3 text-sm leading-relaxed text-zinc-700">{location}</p>}
                {listing.service_area && <p className="mt-2 text-sm text-zinc-500">{t('gallery.businessDetail.serviceArea')}: {listing.service_area}</p>}
              </section>
            )}
            {hours.length > 0 && (
              <section>
                <h2 className="text-xs font-bold uppercase tracking-widest text-[#C0001E]">{t('gallery.businessDetail.hours')}</h2>
                <dl className="mt-3 space-y-1 text-sm">
                  {hours.map(([day, value]) => <div key={day} className="flex justify-between gap-4"><dt className="font-medium">{day}</dt><dd className="text-zinc-500">{value}</dd></div>)}
                </dl>
              </section>
            )}
            {(listing.phone || listing.email) && (
              <section>
                <h2 className="text-xs font-bold uppercase tracking-widest text-[#C0001E]">{t('gallery.professionalDetail.contact')}</h2>
                <div className="mt-3 flex flex-col items-start gap-2 text-sm">
                  {listing.phone && <a href={`tel:${listing.phone}`} onClick={() => track('phone_click')} className="hover:text-[#C0001E]">{listing.phone}</a>}
                  {listing.email && <a href={`mailto:${listing.email}`} onClick={() => track('email_click')} className="break-all hover:text-[#C0001E]">{listing.email}</a>}
                </div>
              </section>
            )}
          </div>
        </article>
      </main>
      <Footer />
    </div>
  );
}

function TrackedLink({ href, label, onClick, primary = false }: { href: string; label: string; onClick: () => void; primary?: boolean }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" onClick={onClick} className={`px-4 py-3 text-xs font-bold uppercase tracking-widest ${primary ? 'bg-zinc-950 text-white hover:bg-[#C0001E]' : 'border border-zinc-300 text-zinc-700 hover:border-zinc-900'}`}>
      {label}
    </a>
  );
}
