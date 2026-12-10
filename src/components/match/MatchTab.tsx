'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { trackEvent } from '@/lib/analytics';
import BirthdayForm, { MatchInput } from './BirthdayForm';
import SajuConfirmCard from './SajuConfirmCard';
import { calculateSaju } from '@/lib/saju/index';

// Both RevealAnimation and MatchResults pull in the matcher + (transitively)
// the enriched-people hook. They only render after the user confirms their
// saju, so lazy-load both to keep the form step tiny.
//
// After a Vercel deployment the old chunk URLs become 404. Catch the
// ChunkLoadError and do a full page reload so the browser fetches the new
// build's HTML (and therefore the correct chunk URLs).
function retryImport<T>(fn: () => Promise<T>): Promise<T> {
  return fn().catch((err: unknown) => {
    if (
      err instanceof Error &&
      err.name === 'ChunkLoadError' &&
      typeof window !== 'undefined'
    ) {
      window.location.reload();
    }
    throw err;
  });
}

const RevealAnimation = dynamic(
  () => retryImport(() => import('./RevealAnimation')),
  {
    ssr: false,
    loading: () => (
      <div className="text-center py-16 text-sm text-gray-400">불러오는 중…</div>
    ),
  },
);
const MatchResultsV2 = dynamic(
  () => retryImport(() => import('./v2/MatchResultsV2')),
  { ssr: false },
);
const MatchResults = dynamic(
  () => retryImport(() => import('./MatchResults')),
  {
    ssr: false,
    loading: () => (
      <div className="text-center py-16 text-sm text-gray-400">불러오는 중…</div>
    ),
  },
);
import { determineGyeokgukKorean } from '@/lib/saju/gyeokguk';
import type { SajuResult, JiJi, CheonGan } from '@/lib/saju/types';

type Step = 'form' | 'calculating' | 'confirm' | 'revealing' | 'results';

// Brief synthetic delay so submitting a birthday feels like "computing your
// chart" instead of instantly popping the confirm card. The saju calculation
// itself is synchronous and takes <1ms.
const CALCULATING_MS = 900;

const STORAGE_KEY = 'bujasaju.matchInput';
// Separate key so old clients that only know about STORAGE_KEY keep working
// (they'll just not auto-resume to results).
const STEP_KEY = 'bujasaju.matchStep';

// Midpoint hour for each 시지 — fed into lunar-javascript so it picks the
// right 시지 without sitting on a window boundary.
// 자 wraps midnight but midpoint 0 still falls inside the 23–01 window.
const TIME_BRANCH_TO_HOUR: Record<JiJi, number> = {
  자: 0,
  축: 2,
  인: 4,
  묘: 6,
  진: 8,
  사: 10,
  오: 12,
  미: 14,
  신: 16,
  유: 18,
  술: 20,
  해: 22,
};

export function computeSaju(input: MatchInput): SajuResult {
  if (input.mode === 'birthday') {
    // New path uses `timeBranch`. Legacy localStorage entries may still have
    // `hour`/`minute` — honor them so saved inputs hydrate cleanly.
    const branch = input.timeBranch ?? null;
    const hasHour = branch !== null || (input.hour != null);
    const hour =
      branch !== null
        ? TIME_BRANCH_TO_HOUR[branch]
        : (input.hour ?? 0);
    const minute = branch !== null ? 0 : (input.minute ?? 0);
    const date = new Date(
      input.year,
      input.month - 1,
      input.day,
      hour,
      minute,
      0,
    );
    return calculateSaju(date, { includeHour: hasHour });
  }
  // Direct mode — synthesize a SajuResult from the 4 user-entered pillars.
  // Each pillar is a 2-char 갑자 string (stem + branch). The hour pillar is
  // optional. 격국 is derived from 일간 + 월지, same as the birthday path.
  const dayStem = input.dayPillar[0] as CheonGan;
  const dayBranch = input.dayPillar[1] as JiJi;
  const monthStem = input.monthPillar[0] as CheonGan;
  const monthBranch = input.monthPillar[1] as JiJi;
  const yearStem = input.yearPillar[0] as CheonGan;
  const yearBranch = input.yearPillar[1] as JiJi;
  const hour =
    input.hourPillar && input.hourPillar.length === 2
      ? {
          stem: input.hourPillar[0] as CheonGan,
          branch: input.hourPillar[1] as JiJi,
        }
      : null;
  const saju = {
    year: { stem: yearStem, branch: yearBranch },
    month: { stem: monthStem, branch: monthBranch },
    day: { stem: dayStem, branch: dayBranch },
    hour,
  };
  return {
    saju,
    gyeokguk: determineGyeokgukKorean(saju),
    ilju: input.dayPillar,
    wolji: monthBranch,
  };
}

export default function MatchTab() {
  const [input, setInput] = useState<MatchInput | null>(null);
  const [step, setStep] = useState<Step>('form');
  // Results restored from localStorage on a return visit, as opposed to
  // reached by finishing the quiz in this session. Analytics only.
  const [resultsRestored, setResultsRestored] = useState(false);

  // On reload / nav-back, rehydrate the last input AND step. The user
  // already confirmed their saju once; sending them back to a blank form
  // and forcing a re-submit feels broken when they came from a profile
  // page via the browser back button. Calculating/revealing steps are
  // intermediate animations and shouldn't auto-resume — collapse them
  // back to 'form' so the next paint is deterministic.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const savedStep = localStorage.getItem(STEP_KEY) as Step | null;
      // Only resume a non-form step if we have BOTH the input and the step.
      // Without input, the confirm/results render guards (`step === ... && saju`)
      // collapse to nothing and the page appears blank. This can happen if a
      // user clears matchInput from devtools, switches browsers mid-session,
      // or hits a corrupted JSON parse below. In any of those cases reset to
      // the form so the screen isn't empty.
      if (raw) {
        try {
          const parsed = JSON.parse(raw) as MatchInput;
          setInput(parsed);
          if (savedStep === 'results' || savedStep === 'confirm') {
            setStep(savedStep);
            setResultsRestored(savedStep === 'results');
          }
        } catch {
          // Corrupted input — drop the stale step too.
          localStorage.removeItem(STORAGE_KEY);
          localStorage.removeItem(STEP_KEY);
        }
      } else if (savedStep) {
        // Orphan step with no input. Wipe it so we don't render a blank screen.
        localStorage.removeItem(STEP_KEY);
      }
    } catch {
      // ignore
    }
  }, []);

  // Persist the current step so a tab switch or profile-page round trip
  // returns the user to where they left off.
  useEffect(() => {
    try {
      if (step === 'results' || step === 'confirm') {
        localStorage.setItem(STEP_KEY, step);
      } else if (step === 'form') {
        localStorage.removeItem(STEP_KEY);
      }
      // calculating / revealing are transient — leave whatever was last saved.
    } catch {
      // ignore
    }
  }, [step]);

  const handleFormSubmit = (next: MatchInput) => {
    setInput(next);
    // Top of the quiz funnel. Fired on submit rather than on first render of
    // the form, so it counts people who actually entered a birthday instead
    // of everyone who loaded the homepage. The gap between this and
    // `quiz_confirmed` is the drop-off on the confirm card.
    trackEvent('quiz_started', {
      mode: next.mode,
      gender: next.mode === 'birthday' ? (next.gender ?? null) : null,
    });
    setStep('calculating');
    // Short beat before landing on the confirm card so users feel the
    // system "doing something" with their birthday.
    window.setTimeout(() => setStep('confirm'), CALCULATING_MS);
  };

  const handleConfirm = () => {
    if (!input) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(input));
    } catch {
      // ignore
    }
    setResultsRestored(false);
    if (saju) {
      trackEvent('quiz_confirmed', {
        ilju: saju.ilju,
        wolji: saju.wolji,
        gyeokguk: saju.gyeokguk,
        ilgan: saju.saju.day.stem,
        mode: input.mode,
      });
    }
    setStep('revealing');
  };

  const handleEdit = () => {
    setStep('form');
  };

  const handleReset = () => {
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(STEP_KEY);
    } catch {
      // ignore
    }
    setInput(null);
    setStep('form');
  };

  const saju = input ? computeSaju(input) : null;

  return (
    <div className={step === 'results' ? 'mx-auto max-w-[1200px]' : 'max-w-5xl mx-auto'}>
      {step === 'form' && (
        <BirthdayForm initial={input ?? undefined} onSubmit={handleFormSubmit} />
      )}
      {step === 'calculating' && (
        <div className="bg-white rounded-2xl border border-gray-200 p-8 sm:p-12 min-h-[320px] flex flex-col items-center justify-center">
          <div className="w-10 h-10 rounded-full border-[3px] border-indigo-100 border-t-indigo-600 animate-spin mb-5" />
          <div className="text-sm font-medium text-gray-700">사주를 계산하는 중…</div>
          <div className="text-xs text-gray-400 mt-1.5">잠시만 기다려 주세요</div>
        </div>
      )}
      {step === 'confirm' && saju && (
        <SajuConfirmCard saju={saju} onConfirm={handleConfirm} onEdit={handleEdit} />
      )}
      {step === 'revealing' && saju && (
        <RevealAnimation saju={saju} onDone={() => setStep('results')} />
      )}
      {step === 'results' && saju && (
        <MatchResultsV2
          me={saju}
          onReset={handleReset}
          userBirthday={
            input?.mode === 'birthday'
              ? `${input.year}-${String(input.month).padStart(2, '0')}-${String(input.day).padStart(2, '0')}`
              : undefined
          }
          userLunar={input?.mode === 'birthday' ? input.lunar : undefined}
          // Gender sets the direction of 대운. Inputs saved before the form
          // asked for it have none: the deep interpretation then takes its
          // light path (no 대운) rather than guessing.
          userGender={input?.mode === 'birthday' ? input.gender : undefined}
        />
      )}
    </div>
  );
}
