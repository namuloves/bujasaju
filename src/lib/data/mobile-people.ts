import type { MobilePeopleFilters, MobilePeopleFiltersResponse, MobilePeopleResponse, MobilePeopleSectionsResponse, MobilePersonListItem } from '@bujasaju/saju/types';
import CURATED_SECTIONS, { isMissingOhaeng, type CuratedSectionConfig } from '@/components/browse/curatedSections';
import { CHEON_GAN, JI_JI } from '@/lib/saju/constants';
import type { EnrichedPerson, OHaeng } from '@/lib/saju/types';
import { getAllEnrichedPeople } from './enriched-server';
import { isFounder, isTechFounder } from './mobile-founders';
import { industryToKorean, nationalityToKorean } from './people-labels';

const PAGE_SIZE = 24;
const CARDS_PER_SECTION = 6;
// Feature a different pair of portraits from the tech founders collection.
const GAP_FEATURED_IDS = ['205', '231', '723', '901', '86', '1'];

type MobileCuratedSection = Pick<CuratedSectionConfig, 'id' | 'labelKo' | 'descriptionKo' | 'filter' | 'pinnedIds'> & {
  canShowMore: boolean;
};

const MOBILE_SECTIONS: MobileCuratedSection[] = [
  {
    id: 'tech-founders',
    labelKo: '테크 파운더',
    descriptionKo: '기술 기업을 창업한 인물들',
    filter: isTechFounder,
    canShowMore: true,
  },
  {
    id: 'gap-founders',
    labelKo: '갑목 일주 부자',
    descriptionKo: '갑목 일간의 창업자들',
    filter: person => isFounder(person) && person.saju.saju.day.stem === '갑',
    pinnedIds: GAP_FEATURED_IDS,
    canShowMore: true,
  },
  ...CURATED_SECTIONS.map(section => ({ ...section, canShowMore: section.applyFilter !== null })),
];
const CURATED_BY_ID = new Map(MOBILE_SECTIONS.map(section => [section.id, section]));
let curatedResponse: MobilePeopleSectionsResponse | undefined;

export const MOBILE_PERSON_OVERRIDES = new Map([
  ['319', {
    // https://www.vistaequitypartners.com/about/team/robert-f-smith/
    company: '비스타 에쿼티 파트너스',
    companyEn: 'Vista Equity Partners',
    photoUrl: 'https://upload.wikimedia.org/wikipedia/commons/f/ff/Robert_F._Smith%2C_2018_%28crop%29.jpg',
    photoCredit: {
      text: '주독일 미국 대사관 · 퍼블릭 도메인',
      url: 'https://commons.wikimedia.org/wiki/File:Robert_F._Smith,_2018_(crop).jpg',
    },
  }],
]);

function normalizePortrait(value: string | undefined): string | null {
  if (!value) return null;
  if (value.startsWith('/avatars/')) return `https://bujasaju.com${value}`;

  try {
    const url = new URL(value.startsWith('//') ? `https:${value}` : value);
    if (url.protocol === 'http:') url.protocol = 'https:';
    if (url.protocol !== 'https:' || url.hostname === 'ui-avatars.com') return null;
    return url.href;
  } catch {
    return null;
  }
}

export function mobilePersonListItem(person: EnrichedPerson): MobilePersonListItem {
  const override = MOBILE_PERSON_OVERRIDES.get(person.id);
  return {
    id: person.id,
    name: person.commonNameKo ?? person.nameKo ?? person.name,
    company: override?.company ?? (person.companyKo || person.company || null),
    photoUrl: override?.photoUrl ?? normalizePortrait(person.photoUrl),
    ilju: person.saju.ilju,
  };
}

function searchKey(value: string): string {
  return value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

function matchesQuery(person: EnrichedPerson, query: string): boolean {
  const override = MOBILE_PERSON_OVERRIDES.get(person.id);
  const fields = [
    person.name, person.nameKo, person.commonNameKo, ...(person.aliasesKo ?? []),
    person.company, person.companyKo, person.source, override?.company, override?.companyEn,
  ];
  return fields.some((field) => field && searchKey(field).includes(query));
}

let filterMetadata: MobilePeopleFiltersResponse | undefined;

function filterOptions(values: string[], label: (value: string) => string = value => value) {
  return values.map(value => ({ value, label: label(value) }));
}

export function getMobilePeopleFilters(): MobilePeopleFiltersResponse {
  if (filterMetadata) return filterMetadata;
  const roster = getAllEnrichedPeople();
  const pinnedCountries = ['KR', 'US', 'JP', 'CN', 'IN', 'DE', 'GB', 'FR'];
  const countries = [...new Set(roster.map(person => person.nationality).filter(Boolean))].sort();
  const industries = [...new Set(roster.map(person => person.industry).filter(Boolean))].sort();
  const availableIljus = new Set(roster.map(person => person.saju.ilju));
  const iljus = CHEON_GAN.flatMap(stem => JI_JI.map(branch => `${stem}${branch}`))
    .filter(ilju => availableIljus.has(ilju));

  filterMetadata = { groups: [
    {
      key: 'nationality', label: '국적',
      options: filterOptions([...new Set([...pinnedCountries, ...countries])], nationalityToKorean),
    },
    { key: 'industry', label: '산업', options: filterOptions(industries, industryToKorean) },
    {
      key: 'wealthOrigin', label: '특징',
      options: [{ value: 'self-made', label: '자수성가' }, { value: 'inherited', label: '상속' }],
    },
    { key: 'gender', label: '성별', options: [{ value: 'F', label: '여성' }, { value: 'M', label: '남성' }] },
    { key: 'ilgan', label: '일간', options: filterOptions(['갑', '병', '무', '경', '임', '을', '정', '기', '신', '계']) },
    { key: 'missingOhaeng', label: '결핍', options: filterOptions(['목', '화', '토', '금', '수']) },
    { key: 'ilju', label: '일주', options: filterOptions(iljus) },
  ] };
  return filterMetadata;
}

function matchesFilters(person: EnrichedPerson, filters: MobilePeopleFilters): boolean {
  const { nationality, industry, wealthOrigin, gender, ilgan, ilju, missingOhaeng } = filters;
  if (nationality && person.nationality !== nationality && !person.nationality.split('/').includes(nationality)) return false;
  if (industry && person.industry !== industry) return false;
  if (wealthOrigin && person.wealthOrigin !== wealthOrigin) return false;
  if (gender && person.gender !== gender) return false;
  if (ilgan && person.saju.saju.day.stem !== ilgan) return false;
  if (ilju && person.saju.ilju !== ilju) return false;
  return !missingOhaeng || isMissingOhaeng(person, missingOhaeng as OHaeng);
}

function paginatePeople(roster: EnrichedPerson[], query: string, page: number, filters: MobilePeopleFilters, includeTotal = false): MobilePeopleResponse {
  const search = searchKey(query);
  const hasFilters = Object.keys(filters).length > 0;
  const matches = search || hasFilters
    ? roster.filter(person => (!hasFilters || matchesFilters(person, filters)) && (!search || matchesQuery(person, search)))
    : roster;
  const start = (page - 1) * PAGE_SIZE;
  const end = start + PAGE_SIZE;
  return {
    people: matches.slice(start, end).map(mobilePersonListItem),
    nextPage: end < matches.length ? page + 1 : null,
    ...(includeTotal || hasFilters ? { total: matches.length } : {}),
  };
}

export function getMobilePeople(query: string, page: number, filters: MobilePeopleFilters = {}): MobilePeopleResponse {
  return paginatePeople(getAllEnrichedPeople(), query, page, filters);
}

function sectionMatches(roster: EnrichedPerson[], section: MobileCuratedSection): EnrichedPerson[] {
  return roster.filter(section.filter).sort((a, b) => b.netWorth - a.netWorth);
}

export function getMobilePeopleSections(): MobilePeopleSectionsResponse {
  if (curatedResponse) return curatedResponse;
  const roster = getAllEnrichedPeople();
  const byId = new Map(roster.map(person => [person.id, person]));

  const sections = MOBILE_SECTIONS.map(section => {
    const matches = sectionMatches(roster, section);
    // Pinned groups use the site's editorial order. The full collection still
    // contains everyone who matches the underlying group.
    const featured = section.pinnedIds?.length
      ? section.pinnedIds.map(id => byId.get(id)).filter(person => person !== undefined)
      : matches;
    return {
      id: section.id,
      title: section.labelKo,
      description: section.descriptionKo,
      people: featured.slice(0, CARDS_PER_SECTION).map(mobilePersonListItem),
      total: matches.length,
      hasMore: section.canShowMore && matches.length > CARDS_PER_SECTION,
    };
  }).filter(section => section.people.length > 0);

  curatedResponse = { sections };
  return curatedResponse;
}

export function getMobileSectionPeople(id: string, query: string, page: number, filters: MobilePeopleFilters = {}): MobilePeopleResponse | null {
  const section = CURATED_BY_ID.get(id);
  if (!section) return null;
  return {
    ...paginatePeople(sectionMatches(getAllEnrichedPeople(), section), query, page, filters, true),
    sectionTitle: section.labelKo,
  };
}
