export const MAX_FIGHTER_PROFILE_PHOTOS = 6;

export function normalizeFighterPhotos(
  primaryPhoto?: string | null,
  galleryPhotos?: string[] | null,
) {
  const ordered = [primaryPhoto, ...(galleryPhotos ?? [])]
    .map((photo) => photo?.trim() ?? '')
    .filter(Boolean);

  return Array.from(new Set(ordered)).slice(0, MAX_FIGHTER_PROFILE_PHOTOS);
}
