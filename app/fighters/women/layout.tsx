import { pageMetadata } from '@/lib/seo';

export const metadata = pageMetadata({
  title: "Women's boxing and combat sports fighters",
  description: 'Discover women fighters in boxing, MMA, Muay Thai, kickboxing, K-1, bare knuckle, and other combat sports worldwide.',
  path: '/fighters/women',
});

export default function WomenFightersLayout({ children }: { children: React.ReactNode }) {
  return children;
}
