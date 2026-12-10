'use client';

import { useEffect, useMemo, useState } from 'react';
import { useLanguage } from '@/lib/i18n';
import { useCurrentYear } from '@/lib/useCurrentYear';

import BillionaireTicker from './BillionaireTicker';
import { CHEON_GAN, JI_JI } from '@/lib/saju/constants';
import type { CheonGan, JiJi } from '@/lib/saju/types';
import {
  buildLunarYear,
  lunarDaysInMonth,
  lunarToSolar,
  solarDaysInMonth,
  type LunarDate,
  type SolarToLunar,
} from '@/lib/saju/lunar';

// Build the real 60갑자 sequence (the version in constants.ts is buggy).
// Runs j from 0..59 by stem/branch sexagenary rule: (stem+branch) both advance.
const SIXTY_GAPJA: string[] = (() => {
  const out: string[] = [];
  for (let i = 0; i < 60; i++) {
    out.push(CHEON_GAN[i % 10] + JI_JI[i % 12]);
  }
  return out;
})();

const SIXTY_GAPJA_SET = new Set(SIXTY_GAPJA);

// A pillar is valid if it's exactly 2 chars: a valid stem + a valid branch,
// AND forms one of the 60갑자 (stems and branches combine in a fixed cycle —
// e.g. 갑축 is not a real pillar).
function isValidPillar(s: string): boolean {
  return SIXTY_GAPJA_SET.has(s);
}

export interface BirthdayInput {
  mode: 'birthday';
  year: number;
  month: number;
  day: number;
  // 시지 (2-hour window). null = unknown. This replaces the old
  // hour+minute fields; those are still accepted from legacy localStorage
  // entries and migrated in MatchTab.
  timeBranch?: JiJi | null;
  // 성별. Sets the direction of 대운 (forward/backward depends on the year
  // stem's 음양 and gender), so the in-depth reading needs it. Optional in
  // the type only because results saved before it was asked have none —
  // those fall back to the reading without 대운.
  gender?: 'M' | 'F';
  // Set when the birthday was entered as a 음력 date. year/month/day above
  // are always the converted 양력 date the saju math uses; this keeps the
  // date as typed so the form and the result page can show it.
  lunar?: LunarDate;
  // Legacy fields — no longer written by this form, but may appear in
  // saved state from older versions of the app.
  hour?: number | null;
  minute?: number;
}

/**
 * Direct input mode: user enters the full 4 pillars (시주 · 일주 · 월주 · 년주).
 * 시주 is optional — pass null if the user doesn't know their hour.
 * 격국 is derived from 일간 + 월지 in the consumer, not asked for here.
 */
export interface DirectInput {
  mode: 'direct';
  hourPillar: string | null; // e.g. '갑자' or null
  dayPillar: string;         // e.g. '병인'
  monthPillar: string;       // e.g. '경인'
  yearPillar: string;        // e.g. '갑자'
}

export type MatchInput = BirthdayInput | DirectInput;

interface Props {
  initial?: MatchInput;
  onSubmit: (input: MatchInput) => void;
}

const FIRST_YEAR = 1900;
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
const LABEL = 'text-[13px] font-medium text-gray-500 mb-1.5';
const FIELD = 'h-11 px-3 text-sm text-gray-900 border rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-gray-900';

export default function BirthdayForm({ initial, onSubmit }: Props) {
  const { t, lang } = useLanguage();
  const currentYear = useCurrentYear();

  // Birthday mode state. The time-of-birth field was removed from the UI —
  // matching is by 일주 only, which is derived from year/month/day. The
  // MatchInput type still carries an optional `timeBranch` for the direct
  // mode and for hydrating legacy localStorage entries.
  const birthInit = initial?.mode === 'birthday' ? initial : null;
  // A saved 음력 entry comes back as the 음력 date the person typed.
  const shown = birthInit?.lunar ?? birthInit;
  // 양력 / 음력 / 음력 윤달, as most saju sites ask it: one select instead of
  // a toggle plus a 윤달 checkbox, so the date fits on one row.
  type Calendar = 'solar' | 'lunar' | 'lunarLeap';
  const [calendar, setCalendar] = useState<Calendar>(
    birthInit?.lunar ? (birthInit.lunar.leap ? 'lunarLeap' : 'lunar') : 'solar',
  );
  const isLunar = calendar !== 'solar';
  const isLeap = calendar === 'lunarLeap';
  // Nothing is pre-filled: an untouched form would otherwise give someone
  // else's 일주 (it used to start at 1990-01-01).
  const [yearText, setYearText] = useState<string>(shown ? String(shown.year) : '');
  const [month, setMonth] = useState<number | null>(shown?.month ?? null);
  const [day, setDay] = useState<number | null>(shown?.day ?? null);
  const [dateError, setDateError] = useState<string | null>(null);
  const [gender, setGender] = useState<'M' | 'F' | null>(birthInit?.gender ?? null);
  const [genderMissing, setGenderMissing] = useState(false);

  // Only real dates can be picked: the day list follows the month (and year,
  // for 2월 in leap years, and for 29/30-day 음력 months). A day that no longer
  // exists after a change snaps to the month's last day.
  const yearNum = /^\d{4}$/.test(yearText) ? Number(yearText) : null;
  const birthYearOk = yearNum !== null && yearNum >= FIRST_YEAR && yearNum <= currentYear;

  // The Korean 만세력 data (~80 KB) loads only once someone picks 음력.
  const [solarToLunar, setSolarToLunar] = useState<SolarToLunar | null>(null);
  useEffect(() => {
    if (!isLunar || solarToLunar) return;
    let alive = true;
    import('@fullstackfamily/manseryeok').then((m) => {
      if (alive) setSolarToLunar(() => m.solarToLunar);
    });
    return () => {
      alive = false;
    };
  }, [isLunar, solarToLunar]);
  const lunarYear = useMemo(
    () => (isLunar && solarToLunar && yearNum !== null && birthYearOk ? buildLunarYear(solarToLunar, yearNum) : null),
    [isLunar, solarToLunar, yearNum, birthYearOk],
  );

  const maxDay =
    month === null
      ? 31
      : isLunar
        ? lunarYear ? lunarDaysInMonth(lunarYear, month, isLeap) : 30
        : yearNum !== null && birthYearOk ? solarDaysInMonth(yearNum, month) : month === 2 ? 29 : solarDaysInMonth(2001, month);
  const days = useMemo(() => Array.from({ length: maxDay }, (_, i) => i + 1), [maxDay]);
  const dayShown = day === null ? null : Math.min(day, maxDay);

  // Direct mode state — 4 pillars in 시주/일주/월주/년주 order
  const directInit = initial?.mode === 'direct' ? initial : null;
  const [hourPillar, setHourPillar] = useState<string | null>(directInit?.hourPillar ?? null);
  const [dayPillar, setDayPillar] = useState<string>(directInit?.dayPillar ?? '');
  const [monthPillar, setMonthPillar] = useState<string>(directInit?.monthPillar ?? '');
  const [yearPillar, setYearPillar] = useState<string>(directInit?.yearPillar ?? '');

  // If the user previously submitted via direct mode, open the panel by default
  // so they can see and edit what they entered. Otherwise it stays collapsed.
  const [directOpen, setDirectOpen] = useState<boolean>(initial?.mode === 'direct');

  const handleBirthdaySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const ko = lang === 'ko';
    let err: string | null = null;
    if (!birthYearOk) {
      err = ko
        ? `태어난 해를 ${FIRST_YEAR}~${currentYear} 사이 숫자 4자리로 써 주세요`
        : `Enter a 4-digit year between ${FIRST_YEAR} and ${currentYear}`;
    } else if (month === null || dayShown === null) {
      err = ko ? '월과 일을 골라 주세요' : 'Choose a month and a day';
    }
    setDateError(err);
    if (!gender) setGenderMissing(true);
    if (err || yearNum === null || month === null || dayShown === null || !gender) return;
    if (isLunar) {
      if (!lunarYear) return; // 음력 data still loading; the next tap goes through
      const lunar: LunarDate = { year: yearNum, month, day: dayShown, leap: isLeap };
      const solar = lunarToSolar(lunarYear, lunar);
      if (!solar) {
        const leapMonth = lunarYear.leapMonth;
        setDateError(
          isLeap
            ? ko
              ? leapMonth
                ? `${yearNum}년 윤달은 ${leapMonth}월이에요`
                : `${yearNum}년에는 윤달이 없어요`
              : leapMonth
                ? `The leap month of ${yearNum} is month ${leapMonth}`
                : `${yearNum} has no leap month`
            : ko
              ? '음력에 없는 날짜예요'
              : 'That lunar date does not exist',
        );
        return;
      }
      onSubmit({ mode: 'birthday', ...solar, timeBranch: null, gender, lunar });
      return;
    }
    onSubmit({ mode: 'birthday', year: yearNum, month, day: dayShown, timeBranch: null, gender });
  };

  // Validation: day/month/year pillars are required; hour is optional (empty = unknown).
  // Empty strings render neutrally (no red border); only non-empty invalid input turns red.
  const dayValid = isValidPillar(dayPillar);
  const monthValid = isValidPillar(monthPillar);
  const yearValid = isValidPillar(yearPillar);
  const hourValid = hourPillar === null || hourPillar === '' || isValidPillar(hourPillar);
  const dayShowError = dayPillar !== '' && !dayValid;
  const monthShowError = monthPillar !== '' && !monthValid;
  const yearShowError = yearPillar !== '' && !yearValid;
  const hourShowError = !hourValid;
  const directFormValid = dayValid && monthValid && yearValid && hourValid;
  const anyError = dayShowError || monthShowError || yearShowError || hourShowError;

  const handleDirectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!directFormValid) return;
    onSubmit({
      mode: 'direct',
      hourPillar: hourPillar && hourPillar !== '' ? hourPillar : null,
      dayPillar,
      monthPillar,
      yearPillar,
    });
  };

  const ctaCopy = lang === 'ko' ? '부자 찾기' : t.submit;

  return (
    <form onSubmit={handleBirthdaySubmit} className="pt-0 pb-6 sm:pb-8">
      <BillionaireTicker />

      <div className="text-center mt-2 sm:mt-3 mb-5 sm:mb-6 px-6">
        {lang === 'ko' ? (
          <h2 className="text-[22px] sm:text-[34px] font-medium tracking-tight text-gray-900 leading-tight">
            나와 일주가 같은 <br className="sm:hidden" />부자는 누구일까?
          </h2>
        ) : (
          <h2 className="text-[22px] sm:text-[34px] font-medium tracking-tight text-gray-900 leading-tight">
            {t.matchHeadline}
          </h2>
        )}
        <p className="text-sm text-gray-500 mt-3 leading-relaxed">
          {lang === 'ko' ? (
            <>
              일주는 태어난 날의 두 글자예요.{' '}
              <br className="sm:hidden" />
              사주에서 나를 가장 잘 보여 줘요.
            </>
          ) : t.matchSubhead}
        </p>
      </div>

      <div className="px-4 sm:px-8">
        <div className="max-w-xl mx-auto border border-gray-200 rounded-2xl p-5 sm:p-7 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
          {/* 양력/음력 + 년 · 월 · 일: one row on desktop, two on phones. 음력 is converted to 양력 before the saju math. */}
          <div className="grid grid-cols-2 gap-x-2 gap-y-3 sm:grid-cols-[1.15fr_1.2fr_1fr_1fr] sm:gap-3">
            <label className="flex min-w-0 flex-col">
              <span className={LABEL}>{lang === 'ko' ? '양력·음력' : 'Calendar'}</span>
              <select
                value={calendar}
                onChange={(e) => {
                  setCalendar(e.target.value as Calendar);
                  setDateError(null);
                }}
                className={`${FIELD} min-w-0 border-gray-200 px-2 sm:px-3`}
              >
                <option value="solar">{lang === 'ko' ? '양력' : 'Solar'}</option>
                <option value="lunar">{lang === 'ko' ? '음력' : 'Lunar'}</option>
                <option value="lunarLeap">{lang === 'ko' ? '음력 윤달' : 'Lunar leap'}</option>
              </select>
            </label>
            <label className="flex min-w-0 flex-col">
              <span className={LABEL}>{t.year}</span>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="bday-year"
                maxLength={4}
                placeholder="1990"
                value={yearText}
                aria-invalid={Boolean(dateError) && !birthYearOk}
                onChange={(e) => {
                  setYearText(e.target.value.replace(/\D/g, '').slice(0, 4));
                  setDateError(null);
                }}
                className={`${FIELD} min-w-0 px-2 placeholder:text-gray-400 sm:px-3 ${dateError && !birthYearOk ? 'border-red-300' : 'border-gray-200'}`}
              />
            </label>
            <label className="flex min-w-0 flex-col">
              <span className={LABEL}>{t.month}</span>
              <select
                value={month ?? ''}
                onChange={(e) => {
                  setMonth(e.target.value ? Number(e.target.value) : null);
                  setDateError(null);
                }}
                className={`${FIELD} min-w-0 px-2 sm:px-3 ${dateError && birthYearOk && month === null ? 'border-red-300' : 'border-gray-200'} ${month === null ? 'text-gray-400' : ''}`}
              >
                <option value="" disabled>{lang === 'ko' ? '선택' : '—'}</option>
                {MONTHS.map((m) => (
                  <option key={m} value={m} className="text-gray-900">{m}</option>
                ))}
              </select>
            </label>
            <label className="flex min-w-0 flex-col">
              <span className={LABEL}>{t.day}</span>
              <select
                value={dayShown ?? ''}
                onChange={(e) => {
                  setDay(e.target.value ? Number(e.target.value) : null);
                  setDateError(null);
                }}
                className={`${FIELD} min-w-0 px-2 sm:px-3 ${dateError && birthYearOk && dayShown === null ? 'border-red-300' : 'border-gray-200'} ${dayShown === null ? 'text-gray-400' : ''}`}
              >
                <option value="" disabled>{lang === 'ko' ? '선택' : '—'}</option>
                {days.map((d) => (
                  <option key={d} value={d} className="text-gray-900">{d}</option>
                ))}
              </select>
            </label>
          </div>
          {dateError && <p className="mt-1.5 text-[12px] text-red-500">{dateError}</p>}
          <div className="mb-4" />
          {/* 성별 — sets the direction of 대운 in the in-depth reading. */}
          <div className="mb-4" role="radiogroup" aria-label={lang === 'ko' ? '성별' : 'Gender'}>
            <span className={`block ${LABEL}`}>
              {lang === 'ko' ? '성별' : 'Gender'}
              {lang === 'ko' && <span className="font-normal"> · 대운 풀이에 써요</span>}
            </span>
            <div className="grid grid-cols-2 gap-2 sm:gap-3">
              {([
                ['F', lang === 'ko' ? '여성' : 'Female'],
                ['M', lang === 'ko' ? '남성' : 'Male'],
              ] as const).map(([value, label]) => {
                const selected = gender === value;
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => {
                      setGender(value);
                      setGenderMissing(false);
                    }}
                    className={`h-11 rounded-xl border text-sm transition-colors ${
                      selected
                        ? 'border-gray-900 bg-gray-900 text-white'
                        : genderMissing
                          ? 'border-red-300 bg-white text-gray-700 hover:border-gray-400'
                          : 'border-gray-200 bg-white text-gray-700 hover:border-gray-400'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            {genderMissing && (
              <p className="mt-1.5 text-[12px] text-red-500">
                {lang === 'ko' ? '성별을 선택해 주세요' : 'Please choose one'}
              </p>
            )}
          </div>

          <button
            type="submit"
            className="group w-full h-[52px] inline-flex items-center justify-center gap-2 bg-gray-900 hover:bg-black text-white text-[15px] font-medium rounded-xl transition-transform hover:-translate-y-[1px]"
          >
            {ctaCopy}
            <span className="transition-transform group-hover:translate-x-1">→</span>
          </button>
        </div>
      </div>

      {/* Direct saju input — secondary path, opens on demand. */}
      <div className="mt-5 text-center text-[13px] text-gray-500">
        {lang === 'ko' ? '사주 4기둥을 이미 알고 있어요 ' : "I already know my 사주 "}
        <button
          type="button"
          onClick={() => setDirectOpen((v) => !v)}
          className="text-gray-500 hover:text-gray-900 underline underline-offset-2 decoration-gray-300 hover:decoration-gray-900"
        >
          {lang === 'ko' ? '직접 입력하기 ›' : 'enter directly ›'}
        </button>
      </div>

      {directOpen && (
      <div className="mt-6 pt-6 border-t border-gray-200 max-w-xl mx-auto px-6">
        <div className="text-xs font-medium text-gray-500 mb-3">{t.inputModeDirect}</div>
        <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <label className="flex flex-col">
                <span className="text-xs text-gray-500 mb-1">{t.yearPillarLabel}</span>
                <input
                  type="text"
                  inputMode="text"
                  maxLength={2}
                  placeholder="예: 갑자"
                  value={yearPillar}
                  onChange={(e) => setYearPillar(e.target.value)}
                  className={`px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 border rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-gray-900 ${
                    yearShowError ? 'border-red-400' : 'border-gray-300'
                  }`}
                />
              </label>
              <label className="flex flex-col">
                <span className="text-xs text-gray-500 mb-1">{t.monthPillarLabel}</span>
                <input
                  type="text"
                  inputMode="text"
                  maxLength={2}
                  placeholder="예: 경인"
                  value={monthPillar}
                  onChange={(e) => setMonthPillar(e.target.value)}
                  className={`px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 border rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-gray-900 ${
                    monthShowError ? 'border-red-400' : 'border-gray-300'
                  }`}
                />
              </label>
              <label className="flex flex-col">
                <span className="text-xs text-gray-500 mb-1">{t.dayPillarLabel}</span>
                <input
                  type="text"
                  inputMode="text"
                  maxLength={2}
                  placeholder="예: 병인"
                  value={dayPillar}
                  onChange={(e) => setDayPillar(e.target.value)}
                  className={`px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 border rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-gray-900 ${
                    dayShowError ? 'border-red-400' : 'border-gray-300'
                  }`}
                />
              </label>
              <label className="flex flex-col">
                <span className="text-xs text-gray-500 mb-1">{t.hourPillarLabel}</span>
                <input
                  type="text"
                  inputMode="text"
                  maxLength={2}
                  placeholder="예: 갑자"
                  value={hourPillar ?? ''}
                  onChange={(e) =>
                    setHourPillar(e.target.value === '' ? null : e.target.value)
                  }
                  className={`px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 border rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-gray-900 ${
                    hourShowError ? 'border-red-400' : 'border-gray-300'
                  }`}
                />
              </label>
            </div>
            {anyError && (
              <p className="text-xs text-red-500 text-center">
                60갑자에 해당하는 기둥을 입력해 주세요 (예: 갑자, 병인, 경오)
              </p>
            )}
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={handleDirectSubmit}
                disabled={!directFormValid}
                className="px-5 py-2 text-sm font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {t.submit}
              </button>
            </div>
        </div>
      </div>
      )}
    </form>
  );
}
