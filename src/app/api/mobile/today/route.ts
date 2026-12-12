import { getMobileToday } from '@/lib/data/mobile-today';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET() {
  const now = new Date();
  const card = getMobileToday(now);
  const secondsToMidnight = Math.floor((Date.parse(card.refreshAt) - now.getTime()) / 1000);
  const cacheSeconds = Math.min(300, secondsToMidnight);
  return Response.json(card, {
    headers: {
      'Cache-Control': `public, max-age=0, s-maxage=${cacheSeconds}, must-revalidate`,
    },
  });
}
