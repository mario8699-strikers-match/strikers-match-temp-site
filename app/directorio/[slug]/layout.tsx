import type { Metadata } from 'next';
import { StructuredData } from '@/components/StructuredData';
import { getCountryName } from '@/lib/countries';
import { absoluteUrl, pageMetadata, truncateDescription } from '@/lib/seo';
import { getSocialMediaHref } from '@/lib/socialMedia';
import { getPublicBusinessListingSeo } from '@/lib/seoData';

const SCHEMA_TYPES: Record<string, string> = {
  gyms_academies: 'SportsActivityLocation',
  recovery_wellness: 'HealthAndBeautyBusiness',
  event_services: 'ProfessionalService',
  gear_apparel: 'SportingGoodsStore',
  nutrition_supplements: 'Store',
  local_business: 'LocalBusiness',
  other: 'ProfessionalService',
};

function listingDescription(listing: NonNullable<Awaited<ReturnType<typeof getPublicBusinessListingSeo>>>) {
  const location = [listing.city, listing.state, getCountryName(listing.country_code, 'en')].filter(Boolean).join(', ');
  return truncateDescription(listing.description || `${listing.title}${location ? ` in ${location}` : ''}. Combat sports business on Strikers Match.`);
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const listing = await getPublicBusinessListingSeo(slug);
  if (!listing) {
    return pageMetadata({
      title: 'Business profile unavailable',
      description: 'This directory business page is not publicly available.',
      path: `/directorio/${slug}`,
      index: false,
    });
  }

  return pageMetadata({
    title: listing.title,
    description: listingDescription(listing),
    path: `/directorio/${listing.slug}`,
    image: listing.image_url,
  });
}

export default async function DirectoryBusinessLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const listing = await getPublicBusinessListingSeo(slug);
  if (!listing) return children;

  const url = absoluteUrl(`/directorio/${listing.slug}`);
  const country = getCountryName(listing.country_code, 'en');
  const images = listing.media.map((media) => media.image_url);
  if (images.length === 0 && listing.image_url) images.push(listing.image_url);
  const sameAs = [
    listing.website_url,
    listing.instagram ? getSocialMediaHref('instagram', listing.instagram) : null,
  ].filter(Boolean);

  const entity = {
    '@type': SCHEMA_TYPES[listing.category] ?? 'LocalBusiness',
    '@id': `${url}#business`,
    name: listing.title,
    url,
    description: listingDescription(listing),
    image: images.length > 0 ? images : undefined,
    telephone: listing.phone || undefined,
    email: listing.email || undefined,
    sameAs: sameAs.length > 0 ? sameAs : undefined,
    hasMap: listing.google_maps_url || undefined,
    address: listing.address_line1 || listing.city || listing.state || country
      ? {
          '@type': 'PostalAddress',
          streetAddress: listing.address_line1 || undefined,
          addressLocality: listing.city || undefined,
          addressRegion: listing.state || undefined,
          postalCode: listing.postal_code || undefined,
          addressCountry: listing.country_code || country || undefined,
        }
      : undefined,
    geo: listing.latitude != null && listing.longitude != null
      ? { '@type': 'GeoCoordinates', latitude: listing.latitude, longitude: listing.longitude }
      : undefined,
    areaServed: listing.service_area || undefined,
    openingHours: Object.entries(listing.opening_hours ?? {}).map(([day, hours]) => `${day} ${hours}`),
    hasOfferCatalog: (listing.services ?? []).length > 0
      ? {
          '@type': 'OfferCatalog',
          name: 'Services',
          itemListElement: (listing.services ?? []).map((service) => ({
            '@type': 'Offer',
            itemOffered: { '@type': 'Service', name: service },
          })),
        }
      : undefined,
  };
  const profilePage = {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    '@id': `${url}#profile`,
    url,
    dateModified: listing.updated_at,
    mainEntity: entity,
  };
  const breadcrumbs = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: absoluteUrl('/') },
      { '@type': 'ListItem', position: 2, name: 'Directory', item: absoluteUrl('/directorio') },
      { '@type': 'ListItem', position: 3, name: listing.title, item: url },
    ],
  };

  return <><StructuredData data={[profilePage, breadcrumbs]} />{children}</>;
}
