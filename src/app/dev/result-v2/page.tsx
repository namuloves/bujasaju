import { notFound } from 'next/navigation';
import { cookies } from 'next/headers';
import { INTERNAL_COOKIE, isInternalAllowed } from '@/lib/dev/gate';
import Preview from './Preview';

/**
 * /dev/result-v2?b=YYYY-MM-DD&h=HH[:MM]&g=F|M — preview of the simplified result
 * page (MatchResultsV2) with real people data, photos and bios. Defaults to
 * 1993-04-06 14시 (정사 일주). Gated like the other /dev tools.
 */
export const dynamic = 'force-dynamic';

type SP = Promise<{ [key: string]: string | string[] | undefined }>;

function one(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

export default async function ResultV2Page({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const jar = await cookies();
  const hasCookie = isInternalAllowed(null, jar.get(INTERNAL_COOKIE)?.value);
  if (!hasCookie && !isInternalAllowed(one(sp.key))) notFound();

  const birthday = one(sp.b) ?? '1993-04-06';
  const h = one(sp.h);
  const [hh, mm] = (h ?? '').split(':');
  const hour = h === undefined ? 14 : h === '' ? -1 : Number(hh);
  const minute = mm === undefined ? 0 : Number(mm);
  const gender = one(sp.g) === 'M' ? 'M' : 'F';
  return <Preview birthday={birthday} hour={hour} minute={minute} gender={gender} />;
}
