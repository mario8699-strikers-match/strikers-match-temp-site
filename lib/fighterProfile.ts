import { normalizeDisciplineList } from '@/lib/disciplines';

export const FIGHTER_BIO_MAX_LENGTH = 280;

export function getPrimaryDiscipline(
  disciplines: Array<string | null | undefined> | null | undefined,
  fallback?: string | null,
) {
  return normalizeDisciplineList(disciplines, fallback)[0] ?? null;
}

export function compactFighterBio(value?: string | null) {
  const bio = value?.trim();
  if (!bio) return null;
  return bio.length > FIGHTER_BIO_MAX_LENGTH
    ? `${bio.slice(0, FIGHTER_BIO_MAX_LENGTH - 1).trimEnd()}…`
    : bio;
}
