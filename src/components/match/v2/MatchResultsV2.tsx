'use client';

/**
 * MatchResultsV2 — the result page from the "다시 한 시안" canvas
 * (https://claude.ai/artifact/ELPFa5n41429icXemfPgf5, DesktopV2 + MobileV2).
 *
 * Desktop: first row = 같은 일주 부자 (wide, left) + 나와 부자의 사주 차트 (right).
 * Mobile: one first card with the person, the side-by-side chart and the buttons.
 * Then, both widths: 이런 사람 → 부자 더 보기 → 풀이 전문 → 친구한테 보내기.
 *
 * The chart puts my four pillars and the featured person's four pillars in
 * one grid: a character in the same place in both charts is solid with a
 * ring, every other one is a light tint. An unknown hour hides the 시주 column.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Script from 'next/script';
import { useEnrichedPeople } from '@/lib/data/enriched';
import { matchBillionaires } from '@/lib/saju/match';
import { STEM_TO_OHAENG, BRANCH_TO_OHAENG } from '@/lib/saju/constants';
import type { CheonGan, EnrichedPerson, JiJi, Ju, OHaeng, SajuResult } from '@/lib/saju/types';
import { hasDeepBioV2Sync, loadDeepBioIndex } from '@/lib/deepBio';
import { fetchMatchBioPreview } from '@/lib/matchBioPreview';
import { industryToKorean } from '@/components/FilterPanel';
import { USD_TO_KRW, rewriteUsdToKrwInline } from '@/lib/usdToKrw';
import { sanitizeSummaryText } from '@/lib/sanitizeSummary';
import LockedMatchesGate from '../LockedMatchesGate';
import DeepInterpretation from '../DeepInterpretation';
import type { LunarDate } from '@/lib/saju/lunar';

// ─── Copy & data helpers ────────────────────────────────────────────────────

interface IljuEntry {
  한자: string;
  한줄요약: string;
  핵심키워드: string[];
  성격: string;
  직업적성: string;
  재물건강: string;
  주의점: string;
  개운법: string;
}

/** Plain-language copy per 일주. Only 정사 is written; others fall back. */
const PLAIN: Record<string, { line: string; strength: string; money: string; caution: string }> = {
  정사: {
    line: '용접기 불꽃 같은 혁명가형이에요. 한번 정하면 끝까지 밀어붙여요.',
    strength: '의지와 주관이 뚜렷해서 경쟁에서 쉽게 지지 않아요.',
    money: '남 밑에서 일하기보다 내 사업이나 전문직이 맞아요. 크게 벌지만 잃을 때도 크게 잃는 편이에요.',
    caution: '동업, 투기, 한방 투자는 피하세요. 말이 직설적이라 적이 생기기 쉬워요.',
  },
};

/**
 * Short title shown before the name in the headline ("네이버 창업자 이해진").
 * There is no title field in the data yet, so only hand-checked ones are
 * listed; everyone else shows the name alone with country · company under it.
 */
const TITLE: Record<string, string> = {
  '2706': '네이버 창업자',
};

const OHAENG_ORDER: OHaeng[] = ['목', '화', '토', '금', '수'];
const OHAENG_WORD: Record<OHaeng, string> = { 목: '나무', 화: '불', 토: '흙', 금: '금', 수: '물' };
const OH_COLOR: Record<OHaeng, string> = {
  목: '#5EBA82',
  화: '#F47873',
  토: '#EEB059',
  금: '#B8B8B8',
  수: '#0087DB',
};
const ACCENT = '#1557c7';

const NATIONALITY_KO: Record<string, string> = {
  US: '미국', KR: '한국', CN: '중국', JP: '일본', IN: '인도', FR: '프랑스', DE: '독일',
  GB: '영국', RU: '러시아', BR: '브라질', CA: '캐나다', AE: 'UAE', SA: '사우디', SE: '스웨덴',
  AU: '호주', IT: '이탈리아', ES: '스페인', NL: '네덜란드', CH: '스위스', SG: '싱가포르',
  HK: '홍콩', TW: '대만', TH: '태국', MX: '멕시코', IL: '이스라엘', ID: '인도네시아',
};

/** House style: no em dashes. One after a sentence end becomes a full stop, any other a comma. */
function noDash(text: string): string {
  return text.replace(/(다|요)\s*—\s*/g, '$1. ').replace(/\s*—\s*/g, ', ');
}

function firstSentences(text: string | undefined | null, n: number): string {
  if (!text) return '';
  return text.trim().split(/(?<=[.!?。])\s+/).slice(0, n).join(' ').trim();
}

function firstCaution(text: string | undefined): string {
  if (!text) return '';
  return firstSentences(text.split(/[②③④⑤⑥]/)[0].replace(/^[①\s]+/, ''), 1);
}

function hasBatchim(word: string): boolean {
  const code = word.trim().slice(-1).charCodeAt(0);
  return code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 !== 0;
}

function displayName(p: EnrichedPerson): string {
  const parts = (p.nameKo || p.name).trim().split(/\s+/);
  return parts.length < 3 ? parts.join(' ') : `${parts[0]} ${parts[parts.length - 1]}`;
}

function companyOf(p: EnrichedPerson): string {
  const co = (p.company ?? '').trim();
  return co && co.length <= 14 && !/[.,;:]/.test(co) ? co : industryToKorean(p.industry);
}

function countryOf(p: EnrichedPerson): string {
  return p.nationality ? NATIONALITY_KO[p.nationality] ?? p.nationality : '';
}

function worthKo(netWorthB: number): string {
  const eok = netWorthB * 10 * USD_TO_KRW;
  const jo = eok / 10000;
  if (jo >= 1) return `${jo >= 10 ? Math.round(jo) : jo.toFixed(1)}조`;
  return `${Math.round(eok).toLocaleString('ko-KR')}억`;
}

function birthLabel(birthday: string | undefined, lunar?: LunarDate): string {
  // Entered as 음력: show the date as typed (the math already used the 양력 one).
  if (lunar) return `음력 ${lunar.year}.${lunar.leap ? '윤' : ''}${lunar.month}.${lunar.day}`;
  const m = birthday ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthday) : null;
  return m ? `양력 ${Number(m[1])}.${Number(m[2])}.${Number(m[3])}` : '';
}

function fallbackPhoto(name: string): string {
  return `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&size=400&background=e5e7eb&color=374151`;
}

function photoSrc(p: EnrichedPerson): string {
  let url = p.photoUrl ?? '';
  if (!url) return fallbackPhoto(p.name);
  if (url.startsWith('//')) url = `https:${url}`;
  if (url.startsWith('http://')) url = url.replace(/^http:/, 'https:');
  if (url.includes('upload.wikimedia.org/')) return `/api/wiki-image?url=${encodeURIComponent(url)}`;
  return url;
}

function buildOgUrl(me: SajuResult, f: EnrichedPerson): string {
  const name = f.nameKo ?? f.name;
  return `/api/og?${new URLSearchParams({
    ilju: me.ilju,
    featuredName: name,
    featuredNameEn: f.name && f.name !== name ? f.name : '',
    featuredSource: f.source ?? f.industry,
    featuredWorth: worthKo(f.netWorth),
    featuredPhoto: f.photoUrl ?? '',
    featuredIlju: f.saju.ilju,
    featuredNat: f.nationality,
  }).toString()}`;
}

const entryCache = new Map<string, Promise<IljuEntry | null>>();
function loadIljuEntry(ilju: string): Promise<IljuEntry | null> {
  const hit = entryCache.get(ilju);
  if (hit) return hit;
  const p = fetch(`/api/ilju-summary/${encodeURIComponent(ilju)}`)
    .then((r) => (r.ok ? (r.json() as Promise<IljuEntry>) : null))
    .catch(() => {
      entryCache.delete(ilju);
      return null;
    });
  entryCache.set(ilju, p);
  return p;
}

/** Two-sentence money story: deep-bio blurb when there is one, else bioKo. */
function useBlurb(person: EnrichedPerson | null): string {
  const [fetched, setFetched] = useState<{ id: string; text: string } | null>(null);
  useEffect(() => {
    if (!person || !hasDeepBioV2Sync(person.id)) return;
    let cancelled = false;
    fetchMatchBioPreview(person.id).then((p) => {
      if (!cancelled) setFetched({ id: person.id, text: p?.blurbKo ?? '' });
    });
    return () => {
      cancelled = true;
    };
  }, [person]);
  if (!person) return '';
  const raw = (fetched && fetched.id === person.id && fetched.text) || person.bioKo || '';
  return noDash(rewriteUsdToKrwInline(firstSentences(noDash(raw), 2), person.netWorth));
}

// ─── Shared styles ──────────────────────────────────────────────────────────

const ENTER_CSS = `
@keyframes v2-enter { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
.v2-enter { animation: v2-enter .7s cubic-bezier(.2,.7,.2,1) both; }
.v2-enter2 { animation-delay: .08s; }
@media (prefers-reduced-motion: reduce) { .v2-enter { animation: none; } }
`;

const CARD = 'rounded-[18px] border border-gray-200 bg-white md:rounded-[20px]';
const LIFT = 'transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_12px_32px_rgba(17,24,39,0.07)]';
const BTN =
  'inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-5 text-base font-medium transition duration-150 hover:-translate-y-px active:translate-y-px active:scale-[.985] disabled:opacity-60';
// Charcoal like the site's other primary buttons (BirthdayForm, LockedMatchesGate): gray-900, hover gray-800.
const BTN_PRIMARY = `${BTN} bg-gray-900 text-white hover:bg-gray-800`;
const BTN_SECONDARY = `${BTN} border border-gray-300 bg-white text-gray-900`;
const H2 = 'text-xl font-medium leading-snug tracking-tight';
const H2_SEC = 'text-2xl font-medium leading-snug tracking-tight';
const LABEL = 'text-[13px] font-medium leading-snug text-gray-600';

// ─── Pieces ─────────────────────────────────────────────────────────────────

function Photo({ person, alt, className }: { person: EnrichedPerson; alt: string; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={photoSrc(person)}
      alt={alt}
      onError={(e) => {
        e.currentTarget.src = fallbackPhoto(person.name);
      }}
      className={`h-full w-full object-cover object-[center_25%] transition-transform duration-[600ms] group-hover:scale-[1.03] ${className ?? ''}`}
    />
  );
}

type PillarKey = 'hour' | 'day' | 'month' | 'year';
type Pillars = SajuResult['saju'];
const COLS: Array<{ key: PillarKey; name: string }> = [
  { key: 'hour', name: '시주' },
  { key: 'day', name: '일주' },
  { key: 'month', name: '월주' },
  { key: 'year', name: '연주' },
];
const CHART_ROW =
  'grid grid-cols-[44px_repeat(4,minmax(0,1fr))] items-center gap-x-1.5 md:grid-cols-[64px_repeat(4,minmax(0,1fr))] md:gap-x-2';
// Same row with the 시주 column dropped, for when a birth hour is unknown.
const CHART_ROW_NO_HOUR =
  'grid grid-cols-[44px_repeat(3,minmax(0,1fr))] items-center gap-x-1.5 md:grid-cols-[64px_repeat(3,minmax(0,1fr))] md:gap-x-2';
const RING = `0 0 0 2px #f9fafb, 0 0 0 4px ${ACCENT}`;

function Tile({ ch, oh, mode }: { ch: string; oh: OHaeng | null; mode: 'match' | 'soft' | 'solid' | 'none' }) {
  const base =
    'flex h-[38px] w-[38px] items-center justify-center rounded-[10px] text-lg font-medium md:h-12 md:w-12 md:rounded-xl md:text-[22px]';
  if (mode === 'none' || !oh) {
    return (
      <span className={base} style={{ background: '#f3f4f6', color: '#6b7280' }}>
        {ch}
      </span>
    );
  }
  const c = OH_COLOR[oh];
  if (mode === 'soft') {
    return (
      <span
        className={base}
        style={{ background: `color-mix(in srgb, ${c} 20%, white)`, color: `color-mix(in srgb, ${c} 72%, black)` }}
      >
        {ch}
      </span>
    );
  }
  return (
    <span className={base} style={{ background: c, color: '#fff', boxShadow: mode === 'match' ? RING : 'none' }}>
      {ch}
    </span>
  );
}

function ChartRows({
  who,
  saju,
  other,
  cols,
  row,
}: {
  who: string;
  saju: Pillars;
  other: Pillars | null;
  cols: typeof COLS;
  row: string;
}) {
  const cell = (ju: Ju | null, theirs: Ju | null, part: 'stem' | 'branch') => {
    if (!ju) return <Tile ch="?" oh={null} mode="none" />;
    const ch = part === 'stem' ? ju.stem : ju.branch;
    const oh = part === 'stem' ? STEM_TO_OHAENG[ju.stem as CheonGan] : BRANCH_TO_OHAENG[ju.branch as JiJi];
    if (!other) return <Tile ch={ch} oh={oh} mode="solid" />;
    const same = !!theirs && (part === 'stem' ? theirs.stem === ju.stem : theirs.branch === ju.branch);
    return <Tile ch={ch} oh={oh} mode={same ? 'match' : 'soft'} />;
  };
  return (
    <>
      <div className={row}>
        <span className="truncate text-[13px] font-medium text-gray-900">{who}</span>
        {cols.map((c) => (
          <div key={c.key} className="flex justify-center py-[3px]">
            {cell(saju[c.key], other ? other[c.key] : null, 'stem')}
          </div>
        ))}
      </div>
      <div className={row}>
        <span />
        {cols.map((c) => (
          <div key={c.key} className="flex justify-center py-[3px]">
            {cell(saju[c.key], other ? other[c.key] : null, 'branch')}
          </div>
        ))}
      </div>
    </>
  );
}

/** 나와 부자의 사주를 한 표에: 같은 자리 같은 글자만 진하게. */
function CompareChart({ me, featured, featuredName }: { me: SajuResult; featured: EnrichedPerson | null; featuredName: string }) {
  const other = featured ? featured.saju.saju : null;
  const missingHour = !me.saju.hour || (other !== null && !other.hour);
  const cols = missingHour ? COLS.filter((c) => c.key !== 'hour') : COLS;
  const row = missingHour ? CHART_ROW_NO_HOUR : CHART_ROW;
  return (
    <div>
      <div
        role="table"
        aria-label={featured ? `나와 ${featuredName}의 사주 원국 비교` : '내 사주 원국'}
        className="rounded-[14px] bg-gray-50 px-2.5 pb-3 pt-2.5 md:rounded-2xl md:px-4 md:pb-4 md:pt-3.5"
      >
        <div className={`${row} pb-1`}>
          <span />
          {cols.map((c) => (
            <span
              key={c.key}
              className={`whitespace-nowrap text-center text-[13px] font-medium md:text-sm ${c.key === 'day' ? 'text-[#1557c7]' : 'text-gray-600'}`}
            >
              {c.name}
            </span>
          ))}
        </div>
        <ChartRows who="나" saju={me.saju} other={other} cols={cols} row={row} />
        {other && (
          <>
            <div className="my-2 h-px bg-gray-200" />
            <ChartRows who={featuredName} saju={other} other={me.saju} cols={cols} row={row} />
          </>
        )}
      </div>
      {other && (
        <div className="mt-2.5 flex gap-2 text-[13px] text-gray-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded" style={{ background: OH_COLOR.화, boxShadow: `0 0 0 1.5px #fff, 0 0 0 3px ${ACCENT}` }} />
            같은 자리, 같은 글자
          </span>
        </div>
      )}
    </div>
  );
}

function OhaengList({ counts, sentence, title }: { counts: Record<OHaeng, number>; sentence: string; title?: string }) {
  const order = [...OHAENG_ORDER].sort((a, b) => counts[b] - counts[a]);
  return (
    <div className="flex flex-col gap-1.5">
      {title && <span className="text-[13px] font-medium text-gray-900">{title}</span>}
      <div
        className="flex flex-wrap gap-3 md:gap-3.5"
        role="img"
        aria-label={`오행: ${order.map((o) => `${o} ${counts[o]}`).join(', ')}`}
      >
        {order.map((o) => (
          <span key={o} className={`flex items-center gap-1.5 text-base ${counts[o] === 0 ? 'text-gray-600' : 'text-gray-900'}`}>
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: counts[o] === 0 ? '#d1d5db' : OH_COLOR[o] }} />
            {o} {counts[o]}
          </span>
        ))}
      </div>
      <span className="text-base leading-normal text-gray-700">{sentence}</span>
    </div>
  );
}

function PersonCard({ person, note }: { person: EnrichedPerson; note: string }) {
  const blurb = useBlurb(person);
  const name = displayName(person);
  return (
    <Link href={`/profile/${person.id}`} className={`${CARD} ${LIFT} group flex min-w-0 flex-col gap-3 p-5`}>
      <div className="flex gap-3.5 md:gap-4">
        <div className="h-[90px] w-[72px] shrink-0 overflow-hidden rounded-xl bg-gray-100">
          <Photo person={person} alt={name} />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <span className="truncate text-lg font-medium leading-tight tracking-tight">{name}</span>
            <span className="whitespace-nowrap text-lg font-medium leading-tight">{worthKo(person.netWorth)} 원</span>
          </div>
          <span className={LABEL}>{[countryOf(person), companyOf(person)].filter(Boolean).join(' · ')}</span>
          <span className="inline-flex h-7 items-center self-start rounded-full bg-gray-100 px-2.5 text-[13px] font-medium text-gray-900">
            {note}
          </span>
        </div>
      </div>
      {blurb && <p className="line-clamp-3 text-base leading-normal text-gray-700">{blurb}</p>}
    </Link>
  );
}

function LockIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="#4b5563" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}

function ChevronRight({ className }: { className?: string }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <polyline points="6 4 10 8 6 12" />
    </svg>
  );
}

/** 어떤 사주인지: short AI reading of the user's chart, streamed. */
function useSajuReading(saju: Pillars): { text: string; status: 'loading' | 'done' | 'error' } {
  const k = JSON.stringify(saju);
  const [res, setRes] = useState<{ k: string; text: string; status: 'loading' | 'done' | 'error' }>({ k: '', text: '', status: 'loading' });
  useEffect(() => {
    const ctrl = new AbortController();
    (async () => {
      try {
        const r = await fetch('/api/saju-reading', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: k,
          signal: ctrl.signal,
        });
        if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
        const reader = r.body.getReader();
        const decoder = new TextDecoder();
        let acc = '';
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          acc += decoder.decode(value, { stream: true });
          setRes({ k, text: acc, status: 'loading' });
        }
        setRes({ k, text: acc, status: 'done' });
      } catch {
        if (!ctrl.signal.aborted) setRes({ k, text: '', status: 'error' });
      }
    })();
    return () => ctrl.abort();
  }, [k]);
  if (res.k !== k) return { text: '', status: 'loading' };
  return { text: noDash(sanitizeSummaryText(res.text.trim().replace(/^["“]|["”]$/g, ''))), status: res.status };
}

function ReadingSkeleton() {
  return (
    <div className="flex flex-col gap-2 py-1" aria-label="풀이를 쓰는 중">
      {[100, 92, 96, 60].map((w) => (
        <span key={w} className="h-4 animate-pulse rounded bg-gray-100" style={{ width: `${w}%` }} />
      ))}
    </div>
  );
}

// ─── Page ───────────────────────────────────────────────────────────────────

interface Props {
  me: SajuResult;
  userBirthday?: string;
  /** The 음력 date as typed, when the birthday was entered as 음력. */
  userLunar?: LunarDate;
  userGender?: 'M' | 'F';
  onReset?: () => void;
}

export default function MatchResultsV2({ me, userBirthday, userLunar, userGender, onReset }: Props) {
  const { people, loading } = useEnrichedPeople();
  const groups = useMemo(() => matchBillionaires(me, people), [me, people]);

  const [entry, setEntry] = useState<IljuEntry | null>(null);
  useEffect(() => {
    let cancelled = false;
    loadIljuEntry(me.ilju).then((e) => {
      if (!cancelled) setEntry(e);
    });
    return () => {
      cancelled = true;
    };
  }, [me.ilju]);

  const [bioIndexReady, setBioIndexReady] = useState(false);
  useEffect(() => {
    let cancelled = false;
    loadDeepBioIndex().then(() => {
      if (!cancelled) setBioIndexReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const myIljuCount = useMemo(() => people.filter((p) => p.saju.ilju === me.ilju).length, [people, me.ilju]);

  const stricter = useMemo(
    () => [...groups.iljuPlusMonthJu, ...groups.chartTwins, ...groups.iljuPlusWolji, ...groups.iljuPlusGyeokguk],
    [groups],
  );
  const summaryMatches = stricter.length > 0 ? stricter : groups.iljuOnly;
  const matchNote = useCallback(
    (p: EnrichedPerson) => {
      if (p.saju.wolji === me.wolji && p.saju.gyeokguk === me.gyeokguk) return '월지·격국까지 같아요';
      if (p.saju.wolji === me.wolji) return '월지까지 같아요';
      if (p.saju.gyeokguk === me.gyeokguk) return '격국까지 같아요';
      return '같은 일주예요';
    },
    [me.wolji, me.gyeokguk],
  );

  // Top3: people with a v2 deep bio, strictest first, a Korean in slot 1.
  const top3 = useMemo(() => {
    const hasBio = (p: EnrichedPerson) => hasDeepBioV2Sync(p.id);
    const seen = new Set<string>();
    const ordered: EnrichedPerson[] = [];
    for (const p of [...summaryMatches.filter(hasBio), ...groups.iljuOnly.filter(hasBio)]) {
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      ordered.push(p);
    }
    // People without a real photo go last, so slot 1 is never an initials tile
    // when someone with a photo matches (the Korean pick follows the same rule).
    const withPhoto = (p: EnrichedPerson) => Boolean(p.photoUrl) && !p.photoUrl.includes('ui-avatars.com');
    ordered.sort((a, b) => Number(withPhoto(b)) - Number(withPhoto(a)));
    const koreanIdx = ordered.findIndex((p) => p.nationality === 'KR' && withPhoto(p));
    if (koreanIdx > 0) ordered.unshift(...ordered.splice(koreanIdx, 1));
    return ordered.slice(0, 3);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summaryMatches, groups.iljuOnly, bioIndexReady]);
  const featured = top3[0] ?? summaryMatches[0] ?? null;
  const others = top3.slice(1);
  const lockedPool = useMemo(() => {
    const ids = new Set(top3.map((p) => p.id));
    const seen = new Set<string>();
    const out: EnrichedPerson[] = [];
    for (const p of summaryMatches) {
      if (ids.has(p.id) || seen.has(p.id)) continue;
      seen.add(p.id);
      out.push(p);
    }
    return out.slice(0, 7);
  }, [top3, summaryMatches]);

  const ohaeng = useMemo(() => {
    const counts: Record<OHaeng, number> = { 목: 0, 화: 0, 토: 0, 금: 0, 수: 0 };
    for (const ju of [me.saju.year, me.saju.month, me.saju.day, me.saju.hour]) {
      if (!ju) continue;
      counts[STEM_TO_OHAENG[ju.stem as CheonGan]] += 1;
      counts[BRANCH_TO_OHAENG[ju.branch as JiJi]] += 1;
    }
    const total = OHAENG_ORDER.reduce((s, o) => s + counts[o], 0);
    const max = Math.max(...OHAENG_ORDER.map((o) => counts[o]));
    const most = OHAENG_ORDER.filter((o) => counts[o] === max);
    const missing = OHAENG_ORDER.filter((o) => counts[o] === 0);
    const words = (list: OHaeng[]) => list.map((o) => OHAENG_WORD[o]).join('·');
    const mostPart = `${words(most)} 기운이 ${max * 2 === total ? '절반이고' : '가장 많고'}`;
    const sentence =
      missing.length > 0 ? `${mostPart}, ${words(missing)} 기운은 없어요.` : `${words(most)} 기운이 가장 많아요.`;
    return { counts, sentence };
  }, [me]);

  const featuredBlurb = useBlurb(featured);
  const reading = useSajuReading(me.saju);

  const plain = PLAIN[me.ilju];
  const line = plain?.line ?? firstSentences(noDash(entry?.한줄요약 ?? ''), 1);
  const traits = [
    { label: '강점', text: plain?.strength ?? firstSentences(noDash(entry?.성격 ?? ''), 1) },
    { label: '돈 버는 법', text: plain?.money ?? firstSentences(noDash(entry?.직업적성 ?? ''), 1) },
    { label: '조심할 것', text: plain?.caution ?? firstCaution(noDash(entry?.주의점 ?? '')) },
  ].filter((r) => r.text);

  const [gateOpen, setGateOpen] = useState(false);
  const [deepOpen, setDeepOpen] = useState(false);
  // 풀이 전문: desktop shows one panel under the 5-card row (openRead);
  // mobile expands each card in place, several can stay open (openReads).
  const [openRead, setOpenRead] = useState<number | null>(null);
  const [openReads, setOpenReads] = useState<Set<number>>(() => new Set());
  const toggleRead = (i: number) => {
    setOpenRead((cur) => (cur === i ? null : i));
    setOpenReads((cur) => {
      const next = new Set(cur);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  };
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);

  const openDeep = useCallback(() => {
    setDeepOpen(true);
    setTimeout(() => document.getElementById('compare-reading')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  }, []);

  const handleSaveImage = useCallback(async () => {
    if (!featured || saving) return;
    setSaving(true);
    setSaveError(false);
    try {
      const res = await fetch(buildOgUrl(me, featured));
      if (!res.ok || !(res.headers.get('content-type') ?? '').startsWith('image/')) throw new Error(`HTTP ${res.status}`);
      const blobUrl = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `사주매칭_${me.ilju}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(blobUrl);
    } catch (err) {
      console.error('Image save failed:', err);
      setSaveError(true);
    } finally {
      setSaving(false);
    }
  }, [me, featured, saving]);

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard blocked — nothing to do */
    }
  }, []);

  // Kakao: this page loads the SDK itself (the <Script> below) and inits it
  // on ready. Nothing else on the page loads it, so before this the button
  // only ever copied the link. The handler stays synchronous so the tap's
  // user activation reaches sendDefault; if the SDK isn't there yet, copy.
  const initKakao = useCallback(() => {
    const key = process.env.NEXT_PUBLIC_KAKAO_JS_KEY;
    const k = window.Kakao;
    if (key && k && !k.isInitialized()) k.init(key);
  }, []);

  const handleKakao = useCallback(() => {
    const k = window.Kakao;
    if (k && !k.isInitialized()) initKakao();
    if (k?.Share && k.isInitialized()) {
      const url = new URL(window.location.href);
      url.searchParams.set('utm_source', 'kakao');
      url.searchParams.set('utm_medium', 'share');
      const link = { mobileWebUrl: url.toString(), webUrl: url.toString() };
      k.Share.sendDefault({
        objectType: 'feed',
        content: {
          title: '세상은 넓고 부자는 많다!',
          description: '내 사주랑 비슷한 부자는? 부자사주에서 확인해 보세요',
          imageUrl: `${window.location.origin}/opengraph-image`,
          link,
        },
        buttons: [{ title: '나도 확인해 보기', link }],
      });
      return;
    }
    void handleCopy();
  }, [handleCopy, initKakao]);

  if (loading && people.length === 0) {
    return <div className="py-16 text-center text-sm text-gray-500">부자 데이터를 불러오는 중…</div>;
  }

  const fName = featured ? displayName(featured) : '';
  const fTitle = featured ? TITLE[featured.id] : undefined;
  const reads = entry
    ? [
        { title: '성격', body: entry.성격 },
        { title: '직업 적성', body: entry.직업적성 },
        { title: '재물·건강', body: entry.재물건강 },
        { title: '주의점', body: entry.주의점 },
        { title: '개운법', body: entry.개운법 },
      ]
        .filter((s) => s.body)
        .map((s) => ({ ...s, body: noDash(s.body) }))
    : [];
  const moreCount = Math.max(myIljuCount - top3.length, 0);
  const birth = birthLabel(userBirthday, userLunar);
  const chartTitle = featured ? `나와 ${fName}의 사주` : '당신의 사주';

  const buttons = (
    <>
      <a href="#people" className={BTN_PRIMARY}>
        같은 일주 부자 보기
      </a>
      {featured && (
        <button type="button" onClick={handleSaveImage} disabled={saving} className={BTN_SECONDARY}>
          {saving ? '이미지 만드는 중…' : '결과 이미지 저장'}
        </button>
      )}
    </>
  );

  return (
    <div className="mx-auto w-full max-w-[1200px] px-0 pb-12 text-gray-900 md:pb-16">
      <style>{ENTER_CSS}</style>
      <Script
        src="https://t1.kakaocdn.net/kakao_js_sdk/2.7.4/kakao.min.js"
        crossOrigin="anonymous"
        strategy="afterInteractive"
        onReady={initKakao}
      />

      {onReset && (
        <div className="mb-2 flex justify-end">
          <button type="button" onClick={onReset} className="h-11 px-1 text-sm text-gray-600 hover:text-gray-900">
            다시 하기
          </button>
        </div>
      )}

      <div className="flex flex-col gap-3 md:gap-6">
        {/* ── 1. 첫 줄: 같은 일주 부자(넓게) + 나와 부자의 사주 ── */}
        <div className="grid items-stretch gap-3 md:grid-cols-[7fr_5fr] md:gap-6">
          <section className={`${CARD} v2-enter flex min-w-0 flex-col p-5 md:p-7`}>
            {featured ? (
              <div className="flex flex-col items-center text-center md:flex-row md:items-start md:gap-6 md:text-left">
                <Link
                  href={`/profile/${featured.id}`}
                  className="group block aspect-[4/5] w-[180px] shrink-0 overflow-hidden rounded-xl bg-gray-100 md:w-[160px]"
                >
                  <Photo person={featured} alt={`${fName} 사진`} />
                </Link>
                <div className="mt-[18px] min-w-0 md:mt-0">
                  <h1>
                    <span className="block text-base font-normal leading-snug text-gray-700">당신과 일주가 같은 부자는</span>
                    <span className="mt-1 block text-[30px] font-medium leading-[1.15] tracking-[-0.035em] md:text-[36px]">
                      {fTitle ? `${fTitle} ${fName}` : fName}
                    </span>
                  </h1>
                  <p className="mt-1.5 text-lg leading-normal text-gray-900 md:mt-2">자산 약 {worthKo(featured.netWorth)} 원</p>
                  {!fTitle && (
                    <p className={`${LABEL} mt-1`}>{[countryOf(featured), companyOf(featured)].filter(Boolean).join(' · ')}</p>
                  )}
                  {featuredBlurb && (
                    <p className="mt-3 hidden text-base leading-normal text-gray-700 md:block">{featuredBlurb}</p>
                  )}
                </div>
              </div>
            ) : (
              <h1 className="text-[30px] font-medium leading-tight tracking-tight md:text-[36px]">{me.ilju} 일주</h1>
            )}

            {/* 모바일: 첫 카드 안에 나와 부자의 사주 */}
            <div className="mt-4 md:hidden">
              <div className="mb-2 flex items-baseline justify-between gap-2">
                <span className="text-[13px] font-medium text-gray-900">{chartTitle}</span>
                {birth && <span className={LABEL}>{birth}</span>}
              </div>
              <CompareChart me={me} featured={featured} featuredName={fName} />
            </div>

            {/* 어떤 사주인지 풀이 */}
            <div className="mt-5">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="text-[13px] font-medium text-gray-900">내 사주 풀이</span>
                {featured && (
                  <button type="button" onClick={openDeep} className="inline-flex min-h-8 items-center gap-0.5 text-sm font-medium text-gray-900">
                    {fName}
                    {hasBatchim(fName) ? '과' : '와'} 비교 풀이
                    <ChevronRight />
                  </button>
                )}
              </div>
              {reading.status === 'error' ? (
                <p className="text-base leading-[1.7] text-gray-800">{ohaeng.sentence}</p>
              ) : reading.text ? (
                <p className="text-base leading-[1.7] text-gray-800">{reading.text}</p>
              ) : (
                <ReadingSkeleton />
              )}
            </div>

            <div className="mt-4 flex flex-col gap-2 md:mt-auto md:flex-row md:gap-3 md:pt-5">{buttons}</div>
            {saveError && <p className="mt-2 text-sm text-gray-600">이미지를 만들지 못했어요. 잠시 후 다시 눌러 주세요.</p>}
          </section>

          {/* 데스크톱 오른쪽: 나와 부자의 사주 + 오행 */}
          <section className={`${CARD} v2-enter v2-enter2 hidden min-w-0 flex-col p-7 md:flex`}>
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h2 className={H2}>{chartTitle}</h2>
              {birth && <span className={LABEL}>{birth}</span>}
            </div>
            <div className="mt-4 flex flex-1 flex-col justify-center">
              <CompareChart me={me} featured={featured} featuredName={fName} />
            </div>
            <div className="pt-4">
              <OhaengList counts={ohaeng.counts} sentence={ohaeng.sentence} />
            </div>
          </section>
        </div>

        {/* 비교 풀이 (버튼을 누르면 열림) */}
        {featured && deepOpen && (
          <section id="compare-reading" className={`${CARD} scroll-mt-4 p-5 md:p-7`}>
            <DeepInterpretation saju={me} featured={featured} userBirthday={userBirthday} userGender={userGender} />
          </section>
        )}

        {/* ── 2. 어떤 사람인지 ── */}
        <section id="type" className={`${CARD} p-5 md:p-7`}>
          <h2 className={H2}>{me.ilju} 일주는 이런 사람</h2>
          {line && <p className="mt-1.5 text-base leading-normal text-gray-700">{line}</p>}
          {traits.length > 0 && (
            <dl className="mt-4 grid gap-3.5 md:mt-5 md:grid-cols-3 md:gap-8">
              {traits.map((t) => (
                <div key={t.label}>
                  <dt className="text-[13px] leading-snug text-gray-600">{t.label}</dt>
                  <dd className="mt-1 text-base leading-normal text-gray-700">{t.text}</dd>
                </div>
              ))}
            </dl>
          )}
          <div className="mt-[18px] md:hidden">
            <OhaengList counts={ohaeng.counts} sentence={ohaeng.sentence} title="내 사주 오행" />
          </div>
        </section>

        {/* ── 3. 같은 일주 부자 더 보기 ── */}
        {(others.length > 0 || lockedPool.length > 0) && (
          <section id="people" className="mt-4 scroll-mt-4">
            <div className="mb-3.5 flex flex-col gap-1 md:mb-4">
              <h2 className={H2_SEC}>{me.ilju} 일주 부자 더 보기</h2>
              {myIljuCount > 0 && (
                <p className="text-base leading-normal text-gray-700">
                  {myIljuCount}명 중 어떻게 돈을 벌었는지 알려진 사람부터 보여드려요.
                </p>
              )}
            </div>
            <div className="grid gap-2 md:grid-cols-3 md:gap-4">
              {others.map((p) => (
                <PersonCard key={p.id} person={p} note={matchNote(p)} />
              ))}
              {lockedPool.length > 0 && !gateOpen && (
                <button
                  type="button"
                  onClick={() => setGateOpen(true)}
                  className={`${CARD} ${LIFT} flex min-w-0 items-center gap-3.5 px-5 py-4 text-left md:flex-col md:items-start md:gap-3 md:p-5`}
                >
                  <span className="flex min-w-0 items-center gap-3.5 md:gap-4">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gray-100 md:h-[90px] md:w-[72px]">
                      <LockIcon />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-lg font-medium leading-tight tracking-tight">{moreCount}명이 더 있어요</span>
                      <span className="text-base text-gray-700">명단을 열면 모두 볼 수 있어요</span>
                    </span>
                  </span>
                  <ChevronRight className="ml-auto shrink-0 text-gray-600 md:hidden" />
                  <span className="mt-auto hidden h-11 items-center justify-center rounded-lg border border-gray-300 bg-white px-5 text-base font-medium text-gray-900 md:inline-flex">명단 열기</span>
                </button>
              )}
            </div>
            {gateOpen && lockedPool.length > 0 && (
              <div className="mt-4">
                <LockedMatchesGate lockedPeople={lockedPool} ilju={me.ilju} />
              </div>
            )}
          </section>
        )}

        {/* ── 4. 풀이 전문 ── */}
        {reads.length > 0 && (
          <section id="reading" className="mt-4">
            <h2 className={`${H2_SEC} mb-3.5 md:mb-4`}>풀이 전문</h2>
            <div className="grid gap-2 md:grid-cols-5 md:gap-3">
              {reads.map((s, i) => {
                const lead = firstSentences(s.body, 1);
                const rest = s.body.trim().slice(lead.length).trim();
                const expanded = openReads.has(i);
                const panelId = `reading-${i}`;
                return (
                  <div
                    key={s.title}
                    className={`${CARD} ${LIFT} ${openRead === i ? 'md:border-gray-400' : ''}`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleRead(i)}
                      aria-expanded={expanded}
                      aria-controls={panelId}
                      className="flex w-full items-start justify-between gap-3.5 px-5 py-4 text-left md:h-full md:flex-col md:items-stretch md:justify-start md:gap-1.5 md:p-5"
                    >
                      <span className="min-w-0">
                        <span className="flex items-center justify-between">
                          <span className="block text-base font-medium leading-snug md:text-lg">{s.title}</span>
                          <ChevronRight className="hidden text-gray-600 md:block" />
                        </span>
                        <span
                          // No `block` next to line-clamp-2: it overrides the clamp's
                          // display and the preview then shows every line.
                          className={`mt-0.5 text-base leading-[1.65] text-gray-700 md:leading-normal ${expanded ? 'block md:line-clamp-2' : 'line-clamp-2'}`}
                        >
                          {lead}
                        </span>
                      </span>
                      <ChevronRight
                        className={`mt-[3px] shrink-0 text-gray-600 transition-transform duration-300 motion-reduce:transition-none md:hidden ${expanded ? 'rotate-90' : ''}`}
                      />
                    </button>
                    {rest && (
                      <div
                        id={panelId}
                        aria-hidden={!expanded}
                        // -mt-2 when open: the rest reads as the next paragraph
                        // of the lead, not a separate block 16px away.
                        className={`grid transition-[grid-template-rows,margin-top] duration-300 ease-[cubic-bezier(.2,.7,.2,1)] motion-reduce:transition-none md:hidden ${expanded ? '-mt-2 grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}
                      >
                        <div className="min-h-0 overflow-hidden">
                          <p className="whitespace-pre-line px-5 pb-5 pr-[50px] text-base leading-[1.65] text-gray-700">{rest}</p>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {openRead !== null && reads[openRead] && (
              <div className={`${CARD} mt-3 hidden p-5 md:block md:p-7`}>
                <h3 className="text-lg font-medium">{reads[openRead].title}</h3>
                <p className="mt-2 whitespace-pre-line text-base leading-[1.7] text-gray-700">{reads[openRead].body}</p>
              </div>
            )}
          </section>
        )}

        {/* ── 5. 공유 ── */}
        <section className={`${CARD} mt-4 flex flex-col gap-3.5 p-5 md:mt-0 md:flex-row md:items-center md:justify-between md:gap-6 md:px-7 md:py-6`}>
          <h2 className={H2}>친구한테 보내기</h2>
          <div className="flex flex-col gap-2 md:flex-row md:gap-3">
            <button type="button" onClick={handleKakao} className={`${BTN} bg-[#FEE500] text-[#191919]`}>
              카카오톡으로 보내기
            </button>
            <button type="button" onClick={handleCopy} className={BTN_SECONDARY}>
              {copied ? '복사했어요' : '링크 복사하기'}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
