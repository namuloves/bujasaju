'use client';

/**
 * Profile v2 — everything below the top bar, from the hero down to the
 * sources. Shared by the full page (/profile/[id]) and the profile
 * overlay (DeepBioModal), so both always show the same sections in the
 * same order with the same styles.
 *
 * The caller supplies the frame: the column width and padding, the top bar,
 * and anything page-only (section nav, family link, related people).
 */

import type { SajuConnection } from '@/lib/deepBio';
import { hasStructuredReading } from '@/lib/deepBio';
import type { EnrichedPerson } from '@/lib/saju/types';
import { LoadingSpinner, EmptyBioState, ko } from '@/components/deep-bio/DeepBioTabs';
import DeepBioContent from '@/components/deep-bio/DeepBioContent';
import ProfileWall from '@/components/paywall/ProfileWall';
import DaewoonStrip from '@/components/profile/DaewoonStrip';
import CompareWithUser from '@/components/profile/CompareWithUser';
import ProfileHeroV2 from './ProfileHeroV2';
import SajuChartCardV2 from './SajuChartCardV2';
import BackgroundV2 from './BackgroundV2';
import { SajuReadingV2, DaeunReadingList, startAgeFromReading } from './SajuReadingV2';
import { SECTION } from './sections';
import { useVisitorHasSaju } from './useVisitorHasSaju';
import type { useProfileBio } from './useProfileBio';

interface Props {
  person: EnrichedPerson;
  bioRead: ReturnType<typeof useProfileBio>;
  displayName: string;
  lang: string;
  /** Put the section ids on the sections, for the page's section nav.
   *  Off in the overlay, which has no nav and sits on top of other pages. */
  anchors?: boolean;
}

export default function ProfileBodyV2({ person, bioRead, displayName, lang, anchors = true }: Props) {
  const { state, retry, loadUnlockedBio } = bioRead;
  const bio = state.status === 'full' ? state.bio : null;
  const excerpt = state.status === 'locked'
    ? ko(lang, state.preview.excerpt, state.preview.excerptKo)
      || state.preview.excerptKo
      || ko(lang, person.bio, person.bioKo)
      || person.bioKo
    : null;
  const visitorHasSaju = useVisitorHasSaju();
  const anchor = (id: string) => (anchors ? id : undefined);

  const knownFor = bio?.personalTraits
    ? ko(lang, bio.personalTraits.knownFor, bio.personalTraits.knownForKo)
    : null;

  // sajuConnection lives on the v2 bio shape; DeepBio doesn't declare it.
  const sc = (bio as { sajuConnection?: SajuConnection } | null)?.sajuConnection;
  const reading = sc && hasStructuredReading(sc) ? sc : null;
  const daeunItems = reading?.daeunKo ?? [];

  return (
    <>
      <ProfileHeroV2 person={person} bio={bio} displayName={displayName} knownFor={knownFor} lang={lang} />

      {/* Comparison with the visitor's own chart — quiz-takers only. The
          "내 사주 입력하기" CTA for everyone else is paused; remove the
          `visitorHasSaju &&` to bring it back (button style). */}
      {person.saju && visitorHasSaju && (
        <div className="mt-6">
          <CompareWithUser person={person} ctaStyle="button" />
        </div>
      )}

      <SajuChartCardV2
        id={anchor(SECTION.saju)}
        person={person}
        displayName={displayName}
        showChart={!visitorHasSaju}
        oneLine={reading?.oneLineKo}
        lang={lang}
      />

      {state.status === 'locked' && (
        <div className="mt-8 space-y-4">
          {excerpt && <p className="text-sm leading-relaxed text-gray-600">{excerpt}</p>}
          <ProfileWall personName={displayName} onUnlocked={loadUnlockedBio} />
        </div>
      )}

      {reading && (
        <div id={anchor(SECTION.reading)} className="scroll-mt-20 mt-10">
          <SajuReadingV2 sc={reading} lang={lang} />
        </div>
      )}

      {/* 대운 — strip and the period-by-period reading together. */}
      {person.birthday && person.gender && (
        <section id={anchor(SECTION.daeun)} className="scroll-mt-20 mt-10">
          <DaewoonStrip
            person={person}
            rounding="round"
            startAgeOverride={startAgeFromReading(daeunItems)}
            showYears
            autoScrollToCurrent
          />
          {daeunItems.length > 0 && (
            <div className="mt-6">
              <DaeunReadingList items={daeunItems} lang={lang} />
            </div>
          )}
        </section>
      )}

      <BackgroundV2 id={anchor(SECTION.background)} person={person} bio={bio} lang={lang} />

      {/* Rest of the bio — character, timeline, setbacks, sources. */}
      {state.status !== 'locked' && (
        <div className="mt-10">
          {state.status === 'loading' && <LoadingSpinner />}
          {state.status === 'missing' && <EmptyBioState lang={lang} />}
          {state.status === 'error' && (
            <div className="py-6 text-center text-sm text-gray-600">
              <p role="alert">{lang === 'ko' ? '분석을 불러오지 못했어요.' : 'Could not load this profile.'}</p>
              <button
                type="button"
                onClick={retry}
                className="mt-2 font-medium text-gray-900 underline underline-offset-4"
              >
                {lang === 'ko' ? '다시 불러오기' : 'Retry loading profile'}
              </button>
            </div>
          )}
          {bio && (
            <DeepBioContent
              bio={bio}
              person={person}
              lang={lang}
              hideKeyFacts
              hideSajuConnection={!!reading}
              // The hero already shows this exact line under the name.
              hideKnownFor={!!knownFor}
            />
          )}
        </div>
      )}
    </>
  );
}
