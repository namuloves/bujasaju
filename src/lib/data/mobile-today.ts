import type { DailyBirthdayResponse, MobilePersonProfile } from '@bujasaju/saju/types';
import type { DeepBio } from '@/lib/deepBio';
import { calculateDaeUn, type SolarTermsData } from '@/lib/saju/daewoon-core';
import type { EnrichedPerson } from '@/lib/saju/types';
import solarTermsFile from '../../../public/saju-data/solar-terms-jie.json';
import { getDeepBioV1ById, getDeepBioV2ById } from './deep-bio-server';
import { getAllEnrichedPeople } from './enriched-server';
import { MOBILE_PERSON_OVERRIDES, mobilePersonListItem } from './mobile-people';
import { getProfilePhotoCredit } from './profile-photo';

const DAY_MS = 24 * 60 * 60 * 1000;
const KOREA_OFFSET_MS = 9 * 60 * 60 * 1000;
const SOLAR_TERMS: SolarTermsData = solarTermsFile;

// First-of-month dates often stand in for an unknown day in the source data.
// Require a match on both the person and the independently confirmed date.
const VERIFIED_FIRST_OF_MONTH = new Map([
  ['142', '1953-03-01'], // https://www.referenceforbusiness.com/biography/A-E/Ergen-Charlie-1953.html
  ['293', '1969-04-01'], // https://foretagskallan.se/martin-lorentzon/
  ['1172', '1955-05-01'], // https://www.agriculture.com/q-a-anand-mahindra-chairman-of-the-mahindra-group
  ['194', '1950-06-01'], // https://www.tresor.economie.gouv.fr/Articles/2025/08/13/johann-rupert-deuxieme-homme-le-plus-riche-d-afrique-et-incarnation-du-capitalisme-afrikaner-2025
  ['90', '1952-07-01'], // https://www.fortunegreece.com/article/viki-safra-i-plousioteri-ellinida-fernei-tin-trapeziki-tis-aftokratorias-stin-athina/
  ['77', '1950-09-01'], // https://bakucity.preslib.az/en/page/Zziw5s9KYP
  ['248', '1928-10-01'], // https://www.canadaswalkoffame.com/inductees/jimmy-pattison/
  ['25', '1935-11-01'], // https://www.charleskoch.com/biography
  ['319', '1962-12-01'], // https://robertfsmith.org/about-robert-f-smith/
]);

const DISPUTED_BIRTHDAYS = new Set([
  '1691', '1728', '1798', '2111', // Unresolved dates in docs/HANDOFF-saju.md.
  '326', // The short bio itself gives two possible birth years.
]);

function canFeature(person: EnrichedPerson, monthDay: string): boolean {
  return person.birthday.slice(5) === monthDay
    && !DISPUTED_BIRTHDAYS.has(person.id)
    && (!monthDay.endsWith('-01') || VERIFIED_FIRST_OF_MONTH.get(person.id) === person.birthday);
}

function lifeSummary(childhood: Partial<NonNullable<DeepBio['childhood']>> | null | undefined): string | null {
  return childhood?.earlyLifeKo?.trim()
    || childhood?.familyBackgroundKo?.trim()
    || childhood?.educationKo?.trim()
    || childhood?.earlyLife?.trim()
    || childhood?.familyBackground?.trim()
    || childhood?.education?.trim()
    || null;
}

function recordedBirthplace(
  childhood: Pick<NonNullable<DeepBio['childhood']>, 'birthPlace' | 'birthPlaceKo'> | null | undefined,
): string | undefined {
  return [childhood?.birthPlaceKo, childhood?.birthPlace]
    .map(place => place?.trim())
    .find(place => place && !/^(?:미상|불명|미공개|비공개|unknown|undisclosed|n\/a|[-–—])$/i.test(place));
}

function careerTimeline(entries: DeepBio['careerTimeline'] | undefined, firstYear: number, lastYear: number) {
  const seen = new Set<string>();
  const events = [];
  for (const entry of entries ?? []) {
    const { year } = entry;
    const event = entry.eventKo?.trim() || entry.event?.trim();
    const key = `${year}:${event}`;
    if (!event || !Number.isInteger(year) || year < firstYear || year > lastYear || seen.has(key)) continue;

    seen.add(key);
    events.push({ year: String(year), event });
  }

  return events.sort((a, b) => a.year.localeCompare(b.year)).slice(0, 10);
}

function daewoonChart({ birthday, gender, saju }: EnrichedPerson, birthYear: number) {
  // Use the same solar terms, date-only pillars and calculator as DaewoonStrip.
  if ((gender !== 'M' && gender !== 'F') || !SOLAR_TERMS.data[birthYear]?.length) return undefined;

  const { isForward, startAge, periods } = calculateDaeUn(SOLAR_TERMS, birthday, gender, saju);
  return {
    isForward,
    startAge,
    periods: periods.slice(0, 8).reverse().map((period) => ({
      startAge: period.startAge,
      startYear: birthYear + period.startAge,
      stem: period.stem,
      branch: period.branch,
    })),
  };
}

export function getKoreanDay(now: Date) {
  const koreaTime = now.getTime() + KOREA_OFFSET_MS;
  const date = new Date(koreaTime).toISOString().slice(0, 10);
  const nextMidnight = (Math.floor(koreaTime / DAY_MS) + 1) * DAY_MS - KOREA_OFFSET_MS;
  return { date, refreshAt: new Date(nextMidnight).toISOString() };
}

export function mobilePersonProfile(person: EnrichedPerson, date: string): MobilePersonProfile {
  const { year, month, day } = person.saju.saju;
  const birthYear = Number(person.birthday.slice(0, 4));
  const currentYear = Number(date.slice(0, 4));
  const v2 = getDeepBioV2ById(person.id);
  const birthplace = recordedBirthplace(v2?.childhood);
  const life = lifeSummary(v2?.childhood);
  const timeline = careerTimeline(v2?.careerTimeline, birthYear, currentYear);
  const v1 = birthplace && life && timeline.length ? null : getDeepBioV1ById(person.id);
  return {
    ...mobilePersonListItem(person),
    birthday: person.birthday,
    birthplace: birthplace ?? recordedBirthplace(v1?.childhood),
    photoCredit: MOBILE_PERSON_OVERRIDES.get(person.id)?.photoCredit ?? getProfilePhotoCredit(person.photoUrl),
    bio: person.bioKo || person.bio || '',
    life: life ?? lifeSummary(v1?.childhood),
    timeline: timeline.length ? timeline : careerTimeline(v1?.careerTimeline, birthYear, currentYear),
    daewoon: daewoonChart(person, birthYear),
    saju: { year, month, day, hour: null },
  };
}

export function getMobileToday(now: Date): DailyBirthdayResponse {
  const day = getKoreanDay(now);
  // The enriched roster is already sorted by net worth at build time.
  const person = getAllEnrichedPeople().find((entry) => canFeature(entry, day.date.slice(5)));
  return { ...day, person: person ? mobilePersonProfile(person, day.date) : null };
}
