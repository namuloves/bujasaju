// 음력 (lunar) helpers for the birthday form.
//
// Backed by the Korean 만세력 data in @fullstackfamily/manseryeok, not by
// lunar-javascript: Korean lunar months sometimes start a day apart from the
// Chinese ones (Korea is on UTC+9), and a few years put the leap month in a
// different place (2012 윤3월 vs China 闰四月, 2017 윤5월 vs 闰六月). A one-day
// slip changes the 일주, so the Korean data wins.
//
// The library's lunarToSolar rejects valid 12월 dates in many years, so the
// form builds its own lunar → solar table from solarToLunar instead.

import type { solarToLunar as SolarToLunarFn } from '@fullstackfamily/manseryeok';

export type SolarToLunar = typeof SolarToLunarFn;

export interface LunarDate {
  year: number;
  month: number;
  day: number;
  /** 윤달 (the repeated month in a leap year). */
  leap: boolean;
}

export interface SolarYmd {
  year: number;
  month: number;
  day: number;
}

export interface LunarYearTable {
  /** The leap month of this lunar year, or 0 when it has none. */
  leapMonth: number;
  /** `${month}` or `${month}L` (leap) → solar date of each day, index = day - 1. */
  months: Map<string, SolarYmd[]>;
}

/** Days in a solar month (handles leap years). */
export function solarDaysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

function monthKey(month: number, leap: boolean): string {
  return leap ? `${month}L` : String(month);
}

/**
 * Every day of one lunar year mapped to its solar date. Lunar year Y runs
 * from late Jan/Feb of solar Y to before March of Y+1, so ~425 lookups.
 */
export function buildLunarYear(solarToLunar: SolarToLunar, year: number): LunarYearTable {
  const months = new Map<string, SolarYmd[]>();
  let leapMonth = 0;
  const d = new Date(Date.UTC(year, 0, 1));
  const end = Date.UTC(year + 1, 2, 1);
  for (; d.getTime() < end; d.setUTCDate(d.getUTCDate() + 1)) {
    const solar = { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
    let lunar;
    try {
      lunar = solarToLunar(solar.year, solar.month, solar.day).lunar;
    } catch {
      continue; // outside the library's range
    }
    if (lunar.year !== year) continue;
    if (lunar.isLeapMonth) leapMonth = lunar.month;
    const key = monthKey(lunar.month, lunar.isLeapMonth);
    const days = months.get(key) ?? [];
    days[lunar.day - 1] = solar;
    months.set(key, days);
  }
  return { leapMonth, months };
}

/** Days (29 or 30) in a lunar month; 30 if the table doesn't have it. */
export function lunarDaysInMonth(table: LunarYearTable, month: number, leap: boolean): number {
  return table.months.get(monthKey(month, leap))?.length ?? 30;
}

/** Lunar date → solar date, or null if that lunar date doesn't exist. */
export function lunarToSolar(table: LunarYearTable, d: LunarDate): SolarYmd | null {
  return table.months.get(monthKey(d.month, d.leap))?.[d.day - 1] ?? null;
}
