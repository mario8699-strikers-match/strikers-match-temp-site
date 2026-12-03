'use client';

import Image from 'next/image';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

interface FighterPhotoCarouselProps {
  photos: string[];
  fullName: string;
}

export function FighterPhotoCarousel({ photos, fullName }: FighterPhotoCarouselProps) {
  const { t } = useTranslation('fighters');
  const [activeIndex, setActiveIndex] = useState(0);

  const safeActiveIndex = Math.min(activeIndex, Math.max(photos.length - 1, 0));
  const activePhoto = photos[safeActiveIndex] ?? photos[0];
  const hasMultiplePhotos = photos.length > 1;
  const previous = () => setActiveIndex((index) => (index - 1 + photos.length) % photos.length);
  const next = () => setActiveIndex((index) => (index + 1) % photos.length);

  return (
    <div
      className="relative h-full w-full"
      onKeyDown={(event) => {
        if (!hasMultiplePhotos) return;
        if (event.key === 'ArrowLeft') previous();
        if (event.key === 'ArrowRight') next();
      }}
      tabIndex={hasMultiplePhotos ? 0 : -1}
      aria-roledescription={hasMultiplePhotos ? 'carousel' : undefined}
      aria-label={t('fighters.profile.photoGallery', { name: fullName })}
    >
      <Image
        src={activePhoto}
        alt={t('fighters.profile.photoAlt', { name: fullName })}
        fill
        priority
        sizes="(max-width: 767px) 100vw, 42vw"
        className="object-contain object-center"
      />

      {hasMultiplePhotos && (
        <>
          <button
            type="button"
            onClick={previous}
            aria-label={t('fighters.profile.previousPhoto')}
            className="absolute left-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center border border-white/30 bg-black/65 text-2xl text-white transition-colors hover:bg-black/85 focus:outline-none focus:ring-2 focus:ring-white"
          >
            ‹
          </button>
          <button
            type="button"
            onClick={next}
            aria-label={t('fighters.profile.nextPhoto')}
            className="absolute right-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center border border-white/30 bg-black/65 text-2xl text-white transition-colors hover:bg-black/85 focus:outline-none focus:ring-2 focus:ring-white"
          >
            ›
          </button>
          <div className="absolute inset-x-0 bottom-3 flex items-center justify-center gap-2 px-4">
            {photos.map((photo, index) => (
              <button
                key={photo}
                type="button"
                onClick={() => setActiveIndex(index)}
                aria-label={t('fighters.profile.selectPhoto', { number: index + 1 })}
                aria-current={index === safeActiveIndex ? 'true' : undefined}
                className={`h-2.5 w-2.5 rounded-full border border-white shadow-sm transition-colors ${
                  index === safeActiveIndex ? 'bg-[#C0001E]' : 'bg-white/70 hover:bg-white'
                }`}
              />
            ))}
          </div>
          <span className="absolute right-3 top-3 bg-black/70 px-2 py-1 text-[11px] font-bold tracking-wider text-white">
            {safeActiveIndex + 1}/{photos.length}
          </span>
        </>
      )}
    </div>
  );
}
