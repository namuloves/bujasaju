'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useLanguage } from '@/lib/i18n';
import { useEnrichedPeople } from '@/lib/data/enriched';
import { getProfilePhotoCredit, PROFILE_PHOTO_PLACEHOLDER } from '@/lib/data/profile-photo';
import { openDeepBio, type DeepBioAccess } from '@/lib/deepBio';
import { LoadingSpinner, EmptyBioState, ko } from '@/components/deep-bio/DeepBioTabs';
import DeepBioContent from '@/components/deep-bio/DeepBioContent';
import { HeroPillar } from '@/components/match/SajuHero';
import ProfileWall from '@/components/paywall/ProfileWall';
import DaewoonStrip from '@/components/profile/DaewoonStrip';
import CompareWithUser from '@/components/profile/CompareWithUser';
import RelatedPeople from '@/components/profile/RelatedPeople';
import FamilyLink from '@/components/profile/FamilyLink';
import type { CheonGan } from '@/lib/saju/types';
import { industryToKorean } from '@/components/FilterPanel';
import { rewriteUsdToKrwInline, USD_TO_KRW } from '@/lib/usdToKrw';

function normalizePhotoUrl(url: string | undefined | null, name: string): string {
  if (!url) {
    return `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&size=400&background=random&bold=true`;
  }
  if (url.startsWith('//')) return `https:${url}`;
  if (url.startsWith('http://')) return url.replace(/^http:/, 'https:');
  return url;
}


function formatNetWorth(netWorthB: number, isKo: boolean): string {
  if (isKo) {
    const eok = netWorthB * 10 * USD_TO_KRW; // 10억 달러 단위 → 억원 단위
    const jo = eok / 10000;
    if (jo >= 1) {
      return `${jo >= 10 ? Math.round(jo) : jo.toFixed(1)}조원`;
    }
    return `${Math.round(eok).toLocaleString('ko-KR')}억원`;
  }
  if (netWorthB >= 1) return `$${netWorthB.toFixed(1)}B`;
  return `$${(netWorthB * 1000).toFixed(0)}M`;
}

export default function ProfilePage() {
  const { id } = useParams<{ id: string }>();
  return <ProfileReading key={id} personId={id} />;
}

type BioState = DeepBioAccess | { status: 'loading' | 'error' };

const noSubscription = () => () => {};

function readSavedSaju(): boolean {
  try {
    return Boolean(localStorage.getItem('bujasaju.matchInput'));
  } catch {
    return false;
  }
}

function ProfileReading({ personId }: { personId: string }) {
  const router = useRouter();
  const { lang } = useLanguage();
  const { people, loading: peopleLoading } = useEnrichedPeople();
  const [bioState, setBioState] = useState<BioState>({ status: 'loading' });
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [failedPortraitUrl, setFailedPortraitUrl] = useState<string>();

  const person = people.find(p => p.id === personId);
  const hasPerson = Boolean(person);
  const bio = bioState.status === 'full' ? bioState.bio : null;

  // CompareWithUser displays both charts when a visitor has saved their saju.
  const visitorHasSaju = useSyncExternalStore(noSubscription, readSavedSaju, () => false);

  useEffect(() => {
    if (!hasPerson) return;
    let active = true;
    openDeepBio(personId)
      .then((access) => {
        if (active) setBioState(access);
      })
      .catch(() => {
        if (active) setBioState({ status: 'error' });
      });
    return () => { active = false; };
  }, [hasPerson, personId, loadAttempt]);

  async function loadUnlockedBio() {
    const access = await openDeepBio(personId);
    if (access.status !== 'full') throw new Error('Could not open unlocked profile');
    setBioState(access);
  }

  // Full-page loading
  if (peopleLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <LoadingSpinner />
      </div>
    );
  }

  if (!person) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-gray-50 gap-4">
        <p className="text-gray-500 text-sm">{lang === 'ko' ? '인물을 찾을 수 없어요.' : 'Person not found.'}</p>
        <button onClick={() => router.back()} className="text-sm text-gray-700 hover:text-black">
          {lang === 'ko' ? '← 돌아가기' : '← Go back'}
        </button>
      </div>
    );
  }

  const displayName = lang === 'ko' ? (person.nameKo || person.name) : person.name;
  const photoCredit = person.photoUrl !== failedPortraitUrl ? getProfilePhotoCredit(person.photoUrl) : undefined;
  const excerpt = bioState.status === 'locked'
    ? ko(lang, bioState.preview.excerpt, bioState.preview.excerptKo)
      || ko(lang, person.bio, person.bioKo)
      || bioState.preview.excerptKo
    : null;
  const showProfileTools = bioState.status !== 'locked' && bioState.status !== 'loading';

  const knownFor = bio?.personalTraits
    ? ko(lang, bio.personalTraits.knownFor, bio.personalTraits.knownForKo)
    : null;

  // "As of" for the headline number: the last editorial pass on the bio
  // when there is one, else the latest year in the wealth history.
  const asOfLabel = (() => {
    if (bio?.updatedAt) {
      const d = bio.updatedAt.replace(/-/g, '.');
      return lang === 'ko' ? `${d} 업데이트` : `updated ${d}`;
    }
    const last = bio?.wealthHistory?.[bio.wealthHistory.length - 1]?.year;
    if (last) return lang === 'ko' ? `${last}년 포브스 기준` : `Forbes, ${last}`;
    return null;
  })();

  return (
    <div className="min-h-screen bg-gray-50 profile-page-root">
      {/* Top bar — sticky mini-header. Shows photo + name + worth so the
          reader always knows whose profile they're on even after scrolling
          past the hero. */}
      <div className="bg-white border-b border-gray-200 sticky top-0 z-10 profile-topbar">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-2.5 flex items-center gap-3">
          <button
            onClick={() => {
              // If user came from within the site, go back. Otherwise (direct
              // landing via search / share link), send them to the home page
              // so they can actually explore bujasaju rather than hit an
              // empty history that does nothing.
              if (typeof document !== 'undefined' &&
                  document.referrer &&
                  new URL(document.referrer).origin === window.location.origin) {
                router.back();
              } else {
                router.push('/');
              }
            }}
            className="text-gray-500 hover:text-gray-800 transition-colors text-sm flex items-center gap-1 shrink-0"
            aria-label={lang === 'ko' ? '돌아가기' : 'Back'}
          >
            <span className="text-lg leading-none">←</span>
            <span className="hidden sm:inline">{lang === 'ko' ? '돌아가기' : 'Back'}</span>
          </button>
          <div className="h-5 w-px bg-gray-200 shrink-0" />
          <div className="w-8 h-8 rounded-full overflow-hidden bg-gray-200 shrink-0">
            <img
              src={normalizePhotoUrl(person.photoUrl, person.name)}
              alt=""
              className="w-full h-full object-cover"
              onError={(e) => {
                const target = e.target as HTMLImageElement;
                target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(person.name)}&size=80&background=random&bold=true`;
              }}
            />
          </div>
          <div className="flex-1 min-w-0 flex items-baseline gap-2">
            <span className="text-sm font-medium text-gray-900 truncate">{displayName}</span>
            <span className="text-xs text-gray-500 shrink-0">
              {formatNetWorth(person.netWorth, lang === 'ko')}
            </span>
            <span className="text-xs text-gray-400 truncate hidden sm:inline">
              · {lang === 'ko' ? industryToKorean(person.industry) : person.industry}
            </span>
            {person.saju && (
              <span className="text-xs text-gray-400 truncate hidden sm:inline">
                · {person.saju.ilju} 일주
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {/* Hero: horizontal layout on every breakpoint — photo on left, info
            on right. The previous design stacked them on mobile (avatar on top,
            text below) which pushed the important matching card way below the
            fold. Keeping photo + info side-by-side recovers ~40% of vertical
            space on phones. */}
        <div className="flex items-start gap-4 sm:gap-6">
          {/* Portrait photo — rectangular on all sizes for an info-density feel. */}
          <div className="shrink-0">
            <div className="w-32 h-40 sm:w-48 sm:h-60 rounded-2xl overflow-hidden bg-gray-200 shadow-lg">
              <img
                src={normalizePhotoUrl(person.photoUrl, person.name)}
                alt={person.photoUrl === PROFILE_PHOTO_PLACEHOLDER ? '' : person.name}
                // Largest image above the fold — ask the browser to fetch it first.
                fetchPriority="high"
                className="w-full h-full object-cover"
                onError={(e) => {
                  setFailedPortraitUrl(person.photoUrl ?? undefined);
                  const target = e.target as HTMLImageElement;
                  target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(person.name)}&size=400&background=random&bold=true`;
                }}
              />
            </div>
            {photoCredit && (
              <p className="mt-2 w-32 text-[11px] leading-snug text-gray-600 sm:w-48">
                <a href={photoCredit.url} className="underline underline-offset-2">{photoCredit.text}</a>
                {' · '}
                <a href={photoCredit.license.url} className="underline underline-offset-2">{photoCredit.license.text}</a>
                {photoCredit.cropped && (lang === 'ko' ? ' · 인물 부분 발췌' : ' · Cropped')}
              </p>
            )}
          </div>

          {/* Bio info */}
          <div className="flex-1 min-w-0 pt-0.5">
            <h1 className="text-xl sm:text-3xl font-medium text-gray-900 leading-tight flex items-baseline gap-2 flex-wrap">
              {displayName}
              {person.nameKo && (
                <span className="text-sm sm:text-base font-normal text-gray-400">
                  {lang === 'ko' ? person.name : person.nameKo}
                </span>
              )}
            </h1>

            {/* One-line "who is this" — pulled up from the bio's 대표 활동 so
                a visitor arriving from a search result gets the answer
                before the number. Renders once the bio has loaded. */}
            {knownFor && (
              <p className="mt-1.5 text-[13px] sm:text-sm text-gray-700 leading-snug">
                {knownFor}
              </p>
            )}

            {/* Net worth — big number, USD subscript, and the date the
                figure is good for. A Forbes number can sit for months, and
                under a news spike (a sale, a listing) "as of" is the
                difference between a stale figure and a wrong one. */}
            <div className="flex items-baseline gap-2 mt-2 sm:mt-3 flex-wrap">
              <span className="font-medium text-gray-900 text-xl sm:text-2xl whitespace-nowrap">
                {formatNetWorth(person.netWorth, lang === 'ko')}
              </span>
              {lang === 'ko' && (
                <span className="text-[11px] sm:text-xs text-gray-400">
                  ${person.netWorth}B
                </span>
              )}
              {asOfLabel && (
                <span className="text-[11px] sm:text-xs text-gray-400">
                  · {asOfLabel}
                </span>
              )}
            </div>

            {/* Meta chips — industry / birthday / ilju packed into a single
                wrappable row so they don't take 4 lines of vertical space. */}
            <div className="flex flex-wrap gap-1.5 mt-2 sm:mt-3 text-[11px] sm:text-xs text-gray-600">
              <span className="bg-gray-100 px-2 py-0.5 rounded-full">
                {lang === 'ko' ? industryToKorean(person.industry) : person.industry}
              </span>
              <span className="bg-gray-100 px-2 py-0.5 rounded-full">
                {person.birthday.replace(/-/g, '.')}
                {person.deathDate ? ` – ${person.deathDate.replace(/-/g, '.')}` : ''}
              </span>
              {person.saju && (
                <span className="bg-gray-100 px-2 py-0.5 rounded-full">
                  {person.saju.ilju} 일주
                </span>
              )}
              {bio?.childhood?.birthPlace && (
                <span className="bg-gray-100 px-2 py-0.5 rounded-full">
                  {ko(lang, bio.childhood.birthPlace, bio.childhood.birthPlaceKo)}
                </span>
              )}
            </div>

            {/* Company quoted side-note — `source` was inconsistent (sometimes
                a product, sometimes a mini-bio with family relations) so we
                show `company` instead. The dataset's company field is short
                and stable (e.g. "신세계그룹", "Tesla, SpaceX"). Hidden once the
                bio's knownFor line is up — it repeats the same names. */}
            {person.company && person.company !== person.industry && !knownFor && (
              <p className="mt-2 text-xs sm:text-sm text-gray-500">
                {person.company}
              </p>
            )}

            {/* Education shows up only when we have it — keep it as a single
                quiet line below the chips, no row of label/value anymore. */}
            {bio?.childhood?.education && (
              <p className="mt-2 text-[11px] sm:text-xs text-gray-500 leading-relaxed">
                <span className="text-gray-400">
                  {lang === 'ko' ? '학력 · ' : 'Education · '}
                </span>
                {ko(lang, bio.childhood.education, bio.childhood.educationKo)}
              </p>
            )}

            {/* Short bio — inline USD amounts (e.g. "35억 달러") get rewritten
                to the same 조원 figure shown in the page header, so the bio
                and the headline don't disagree about how much the person
                is worth. English bios are passed through unchanged.
                Long bios are clamped to 3 lines with a tap-to-expand toggle. */}
            {person.bio && (
              <ExpandableBio
                text={lang === 'ko'
                  ? rewriteUsdToKrwInline(person.bioKo ?? person.bio, person.netWorth)
                  : person.bio}
                lang={lang}
              />
            )}
          </div>
        </div>

        {/* Compare-with-user — reads localStorage for the visitor's saju and
            shows how it relates to this person's. Renders a CTA if the user
            hasn't entered theirs yet. Placed above the chart so the personal
            connection lands before the abstract analysis. */}
        {showProfileTools && person.saju && (
          <div className="mt-6">
            <CompareWithUser person={person} />
          </div>
        )}

        {/* Standalone person chart — only for visitors who haven't entered
            their saju. Quiz-takers already see this same chart inside
            CompareWithUser above (alongside their own), so showing it again
            here would just duplicate the same information. */}
        {showProfileTools && person.saju && !visitorHasSaju && (
          <section className="mt-8 sm:mt-10 rounded-2xl bg-gray-50 border border-gray-100 px-4 sm:px-6 py-5 sm:py-6">
            <h2 className="text-sm font-medium text-gray-900 mb-4 text-center">
              {lang === 'ko' ? `${displayName}의 사주` : `${displayName}'s Saju`}
            </h2>
            <div className="max-w-md mx-auto">
              <div className="flex justify-center gap-2 sm:gap-2.5">
                <HeroPillar
                  label="時"
                  ju={person.saju.saju.hour}
                  ilgan={person.saju.saju.day.stem as CheonGan}
                />
                <HeroPillar
                  label="日"
                  ju={person.saju.saju.day}
                  ilgan={person.saju.saju.day.stem as CheonGan}
                  isDayPillar
                />
                <HeroPillar
                  label="月"
                  ju={person.saju.saju.month}
                  ilgan={person.saju.saju.day.stem as CheonGan}
                />
                <HeroPillar
                  label="年"
                  ju={person.saju.saju.year}
                  ilgan={person.saju.saju.day.stem as CheonGan}
                />
              </div>
              <p className="text-[12px] text-gray-500 text-center mt-3">
                {person.saju.ilju}일주 · {person.saju.wolji}월지 · {person.saju.gyeokguk}
              </p>
              {!person.saju.saju.hour && (
                <p className="text-[11px] text-gray-400 text-center mt-1">
                  {lang === 'ko'
                    ? '출생 시각이 공개되지 않아 시주(時柱)는 제외한 세 기둥 기준입니다.'
                    : 'Birth time is not public, so the hour pillar is omitted.'}
                </p>
              )}
            </div>
          </section>
        )}

        {/* 대운 strip — 10-year luck periods. Needs birthday + gender, both
            of which the enriched data set carries. Component handles its own
            loading/error states (silently hides if data is missing). */}
        {showProfileTools && person.birthday && person.gender && (
          <section className="mt-6">
            <DaewoonStrip person={person} />
          </section>
        )}

        {/* Bio sections — single-scroll layout with right-edge floating nav */}
        <div className="mt-10">
          {bioState.status === 'loading' && <LoadingSpinner />}
          {bioState.status === 'missing' && <EmptyBioState lang={lang} />}
          {bioState.status === 'error' && (
            <div className="py-6 text-center text-sm text-gray-600">
              <p role="alert">{lang === 'ko' ? '분석을 불러오지 못했어요.' : 'Could not load this profile.'}</p>
              <button
                type="button"
                onClick={() => {
                  setBioState({ status: 'loading' });
                  setLoadAttempt((attempt) => attempt + 1);
                }}
                className="mt-2 font-medium text-gray-900 underline underline-offset-4"
              >
                {lang === 'ko' ? '다시 불러오기' : 'Retry loading profile'}
              </button>
            </div>
          )}
          {bioState.status === 'locked' && (
            <div className="space-y-4">
              {excerpt && <p className="text-sm leading-relaxed text-gray-600">{excerpt}</p>}
              <ProfileWall personName={displayName} onUnlocked={loadUnlockedBio} />
            </div>
          )}
          {bio && <DeepBioContent bio={bio} person={person} lang={lang} />}
        </div>

        {/* Where next — same 일주 / same field. Sits after the bio so it's the
            last thing a reader sees before the footer. */}
        {/* Business-family members link to their family comparison page. */}
        <FamilyLink personId={person.id} />
        <RelatedPeople person={person} people={people} />
      </div>
    </div>
  );
}

/**
 * Short bio with a 3-line clamp + tap-to-expand toggle. The "더보기"/"접기"
 * link only renders when the text is actually long enough to be truncated,
 * so short bios stay clean without a dangling button. Tracks whether the
 * paragraph overflows via a ref measurement on mount.
 */
function ExpandableBio({ text, lang }: { text: string; lang: string }) {
  const [expanded, setExpanded] = useState(false);
  const [isClamped, setIsClamped] = useState(false);
  const ref = useRef<HTMLParagraphElement | null>(null);

  // Detect clamp by comparing the line-clamped height with the unclamped
  // scrollHeight. Runs on mount and any time the text changes (e.g. after
  // language toggle).
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Brief microtask delay so layout has settled before measuring.
    const id = requestAnimationFrame(() => {
      if (!el) return;
      const clamped = el.scrollHeight > el.clientHeight + 1;
      setIsClamped(clamped);
    });
    return () => cancelAnimationFrame(id);
  }, [text]);

  return (
    <div className="mt-4">
      <p
        ref={ref}
        className={`text-sm text-gray-500 leading-relaxed text-left ${expanded ? '' : 'line-clamp-3'}`}
      >
        {text}
      </p>
      {isClamped && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="mt-1.5 text-xs font-medium text-gray-500 hover:text-gray-900 transition-colors"
        >
          {expanded
            ? (lang === 'ko' ? '접기 ↑' : 'Show less ↑')
            : (lang === 'ko' ? '더보기 ↓' : 'Show more ↓')}
        </button>
      )}
    </div>
  );
}
