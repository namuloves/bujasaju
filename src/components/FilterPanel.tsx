'use client';

import { useMemo } from 'react';
import { CheonGan, JiJi, GyeokGuk, Gender } from '@/lib/saju/types';
import { CHEON_GAN, JI_JI, STEM_TO_OHAENG, GABIA_60 } from '@/lib/saju/constants';
import { useLanguage } from '@/lib/i18n';
import { industryToKorean, nationalityToKorean } from '@/lib/data/people-labels';

export { COUNTRY_KO, industryToKorean, nationalityToKorean } from '@/lib/data/people-labels';

// Pinned to the top of the nationality dropdown in Korean mode (in this order).
const PINNED_NATIONALITIES = ['KR', 'US', 'JP', 'CN'];

export type SortOption = 'netWorth_desc' | 'netWorth_asc' | 'name_asc';

export interface Filters {
  ilgan: string;    // 일간 (day stem)
  ilju: string;     // 일주 (exact 60갑자, e.g. 갑술)
  wolji: string;    // 월지 (month branch)
  gyeokguk: string; // 격국
  search: string;   // name search
  nationality: string;
  industry: string;
  industryExclude: string; // industry to exclude (e.g. 'Entertainment'); '' = no exclusion
  gender: string;   // 'M', 'F', or ''
  wealthOrigin: string; // 'inherited', 'self-made', or ''
  missingOhaeng: string; // 오행 결핍: '목' | '화' | '토' | '금' | '수' | '' — 0 occurrences across year/month/day pillars
  sort: SortOption;
}

interface FilterPanelProps {
  filters: Filters;
  onChange: (filters: Filters) => void;
  availableGyeokguks: string[];
  availableNationalities: string[];
  availableIndustries: string[];
  availableIljus: Array<{ stem: string; ohaeng: string; iljus: string[] }>;
  totalCount: number;
  filteredCount: number;
}

const GYEOKGUK_LIST: GyeokGuk[] = [
  '식신격', '상관격', '편재격', '정재격', '편관격',
  '정관격', '편인격', '정인격', '건록격', '양인격',
];

const OHAENG_EMOJI: Record<string, string> = {
  '목': '🌳', '화': '🔥', '토': '🏔️', '금': '⚔️', '수': '💧',
};

// Per-stem emoji overrides. Falls back to OHAENG_EMOJI when not set.
const STEM_EMOJI: Record<string, string> = {
  '을': '🌷',
  '병': '🌅',
  '기': '🖼️',
  '신': '💎',
  '임': '🌊',
};

export default function FilterPanel({
  filters,
  onChange,
  availableNationalities,
  availableIndustries,
  availableIljus,
  totalCount,
  filteredCount,
}: FilterPanelProps) {
  const { t, lang } = useLanguage();

  // In Korean mode: pin KR / US / JP / CN at top, then sort the rest by Korean
  // display name in 가나다 order (locale-aware). In English mode: keep the
  // upstream order (alphabetical by ISO code).
  const sortedNationalities = useMemo(() => {
    if (lang !== 'ko') return availableNationalities;
    const present = new Set(availableNationalities);
    const pinned = PINNED_NATIONALITIES.filter((c) => present.has(c));
    const rest = availableNationalities
      .filter((c) => !PINNED_NATIONALITIES.includes(c))
      .sort((a, b) =>
        nationalityToKorean(a).localeCompare(nationalityToKorean(b), 'ko')
      );
    return [...pinned, ...rest];
  }, [availableNationalities, lang]);

  // Industries sorted by Korean name in 가나다 order when in Korean mode.
  const sortedIndustries = useMemo(() => {
    if (lang !== 'ko') return availableIndustries;
    return [...availableIndustries].sort((a, b) =>
      industryToKorean(a).localeCompare(industryToKorean(b), 'ko')
    );
  }, [availableIndustries, lang]);
  const update = (key: keyof Filters, value: string) => {
    const newFilters = { ...filters, [key]: value };
    // If setting ilju, clear ilgan (they're related)
    if (key === 'ilju' && value) {
      newFilters.ilgan = '';
    }
    // If setting ilgan, clear ilju
    if (key === 'ilgan' && value) {
      newFilters.ilju = '';
    }
    onChange(newFilters);
  };

  const clearAll = () => {
    onChange({ ilgan: '', ilju: '', wolji: '', gyeokguk: '', search: '', nationality: '', industry: '', industryExclude: '', gender: '', wealthOrigin: '', missingOhaeng: '', sort: 'netWorth_desc' });
  };

  // "Has filters" = anything narrowing the set is active. Sort always has
  // a value (default 'netWorth_desc') so it doesn't count as a filter.
  const hasFilters =
    !!filters.ilgan ||
    !!filters.ilju ||
    !!filters.wolji ||
    !!filters.gyeokguk ||
    !!filters.search ||
    !!filters.nationality ||
    !!filters.industry ||
    !!filters.gender ||
    !!filters.missingOhaeng;

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4 space-y-4">
      {/* Top row: filtered count + clear button (also exists at the bottom
          of the panel; putting it here makes it reachable without scrolling
          past 8 filter sections). */}
      <div className="flex items-center justify-between">
        <span className="text-xs text-gray-500">
          <strong className="text-gray-900">{filteredCount.toLocaleString()}</strong>{' '}
          {t.resultsOf(totalCount)}
        </span>
        {hasFilters && (
          <button
            onClick={clearAll}
            className="text-xs font-medium text-indigo-600 hover:text-indigo-800"
          >
            {t.clearFilters}
          </button>
        )}
      </div>

      {/* Search */}
      <div>
        <input
          type="text"
          placeholder={t.searchPlaceholder}
          value={filters.search}
          onChange={(e) => update('search', e.target.value)}
          className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
        />
      </div>

      {/* Gender Filter */}
      <div>
        <label className="block text-xs font-medium text-gray-500 mb-1.5">{t.gender}</label>
        <div className="flex gap-1">
          {[
            { value: '', label: t.all },
            { value: 'M', label: t.male },
            { value: 'F', label: t.female },
          ].map((opt) => (
            <button
              key={opt.value}
              onClick={() => update('gender', filters.gender === opt.value ? '' : opt.value)}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-all ${
                filters.gender === opt.value
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-gray-50 text-gray-600 hover:bg-gray-100'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* 일주 (Exact 60갑자) Filter */}
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label className="text-xs font-medium text-gray-500">{t.dayPillar}</label>
          {filters.ilju && <button onClick={() => update('ilju', '')} className="text-[10px] text-gray-400 hover:text-indigo-600 transition-colors">✕</button>}
        </div>
        <select
          value={filters.ilju}
          onChange={(e) => update('ilju', e.target.value)}
          className="w-full px-2 py-1.5 border border-gray-200 rounded-lg text-sm text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
        >
          <option value="">{t.allDayPillars}</option>
          {availableIljus.map((group) => (
            <optgroup key={group.stem} label={`${group.stem} (${group.ohaeng})`}>
              {group.iljus.map((ilju) => (
                <option key={ilju} value={ilju}>{ilju}</option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>

      {/* 일간 (Day Stem) Filter */}
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label className="text-xs font-medium text-gray-500">{t.dayMaster}</label>
          {filters.ilgan && <button onClick={() => update('ilgan', '')} className="text-[10px] text-gray-400 hover:text-indigo-600 transition-colors">✕</button>}
        </div>
        <div className="flex flex-wrap gap-1">
          {CHEON_GAN.map((stem) => {
            const ohaeng = STEM_TO_OHAENG[stem];
            const isActive = filters.ilgan === stem;
            return (
              <button
                key={stem}
                onClick={() => update('ilgan', isActive ? '' : stem)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-all ${
                  isActive
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-gray-50 text-gray-600 hover:bg-gray-100'
                }`}
              >
                {STEM_EMOJI[stem] || OHAENG_EMOJI[ohaeng]} {stem}
              </button>
            );
          })}
        </div>
      </div>

      {/* 월지 (Month Branch) Filter */}
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label className="text-xs font-medium text-gray-500">{t.monthBranch}</label>
          {filters.wolji && <button onClick={() => update('wolji', '')} className="text-[10px] text-gray-400 hover:text-indigo-600 transition-colors">✕</button>}
        </div>
        <div className="flex flex-wrap gap-1">
          {JI_JI.map((branch) => {
            const isActive = filters.wolji === branch;
            return (
              <button
                key={branch}
                onClick={() => update('wolji', isActive ? '' : branch)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-all ${
                  isActive
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-gray-50 text-gray-600 hover:bg-gray-100'
                }`}
              >
                {branch}
              </button>
            );
          })}
        </div>
      </div>

      {/* 오행 결핍 Filter — 연/월/일주에서 해당 오행이 0개인 사람 */}
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label className="text-xs font-medium text-gray-500">
            {lang === 'ko' ? '오행 결핍' : 'Missing Element'}
          </label>
          {filters.missingOhaeng && <button onClick={() => update('missingOhaeng', '')} className="text-[10px] text-gray-400 hover:text-indigo-600 transition-colors">✕</button>}
        </div>
        <div className="flex flex-wrap gap-1">
          {(['목', '화', '토', '금', '수'] as const).map((el) => {
            const isActive = filters.missingOhaeng === el;
            return (
              <button
                key={el}
                onClick={() => update('missingOhaeng', isActive ? '' : el)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-all ${
                  isActive
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-gray-50 text-gray-600 hover:bg-gray-100'
                }`}
              >
                {OHAENG_EMOJI[el]} {el} 없음
              </button>
            );
          })}
        </div>
      </div>

      {/* 격국 Filter */}
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label className="text-xs font-medium text-gray-500">{t.pattern}</label>
          {filters.gyeokguk && <button onClick={() => update('gyeokguk', '')} className="text-[10px] text-gray-400 hover:text-indigo-600 transition-colors">✕</button>}
        </div>
        <div className="flex flex-wrap gap-1">
          {GYEOKGUK_LIST.map((guk) => {
            const isActive = filters.gyeokguk === guk;
            return (
              <button
                key={guk}
                onClick={() => update('gyeokguk', isActive ? '' : guk)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-all ${
                  isActive
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-gray-50 text-gray-600 hover:bg-gray-100'
                }`}
              >
                {guk}
              </button>
            );
          })}
        </div>
      </div>

      {/* Nationality & Industry dropdowns */}
      <div className="flex gap-2">
        <div className="flex-1 relative">
          <select
            value={filters.nationality}
            onChange={(e) => update('nationality', e.target.value)}
            className="w-full px-2 py-1.5 border border-gray-200 rounded-lg text-xs text-gray-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="">{t.allNationalities}</option>
            {sortedNationalities.map((n) => (
              <option key={n} value={n}>
                {lang === 'ko' ? nationalityToKorean(n) : n}
              </option>
            ))}
          </select>
          {filters.nationality && (
            <button onClick={() => update('nationality', '')} className="absolute right-6 top-1/2 -translate-y-1/2 text-[10px] text-gray-400 hover:text-indigo-600">✕</button>
          )}
        </div>
        <div className="flex-1 relative">
          <select
            value={filters.industry}
            onChange={(e) => update('industry', e.target.value)}
            className="w-full px-2 py-1.5 border border-gray-200 rounded-lg text-xs text-gray-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="">{t.allIndustries}</option>
            {sortedIndustries.map((i) => (
              <option key={i} value={i}>
                {lang === 'ko' ? industryToKorean(i) : i}
              </option>
            ))}
          </select>
          {filters.industry && (
            <button onClick={() => update('industry', '')} className="absolute right-6 top-1/2 -translate-y-1/2 text-[10px] text-gray-400 hover:text-indigo-600">✕</button>
          )}
        </div>
      </div>

      {/* Sort */}
      <div>
        <label className="block text-xs font-medium text-gray-500 mb-1.5">{t.sort}</label>
        <select
          value={filters.sort}
          onChange={(e) => update('sort', e.target.value)}
          className="w-full px-2 py-1.5 border border-gray-200 rounded-lg text-xs text-gray-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
        >
          <option value="netWorth_desc">{t.sortNetWorthDesc}</option>
          <option value="netWorth_asc">{t.sortNetWorthAsc}</option>
          <option value="name_asc">{t.sortNameAsc}</option>
        </select>
      </div>

      {/* Results count & clear */}
      <div className="flex items-center justify-between pt-2 border-t border-gray-100">
        <span className="text-xs text-gray-600">
          <strong className="text-gray-900">{filteredCount}</strong> {t.resultsOf(totalCount)}
        </span>
        {hasFilters && (
          <button
            onClick={clearAll}
            className="text-xs text-indigo-600 hover:text-indigo-800 font-medium"
          >
            {t.clearFilters}
          </button>
        )}
      </div>

      {/* Data sources */}
      <div className="text-[10px] text-gray-500 leading-relaxed">
        {lang === 'ko'
          ? '출처: 포브스 실시간 억만장자 2026, 위키피디아, 위키데이터, 네이버, 나무위키, 비즈니스포스트, 국내외 언론 보도'
          : 'Sources: Forbes Real-Time Billionaires 2026, Wikipedia, Wikidata, Naver, Namuwiki, Business Post, Korean & international press'}
      </div>
    </div>
  );
}
