import { DirectoryPageClient } from '@/components/DirectoryPageClient';
import { StructuredData } from '@/components/StructuredData';
import { absoluteUrl } from '@/lib/seo';
import { getPublicDirectoryForPage } from '@/lib/seoData';
import { directoryListingPublicPath, professionalPublicPath } from '@/lib/publicUrls';

export const revalidate = 300;

export default async function DirectoryPage() {
  const { listings, profiles } = await getPublicDirectoryForPage();
  const itemList = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Directorio internacional de deportes de combate',
    itemListElement: [
      ...profiles.map((profile) => ({ name: profile.full_name, path: professionalPublicPath(profile) })),
      ...listings.map((listing) => ({ name: listing.title, path: directoryListingPublicPath(listing) })),
    ].map((entry, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: entry.name,
      url: absoluteUrl(entry.path),
    })),
  };

  return (
    <>
      <StructuredData data={itemList} />
      <DirectoryPageClient initialListings={listings} initialProfiles={profiles} />
    </>
  );
}
