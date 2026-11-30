import { Suspense } from 'react';
import { FightersPageClient, type FighterDirectoryEntry } from '@/components/FightersPageClient';
import { StructuredData } from '@/components/StructuredData';
import { absoluteUrl } from '@/lib/seo';
import { getPublicWomenFightersForPage } from '@/lib/seoData';
import { fighterPublicPath, manualFighterPublicPath } from '@/lib/publicUrls';

export const revalidate = 300;

export default async function WomenFightersPage() {
  const { registered, manual } = await getPublicWomenFightersForPage();
  const initialEntries: FighterDirectoryEntry[] = [
    ...registered.map((fighter) => ({ kind: 'registered' as const, data: fighter })),
    ...manual.map((fighter) => ({ kind: 'manual' as const, data: fighter })),
  ].sort((a, b) => {
    const aRank = a.data.age != null && a.data.age < 18 ? 2 : a.data.experience_level === 'pro' ? 0 : 1;
    const bRank = b.data.age != null && b.data.age < 18 ? 2 : b.data.experience_level === 'pro' ? 0 : 1;
    if (aRank !== bRank) return aRank - bRank;
    return new Date(b.data.created_at).getTime() - new Date(a.data.created_at).getTime();
  });

  const itemList = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: "Women's combat sports fighters",
    itemListElement: initialEntries.map((entry, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: entry.kind === 'manual' ? entry.data.full_name : entry.data.profiles?.full_name,
      url: absoluteUrl(entry.kind === 'manual'
        ? manualFighterPublicPath(entry.data)
        : fighterPublicPath(entry.data)),
    })),
  };

  return (
    <>
      <StructuredData data={itemList} />
      <Suspense fallback={<div className="min-h-screen bg-zinc-950 px-6 py-20 text-center text-sm text-zinc-400">Loading fighters…</div>}>
        <FightersPageClient initialEntries={initialEntries} directoryVariant="women" />
      </Suspense>
    </>
  );
}
