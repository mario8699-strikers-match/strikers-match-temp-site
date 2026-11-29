import { notFound } from 'next/navigation';
import { DirectoryBusinessDetail } from '@/components/DirectoryBusinessDetail';
import { getPublicBusinessListingSeo } from '@/lib/seoData';

export const revalidate = 300;

export default async function DirectoryBusinessPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const listing = await getPublicBusinessListingSeo(slug);
  if (!listing) notFound();
  return <DirectoryBusinessDetail listing={listing} />;
}
