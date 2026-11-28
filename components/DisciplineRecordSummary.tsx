'use client';

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RecordValue } from '@/components/CombatRecord';
import { disciplineI18nKey } from '@/lib/disciplines';
import { getDisciplineRecord, type CombatRecordValues } from '@/lib/disciplineRecords';
import type { FighterDisciplineRecord } from '@/types';

type DisciplineRecordSummaryProps = {
  disciplines: string[];
  records?: FighterDisciplineRecord[];
  fallback: CombatRecordValues;
  recordLabel: string;
  variant?: 'hero' | 'profile' | 'compact';
};

export function DisciplineRecordSummary({
  disciplines,
  records,
  fallback,
  recordLabel,
  variant = 'profile',
}: DisciplineRecordSummaryProps) {
  const { t } = useTranslation('fighters');
  const visibleDisciplines = disciplines.length > 0 ? disciplines : [''];
  const [selectedDiscipline, setSelectedDiscipline] = useState(visibleDisciplines[0]);
  const activeDiscipline = visibleDisciplines.includes(selectedDiscipline)
    ? selectedDiscipline
    : visibleDisciplines[0];

  if (variant === 'hero') {
    const activeIndex = visibleDisciplines.indexOf(activeDiscipline);
    const translationKey = disciplineI18nKey(activeDiscipline);
    const localizedDiscipline = translationKey
      ? t(`fighters.disciplines.${translationKey}`, { defaultValue: activeDiscipline })
      : activeDiscipline;
    const record = getDisciplineRecord(
      records,
      activeDiscipline,
      activeIndex === 0 ? fallback : undefined,
    );
    const heading = [localizedDiscipline, recordLabel].filter(Boolean).join(' · ');

    return (
      <div>
        {visibleDisciplines.length > 1 && (
          <label className="mb-6 block">
            <span className="mb-2 block text-[10px] font-bold uppercase tracking-[0.18em] text-zinc-400">
              {t('fighters.profile.recordSelector')}
            </span>
            <span className="relative block max-w-sm">
              <select
                value={activeDiscipline}
                onChange={(event) => setSelectedDiscipline(event.target.value)}
                className="min-h-12 w-full appearance-none border border-zinc-300 bg-white px-4 py-3 pr-11 text-sm font-bold uppercase tracking-[0.08em] text-zinc-950 outline-none transition-colors focus:border-[#C0001E] focus:ring-1 focus:ring-[#C0001E]"
              >
                {visibleDisciplines.map((discipline) => {
                  const optionKey = disciplineI18nKey(discipline);
                  const optionLabel = optionKey
                    ? t(`fighters.disciplines.${optionKey}`, { defaultValue: discipline })
                    : discipline;
                  return <option key={discipline || 'record'} value={discipline}>{optionLabel}</option>;
                })}
              </select>
              <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500">
                <path d="m5 7.5 5 5 5-5" />
              </svg>
            </span>
          </label>
        )}

        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-zinc-400">{heading}</p>
          <p className="mt-2 flex flex-wrap items-baseline gap-2 font-display text-5xl font-black tracking-[-0.04em] sm:text-6xl">
            <RecordValue part="wins" value={record.wins} />
            <span className="text-zinc-300">–</span>
            <RecordValue part="losses" value={record.losses} />
            <span className="text-zinc-300">–</span>
            <RecordValue part="draws" value={record.draws} />
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={variant === 'compact' ? 'space-y-1.5' : 'space-y-5'}>
      {visibleDisciplines.map((discipline, index) => {
        const translationKey = disciplineI18nKey(discipline);
        const localizedDiscipline = translationKey
          ? t(`fighters.disciplines.${translationKey}`, { defaultValue: discipline })
          : discipline;
        const record = getDisciplineRecord(records, discipline, index === 0 ? fallback : undefined);
        const heading = [localizedDiscipline, recordLabel].filter(Boolean).join(' · ');

        if (variant === 'compact') {
          return (
            <p key={discipline || 'record'} className="text-xs font-semibold text-zinc-600">
              <span className="mr-2 uppercase tracking-wide text-zinc-500">{heading}</span>
              <RecordValue part="wins" value={record.wins} />
              <span className="text-zinc-300">–</span>
              <RecordValue part="losses" value={record.losses} />
              <span className="text-zinc-300">–</span>
              <RecordValue part="draws" value={record.draws} />
            </p>
          );
        }

        return (
          <div key={discipline || 'record'}>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-zinc-400">{heading}</p>
            <p className="mt-2 flex flex-wrap items-baseline gap-2 font-display text-3xl font-black tracking-[-0.04em]">
              <RecordValue part="wins" value={record.wins} />
              <span className="text-zinc-300">–</span>
              <RecordValue part="losses" value={record.losses} />
              <span className="text-zinc-300">–</span>
              <RecordValue part="draws" value={record.draws} />
            </p>
          </div>
        );
      })}
    </div>
  );
}
