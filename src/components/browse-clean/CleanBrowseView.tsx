'use client';

import { useEffect, useMemo, useRef, useState, useDeferredValue, type ReactNode } from 'react';
import { useEnrichedPeople, getUniqueNationalities, getUniqueIndustries, getIljusGroupedByStem } from '@/lib/data/enriched';
import CURATED_SECTIONS, { isMissingOhaeng } from '@/components/browse/curatedSections';
import type { OHaeng } from '@/lib/saju/types';
import type { Filters } from '@/components/FilterPanel';
import { nationalityToKorean, industryToKorean } from '@/components/FilterPanel';
import { useLanguage } from '@/lib/i18n';
import CleanSection from './CleanSection';
import CleanMiniCard, { CARD_GRID_CLASS } from './CleanMiniCard';
import CleanInlineFilters from './CleanInlineFilters';
import { matchesSearch } from "./searchAliases";

interface Props {
  /**
   * Render-prop for the nav header. Called with the current search value
   * and a setter — lets the host page mount a nav that owns the layout
   * (tabs, branding) while this view contributes the search state.
   */
  nav?: (search: string, onSearchChange: (v: string) => void, peopleCount: number) => ReactNode;
}

const CARDS_PER_SECTION = 6;
const FLAT_PAGE_SIZE = 60;


const defaultFilters: Filters = {
  ilgan: '',
  ilju: '',
  wolji: '',
  gyeokguk: '',
  search: '',
  nationality: '',
  industry: '',
  industryExclude: '',
  gender: '',
  wealthOrigin: '',
  missingOhaeng: '',
  sort: 'netWorth_desc',
};

const ACTIVE_FILTER_KEYS: (keyof Filters)[] = [
  'ilgan', 'ilju', 'wolji', 'gyeokguk',
  'nationality', 'industry', 'industryExclude',
  'gender', 'wealthOrigin', 'missingOhaeng',
];

/** Filter keys kept in the URL, plus the search text. */
const URL_FILTER_KEYS: (keyof Filters)[] = [...ACTIVE_FILTER_KEYS, 'search'];

function countActiveFilters(f: Filters): number {
  return ACTIVE_FILTER_KEYS.filter((k) => f[k]).length;
}

function hasAnyFilter(f: Filters): boolean {
  return countActiveFilters(f) > 0 || !!f.search;
}

/**
 * Active 필터를 한국어 어순에 맞춰 자연스러운 문장으로 변환.
 *   - 결핍=목 + 자수성가 + 한국 → "목이 부족한 자수성가 한국 부자"
 *   - 일간=갑 + 여성 → "갑 일간 여성 부자"
 *   - 산업=기술 + 여성 → "기술 분야 여성 부자"
 *
 * 어순: [사주특징] + [생애특징] + [성별] + [국적] + [분야] + "부자"
 */
function humanFilterTitle(f: Filters, isKo: boolean): string {
  if (!isKo) {
    // 영어는 단순 콤마 연결.
    const parts: string[] = [];
    if (f.missingOhaeng) parts.push(`missing ${f.missingOhaeng}`);
    if (f.ilgan) parts.push(`${f.ilgan} stem`);
    if (f.wolji) parts.push(`${f.wolji} branch`);
    if (f.ilju) parts.push(f.ilju);
    if (f.gyeokguk) parts.push(f.gyeokguk);
    if (f.wealthOrigin === 'self-made') parts.push('self-made');
    if (f.wealthOrigin === 'inherited') parts.push('inherited');
    if (f.gender === 'F') parts.push('women');
    if (f.gender === 'M') parts.push('men');
    if (f.nationality) parts.push(f.nationality);
    if (f.industry) parts.push(f.industry);
    return parts.length ? `${parts.join(', ')} billionaires` : 'Filtered results';
  }

  // 한국어 어순: 사주 → 생애 → 성별 → 국적 → 분야 → "부자"
  const sajuParts: string[] = [];
  if (f.missingOhaeng) {
    sajuParts.push(`${f.missingOhaeng} 기운이 없는`);
  }
  if (f.ilju) sajuParts.push(`${f.ilju}일주`);
  if (f.ilgan && !f.ilju) sajuParts.push(`${f.ilgan} 일간`);
  if (f.wolji) sajuParts.push(`${f.wolji}월에 태어난`);
  if (f.gyeokguk) sajuParts.push(f.gyeokguk);

  const lifeParts: string[] = [];
  if (f.wealthOrigin === 'self-made') lifeParts.push('자수성가');
  if (f.wealthOrigin === 'inherited') lifeParts.push('상속');

  const genderParts: string[] = [];
  if (f.gender === 'F') genderParts.push('여성');
  if (f.gender === 'M') genderParts.push('남성');

  const placeParts: string[] = [];
  if (f.nationality) placeParts.push(nationalityToKorean(f.nationality));

  const fieldParts: string[] = [];
  if (f.industry) fieldParts.push(`${industryToKorean(f.industry)} 분야`);

  const all = [
    ...sajuParts,
    ...lifeParts,
    ...genderParts,
    ...placeParts,
    ...fieldParts,
  ];

  return all.length ? `${all.join(' ')} 부자` : '필터 결과';
}

export default function CleanBrowseView({ nav }: Props = {}) {
  const { people, loading } = useEnrichedPeople();
  const { lang } = useLanguage();
  const isKo = lang === 'ko';

  const [filters, setFilters] = useState<Filters>(defaultFilters);

  // Deep links from profile pages ("같은 경신 일주 부자 → 더 보기") arrive as
  // /?tab=browse&ilju=경신. Read the filter keys and the search once on mount.
  // Cards open the full profile page, so the search and filters are written
  // back to the URL (below): the back button then returns to the same results.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const next: Partial<Filters> = {};
    for (const key of URL_FILTER_KEYS) {
      const v = params.get(key);
      if (v) (next as Record<string, string>)[key] = v;
    }
    // Post-mount read of window is the only way to keep the SSR markup and
    // the first client render identical (same pattern as CompareWithUser).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (Object.keys(next).length > 0) setFilters((f) => ({ ...f, ...next }));
  }, []);
  // Mirror the search and filters into the URL with replaceState, so no extra
  // history entries are added. Skips the first run, which would only drop the
  // deep-link params before the mount read above has applied them.
  const urlWriteReady = useRef(false);
  useEffect(() => {
    if (!urlWriteReady.current) {
      urlWriteReady.current = true;
      return;
    }
    const timer = window.setTimeout(() => {
      const url = new URL(window.location.href);
      for (const key of URL_FILTER_KEYS) {
        const v = filters[key];
        if (v) url.searchParams.set(key, v);
        else url.searchParams.delete(key);
      }
      if (url.href !== window.location.href) window.history.replaceState(null, '', url.href);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [filters]);
  const [visibleCount, setVisibleCount] = useState(FLAT_PAGE_SIZE);

  const deferredFilters = useDeferredValue(filters);

  const filtered = useMemo(() => {
    const f = deferredFilters;
    const list = people.filter((p) => {
      if (f.search) {
        const rawQ = f.search.trim();
        if (!matchesSearch(p, rawQ)) return false;
      }
      if (f.gender && p.gender !== f.gender) return false;
      if (f.ilju && p.saju.ilju !== f.ilju) return false;
      if (f.ilgan && p.saju.saju.day.stem !== f.ilgan) return false;
      if (f.wolji && p.saju.wolji !== f.wolji) return false;
      if (f.gyeokguk && p.saju.gyeokguk !== f.gyeokguk) return false;
      if (f.nationality && !p.nationality.includes(f.nationality)) return false;
      if (f.industry && p.industry !== f.industry) return false;
      if (f.industryExclude && (p.industry ?? '').includes(f.industryExclude)) return false;
      if (f.wealthOrigin && p.wealthOrigin !== f.wealthOrigin) return false;
      if (f.missingOhaeng && !isMissingOhaeng(p, f.missingOhaeng as OHaeng)) return false;
      return true;
    });

    const sorted = [...list];
    switch (f.sort) {
      case 'netWorth_asc': sorted.sort((a, b) => a.netWorth - b.netWorth); break;
      case 'name_asc': sorted.sort((a, b) => a.name.localeCompare(b.name)); break;
      default: sorted.sort((a, b) => b.netWorth - a.netWorth);
    }
    return sorted;
  }, [people, deferredFilters]);

  const sections = useMemo(() => {
    const byId = new Map(people.map((p) => [String(p.id), p]));
    return CURATED_SECTIONS.map((config) => {
      // Always compute the underlying filter match so the "더 보기 (총 N명)"
      // button can still surface the full pool, even for pinned sections.
      const matched = people.filter(config.filter);

      // Editorially-pinned section: render only the listed IDs, in order,
      // but keep `total` tied to the filter so the CTA still appears.
      if (config.pinnedIds && config.pinnedIds.length > 0) {
        const picked = config.pinnedIds
          .map((id) => byId.get(id))
          .filter((p): p is typeof people[number] => Boolean(p));
        return {
          config,
          people: picked,
          total: matched.length,
        };
      }
      // Otherwise sort by net worth and take top N.
      const sorted = [...matched].sort((a, b) => b.netWorth - a.netWorth);
      return {
        config,
        people: sorted.slice(0, CARDS_PER_SECTION),
        total: matched.length,
      };
    }).filter((s) => s.people.length > 0);
  }, [people]);

  const inFilteredMode = hasAnyFilter(filters);

  const updateFilters = (next: Filters) => {
    setFilters(next);
    setVisibleCount(FLAT_PAGE_SIZE);
  };

  return (
    <div>
      {nav?.(filters.search, (v) => updateFilters({ ...filters, search: v }), people.length)}

      <main className="max-w-6xl mx-auto px-6 pt-6 pb-24">
      <CleanInlineFilters
        filters={filters}
        onChange={updateFilters}
        availableNationalities={getUniqueNationalities(people)}
        availableIndustries={getUniqueIndustries(people)}
        availableIljus={getIljusGroupedByStem(people)}
        filteredCount={inFilteredMode ? filtered.length : people.length}
        totalCount={people.length}
      />

      {loading && people.length === 0 ? (
        <div className="text-center py-24 text-sm text-gray-400">
          {isKo ? '불러오는 중…' : 'Loading…'}
        </div>
      ) : inFilteredMode ? (
        <section className="mb-20">
          <header className="mb-6">
            <h2 className="text-[22px] sm:text-[26px] font-medium tracking-tight text-gray-900 leading-tight">
              {filters.search && countActiveFilters(filters) === 0
                ? (isKo ? `"${filters.search}" 검색 결과` : `Search: "${filters.search}"`)
                : humanFilterTitle(filters, isKo)}
            </h2>
            <p className="text-[14px] text-gray-500 mt-1.5">
              {filters.search && countActiveFilters(filters) > 0 ? `"${filters.search}" · ` : ''}
              {filtered.length}
              {isKo ? '명' : ' people'}
            </p>
          </header>

          {filtered.length === 0 ? (
            <p className="text-sm text-gray-400 py-12 text-center">
              {isKo ? '일치하는 결과가 없어요.' : 'No matches found.'}
            </p>
          ) : (
            <>
              <div className={CARD_GRID_CLASS}>
                {filtered.slice(0, visibleCount).map((person) => (
                  <CleanMiniCard key={person.id} person={person} />
                ))}
              </div>
              {visibleCount < filtered.length && (
                <div className="flex justify-center mt-10">
                  <button
                    type="button"
                    onClick={() => setVisibleCount((v) => v + FLAT_PAGE_SIZE)}
                    className="px-5 py-2.5 text-[13px] font-medium text-gray-700 bg-white border border-gray-200 rounded-full hover:border-gray-300 hover:bg-gray-50 transition-colors"
                  >
                    {isKo
                      ? `더 보기 (${filtered.length - visibleCount}명 남음)`
                      : `Show more (${filtered.length - visibleCount} left)`}
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      ) : (
        sections.map(({ config, people: sectionPeople, total }) => (
          <CleanSection
            key={config.id}
            config={config}
            people={sectionPeople}
            totalInSection={total}
            onShowMore={
              config.applyFilter && total > CARDS_PER_SECTION
                ? () =>
                    updateFilters({
                      ...defaultFilters,
                      ...config.applyFilter!,
                      search: '',
                    })
                : null
            }
          />
        ))
      )}
      </main>
    </div>
  );
}
