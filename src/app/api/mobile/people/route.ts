import type { MobilePeopleFilters } from '@bujasaju/saju/types';
import { getMobilePeople, getMobilePeopleFilters, getMobilePeopleSections, getMobileSectionPeople } from '@/lib/data/mobile-people';

export const runtime = 'nodejs';
const CACHE_HEADERS = { 'Cache-Control': 'public, max-age=0, s-maxage=300' };

export function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const rawPage = params.get('page') ?? '1';
  const page = Number(rawPage);
  if (!/^\d+$/.test(rawPage) || !Number.isSafeInteger(page) || page < 1) {
    return Response.json({ error: 'invalid_page' }, { status: 400 });
  }

  if (params.get('sections') === '1') {
    return Response.json(getMobilePeopleSections(), { headers: CACHE_HEADERS });
  }
  const filterMetadata = getMobilePeopleFilters();
  if (params.get('filters') === '1') {
    return Response.json(filterMetadata, { headers: CACHE_HEADERS });
  }
  const filters: MobilePeopleFilters = {};
  for (const group of filterMetadata.groups) {
    const value = params.get(group.key);
    if (!value) continue;
    if (!group.options.some(option => option.value === value)) {
      return Response.json({ error: 'invalid_filter', key: group.key }, { status: 400 });
    }
    filters[group.key] = value;
  }

  const query = params.get('q') ?? '';
  const section = params.get('section');
  const result = section === null ? getMobilePeople(query, page, filters) : getMobileSectionPeople(section, query, page, filters);
  if (!result) return Response.json({ error: 'section_not_found' }, { status: 404 });
  return Response.json(result, { headers: CACHE_HEADERS });
}
