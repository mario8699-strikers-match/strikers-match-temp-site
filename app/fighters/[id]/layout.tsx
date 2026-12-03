import type { Metadata } from 'next';
import { StructuredData } from '@/components/StructuredData';
import { getCountryName } from '@/lib/countries';
import { getSocialMediaHref } from '@/lib/socialMedia';
import { absoluteUrl, joinLocationParts, pageMetadata, truncateDescription } from '@/lib/seo';
import { getPublicFighterSeo } from '@/lib/seoData';
import { fighterPublicPath } from '@/lib/publicUrls';

interface FighterLayoutProps {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}

function fighterDescription(fighter: NonNullable<Awaited<ReturnType<typeof getPublicFighterSeo>>>) {
  const name = fighter.profiles?.full_name || 'Peleador';
  const country = getCountryName(fighter.profiles?.country_code, 'es') || fighter.profiles?.country;
  const details = [
    fighter.experience_level === 'pro' ? 'profesional' : fighter.experience_level === 'amateur' ? 'amateur' : null,
    fighter.disciplines?.join(', '),
    fighter.exact_weight != null ? `${fighter.exact_weight} kg` : null,
    `${fighter.record_wins}–${fighter.record_losses}–${fighter.record_draws}`,
    joinLocationParts([fighter.profiles?.city, fighter.profiles?.state || fighter.state, country]),
  ].filter(Boolean).join(' · ');
  return truncateDescription(`${name}${details ? ` — ${details}` : ''}. Consulta su perfil deportivo en Strikers Match.`);
}

export async function generateMetadata({ params }: Omit<FighterLayoutProps, 'children'>): Promise<Metadata> {
  const { id } = await params;
  const fighter = await getPublicFighterSeo(id);
  const isPublic = fighter && !fighter.is_hidden && !fighter.profiles?.is_banned;
  if (!isPublic) {
    return pageMetadata({
      title: 'Perfil de peleador no disponible',
      description: 'Este perfil no está disponible públicamente.',
      path: `/fighters/${id}`,
      index: false,
    });
  }

  const location = fighter.profiles?.city ? ` — ${fighter.profiles.city}` : '';
  const publicPath = fighterPublicPath(fighter);
  return pageMetadata({
    title: `${fighter.profiles?.full_name || 'Peleador'}${location}`,
    description: fighterDescription(fighter),
    path: publicPath,
    image: fighter.photo_url,
    type: 'profile',
  });
}

export default async function FighterLayout({ children, params }: FighterLayoutProps) {
  const { id } = await params;
  const fighter = await getPublicFighterSeo(id);
  if (!fighter || fighter.is_hidden || fighter.profiles?.is_banned) return children;

  const name = fighter.profiles?.full_name || 'Peleador';
  const profileUrl = absoluteUrl(fighterPublicPath(fighter));
  const country = getCountryName(fighter.profiles?.country_code, 'es') || fighter.profiles?.country;
  const locationName = joinLocationParts([fighter.profiles?.city, fighter.profiles?.state || fighter.state, country]);
  const instagram = fighter.profiles?.instagram
    ? getSocialMediaHref('instagram', fighter.profiles.instagram)
    : null;
  const nationalityCode = fighter.nationalities?.[0];
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    '@id': `${profileUrl}#profile`,
    url: profileUrl,
    dateCreated: fighter.created_at,
    mainEntity: {
      '@type': 'Person',
      '@id': `${profileUrl}#person`,
      name,
      alternateName: fighter.nickname || undefined,
      description: fighterDescription(fighter),
      image: fighter.photo_url || undefined,
      sameAs: instagram ? [instagram] : undefined,
      nationality: nationalityCode
        ? { '@type': 'Country', name: getCountryName(nationalityCode, 'es'), identifier: nationalityCode }
        : undefined,
      homeLocation: locationName
        ? {
            '@type': 'Place',
            name: locationName,
            address: {
              '@type': 'PostalAddress',
              addressLocality: fighter.profiles?.city || undefined,
              addressRegion: fighter.profiles?.state || fighter.state || undefined,
              addressCountry: fighter.profiles?.country_code || fighter.profiles?.country || undefined,
            },
          }
        : undefined,
      affiliation: fighter.gym_name ? { '@type': 'SportsOrganization', name: fighter.gym_name } : undefined,
      knowsAbout: fighter.disciplines?.length ? fighter.disciplines : undefined,
    },
    isPartOf: { '@id': 'https://strikersmatch.com/#website' },
  };
  const breadcrumbs = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Inicio', item: absoluteUrl('/') },
      { '@type': 'ListItem', position: 2, name: 'Peleadores', item: absoluteUrl('/fighters') },
      { '@type': 'ListItem', position: 3, name, item: profileUrl },
    ],
  };

  return (
    <>
      <StructuredData data={[schema, breadcrumbs]} />
      {children}
    </>
  );
}
