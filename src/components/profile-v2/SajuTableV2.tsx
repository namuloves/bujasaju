'use client';

import type { CheonGan, JiJi, Ju, OHaeng } from '@/lib/saju/types';
import { STEM_TO_OHAENG, BRANCH_TO_OHAENG, JIJANGGAN, getBongi } from '@/lib/saju/constants';
import { getSipSin } from '@/lib/saju/tenGods';
import { getStage } from '@/lib/saju/analyzer/twelveStages';
import { twelveSinsalOfPillars } from '@/lib/saju/twelveSinsal';
import { useOhaengGradient } from '@/components/match/SajuHero';

const STEM_HANJA: Record<CheonGan, string> = {
  갑: '甲', 을: '乙', 병: '丙', 정: '丁', 무: '戊',
  기: '己', 경: '庚', 신: '辛', 임: '壬', 계: '癸',
};
const BRANCH_HANJA: Record<JiJi, string> = {
  자: '子', 축: '丑', 인: '寅', 묘: '卯', 진: '辰', 사: '巳',
  오: '午', 미: '未', 신: '申', 유: '酉', 술: '戌', 해: '亥',
};

const YANG_STEMS = new Set<CheonGan>(['갑', '병', '무', '경', '임']);
// 쓰임(用) 기준 음양: 사·해는 양, 자·오는 음 (만세력 앱 표기와 같다).
const YANG_BRANCHES = new Set<JiJi>(['인', '진', '사', '신', '술', '해']);

type Col = { key: 'hour' | 'day' | 'month' | 'year'; label: string; ju: Ju | null };

interface Props {
  pillars: { hour: Ju | null; day: Ju; month: Ju; year: Ju };
}

/**
 * Full four-pillar table: 천간 · 십성 · 지지 · 십성 · 지장간 · 12운성 · 12신살.
 * 12운성 is read from the day stem; 12신살 from the year branch (the year
 * pillar itself from the day branch).
 */
export default function SajuTableV2({ pillars }: Props) {
  const gradient = useOhaengGradient();
  const ilgan = pillars.day.stem;
  const sinsal = twelveSinsalOfPillars(pillars);

  const cols: Col[] = [
    { key: 'hour', label: '時', ju: pillars.hour },
    { key: 'day', label: '日', ju: pillars.day },
    { key: 'month', label: '月', ju: pillars.month },
    { key: 'year', label: '年', ju: pillars.year },
  ];

  const grid = 'grid grid-cols-[3.25rem_repeat(4,minmax(0,1fr))] gap-x-1.5';
  const rowLabel = 'text-[11px] text-gray-500 flex items-center';
  const textCell = 'text-[12px] text-gray-700 text-center py-1.5';
  const empty = <span className="text-gray-300">–</span>;

  const charTile = (char: string, hanja: string, oh: OHaeng, yang: boolean) => (
    <div
      className="relative h-14 rounded-lg flex items-center justify-center gap-0.5 text-white shadow-sm"
      style={{ backgroundImage: gradient[oh] }}
    >
      <span className="text-[22px] leading-none font-medium">{char}</span>
      <span className="text-[15px] leading-none opacity-90">{hanja}</span>
      <span className="absolute right-1.5 bottom-1 text-[10px] leading-none opacity-90">
        {yang ? '+' : '-'}{oh}
      </span>
    </div>
  );
  const emptyTile = (
    <div className="h-14 rounded-lg border border-dashed border-gray-200 flex items-center justify-center text-gray-300">
      –
    </div>
  );

  return (
    <div className="w-full max-w-[22rem] mx-auto">
      {/* Column heads */}
      <div className={`${grid} mb-1.5`}>
        <span />
        {cols.map((c) => (
          <span key={c.key} className="text-[11px] text-gray-400 text-center">
            {c.label}
          </span>
        ))}
      </div>

      {/* 천간 */}
      <div className={grid}>
        <span className={rowLabel}>천간</span>
        {cols.map((c) =>
          c.ju ? (
            <div key={c.key}>
              {charTile(c.ju.stem, STEM_HANJA[c.ju.stem], STEM_TO_OHAENG[c.ju.stem], YANG_STEMS.has(c.ju.stem))}
            </div>
          ) : (
            <div key={c.key}>{emptyTile}</div>
          ),
        )}
      </div>

      {/* 천간 십성 */}
      <div className={grid}>
        <span className={rowLabel}>십성</span>
        {cols.map((c) => (
          <span
            key={c.key}
            className={`${textCell} ${c.key === 'day' ? 'text-indigo-500' : ''}`}
          >
            {!c.ju ? empty : c.key === 'day' ? '일간' : getSipSin(ilgan, c.ju.stem)}
          </span>
        ))}
      </div>

      {/* 지지 */}
      <div className={grid}>
        <span className={rowLabel}>지지</span>
        {cols.map((c) =>
          c.ju ? (
            <div key={c.key}>
              {charTile(c.ju.branch, BRANCH_HANJA[c.ju.branch], BRANCH_TO_OHAENG[c.ju.branch], YANG_BRANCHES.has(c.ju.branch))}
            </div>
          ) : (
            <div key={c.key}>{emptyTile}</div>
          ),
        )}
      </div>

      {/* 지지 십성 + 지장간 · 12운성 · 12신살 */}
      <div className="mt-0.5">
        {[
          {
            label: '십성',
            value: (ju: Ju) => getSipSin(ilgan, getBongi(ju.branch)),
          },
          { label: '지장간', value: (ju: Ju) => JIJANGGAN[ju.branch].join('') },
          { label: '12운성', value: (ju: Ju) => getStage(ilgan, ju.branch) },
        ].map((row, i) => (
          <div key={row.label} className={`${grid} ${i > 0 ? 'border-t border-gray-100' : ''}`}>
            <span className={rowLabel}>{row.label}</span>
            {cols.map((c) => (
              <span key={c.key} className={textCell}>
                {c.ju ? row.value(c.ju) : empty}
              </span>
            ))}
          </div>
        ))}
        <div className={`${grid} border-t border-gray-100`}>
          <span className={rowLabel}>12신살</span>
          {cols.map((c) => (
            <span key={c.key} className={textCell}>
              {sinsal[c.key] ?? empty}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
