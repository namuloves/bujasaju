'use client';

/**
 * MatchResultsV2 — the result page from the "다시 한 시안" canvas
 * (https://claude.ai/artifact/ELPFa5n41429icXemfPgf5, MobileV2 + DesktopV2).
 * Preview only: rendered at /dev/result-v2, not wired into MatchTab.
 *
 * Order (both widths, centered first screen):
 *   1. 같은 일주 부자 사진 → "당신과 일주가 같은 부자는 / {직함} {이름}" → 국가·회사·자산
 *      → 당신의 사주 (십성은 "십성까지 보기") → 숫자 한 줄 → 버튼 두 개
 *   2. {일주} 일주는 이런 사람 — 한 줄, 키워드, 강점/돈 버는 법/조심할 것, 오행
 *   3. {일주} 일주 부자 더 보기 — 사진 + 바이오 카드, 잠금 해제
 *   4. {이름}과 나, 어디까지 같을까 — 비교표, 심층 풀이
 *   5. 풀이 전문 — 접힘
 *   6. 친구한테 보내기
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useEnrichedPeople } from '@/lib/data/enriched';
import { matchBillionaires } from '@/lib/saju/match';
import { STEM_TO_OHAENG, BRANCH_TO_OHAENG, getBongi } from '@/lib/saju/constants';
import { getSipSin } from '@/lib/saju/tenGods';
import type { CheonGan, EnrichedPerson, JiJi, Ju, OHaeng, SajuResult } from '@/lib/saju/types';
import { hasDeepBioV2Sync, loadDeepBioIndex } from '@/lib/deepBio';
import { fetchMatchBioPreview } from '@/lib/matchBioPreview';
import { DEFAULT_PALETTE, gradientFor } from '@/components/dev/ColorPicker';
import { industryToKorean } from '@/components/FilterPanel';
import { USD_TO_KRW, rewriteUsdToKrwInline } from '@/lib/usdToKrw';
import LockedMatchesGate from '../LockedMatchesGate';
import DeepInterpretation from '../DeepInterpretation';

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
const PLAIN: Record<string, { line: string; keywords: string[]; strength: string; money: string; caution: string }> = {
  정사: {
    line: '용접기 불꽃 같은 혁명가형. 한번 정하면 끝까지 밀어붙여요.',
    keywords: ['혁명가', '직설', '의리'],
    strength: '의지와 주관이 뚜렷해요. 경쟁에서 쉽게 지지 않아요.',
    money: '남 밑에서 일하기보다 내 사업이나 전문직이 맞아요. 크게 벌지만 잃을 때도 크게 잃는 편이에요.',
    caution: '동업, 투기, 한방 투자는 피하세요. 말이 직설적이라 적이 생기기 쉬워요.',
  },
};

/**
 * Short title shown before the name in the headline ("네이버 창업자 이해진").
 * There is no title field in the data yet, so only hand-checked ones are
 * listed; everyone else falls back to their company ("Amazon 매켄지 스콧").
 */
const TITLE: Record<string, string> = {
  '2706': '네이버 창업자',
};

const JARGON = [
  '비견', '겁재', '식신', '상관', '편재', '정재', '편관', '정관', '편인', '정인',
  '장생', '목욕', '관대', '건록', '제왕', '양인', '백호', '괴강', '도화', '역마',
  '화개', '공망', '귀인', '지장간', '생재',
];

const OHAENG_ORDER: OHaeng[] = ['목', '화', '토', '금', '수'];
const OHAENG_WORD: Record<OHaeng, string> = { 목: '나무', 화: '불', 토: '흙', 금: '쇠', 수: '물' };

const NATIONALITY_KO: Record<string, string> = {
  US: '미국', KR: '한국', CN: '중국', JP: '일본', IN: '인도', FR: '프랑스', DE: '독일',
  GB: '영국', RU: '러시아', BR: '브라질', CA: '캐나다', AE: 'UAE', SA: '사우디', SE: '스웨덴',
  AU: '호주', IT: '이탈리아', ES: '스페인', NL: '네덜란드', CH: '스위스', SG: '싱가포르',
  HK: '홍콩', TW: '대만', TH: '태국', MX: '멕시코', IL: '이스라엘', ID: '인도네시아',
};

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
  return rewriteUsdToKrwInline(firstSentences(raw, 2), person.netWorth);
}

// ─── Shared styles (one button pair, one card) ──────────────────────────────

const ENTER_CSS = `
@keyframes v2-enter { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
.v2-enter { animation: v2-enter .6s cubic-bezier(.2,.7,.2,1) both; }
@media (prefers-reduced-motion: reduce) { .v2-enter { animation: none; } }
`;

const BTN_PRIMARY =
  'inline-flex min-h-[52px] items-center justify-center rounded-[14px] bg-gray-900 px-[26px] text-base font-medium text-white transition duration-150 hover:-translate-y-px active:translate-y-px active:scale-[.985] md:min-h-[54px]';
const BTN_SECONDARY =
  'inline-flex min-h-[52px] items-center justify-center rounded-[14px] border border-gray-200 bg-white px-[26px] text-base font-medium text-gray-900 transition duration-150 hover:-translate-y-px active:translate-y-px active:scale-[.985] disabled:opacity-60 md:min-h-[54px]';
const LIFT =
  'group border border-gray-100 transition duration-200 hover:-translate-y-0.5 hover:border-gray-200 hover:shadow-[0_8px_24px_rgba(17,24,39,0.08)]';
const PHOTO_IMG = 'h-full w-full object-cover transition-transform duration-[600ms] group-hover:scale-[1.03]';
const H2 = 'text-2xl font-medium tracking-tight md:text-[34px]';
const SECTION = 'border-t border-gray-100 py-14 md:py-28';

// ─── Pieces ─────────────────────────────────────────────────────────────────

function Photo({ person, alt }: { person: EnrichedPerson; alt: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={photoSrc(person)}
      alt={alt}
      onError={(e) => {
        e.currentTarget.src = fallbackPhoto(person.name);
      }}
      className={PHOTO_IMG}
    />
  );
}

function ChartColumn({
  label,
  ju,
  dayStem,
  isDay,
  open,
}: {
  label: string;
  ju: Ju | null;
  dayStem: CheonGan;
  isDay?: boolean;
  open: boolean;
}) {
  const cell =
    'flex h-11 w-11 items-center justify-center rounded-[11px] text-xl font-medium text-white md:h-[50px] md:w-[50px] md:rounded-[13px] md:text-[22px]';
  const ring = isDay ? 'ring-2 ring-indigo-400 ring-offset-2 ring-offset-gray-50' : '';
  const top = ju ? (isDay ? '일간' : getSipSin(dayStem, ju.stem as CheonGan)) : '';
  const bottom = ju ? getSipSin(dayStem, getBongi(ju.branch as JiJi)) : '';
  return (
    <div className="flex flex-col items-center gap-[5px] md:gap-1.5">
      <span className={`text-xs md:text-[13px] ${isDay ? 'text-indigo-500' : 'text-gray-500'}`}>{label}</span>
      {open && <span className={`text-[11px] md:text-xs ${isDay ? 'text-indigo-500' : 'text-gray-600'}`}>{top || '미상'}</span>}
      {ju ? (
        <>
          <span className={`${cell} ${ring}`} style={{ backgroundImage: gradientFor(DEFAULT_PALETTE, STEM_TO_OHAENG[ju.stem as CheonGan]) }}>
            {ju.stem}
          </span>
          <span className={`${cell} ${ring}`} style={{ backgroundImage: gradientFor(DEFAULT_PALETTE, BRANCH_TO_OHAENG[ju.branch as JiJi]) }}>
            {ju.branch}
          </span>
        </>
      ) : (
        <>
          <span className={`${cell} border border-dashed border-gray-300 !text-gray-400`}>–</span>
          <span className={`${cell} border border-dashed border-gray-300 !text-gray-400`}>–</span>
        </>
      )}
      {open && <span className="text-[11px] text-gray-600 md:text-xs">{bottom || '·'}</span>}
    </div>
  );
}

function PersonCard({ person, note }: { person: EnrichedPerson; note: string }) {
  const blurb = useBlurb(person);
  const name = displayName(person);
  return (
    <Link
      href={`/profile/${person.id}`}
      className={`${LIFT} flex gap-3.5 rounded-[18px] p-3.5 md:min-w-0 md:flex-[1_1_440px] md:gap-5 md:rounded-[22px] md:p-4`}
    >
      <div className="h-[125px] w-[100px] shrink-0 overflow-hidden rounded-xl bg-gray-100 md:h-[200px] md:w-[160px] md:rounded-[14px]">
        <Photo person={person} alt={name} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-[3px] md:gap-1 md:pt-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-base font-medium md:text-[19px]">{name}</span>
          <span className="whitespace-nowrap text-[15px] font-medium md:text-lg">{worthKo(person.netWorth)}</span>
        </div>
        <span className="text-[13px] text-gray-600 md:text-sm">
          {[countryOf(person), companyOf(person), note].filter(Boolean).join(' · ')}
        </span>
        {blurb && <p className="mt-1 text-sm leading-relaxed text-gray-700 md:mt-2 md:text-[15px]">{blurb}</p>}
      </div>
    </Link>
  );
}

function Chevron() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0 text-gray-500 transition-transform duration-200 group-open:rotate-180"
      aria-hidden
    >
      <polyline points="4 6 8 10 12 6" />
    </svg>
  );
}

// ─── Page ───────────────────────────────────────────────────────────────────

interface Props {
  me: SajuResult;
  userBirthday?: string;
  userGender?: 'M' | 'F';
}

export default function MatchResultsV2({ me, userBirthday, userGender }: Props) {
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

  const iljuStats = useMemo(() => {
    if (people.length === 0) return null;
    const counts = new Map<string, number>();
    for (const p of people) counts.set(p.saju.ilju, (counts.get(p.saju.ilju) ?? 0) + 1);
    const myCount = counts.get(me.ilju) ?? 0;
    const sorted = [...new Set(counts.values())].sort((a, b) => b - a);
    return { myCount, rank: sorted.indexOf(myCount) + 1, total: people.length };
  }, [people, me.ilju]);

  const stricter = useMemo(
    () => [...groups.iljuPlusMonthJu, ...groups.chartTwins, ...groups.iljuPlusWolji, ...groups.iljuPlusGyeokguk],
    [groups],
  );
  const summaryMatches = stricter.length > 0 ? stricter : groups.iljuOnly;
  const matchNote = useCallback(
    (p: EnrichedPerson) => {
      if (p.saju.wolji === me.wolji && p.saju.gyeokguk === me.gyeokguk) return '월지·격국까지 같음';
      if (p.saju.wolji === me.wolji) return '월지까지 같음';
      if (p.saju.gyeokguk === me.gyeokguk) return '격국까지 같음';
      return '같은 일주';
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
    const koreanIdx = ordered.findIndex((p) => p.nationality === 'KR');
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
    const name = (list: OHaeng[]) => list.map((o) => `${OHAENG_WORD[o]}(${o})`).join('·');
    const mostPart = `${name(most)} 기운이 ${max * 2 === total ? '절반이고' : '가장 많고'}`;
    const sentence =
      missing.length > 0 ? `${mostPart}, ${name(missing)} 기운은 없어요.` : `${name(most)} 기운이 가장 많아요.`;
    return { counts, total, sentence };
  }, [me]);

  const featuredBlurb = useBlurb(featured);

  const plain = PLAIN[me.ilju];
  const line = plain?.line ?? firstSentences(entry?.한줄요약, 1);
  const keywords =
    plain?.keywords ?? (entry?.핵심키워드 ?? []).filter((k) => !JARGON.some((j) => k.includes(j))).slice(0, 3);
  const summaryRows = [
    { label: '강점', text: plain?.strength ?? firstSentences(entry?.성격, 1) },
    { label: '돈 버는 법', text: plain?.money ?? firstSentences(entry?.직업적성, 1) },
    { label: '조심할 것', text: plain?.caution ?? firstCaution(entry?.주의점) },
  ].filter((r) => r.text);

  const [chartOpen, setChartOpen] = useState(false);
  const [gateOpen, setGateOpen] = useState(false);
  const [deepOpen, setDeepOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleSaveImage = useCallback(async () => {
    if (!featured || saving) return;
    setSaving(true);
    try {
      const res = await fetch(buildOgUrl(me, featured));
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

  // Kakao: use the SDK when ShareButtons (or anything else) has loaded it,
  // else fall back to copying the link so the button never does nothing.
  const handleKakao = useCallback(() => {
    const k = (window as unknown as { Kakao?: { Share?: { sendScrap: (o: { requestUrl: string }) => void } } }).Kakao;
    if (k?.Share) k.Share.sendScrap({ requestUrl: window.location.href });
    else void handleCopy();
  }, [handleCopy]);

  if (loading && people.length === 0) {
    return <div className="py-16 text-center text-sm text-gray-500">부자 데이터를 불러오는 중…</div>;
  }

  const dayStem = me.saju.day.stem as CheonGan;
  const fName = featured ? displayName(featured) : '';
  const fTitle = featured ? TITLE[featured.id] ?? companyOf(featured) : '';
  const compareRows = featured
    ? [
        { label: '일주', mine: me.ilju, theirs: featured.saju.ilju },
        { label: '월지', mine: me.wolji, theirs: featured.saju.wolji },
        { label: '격국', mine: me.gyeokguk, theirs: featured.saju.gyeokguk },
      ]
    : [];
  const readMore = entry
    ? [
        { title: '성격', body: entry.성격 },
        { title: '직업 적성', body: entry.직업적성 },
        { title: '재물·건강', body: entry.재물건강 },
        { title: '주의점', body: entry.주의점 },
        { title: '개운법', body: entry.개운법 },
      ].filter((s) => s.body)
    : [];
  const moreCount = iljuStats ? Math.max(iljuStats.myCount - top3.length, 0) : 0;

  return (
    <div className="mx-auto w-full max-w-[1200px] px-5 text-gray-900 md:px-12">
      <style>{ENTER_CSS}</style>

      {/* ── 1. 첫 화면: 사진 → 누구인지 → 내 사주 ── */}
      <section className="v2-enter flex flex-col items-center gap-4 pb-10 pt-1 text-center md:gap-6 md:pb-28 md:pt-4">
        {featured && (
          <Link
            href={`/profile/${featured.id}`}
            className={`${LIFT} w-full rounded-[22px] p-2 md:max-w-[340px] md:rounded-[26px] md:p-2.5`}
          >
            <div className="h-[310px] overflow-hidden rounded-2xl bg-gray-100 md:aspect-[4/5] md:h-auto md:rounded-[18px]">
              <Photo person={featured} alt={fName} />
            </div>
          </Link>
        )}

        <h1 className="mt-1 flex flex-col items-center gap-1.5 md:gap-2.5">
          <span className="text-lg font-normal leading-snug tracking-tight text-gray-700 md:text-[clamp(18px,1.8vw,24px)]">
            당신과 일주가 같은 부자는
          </span>
          <span className="text-[34px] font-medium leading-tight tracking-[-0.9px] md:text-[clamp(34px,4.4vw,56px)] md:tracking-[-1.5px]">
            {featured ? `${fTitle} ${fName}`.trim() : `${me.ilju} 일주`}
          </span>
        </h1>
        {featured && (
          <span className="-mt-1.5 text-sm text-gray-600 md:-mt-2 md:text-base">
            {[countryOf(featured), companyOf(featured), worthKo(featured.netWorth)].filter(Boolean).join(' · ')}
          </span>
        )}
        {featuredBlurb && (
          <p className="hidden max-w-[600px] text-base leading-relaxed text-gray-700 md:block">{featuredBlurb}</p>
        )}

        <div className="mt-2 flex w-full flex-col items-center gap-2.5 rounded-[18px] bg-gray-50 px-3 pb-1.5 pt-4 md:w-auto md:gap-3 md:rounded-[22px] md:px-8 md:pb-2 md:pt-5">
          <span className="text-[13px] text-gray-600 md:text-sm">당신의 사주</span>
          <div className="flex justify-center gap-3 md:gap-4">
            <ChartColumn label="時" ju={me.saju.hour} dayStem={dayStem} open={chartOpen} />
            <ChartColumn label="日" ju={me.saju.day} dayStem={dayStem} open={chartOpen} isDay />
            <ChartColumn label="月" ju={me.saju.month} dayStem={dayStem} open={chartOpen} />
            <ChartColumn label="年" ju={me.saju.year} dayStem={dayStem} open={chartOpen} />
          </div>
          <button
            type="button"
            onClick={() => setChartOpen((v) => !v)}
            aria-expanded={chartOpen}
            className="min-h-10 px-2 text-[13px] text-indigo-500 hover:text-indigo-700 md:text-sm"
          >
            {chartOpen ? '간단히' : '십성까지 보기'}
          </button>
        </div>

        {iljuStats && iljuStats.myCount > 0 && (
          <p className="text-[15px] leading-relaxed text-gray-700 md:text-[17px]">
            부자 {iljuStats.total.toLocaleString('ko-KR')}명 중 <b className="font-medium text-gray-900">{iljuStats.myCount}명</b>이{' '}
            {me.ilju} 일주예요. 60갑자 중 <b className="font-medium text-gray-900">{iljuStats.rank}번째</b>로 많아요.
          </p>
        )}
        <div className="flex w-full flex-col gap-2 md:w-auto md:flex-row md:flex-wrap md:justify-center md:gap-2.5">
          <a href="#people" className={BTN_PRIMARY}>
            같은 일주 부자 보기
          </a>
          {featured && (
            <button type="button" onClick={handleSaveImage} disabled={saving} className={BTN_SECONDARY}>
              {saving ? '이미지 만드는 중…' : '결과 이미지 저장'}
            </button>
          )}
        </div>
      </section>

      {/* ── 2. 어떤 사람인지 ── */}
      <section className={`${SECTION} flex flex-col gap-[18px] md:flex-row md:flex-wrap md:gap-20`}>
        <div className="flex min-w-0 flex-col gap-[18px] md:flex-[1_1_460px] md:gap-5">
          <h2 className={H2}>{me.ilju} 일주는 이런 사람</h2>
          {line && <p className="text-[19px] leading-normal text-gray-900 md:text-[21px]">{line}</p>}
          {keywords.length > 0 && (
            <div className="flex flex-wrap gap-1.5 md:gap-2">
              {keywords.map((k) => (
                <span key={k} className="rounded-full bg-indigo-50 px-3 py-[5px] text-[13px] font-medium text-indigo-700 md:px-3.5 md:py-1.5 md:text-sm">
                  {k}
                </span>
              ))}
            </div>
          )}
          {summaryRows.length > 0 && (
            <div className="flex flex-col divide-y divide-gray-100">
              {summaryRows.map((r) => (
                <div key={r.label} className="flex gap-3.5 py-4 md:gap-5 md:py-5">
                  <span className="w-[78px] shrink-0 pt-0.5 text-sm font-medium text-indigo-500 md:w-24 md:text-[15px]">{r.label}</span>
                  <p className="text-base leading-relaxed text-gray-800 md:text-lg">{r.text}</p>
                </div>
              ))}
            </div>
          )}
          {!plain && entry && (
            <p className="text-xs text-gray-500">미리보기: 이 일주는 쉬운 문구가 아직 없어서 기존 풀이의 첫 문장을 보여줘요.</p>
          )}
        </div>
        <div className="min-w-0 md:flex-[1_1_420px]">
          <div className="flex flex-col gap-3 rounded-[18px] bg-gray-50 p-[18px] md:gap-3.5 md:rounded-[20px] md:p-6">
            <span className="text-[15px] font-medium md:text-base">내 사주 오행</span>
            <div className="flex h-3 gap-[3px] md:h-3.5 md:gap-1" role="img" aria-label={OHAENG_ORDER.map((o) => `${o} ${ohaeng.counts[o]}`).join(', ')}>
              {OHAENG_ORDER.filter((o) => ohaeng.counts[o] > 0).map((o) => (
                <div key={o} className="rounded-sm first:rounded-l-md last:rounded-r-md" style={{ flex: ohaeng.counts[o], background: DEFAULT_PALETTE[o].to }} />
              ))}
            </div>
            <div className="flex justify-between text-[13px] text-gray-700 md:text-sm">
              {OHAENG_ORDER.map((o) => (
                <span key={o} className={ohaeng.counts[o] === 0 ? 'text-gray-500' : undefined}>
                  {o} {ohaeng.counts[o]}
                </span>
              ))}
            </div>
            <p className="text-sm text-gray-700 md:text-[15px]">{ohaeng.sentence}</p>
          </div>
        </div>
      </section>

      {/* ── 3. 같은 일주 부자 ── */}
      {(others.length > 0 || lockedPool.length > 0) && (
        <section id="people" className={`${SECTION} flex scroll-mt-4 flex-col gap-4 md:gap-7`}>
          <div className="flex flex-col gap-1.5 md:gap-2">
            <h2 className={H2}>{me.ilju} 일주 부자 더 보기</h2>
            {iljuStats && (
              <p className="text-[15px] leading-normal text-gray-600 md:text-[17px]">
                {iljuStats.myCount}명 중 어떻게 돈을 벌었는지 알려진 사람부터 보여드려요.
              </p>
            )}
          </div>
          {others.length > 0 && (
            <div className="flex flex-col gap-4 md:flex-row md:flex-wrap">
              {others.map((p) => (
                <PersonCard key={p.id} person={p} note={matchNote(p)} />
              ))}
            </div>
          )}
          {lockedPool.length > 0 &&
            (gateOpen ? (
              <LockedMatchesGate lockedPeople={lockedPool} ilju={me.ilju} />
            ) : (
              <button
                type="button"
                onClick={() => setGateOpen(true)}
                className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-[14px] bg-gray-100 px-6 text-[15px] font-medium text-gray-900 transition duration-150 hover:-translate-y-px active:scale-[.985] md:min-h-[54px] md:self-start md:text-base"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <rect x="4" y="11" width="16" height="10" rx="2" />
                  <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                </svg>
                같은 일주 부자 {moreCount}명 더 보기
              </button>
            ))}
        </section>
      )}

      {/* ── 4. 대표 부자와 비교 ── */}
      {featured && (
        <section className={`${SECTION} flex flex-col gap-4 md:flex-row md:flex-wrap md:items-end md:gap-20`}>
          <div className="flex min-w-0 flex-col gap-4 md:flex-[1_1_460px] md:gap-6">
            <h2 className={H2}>
              {fName}
              {hasBatchim(fName) ? '과' : '와'} 나, 어디까지 같을까
            </h2>
            <div className="overflow-hidden rounded-[18px] border border-gray-200 text-[15px] md:rounded-[20px] md:text-[17px]">
              <div className="grid grid-cols-3 bg-gray-50 px-[18px] py-3 text-[13px] text-gray-600 md:px-6 md:py-3.5 md:text-sm">
                <span />
                <span className="text-center">나</span>
                <span className="truncate text-center">{fName}</span>
              </div>
              {compareRows.map((r) => {
                const same = r.mine === r.theirs;
                return (
                  <div key={r.label} className="grid grid-cols-3 border-t border-gray-100 px-[18px] py-3.5 md:px-6 md:py-4">
                    <span className="text-gray-600">{r.label}</span>
                    <span className={`text-center ${same ? 'font-medium text-indigo-700' : ''}`}>{r.mine}</span>
                    <span className={`text-center ${same ? 'font-medium text-indigo-700' : ''}`}>{r.theirs}</span>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="flex min-w-0 flex-col gap-4 md:flex-[1_1_360px] md:gap-[18px]">
            {deepOpen ? (
              <DeepInterpretation saju={me} featured={featured} userBirthday={userBirthday} userGender={userGender} />
            ) : (
              <>
                <p className="text-[15px] leading-relaxed text-gray-700 md:text-[19px]">
                  {fName}
                  {hasBatchim(fName) ? '이' : '가'} 어떻게 돈을 벌었는지, 그때 대운은 어땠는지 내 사주와 비교해서 풀어드려요.
                </p>
                <button type="button" onClick={() => setDeepOpen(true)} className={`${BTN_SECONDARY} md:self-start`}>
                  심층 풀이 보기
                </button>
              </>
            )}
          </div>
        </section>
      )}

      {/* ── 5. 풀이 전문 ── */}
      {readMore.length > 0 && (
        <section className={`${SECTION} flex flex-col gap-1.5 md:flex-row md:flex-wrap md:gap-20 md:pb-16`}>
          <div className="mb-2.5 flex min-w-0 flex-col gap-2 md:mb-0 md:flex-[1_1_300px]">
            <h2 className={H2}>풀이 전문</h2>
            <p className="hidden text-[17px] text-gray-600 md:block">필요한 것만 펼쳐 보세요.</p>
          </div>
          <div className="flex min-w-0 flex-col md:flex-[2_1_560px] md:border-t md:border-gray-100">
            {readMore.map((s) => (
              <details key={s.title} className="group border-b border-gray-100">
                <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between text-base md:min-h-16 md:px-2 md:text-lg md:hover:bg-gray-50 [&::-webkit-details-marker]:hidden">
                  <span>{s.title}</span>
                  <Chevron />
                </summary>
                <p className="pb-[18px] text-[15px] leading-[1.7] text-gray-700 md:px-2 md:text-base">{s.body}</p>
              </details>
            ))}
          </div>
        </section>
      )}

      {/* ── 6. 공유 ── */}
      <section className="flex flex-col gap-3 pb-12 pt-2 md:flex-row md:flex-wrap md:items-center md:justify-between md:gap-6 md:pb-24 md:pt-8">
        <h2 className="text-xl font-medium tracking-tight md:text-2xl">친구한테 보내기</h2>
        <div className="grid grid-cols-2 gap-2 md:flex md:gap-2.5">
          <button
            type="button"
            onClick={handleKakao}
            className="inline-flex min-h-[52px] items-center justify-center rounded-[14px] bg-[#FEE500] px-[26px] text-[15px] font-medium text-[#191919] transition duration-150 hover:-translate-y-px active:scale-[.985] md:min-h-[54px] md:text-base"
          >
            카카오톡
          </button>
          <button type="button" onClick={handleCopy} className={`${BTN_SECONDARY} text-[15px] md:text-base`}>
            {copied ? '복사했어요' : '링크 복사'}
          </button>
        </div>
      </section>
    </div>
  );
}
