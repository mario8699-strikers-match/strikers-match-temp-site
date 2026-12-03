'use client';

import Image from 'next/image';
import { useTranslation } from 'react-i18next';
import { MAX_FIGHTER_PROFILE_PHOTOS } from '@/lib/fighterPhotos';

interface FighterPhotoGalleryEditorProps {
  photos: string[];
  busy?: boolean;
  onAdd: (file: File) => void | Promise<void>;
  onSetPrimary: (photo: string) => void | Promise<void>;
  onRemove: (photo: string) => void | Promise<void>;
}

export function FighterPhotoGalleryEditor({
  photos,
  busy = false,
  onAdd,
  onSetPrimary,
  onRemove,
}: FighterPhotoGalleryEditorProps) {
  const { t } = useTranslation('fighters');
  const canAdd = photos.length < MAX_FIGHTER_PROFILE_PHOTOS;

  return (
    <section className="border border-zinc-200 bg-zinc-50 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-[#C0001E]">
            {t('fighters.photoGallery.title')}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-zinc-500">
            {t('fighters.photoGallery.help', { maximum: MAX_FIGHTER_PROFILE_PHOTOS })}
          </p>
        </div>
        <label className={`inline-flex min-h-11 items-center px-4 text-xs font-bold uppercase tracking-widest text-white ${
          canAdd && !busy ? 'cursor-pointer bg-zinc-950 hover:bg-zinc-700' : 'cursor-not-allowed bg-zinc-400'
        }`}>
          {busy ? t('fighters.photoGallery.uploading') : t('fighters.photoGallery.add')}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
            className="sr-only"
            disabled={!canAdd || busy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void onAdd(file);
              event.currentTarget.value = '';
            }}
          />
        </label>
      </div>

      {photos.length === 0 ? (
        <p className="mt-4 border border-dashed border-zinc-300 p-4 text-center text-xs text-zinc-500">
          {t('fighters.photoGallery.empty')}
        </p>
      ) : (
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {photos.map((photo, index) => (
            <div key={photo} className="border border-zinc-200 bg-white p-2">
              <div className="relative aspect-[4/5] overflow-hidden bg-zinc-950">
                <Image src={photo} alt={t('fighters.photoGallery.photoNumber', { number: index + 1 })} fill className="object-contain" />
              </div>
              <div className="mt-2 flex min-h-8 flex-wrap items-center gap-2">
                {index === 0 ? (
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                    {t('fighters.photoGallery.primary')}
                  </span>
                ) : (
                  <button type="button" disabled={busy} onClick={() => void onSetPrimary(photo)} className="text-[10px] font-bold uppercase tracking-wider text-zinc-700 hover:text-[#C0001E] disabled:opacity-50">
                    {t('fighters.photoGallery.makePrimary')}
                  </button>
                )}
                {photos.length > 1 && (
                  <button type="button" disabled={busy} onClick={() => void onRemove(photo)} className="ml-auto text-[10px] font-bold uppercase tracking-wider text-red-700 hover:underline disabled:opacity-50">
                    {t('fighters.photoGallery.remove')}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
