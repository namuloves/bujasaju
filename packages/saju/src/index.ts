import type { CheonGan, JiJi, Ju, SajuResult } from './types';
import { determineGyeokgukKorean } from './gyeokguk';
import { correctKoreanBirthTime, type WallClock } from './koreanTime';

export type { DailyBirthdayResponse, Ju, SajuResult } from './types';
export { correctKoreanBirthTime, DEFAULT_BIRTH_LONGITUDE } from './koreanTime';

interface SolarDate {
  getLunar(): {
    getEightChar(): {
      getYear(): string;
      getMonth(): string;
      getDay(): string;
      getTime(): string;
    };
  };
}

// lunar-javascript ships without type declarations. Keep its runtime import
// compatible with Metro and describe the methods called by the calculator.
declare const require: (id: 'lunar-javascript') => {
  Solar: {
    fromYmd(year: number, month: number, day: number): SolarDate;
    fromYmdHms(year: number, month: number, day: number, hour: number, minute: number, second: number): SolarDate;
  };
};
const { Solar } = require('lunar-javascript');

// Hanja → Korean mapping for 천간
const HANJA_TO_STEM: Record<string, CheonGan> = {
  '甲': '갑', '乙': '을', '丙': '병', '丁': '정', '戊': '무',
  '己': '기', '庚': '경', '辛': '신', '壬': '임', '癸': '계',
};

// Hanja → Korean mapping for 지지
const HANJA_TO_BRANCH: Record<string, JiJi> = {
  '子': '자', '丑': '축', '寅': '인', '卯': '묘', '辰': '진', '巳': '사',
  '午': '오', '未': '미', '申': '신', '酉': '유', '戌': '술', '亥': '해',
};

function eightCharAt(c: WallClock) {
  return Solar.fromYmdHms(c.year, c.month, c.day, c.hour, c.minute, c.second).getLunar().getEightChar();
}

function parsePillar(hanjaStr: string): Ju {
  const stem = HANJA_TO_STEM[hanjaStr[0]];
  const branch = HANJA_TO_BRANCH[hanjaStr[1]];
  return { stem, branch };
}

export interface CalculateSajuOptions {
  /** The birth time is known (including midnight); compute the hour pillar. */
  includeHour?: boolean;
  /**
   * The time is a Korean clock reading. Undo summer time and the 135°E
   * standard so the pillars follow the sun (see koreanTime.ts). Leave it off
   * when the hour stands for a 시지 the user picked, not a clock time.
   */
  koreanClock?: boolean;
  /** Birth longitude for koreanClock, in degrees east. Default 127.5. */
  longitude?: number;
}

// Date-only inputs use the three known pillars. Include the hour explicitly
// when the birth time is known, including when that time is midnight.
export function calculateSaju(birthday: Date, opts?: CalculateSajuOptions): SajuResult;
export function calculateSaju(birthday: string): SajuResult;
export function calculateSaju(
  birthday: Date | string,
  opts: CalculateSajuOptions = {},
): SajuResult {
  const dateOnly = typeof birthday === 'string';
  if (dateOnly && !validateBirthDate(birthday)) {
    throw new RangeError('Expected a valid Gregorian birth date in YYYY-MM-DD format.');
  }

  const [y, m, d] = dateOnly
    ? birthday.split('-').map(Number)
    : [birthday.getFullYear(), birthday.getMonth() + 1, birthday.getDate()];
  const includeHour = !dateOnly && opts.includeHour;
  const solar = includeHour
    ? Solar.fromYmdHms(y, m, d, birthday.getHours(), birthday.getMinutes(), 0)
    : Solar.fromYmd(y, m, d);
  // Year/month come from the 절입 clock, day/hour from the sun's own time.
  // Without koreanClock both are the input as given.
  let yearMonth = solar.getLunar().getEightChar();
  let dayTime = yearMonth;
  if (includeHour && opts.koreanClock) {
    const corrected = correctKoreanBirthTime(
      y, m, d, birthday.getHours(), birthday.getMinutes(), opts.longitude,
    );
    yearMonth = eightCharAt(corrected.solarTerms);
    dayTime = eightCharAt(corrected.localSolar);
  }

  const yearPillar = parsePillar(yearMonth.getYear());
  const monthPillar = parsePillar(yearMonth.getMonth());
  const dayPillar = parsePillar(dayTime.getDay());
  const hourPillar = includeHour ? parsePillar(dayTime.getTime()) : null;

  // Determine 격국 — 한국 통설(월간 우선)
  const gyeokguk = determineGyeokgukKorean({
    year: yearPillar,
    month: monthPillar,
    day: dayPillar,
    hour: hourPillar,
  });

  const ilju = `${dayPillar.stem}${dayPillar.branch}`;
  const wolji = monthPillar.branch;

  return {
    saju: {
      year: yearPillar,
      month: monthPillar,
      day: dayPillar,
      hour: hourPillar,
    },
    gyeokguk,
    ilju,
    wolji,
  };
}

export function validateBirthDate(dateStr: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (dateStr.length !== 10 || !match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);

  return year > 0
    && date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

// Use local calendar parts rather than parsing YYYY-MM-DD as UTC.
export function parseBirthday(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d);
}
