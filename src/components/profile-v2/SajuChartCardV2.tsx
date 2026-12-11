'use client';

import type { EnrichedPerson } from '@/lib/saju/types';
import SajuTableV2 from './SajuTableV2';

interface Props {
  person: EnrichedPerson;
  displayName: string;
  /** One-line summary from the reading, shown beside the chart on desktop. */
  oneLine?: string;
  lang: string;
  id?: string;
}

/** White chart card, one column: title and 일주 line, the one-line reading
 *  as the lead, then the full four-pillar table and its notes. */
export default function SajuChartCardV2({ person, displayName, oneLine, lang, id }: Props) {
  if (!person.saju) return null;
  const { saju } = person;
  const isKo = lang === 'ko';
  const notes = [
    !saju.saju.hour && (isKo ? '출생 시각이 공개되지 않아 시주는 제외' : 'Hour pillar omitted (birth time not public)'),
    isKo ? '12운성은 일간 기준' : '12 stages from the day stem',
    isKo ? '12신살은 연지 기준(연주는 일지 기준)' : '12 sinsal from the year branch (day branch for the year pillar)',
  ].filter(Boolean);

  return (
    <section id={id} className="scroll-mt-20 mt-6 rounded-2xl bg-white border border-gray-200 px-5 sm:px-8 py-6 sm:py-7">
      <h2 className="text-sm font-medium text-gray-900">
        {isKo ? `${displayName}의 사주` : `${displayName}'s Saju`}
      </h2>
      <p className="mt-0.5 text-[12px] text-gray-500">
        {saju.ilju}일주 · {saju.wolji}월지 · {saju.gyeokguk}
      </p>
      {oneLine && (
        <p className="mt-4 max-w-[40rem] text-base sm:text-lg text-gray-900 leading-relaxed">{oneLine}</p>
      )}
      <div className="mt-6">
        <SajuTableV2 pillars={saju.saju} />
      </div>
      <p className="mt-4 text-[11px] leading-relaxed text-gray-400">{notes.join(' · ')}</p>
    </section>
  );
}
