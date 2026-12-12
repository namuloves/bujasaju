/**
 * Korean birth-time correction.
 *
 * 사주 divides the day by the sun, but a Korean clock has run on several
 * different standards: 127.5°E from 1908, Japan's 135°E from 1912, back to
 * 127.5°E from 1954 to 1961, then 135°E again, plus summer time in
 * 1948–51, 1955–60 and 1987–88. A clock reading alone therefore does not
 * say where the sun was.
 *
 * This module turns a Korean clock reading into the real instant, then
 * gives two wall-clock readings of that instant:
 *  - 절입 (year/month pillars): China Standard Time, UTC+8, because
 *    lunar-javascript computes solar terms on that clock.
 *  - Day/hour pillars: local mean solar time at the birth longitude.
 *    The default of 127.5°E gives the usual "30 minutes" Korean 시주 table
 *    (신시 15:30–17:30 on today's clock, 유시 17:30–19:30).
 *
 * Offsets come from the IANA tz database, zone Asia/Seoul.
 */

const MIN = 60_000;

/** UTC offset (minutes) in force before the first transition: Seoul LMT 8:27:52. */
const INITIAL_OFFSET = 8 * 60 + 27 + 52 / 60;

/** [UTC instant of the change, offset in minutes from then on]. Asia/Seoul. */
const TRANSITIONS: ReadonlyArray<readonly [number, number]> = [
  [Date.UTC(1908, 2, 31, 15, 32, 8), 510], // KST 127.5°E
  [Date.UTC(1911, 11, 31, 15, 30), 540], // JST 135°E
  [Date.UTC(1948, 4, 31, 15, 0), 600], // summer time
  [Date.UTC(1948, 8, 12, 14, 0), 540],
  [Date.UTC(1949, 3, 2, 15, 0), 600],
  [Date.UTC(1949, 8, 10, 14, 0), 540],
  [Date.UTC(1950, 2, 31, 15, 0), 600],
  [Date.UTC(1950, 8, 9, 14, 0), 540],
  [Date.UTC(1951, 4, 5, 15, 0), 600],
  [Date.UTC(1951, 8, 8, 14, 0), 540],
  [Date.UTC(1954, 2, 20, 15, 0), 510], // back to 127.5°E
  [Date.UTC(1955, 4, 4, 15, 30), 570], // summer time on 127.5°E
  [Date.UTC(1955, 8, 8, 14, 30), 510],
  [Date.UTC(1956, 4, 19, 15, 30), 570],
  [Date.UTC(1956, 8, 29, 14, 30), 510],
  [Date.UTC(1957, 4, 4, 15, 30), 570],
  [Date.UTC(1957, 8, 21, 14, 30), 510],
  [Date.UTC(1958, 4, 3, 15, 30), 570],
  [Date.UTC(1958, 8, 20, 14, 30), 510],
  [Date.UTC(1959, 4, 2, 15, 30), 570],
  [Date.UTC(1959, 8, 19, 14, 30), 510],
  [Date.UTC(1960, 3, 30, 15, 30), 570],
  [Date.UTC(1960, 8, 17, 14, 30), 510],
  [Date.UTC(1961, 7, 9, 15, 30), 540], // 135°E from 1961-08-10
  [Date.UTC(1987, 4, 9, 17, 0), 600], // summer time
  [Date.UTC(1987, 9, 10, 17, 0), 540],
  [Date.UTC(1988, 4, 7, 17, 0), 600],
  [Date.UTC(1988, 9, 8, 17, 0), 540],
];

/** Default birth longitude: 127.5°E, the meridian behind the 30-minute table. */
export const DEFAULT_BIRTH_LONGITUDE = 127.5;

export interface WallClock {
  year: number;
  month: number; // 1–12
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function offsetAt(utcMs: number): number {
  let offset = INITIAL_OFFSET;
  for (const [at, next] of TRANSITIONS) {
    if (utcMs < at) break;
    offset = next;
  }
  return offset;
}

/**
 * The real instant (UTC ms) of a Korean clock reading. A reading that the
 * clock showed twice (the hour after summer time ended) resolves to the
 * summer-time one; a reading the clock skipped resolves as standard time.
 */
export function koreanClockToUtc(year: number, month: number, day: number, hour: number, minute: number): number {
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  const guess = offsetAt(wall - 540 * MIN);
  const utc = wall - guess * MIN;
  const actual = offsetAt(utc);
  return actual === guess ? utc : wall - actual * MIN;
}

/** Wall-clock reading of an instant on a clock running `offsetMinutes` ahead of UTC. */
export function wallClockAt(utcMs: number, offsetMinutes: number): WallClock {
  const d = new Date(Math.round((utcMs + offsetMinutes * MIN) / 1000) * 1000);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    second: d.getUTCSeconds(),
  };
}

/** The two readings a Korean birth time needs: one for 절입, one for day/hour. */
export function correctKoreanBirthTime(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  longitude: number = DEFAULT_BIRTH_LONGITUDE,
): { solarTerms: WallClock; localSolar: WallClock } {
  const utc = koreanClockToUtc(year, month, day, hour, minute);
  return {
    solarTerms: wallClockAt(utc, 8 * 60),
    localSolar: wallClockAt(utc, longitude * 4),
  };
}
