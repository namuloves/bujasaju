import type { MobilePersonResponse } from '@bujasaju/saju/types';
import { getEnrichedPersonById } from '@/lib/data/enriched-server';
import { getKoreanDay, mobilePersonProfile } from '@/lib/data/mobile-today';
import { getIp, rateLimit } from '@/lib/rateLimit';

export const runtime = 'nodejs';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const person = /^\d{1,12}$/.test(id) ? getEnrichedPersonById(id) : undefined;
  if (!person) return Response.json({ error: 'not_found' }, { status: 404 });

  const ip = getIp(request);
  if (ip !== 'unknown') {
    const { allowed } = await rateLimit('mobile-person', ip, 60, 60);
    if (!allowed) return Response.json({ error: 'too_many_requests' }, { status: 429 });
  }

  const now = new Date();
  const { date, refreshAt } = getKoreanDay(now);
  const secondsToMidnight = Math.floor((Date.parse(refreshAt) - now.getTime()) / 1000);
  const cacheSeconds = Math.min(300, secondsToMidnight);
  const body: MobilePersonResponse = { date, person: mobilePersonProfile(person, date) };
  return Response.json(body, {
    headers: { 'Cache-Control': `public, max-age=0, s-maxage=${cacheSeconds}, must-revalidate` },
  });
}
